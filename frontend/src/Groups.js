import React, { useState, useEffect, useRef } from 'react';
import axios from 'axios';
import io from 'socket.io-client';
import { JitsiMeeting } from '@jitsi/react-sdk';
import { canManageResource, isStaff } from './roles';
import './Groups.css';

function reconcileMessages(history, changes) {
  const byId = new Map(history.map(message => [message._id, message]));
  for (const [id, message] of changes) {
    if (message) byId.set(id, message);
    else byId.delete(id);
  }
  return [...byId.values()].sort((a, b) => (
    (a.createdAt || '').localeCompare(b.createdAt || '') || a._id.localeCompare(b._id)
  ));
}

const PAGE_SIZE = 50;

function Groups({ apiBase, getToken, getErrorMessage, currentUser, onNavigateLogin, teamVersion }) {
  const [category, setCategory] = useState('all');
  const [pins, setPins] = useState([]);
  const [groups, setGroups] = useState([]);
  const [activeGroup, setActiveGroup] = useState(null);
  const [messages, setMessages] = useState([]);
  const [messageInput, setMessageInput] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [showMeeting, setShowMeeting] = useState(false);
  const [showMembers, setShowMembers] = useState(false);
  const [newGroupName, setNewGroupName] = useState('');
  const [newGroupDesc, setNewGroupDesc] = useState('');
  const [creating, setCreating] = useState(false);
  const [createdName, setCreatedName] = useState('');
  const [uploading, setUploading] = useState(false);
  const [chatStatus, setChatStatus] = useState('connecting');
  const [sending, setSending] = useState(false);
  const [chatAttempt, setChatAttempt] = useState(0);
  const fileInputRef = useRef(null);
  const socketRef = useRef(null);
  const messagesRef = useRef(null);
  const keepScrollRef = useRef(null);
  const [hasOlder, setHasOlder] = useState(false);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const activeGroupId = activeGroup?._id;

  const authHeaders = () => {
    const token = getToken();
    return token ? { Authorization: `Bearer ${token}` } : {};
  };

  const fetchGroups = async () => {
    const token = getToken();
    if (!token) {
      setLoading(false);
      return;
    }
    try {
      const res = await axios.get(`${apiBase}/api/groups`, { headers: authHeaders() });
      setGroups(res.data);
      setActiveGroup(existing => existing?.channel ? res.data.find(g => g._id === existing._id) || null : existing);
    } catch (err) {
      setError('Could not load groups.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchGroups();
  }, [apiBase, getToken, teamVersion]);

  useEffect(() => {
    setMessageInput('');
    setSending(false);
    setChatStatus('connecting');
    setHasOlder(false);
    keepScrollRef.current = null;
  }, [activeGroupId]);

  useEffect(() => {
    if (activeGroupId) {
      const token = getToken();
      const socket = io(apiBase, { auth: { token }, autoConnect: false });
      let pending;
      let disposed = false;
      socketRef.current = socket;
      setMessages([]);
      setChatStatus('connecting');
      setSending(false);
      socket.on('chatError', (e) => setError(e.message));
      socket.on('connect_error', (e) => {
        setChatStatus('error');
        setError(`Chat connection failed: ${e.message}`);
      });
      socket.on('disconnect', () => {
        pending?.request.abort();
        pending = null;
        setChatStatus('connecting');
      });

      const refreshPins = async () => {
        try {
          const res = await axios.get(apiBase + '/api/groups/' + activeGroupId + '/pins', { headers: authHeaders() });
          if (!disposed) setPins(res.data);
        } catch { if (!disposed) setPins([]); }
      };
      const markRead = () => {
        if (!document.hidden && !disposed) Promise.resolve(axios.put(apiBase + '/api/groups/' + activeGroupId + '/read', {}, { headers: authHeaders() })).catch(() => {});
      };
      setPins([]);
      socket.on('pinsChanged', refreshPins);
      document.addEventListener('visibilitychange', markRead);
      const receive = (id, message) => {
        if (pending) pending.changes.set(id, message);
        else setMessages(prev => reconcileMessages(prev, [[id, message]]));
      };
      socket.on('message', (msg) => { receive(msg._id, msg); markRead(); });
      socket.on('messageDeleted', (id) => { receive(id, null); setPins(rows => rows.filter(m => m._id !== id)); });

      socket.on('memberRemoved', (memberId) => {
        fetchGroups();
        setActiveGroup(prev => {
          if (prev?._id !== activeGroupId) return prev;
          return {
            ...prev,
            members: prev.members.filter(m => (m._id || m) !== memberId)
          };
        });
      });

      const leaveChat = () => {
        pending?.request.abort();
        setMessages([]);
        setShowMeeting(false);
        setShowMembers(false);
        setActiveGroup(null);
        fetchGroups();
      };
      socket.on('groupAccessRevoked', (groupId) => {
        if (groupId === activeGroupId) leaveChat();
      });

      socket.on('connect', async () => {
        pending?.request.abort();
        const sync = { request: new AbortController(), changes: new Map() };
        pending = sync;
        setChatStatus('syncing');
        setError(null);
        try {
          const result = await socket.timeout(5000).emitWithAck('joinRoom', activeGroupId);
          if (disposed || sync.request.signal.aborted) return;
          if (!result.ok) {
            setError('Could not join this chat. Check your membership and try again.');
            leaveChat();
            return;
          }
          // Ask for one extra message to learn whether older history exists.
          const { data } = await axios.get(`${apiBase}/api/groups/${activeGroupId}/messages?limit=${PAGE_SIZE + 1}`, {
            headers: { Authorization: `Bearer ${token}` }, signal: sync.request.signal,
          });
          if (disposed || sync.request.signal.aborted) return;
          setHasOlder(data.length > PAGE_SIZE);
          setMessages(reconcileMessages(data.slice(-PAGE_SIZE), sync.changes));
          setChatStatus('ready');
          refreshPins();
          markRead();
        } catch (err) {
          if (disposed || sync.request.signal.aborted) return;
          setError(getErrorMessage(err, 'Could not sync messages.'));
          if ([401, 403, 404].includes(err.response?.status)) leaveChat();
          else setChatStatus('error');
        } finally {
          if (pending === sync) pending = null;
        }
      });
      socket.connect();

      return () => {
        disposed = true;
        document.removeEventListener('visibilitychange', markRead);
        pending?.request.abort();
        socket.removeAllListeners();
        socket.disconnect();
        socketRef.current = null;
      };
    }
  }, [activeGroupId, apiBase, getToken, getErrorMessage, chatAttempt]);

  useEffect(() => {
    const container = messagesRef.current;
    if (!container) return;
    if (keepScrollRef.current !== null) {
      // Older messages were added above: keep the reader where they were.
      container.scrollTop = container.scrollHeight - keepScrollRef.current;
      keepScrollRef.current = null;
    } else {
      container.scrollTop = container.scrollHeight;
    }
  }, [messages]);

  const loadOlder = async () => {
    const oldest = messages[0];
    const token = getToken();
    if (!oldest || !token || loadingOlder) return;
    setLoadingOlder(true);
    try {
      const { data } = await axios.get(
        `${apiBase}/api/groups/${activeGroupId}/messages?limit=${PAGE_SIZE + 1}&before=${oldest._id}`,
        { headers: { Authorization: `Bearer ${token}` } }
      );
      setHasOlder(data.length > PAGE_SIZE);
      keepScrollRef.current = messagesRef.current ? messagesRef.current.scrollHeight : 0;
      setMessages((prev) => reconcileMessages(data.slice(-PAGE_SIZE), prev.map((message) => [message._id, message])));
    } catch (err) {
      setError(getErrorMessage(err, 'Could not load older messages.'));
    } finally {
      setLoadingOlder(false);
    }
  };

  const handleCreateGroup = async (e) => {
    e.preventDefault();
    if (creating || loading) return;
    const name = newGroupName.trim();
    setCreatedName('');
    if (!name) {
      setError('Enter a group name.');
      return;
    }
    setCreating(true);
    setError(null);
    try {
      const { data } = await axios.post(`${apiBase}/api/groups/create`, {
        name, description: newGroupDesc.trim(),
      }, { headers: authHeaders() });
      setGroups(previous => [data, ...previous.filter(group => group._id !== data._id)]);
      setCreatedName(data.name);
      setNewGroupName('');
      setNewGroupDesc('');
    } catch (err) {
      setError(getErrorMessage(err, 'Failed to create group'));
    } finally {
      setCreating(false);
    }
  };

  const handleJoinLeave = async (e, groupId, action) => {
    e.stopPropagation();
    try {
      const resp = await axios.post(`${apiBase}/api/groups/${groupId}/${action}`, {}, { headers: authHeaders() });
      if (action === 'leave' && activeGroup?._id === groupId) setActiveGroup(null);
      if (action === 'join') setActiveGroup(resp.data.group);
      fetchGroups();
    } catch (err) {
      setError(getErrorMessage(err, `Failed to ${action} group`));
    }
  };

  const handleDeleteMessage = async (messageId) => {
    if (!window.confirm("Delete this message?")) return;
    try {
      await axios.delete(`${apiBase}/api/groups/${activeGroup._id}/messages/${messageId}`, { headers: authHeaders() });
      setMessages((prev) => prev.filter(m => m._id !== messageId));
    } catch (err) {
      setError(getErrorMessage(err, "Failed to delete message"));
    }
  };

  // The group in state is a snapshot from when it was opened; refresh it so late joiners appear.
  const openMembers = async () => {
    setShowMembers(true);
    try {
      const res = await axios.get(`${apiBase}/api/groups`, { headers: authHeaders() });
      setGroups(res.data);
      const fresh = res.data.find((group) => group._id === activeGroupId);
      if (fresh) setActiveGroup(fresh);
    } catch {
      // Keep showing the members we already have.
    }
  };

  const handleRemoveMember = async (memberId) => {
    if (!window.confirm("Remove this participant from the group?")) return;
    try {
      const resp = await axios.delete(`${apiBase}/api/groups/${activeGroup._id}/members/${memberId}`, { headers: authHeaders() });
      setActiveGroup(resp.data.group);
      fetchGroups();
    } catch (err) {
      setError(getErrorMessage(err, "Failed to remove participant"));
    }
  };

  const handleSendMessage = async (e) => {
    e.preventDefault();
    const socket = socketRef.current;
    if (!messageInput.trim() || !socket?.connected || chatStatus !== 'ready' || sending || !activeGroupId) return;
    
    const userInput = messageInput;
    
    setSending(true);
    setError(null);
    try {
      const result = await socket.timeout(8000).emitWithAck('sendMessage', { groupId: activeGroupId, text: userInput });
      if (socketRef.current !== socket) return;
      if (!result.ok) {
        setError(result.message);
        return;
      }
      setMessageInput((draft) => draft === userInput ? '' : draft);
    } catch {
      if (socketRef.current === socket) setError('Delivery could not be confirmed. Check your history before sending again.');
      return;
    } finally {
      if (socketRef.current === socket) setSending(false);
    }

    // If message starts with @ai, trigger the AI assistant
    if (userInput.trim().toLowerCase().startsWith('@ai')) {
      const prompt = userInput.replace(/^@ai\s*/i, '').trim();
      if (!prompt) return;

      try {
        const response = await axios.post(
          `${apiBase}/api/groups/${activeGroupId}/ai`,
          { prompt },
          { headers: authHeaders() }
        );

        const aiText = response.data.reply;

        if (socketRef.current !== socket) return;
        if (!socket.connected) throw new Error('The chat disconnected before the AI response could be sent.');
        const result = await socket.timeout(8000).emitWithAck('sendMessage', {
          groupId: activeGroupId,
          text: `🤖 **AI Assistant:**\n${aiText}`.slice(0, 4000),
        });
        if (!result.ok) throw new Error(result.message);
      } catch (err) {
        const friendly = getErrorMessage(
          err,
          'The Gemini assistant is unavailable right now. Please try again later.'
        );
        if (socketRef.current === socket) setError(friendly);
      }
    }
  };

  const handleFileUpload = async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    if (file.size > 20 * 1024 * 1024) {
      setError("File exceeds 20MB limit.");
      return;
    }
    const formData = new FormData();
    formData.append('file', file);
    setUploading(true);
    try {
      const res = await axios.post(`${apiBase}/api/groups/${activeGroup._id}/messages/upload`, formData, {
        headers: { ...authHeaders(), 'Content-Type': 'multipart/form-data' }
      });
      if (fileInputRef.current) fileInputRef.current.value = "";
    } catch (err) {
      setError(getErrorMessage(err, "Failed to upload file"));
    } finally {
      setUploading(false);
    }
  };

  const canCreate = isStaff(currentUser);
  const canModerate = activeGroup && canManageResource(currentUser, activeGroup);

  if (!currentUser) {
    return (
      <section className="groups-page">
        <div className="alert-error" style={{ margin: '20px' }}>
          Please log in to participate in Group Chats.
        </div>

      </section>
    );
  }

  const downloadAttachment = async (msg) => {
    try {
      const { data } = await axios.get(`${apiBase}/api/groups/${activeGroupId}/messages/${msg._id}/attachment`, {
        headers: authHeaders(), responseType: 'blob',
      });
      const url = URL.createObjectURL(data);
      const link = document.createElement('a');
      link.href = url;
      link.download = msg.originalFileName || 'attachment';
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (err) {
      setError(getErrorMessage(err, 'Could not download the attachment.'));
    }
  };

  const visible = groups.filter(g => category === 'all' || (g.channel || 'community') === category);
  const togglePin = async (id, pinned) => {
    try {
      await axios.patch(apiBase + '/api/groups/' + activeGroupId + '/messages/' + id + '/pin', { pinned }, { headers: authHeaders() });
    } catch (err) { setError(getErrorMessage(err, 'Could not update pins.')); }
  };

  if (activeGroup) {
    if (showMeeting) {
      return (
        <div className="meeting-container">
          <button className="leave-meeting-btn" onClick={() => setShowMeeting(false)}>
            {canModerate ? "End Meeting" : "Leave Meeting"}
          </button>
          <JitsiMeeting
            roomName={`MeetSphere-Group-${activeGroup._id}`}
            configOverwrite={{ startWithAudioMuted: true, startWithVideoMuted: true }}
            interfaceConfigOverwrite={{ DISABLE_JOIN_LEAVE_NOTIFICATIONS: true }}
            userInfo={{ displayName: currentUser.name }}
            getIFrameRef={(iframeRef) => { iframeRef.style.height = '85vh'; iframeRef.style.width = '100%'; }}
          />
        </div>
      );
    }

    return (
      <section className="groups-page chat-layout glass-card">
        <div className="chat-header">
          <div className="chat-header-info" style={{ position: 'relative' }}>
            <button className="back-btn" onClick={() => { setActiveGroup(null); fetchGroups(); }}>← Back</button>
            <h2>{activeGroup.name}</h2>
            {activeGroup.channel !== 'announcements' && <div className="members-dropdown-container">
              <span 
                className="members-count-badge" 
                style={{ cursor: 'pointer', opacity: 0.8, textDecoration: 'underline' }} 
                onClick={openMembers}
              >
                {activeGroup.members.length} members
              </span>
            </div>}
          </div>
          {activeGroup.channel !== 'announcements' && <button className="jitsi-launch-btn" onClick={() => setShowMeeting(true)}>
            {canModerate ? '📹 Host Video Meeting' : '📹 Join Video Meeting'}
          </button>}
        </div>
        {pins.length > 0 && <details className="chat-pins">
          <summary>Pinned messages ({pins.length})</summary>
          {pins.map(m => <p key={m._id}>{m.text || m.originalFileName}
            {canModerate && <button onClick={() => togglePin(m._id, false)}>Unpin</button>}</p>)}
        </details>}

        {chatStatus !== 'ready' && (
          <div role="status">
            {chatStatus === 'error' ? 'Chat could not sync.' : chatStatus === 'syncing' ? 'Syncing messages…' : 'Connecting to chat…'}
            {chatStatus === 'error' && <button type="button" onClick={() => setChatAttempt(attempt => attempt + 1)}>Retry chat</button>}
          </div>
        )}
        {error && <div role="alert" className="alert-error">{error}</div>}
        <div className="chat-messages" ref={messagesRef}>
          {hasOlder && (
            <button type="button" className="load-older-btn" onClick={loadOlder} disabled={loadingOlder}>
              {loadingOlder ? 'Loading…' : 'Load older messages'}
            </button>
          )}
          {messages.map((m) => {
            const currentId = currentUser.id || currentUser._id;
            const senderId = m.sender?._id || m.sender?.id || m.sender;
            return (
              <div key={m._id} className={`chat-bubble ${senderId === currentId ? 'my-msg' : 'their-msg'}`}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                  <div className="chat-bubble-sender">{m.sender?.name || 'User'}</div>
                  {canModerate && <button onClick={() => togglePin(m._id, !pins.some(p => p._id === m._id))}>
                    {pins.some(p => p._id === m._id) ? 'Unpin' : 'Pin'}
                  </button>}
                  {canModerate && (
                    <button 
                      onClick={() => handleDeleteMessage(m._id)}
                      style={{ background: 'none', border: 'none', color: senderId === currentId ? 'rgba(255,255,255,0.7)' : '#ef4444', fontSize: '13px', cursor: 'pointer', padding: '0 0 0 8px' }}
                      title="Delete message"
                    >
                      &times;
                    </button>
                  )}
                </div>
                {m.text && <div className="chat-bubble-text">{m.text}</div>}
                {m.fileUrl && (
                  <button type="button" className="chat-file-attachment" onClick={() => downloadAttachment(m)}>
                    Download {m.originalFileName || 'attachment'}
                  </button>
                )}
              </div>
            );
          })}
        </div>

        {showMembers && (
          <div className="members-modal-overlay" onClick={() => setShowMembers(false)} style={{
            position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(0,0,0,0.6)', backdropFilter: 'blur(4px)', zIndex: 9999, display: 'flex', alignItems: 'center', justifyContent: 'center'
          }}>
            <div className="members-modal-content glass-card" onClick={e => e.stopPropagation()} style={{
              width: '90%', maxWidth: '400px', maxHeight: '70vh', display: 'flex', flexDirection: 'column', backgroundColor: '#ffffff', borderRadius: '16px', padding: '20px', boxShadow: '0 10px 25px rgba(0,0,0,0.2)'
            }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '15px' }}>
                <h3 style={{ margin: 0, color: '#1e293b' }}>Group Members</h3>
                <button onClick={() => setShowMembers(false)} style={{ background: 'none', border: 'none', fontSize: '24px', cursor: 'pointer', color: '#64748b' }}>&times;</button>
              </div>
              <ul style={{ listStyle: 'none', margin: 0, padding: 0, overflowY: 'auto' }}>
                {activeGroup.members.map(m => {
                  const currentId = currentUser.id || currentUser._id;
                  const mId = m._id || m;
                  return (
                    <li key={mId} style={{ padding: '12px 10px', borderBottom: '1px solid #f1f5f9', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                        <span style={{ fontWeight: '600', color: '#334155' }}>{m.name || 'Unknown User'}</span>
                        <span style={{ fontSize: '11px', color: '#64748b', backgroundColor: '#e2e8f0', padding: '2px 6px', borderRadius: '4px', textTransform: 'capitalize' }}>
                          {m.role || 'user'}
                        </span>
                      </div>
                      {canModerate && !activeGroup.channel && currentId !== mId && (
                         <button 
                           onClick={() => handleRemoveMember(mId)}
                           style={{ background: 'rgba(239, 68, 68, 0.1)', color: '#ef4444', border: 'none', padding: '4px 8px', borderRadius: '4px', fontSize: '11px', cursor: 'pointer', fontWeight: 'bold' }}
                         >
                           Remove
                         </button>
                      )}
                    </li>
                  )
                })}
              </ul>
            </div>
          </div>
        )}

          {activeGroup.canWrite === false ? <p className="chat-pins">Only organizers can publish announcements.</p> : <form className="chat-input-area" onSubmit={handleSendMessage}>
            <input type="file" ref={fileInputRef} onChange={handleFileUpload} style={{ display: 'none' }} accept="image/*,video/*,application/pdf" />
            <button type="button" className="attach-btn" aria-label="Attach file" onClick={() => fileInputRef.current.click()} disabled={uploading || chatStatus !== 'ready'}>
              {uploading ? "⏳" : "📎"}
            </button>
            <textarea 
              id="chat-textarea"
              aria-label="Message"
              maxLength={4000}
              value={messageInput} 
              onChange={(e) => {
                setMessageInput(e.target.value);
                e.target.style.height = '48px';
                e.target.style.height = Math.min(e.target.scrollHeight, 120) + 'px';
              }} 
              placeholder="Type your message... (Start with @ai to ask the AI Assistant, or type @ai summarize)" 
            />
            <button type="submit" className="send-btn" aria-label="Send message" disabled={!messageInput.trim() || sending || chatStatus !== 'ready'}>
              ➤
            </button>
          </form>}
      </section>
    );
  }


  return (
    <section className="groups-page">
      <div className="groups-header">
        <h2 className="page-title">Community Chatbox</h2>
        <p className="page-subtitle">Join groups alongside other volunteers and core members to interact, arrange virtual meetings, and securely transfer files.</p>
      </div>

      {error && <div role="alert" className="alert-error" style={{ marginBottom: '20px' }}>{error}</div>}

      {canCreate && (
        <form className="create-group-form glass-card" onSubmit={handleCreateGroup} onChange={() => setCreatedName('')}>
          <h3>Create New Group</h3>
          <input type="text" aria-label="Group Name" placeholder="Group Name" maxLength={100} disabled={creating}
            value={newGroupName} onChange={(e) => setNewGroupName(e.target.value)} required />
          <input type="text" aria-label="Brief Description" placeholder="Brief Description" maxLength={2000} disabled={creating}
            value={newGroupDesc} onChange={(e) => setNewGroupDesc(e.target.value)} />
          <button type="submit" disabled={creating || loading}>{creating ? 'Creating…' : 'Create'}</button>
          {createdName && <span role="status">Created “{createdName}”.</span>}
        </form>
      )}

      <nav className="team-tabs" aria-label="Chat categories">
        {Object.entries({ all: 'All', community: 'Community', team: 'Event team', core: 'Core team', announcements: 'Announcements' }).map(([key, label]) =>
          <button key={key} aria-pressed={key === category} onClick={() => setCategory(key)}>{label}</button>)}
        <button onClick={fetchGroups}>Refresh</button>
      </nav>
      <div className="groups-list">
        {loading ? <div className="spinner" /> : visible.length === 0 ? <p className="empty-text">No active groups.</p> : visible.map(g => {
          const currentId = currentUser.id || currentUser._id;
          const isMember = g.members.some(m => (m._id || m) === currentId);
          return (
            <div key={g._id} className="group-card glass-card">
              <h3>{g.name}</h3>
              {g.unread > 0 && <strong>{g.unread} unread</strong>}
              <p>{g.description || 'No description provided.'}</p>
              <div className="group-card-actions">
                {g.channel ? <button className="join-chat-btn" onClick={() => setActiveGroup(g)}>Open channel</button> : isMember ? (
                  <>
                    <button className="join-chat-btn" onClick={() => setActiveGroup(g)}>Join</button>
                    <button className="leave-group-btn" onClick={(e) => handleJoinLeave(e, g._id, 'leave')}>Leave</button>
                  </>
                ) : (
                  <button className="join-group-btn" onClick={(e) => handleJoinLeave(e, g._id, 'join')}>Join Group</button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}

export default Groups;
