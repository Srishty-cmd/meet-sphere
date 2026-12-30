import React, { useState, useEffect } from "react";
import axios from "axios";
import "./EventPrep.css";
import { isStaff } from "./roles";
import PlanAssistant from "./PlanAssistant";

function recentConversation(thread) {
  const encoder = new TextEncoder();
  const messages = [];
  let remaining = 56000;
  for (const { role, content } of thread.slice(-24).reverse()) {
    const excerpt = content.slice(0, 16000);
    remaining -= encoder.encode(excerpt).length;
    if (remaining < 0) break;
    messages.unshift({ role, content: excerpt });
  }
  if (messages[0]?.role === 'assistant') messages.shift();
  return messages;
}

function buildInitialUserMessage(eventName, eventDetails) {
  const details = (eventDetails || "").trim();
  return `Event name: ${eventName.trim()}\n\nOrganizer details / context:\n${details || "(none provided)"}\n\nProduce the full event prep package as specified in your system instructions.`;
}

function SourceBadge({ source }) {
  if (source !== 'template' && source !== 'gemini') return null;
  return (
    <span className={`event-prep-source event-prep-source--${source}`}>
      {source === 'template' ? 'Template' : 'Gemini'}
    </span>
  );
}

function EventPrep({ apiBase, getToken, getErrorMessage, currentUser, onNavigateLogin }) {
  const [eventName, setEventName] = useState("");
  const [eventDetails, setEventDetails] = useState("");
  const [thread, setThread] = useState([]);
  const [chatInput, setChatInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState(false);
  const [error, setError] = useState(null);
  const [demoMode, setDemoMode] = useState(false);
  const [savedPreps, setSavedPreps] = useState([]);
  const [loadingSaved, setLoadingSaved] = useState(true);
  const [libraryError, setLibraryError] = useState(null);
  const [libraryVersion, setLibraryVersion] = useState(0);
  const [expandedSavedId, setExpandedSavedId] = useState(null);
  const [savedDetail, setSavedDetail] = useState(null);
  const [detailError, setDetailError] = useState(null);
  const [linkedEventId, setLinkedEventId] = useState("");
  const [myEvents, setMyEvents] = useState([]);
  const token = getToken();
  const tokenPresent = Boolean(token);
  const isCore = isStaff(currentUser);
  const isParticipant = currentUser?.role === 'participant';
  const canReadLibrary = isCore || currentUser?.role === 'volunteer';

  const authHeaders = () => {
    const token = getToken();
    return token ? { Authorization: `Bearer ${token}` } : {};
  };

  useEffect(() => {
    if (!token || !canReadLibrary) {
      setSavedPreps([]);
      setLoadingSaved(false);
      return;
    }
    const request = new AbortController();
    setLoadingSaved(true);
    setLibraryError(null);
    axios.get(`${apiBase}/api/event-prep/mine?view=summary`, {
      headers: { Authorization: `Bearer ${token}` }, signal: request.signal,
    })
      .then(({ data }) => { if (!request.signal.aborted) setSavedPreps(data); })
      .catch(err => {
        if (!request.signal.aborted) setLibraryError(getErrorMessage(err, 'Could not load saved event preps.'));
      })
      .finally(() => { if (!request.signal.aborted) setLoadingSaved(false); });
    return () => request.abort();
  }, [apiBase, canReadLibrary, getErrorMessage, libraryVersion, token]);

  useEffect(() => {
    setSavedDetail(null);
    setDetailError(null);
    if (!token || !canReadLibrary || !expandedSavedId) return;
    const request = new AbortController();
    axios.get(`${apiBase}/api/event-prep/${expandedSavedId}`, {
      headers: { Authorization: `Bearer ${token}` }, signal: request.signal,
    })
      .then(({ data }) => { if (!request.signal.aborted) setSavedDetail(data); })
      .catch(err => {
        if (!request.signal.aborted) setDetailError(getErrorMessage(err, 'Could not load this event prep.'));
      });
    return () => request.abort();
  }, [apiBase, canReadLibrary, expandedSavedId, getErrorMessage, token]);

  useEffect(() => {
    if (!token || !isCore) return;
    const request = new AbortController();
    const eventPath = currentUser.role === 'admin' ? '/api/events' : '/api/events/my-events';
    axios.get(`${apiBase}${eventPath}`, {
      headers: { Authorization: `Bearer ${token}` }, signal: request.signal,
    })
      .then(({ data }) => { if (!request.signal.aborted) setMyEvents(data.filter(e => !e.cancelledAt && !e.archivedAt)); })
      .catch(() => { if (!request.signal.aborted) setMyEvents([]); });
    return () => request.abort();
  }, [apiBase, currentUser?.role, isCore, token]);

  const getFullConversation = () => {
    return thread
      .map((m) => `**${m.role === "user" ? "You" : "Assistant"}**:\n${m.content}`)
      .join("\n\n---\n\n");
  };

  const handleGenerate = async () => {
    const token = getToken();
    if (!token) {
      onNavigateLogin();
      return;
    }
    if (!eventName.trim()) {
      setError("Enter an event name first.");
      return;
    }
    setError(null);
    setLoading(true);
    setDemoMode(false);
    try {
      const res = await axios.post(
        `${apiBase}/api/event-prep/chat`,
        {
          eventName: eventName.trim(),
          eventDetails: eventDetails,
          messages: [],
        },
        { headers: authHeaders() }
      );
      const reply = res.data.reply;
      if (res.data.demo) setDemoMode(true);
      const initialUser = buildInitialUserMessage(eventName, eventDetails);
      setThread([
        { role: "user", content: initialUser },
        { role: "assistant", content: reply },
      ]);
    } catch (err) {
      setError(getErrorMessage(err, "Could not reach the AI assistant."));
    } finally {
      setLoading(false);
    }
  };

  const handleSendFollowUp = async () => {
    const token = getToken();
    if (!token) {
      onNavigateLogin();
      return;
    }
    if (!chatInput.trim()) return;
    if (thread.length === 0) {
      setError("Generate a blueprint first.");
      return;
    }
    setError(null);
    setLoading(true);
    const nextThread = [
      ...thread,
      { role: "user", content: chatInput.trim() },
    ];
    setChatInput("");
    try {
      const res = await axios.post(
        `${apiBase}/api/event-prep/chat`,
        {
          eventName: eventName.trim(),
          eventDetails: eventDetails,
          messages: recentConversation(nextThread),
        },
        { headers: authHeaders() }
      );
      const reply = res.data.reply;
      if (res.data.demo) setDemoMode(true);
      setThread([...nextThread, { role: "assistant", content: reply }]);
    } catch (err) {
      setError(getErrorMessage(err, "Follow-up failed."));
      setChatInput(nextThread[nextThread.length - 1].content);
    } finally {
      setLoading(false);
    }
  };

  const handleSavePrep = async () => {
    const token = getToken();
    if (!token) {
      onNavigateLogin();
      return;
    }
    const fullConversation = getFullConversation();
    if (!eventName.trim() || thread.length === 0) {
      setError("Generate a blueprint before saving.");
      return;
    }
    setSaving(true);
    setError(null);
    setSaveSuccess(false);
    try {
      await axios.post(
        `${apiBase}/api/event-prep/save`,
        {
          title: eventName.trim(),
          details: eventDetails,
          blueprint: fullConversation,
          source: demoMode ? 'template' : 'gemini',
          linkedEventId: linkedEventId || undefined,
        },
        { headers: authHeaders() }
      );
      setLibraryVersion(version => version + 1);
      setSaveSuccess(true);
      setTimeout(() => setSaveSuccess(false), 3000);
    } catch (err) {
      setError(getErrorMessage(err, "Could not save prep."));
    } finally {
      setSaving(false);
    }
  };

  const handleDeletePrep = async (id) => {
    const token = getToken();
    if (!token) return;
    if (!window.confirm("Delete this saved prep?")) return;
    try {
      await axios.delete(`${apiBase}/api/event-prep/${id}`, {
        headers: authHeaders(),
      });
      setExpandedSavedId(null);
      setSavedPreps(items => items.filter(item => item._id !== id));
    } catch (err) {
      setError(getErrorMessage(err, "Delete failed."));
    }
  };

  return (
    <section className="event-prep-page">
      <div className="event-prep-header">
        <h2 className="page-title">Event Prep</h2>
        <p className="page-subtitle">
          Describe your event; the AI assistant builds requirements, timelines,
          and a full blueprint. Save it to your library for this event or
          future use.
        </p>
      </div>

      {!tokenPresent && (
        <div className="alert-error event-prep-banner">
          Log in to use the AI assistant and save preps.{" "}
          <button type="button" className="link-button" onClick={onNavigateLogin}>
            Go to Login
          </button>
        </div>
      )}

      {demoMode && tokenPresent && (
        <div className="alert-success event-prep-banner" role="status">
          <strong>Template output.</strong> No Gemini key is configured on the server, so this blueprint comes from a built-in template, not a live AI model.
        </div>
      )}

      {error && (
        <div className="alert-error event-prep-banner" role="alert">
          {error}
        </div>
      )}

      {saveSuccess && (
        <div className="alert-success event-prep-banner" role="alert">
          Event prep saved successfully! Scroll down to see your saved library.
        </div>
      )}

      {isCore ? (
        <div className="event-prep-layout">
        <div className="event-prep-panel">
          <h3 className="event-prep-panel-title">Event context</h3>
          <label htmlFor="prep-event-name">Event name</label>
          <input
            id="prep-event-name"
            type="text"
            placeholder="e.g. Spring Community Hackathon"
            value={eventName}
            maxLength={150}
            onChange={(e) => setEventName(e.target.value)}
            disabled={!tokenPresent}
          />
          <label htmlFor="prep-event-details">Details & goals</label>
          <textarea
            id="prep-event-details"
            placeholder="Audience, size, theme, constraints, partners, date range…"
            value={eventDetails}
            maxLength={6000}
            onChange={(e) => setEventDetails(e.target.value)}
            disabled={!tokenPresent}
            rows={5}
          />
          <button
            type="button"
            className="event-prep-primary"
            onClick={handleGenerate}
            disabled={!tokenPresent || loading}
          >
            {loading ? "Working…" : "Generate blueprint with AI"}
          </button>

          <label htmlFor="prep-link-event" className="event-prep-link-label">
            Link to your event (optional)
          </label>
          <select
            id="prep-link-event"
            value={linkedEventId}
            onChange={(e) => setLinkedEventId(e.target.value)}
            disabled={!tokenPresent}
          >
            <option value="">— None —</option>
            {myEvents.map((ev) => (
              <option key={ev._id} value={ev._id}>
                {ev.title}
              </option>
            ))}
          </select>

          <button
            type="button"
            className="event-prep-secondary"
            onClick={handleSavePrep}
            disabled={!tokenPresent || saving || thread.length === 0}
          >
            {saving ? "Saving…" : "Save to Event Prep library"}
          </button>
        </div>

        <div className="event-prep-chat">
          <h3 className="event-prep-panel-title">AI assistant</h3>
          <div className="event-prep-messages" aria-live="polite">
            {thread.length === 0 && (
              <p className="event-prep-placeholder">
                Fill in event name and details, then generate a blueprint. You
                can ask follow-up questions below.
              </p>
            )}
            {thread.map((m, i) => (
              <div
                key={i}
                className={`event-prep-msg event-prep-msg--${m.role}`}
              >
                <span className="event-prep-msg-label">
                  {m.role === "user" ? "You" : "Assistant"}
                </span>
                <div className="event-prep-msg-body">{m.content}</div>
              </div>
            ))}
          </div>
          <div className="event-prep-followup">
            <textarea
              placeholder="Ask a follow-up (e.g. add a sponsor plan, tighten day-of schedule)…"
              value={chatInput}
              maxLength={4000}
              onChange={(e) => setChatInput(e.target.value)}
              disabled={!tokenPresent || loading || thread.length === 0}
              rows={3}
            />
            <button
              type="button"
              className="event-prep-primary"
              onClick={handleSendFollowUp}
              disabled={
                !tokenPresent || loading || !chatInput.trim() || thread.length === 0
              }
            >
              Send
            </button>
          </div>
        </div>
        </div>
      ) : isParticipant ? (
        <div className="alert-error event-prep-banner" style={{ margin: "20px 0" }}>
          Access Denied. Participants do not have access to the Event Prep library.
        </div>
      ) : null}

      {isCore && tokenPresent && (
        <PlanAssistant apiBase={apiBase} events={myEvents} getToken={getToken} getErrorMessage={getErrorMessage} />
      )}

      {tokenPresent && canReadLibrary && (
        <div className="event-prep-saved">
          <h3 className="event-prep-panel-title">Saved Event Prep library</h3>
          {loadingSaved ? (
            <p role="status">Loading saved event preps…</p>
          ) : libraryError ? (
            <div role="alert" className="alert-error">
              {libraryError}{" "}
              <button type="button" onClick={() => setLibraryVersion(version => version + 1)}>Retry</button>
            </div>
        ) : savedPreps.length === 0 ? (
          <p className="empty-text">No saved preps yet.</p>
        ) : (
          <ul className="event-prep-saved-list">
            {savedPreps.map((p) => (
              <li key={p._id} className="event-prep-saved-card">
                <div className="event-prep-saved-row">
                  <button
                    type="button"
                    className="event-prep-saved-toggle"
                    aria-expanded={expandedSavedId === p._id}
                    onClick={() =>
                      setExpandedSavedId((id) =>
                        id === p._id ? null : p._id
                      )
                    }
                  >
                    {expandedSavedId === p._id ? "▼" : "▶"}{" "}
                    <strong>{p.title}</strong>
                    <SourceBadge source={p.source} />
                    <span className="event-prep-saved-date">
                      {new Date(p.updatedAt).toLocaleString()}
                    </span>
                  </button>
                  {isCore && String(p.createdBy) === String(currentUser?.id ?? currentUser?._id) && (
                    <button
                      type="button"
                      className="event-prep-delete"
                      onClick={() => handleDeletePrep(p._id)}
                      aria-label="Delete prep"
                    >
                      Delete
                    </button>
                  )}
                </div>
                {p.linkedEvent && (
                  <p className="event-prep-linked">
                    Linked: {p.linkedEvent.title || "Event"}
                  </p>
                )}
                {expandedSavedId === p._id && (
                  <div className="event-prep-saved-body">
                    {detailError ? <p role="alert">{detailError}</p> : savedDetail?._id !== p._id ? (
                      <p role="status">Loading prep…</p>
                    ) : (
                      <>
                        <p className="event-prep-saved-details-label">Source: <SourceBadge source={savedDetail.source} /></p>
                        <p className="event-prep-saved-details-label">Organizer notes</p>
                        <p className="event-prep-saved-details">{savedDetail.details || "—"}</p>
                        <p className="event-prep-saved-details-label">Blueprint</p>
                        <div className="event-prep-msg-body event-prep-saved-blueprint">{savedDetail.blueprint}</div>
                      </>
                    )}
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
      )}
    </section>
  );
}

export default EventPrep;
