import { useAgenda, AgendaTabs, ended } from './ParticipantAgenda';
import EventFeedback from './EventFeedback';
import { lazy, Suspense, useState, useEffect } from "react";
import { Navigate, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import axios from "axios";
import { Inbox } from './EventWork';
import { useEventTeams, sectionsFor, TeamPanel, TeamTabs } from "./EventTeams";
import Home from "./Home";
import Landing from "./Landing";
import Login from "./Login";
import EventPrep from "./EventPrep";
import Groups from "./Groups";
import Profile from "./Profile";
import CreateEvent from "./CreateEvent";
import { CheckInPanel, TicketButton } from "./CheckIn";
import { getErrorMessage } from "./apiErrors";
import { allowSignup, portalLabel, portalRole } from "./portal";
import { API_BASE } from "./config";
import {
  authHeaders, clearSession, getStoredToken, getStoredUser, hasStoredUser, saveSession, saveUser,
} from "./session";
import { canManageResource, isStaff } from "./roles";

const AdminShell = lazy(() => import('./admin/AdminShell'));

const PATH_TO_PAGE = {
  "/": "landing",
  "/home": "home",
  "/login": "login",
  "/create": "create",
  "/dashboard": "dashboard",
  "/event-prep": "eventPrep",
  "/chatbox": "chatbox",
  "/profile": "profile",
};

function toDateInputValue(val) {
  if (!val) return "";
  const d = new Date(val);
  return Number.isNaN(d.getTime()) ? "" : new Date(+d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}

function formatEventDate(val) {
  if (!val) return "—";
  const d = new Date(val);
  return Number.isNaN(d.getTime())
    ? String(val)
    : d.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
}

function normalizePathname(pathname) {
  if (!pathname) return "/";
  const trimmed = pathname.replace(/\/+$/, "") || "/";
  return trimmed;
}

function App() {
  const location = useLocation();
  const [checkingAdmin, setCheckingAdmin] = useState(() => Boolean(getStoredToken() &&
    (portalRole === 'admin' || getStoredUser()?.role === 'admin')));
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [currentPage, setCurrentPage] = useState(() => {
    const path = normalizePathname(window.location.pathname);
    return PATH_TO_PAGE[path] || "landing";
  });

  useEffect(() => {
    const path = location.pathname;
    if (path.length > 1 && path.endsWith("/")) {
      navigate(
        `${normalizePathname(path)}${location.search}${location.hash}`,
        { replace: true }
      );
      return;
    }
    const key = normalizePathname(location.pathname);
    const page = PATH_TO_PAGE[key];
    if (page) setCurrentPage(page);
    else setCurrentPage("landing");
  }, [location.pathname, location.search, location.hash, navigate]);

  useEffect(() => {
    const token = getStoredToken();
    if (!token || (!portalRole && hasStoredUser() && !checkingAdmin)) return;
    let cancelled = false;
    axios
      .get(`${API_BASE}/api/auth/me`, {
        headers: authHeaders(token),
      })
      .then((res) => {
        if (cancelled) return;
        if (portalRole && res.data.role !== portalRole) {
          clearSession();
          setCurrentUser(null);
          navigate("/login", { replace: true });
          return;
        }
        saveUser(res.data);
        setCurrentUser(res.data);
      })
      .catch(() => {
        if (cancelled) return;
        clearSession();
        setCurrentUser(null);
      }).finally(() => { if (!cancelled) setCheckingAdmin(false); });
    return () => {
      cancelled = true;
    };
  }, []);
  const [darkMode, setDarkMode] = useState(() => {
    return localStorage.getItem("theme") === "dark";
  });

  useEffect(() => {
    if (darkMode) {
      document.body.classList.add("dark-mode");
      localStorage.setItem("theme", "dark");
    } else {
      document.body.classList.remove("dark-mode");
      localStorage.setItem("theme", "light");
    }
  }, [darkMode]);

  const [events, setEvents] = useState([]);
  const [loadingEvents, setLoadingEvents] = useState(true);
  const [eventsError, setEventsError] = useState("");

  const [attended, setAttended] = useState([]);
  const [joinedEventIds, setJoinedEventIds] = useState([]);
  const [waitlistedEventIds, setWaitlistedEventIds] = useState([]);
  const [waitlistPositions, setWaitlistPositions] = useState({});
  const [notices, setNotices] = useState([]);
  const [registrationStatus, setRegistrationStatus] = useState(null);
  const [joinMessage, setJoinMessage] = useState(null);
  const [loadingJoinId, setLoadingJoinId] = useState(null);

  const [loginForm, setLoginForm] = useState({
    email: "",
    password: "",
  });

  const [loginMessage, setLoginMessage] = useState(null);
  const [loadingLogin, setLoadingLogin] = useState(false);
  const [authMode, setAuthMode] = useState("login");

  useEffect(() => {
    if (normalizePathname(location.pathname) === "/register") {
      navigate("/login?mode=register", { replace: true });
    }
  }, [location.pathname, navigate]);

  useEffect(() => {
    if (normalizePathname(location.pathname) !== "/login") return;
    const mode = searchParams.get("mode");
    if (allowSignup && mode === "register") setAuthMode("register");
    else setAuthMode("login");
  }, [location.pathname, searchParams]);

  const [registerForm, setRegisterForm] = useState({
    name: "",
    email: "",
    password: "",
    role: portalRole || "volunteer",
  });
  const [registerMessage, setRegisterMessage] = useState(null);
  const [loadingRegister, setLoadingRegister] = useState(false);

  const [createForm, setCreateForm] = useState({
    title: "",
    date: "",
    location: "",
    category: "",
    description: "",
  });

  const [createMessage, setCreateMessage] = useState(null);
  const [loadingCreate, setLoadingCreate] = useState(false);

  const [currentUser, setCurrentUser] = useState(getStoredUser);

  const agenda = useAgenda(currentUser, currentPage);
  const teams = useEventTeams(currentUser, currentPage, setEvents);
  useEffect(() => {
    if (currentPage === "create") teams.setTab("My Events");
  }, [currentPage, teams.setTab]);
  const [dashboardExpandedId, setDashboardExpandedId] = useState(null);
  const [dashboardShowParticipantsId, setDashboardShowParticipantsId] = useState(null);
  const [dashboardShowVolunteersId, setDashboardShowVolunteersId] = useState(null);
  const [dashboardShowCoreId, setDashboardShowCoreId] = useState(null);
  const [dashboardEdit, setDashboardEdit] = useState(null);
  const [dashboardSaving, setDashboardSaving] = useState(false);
  const [dashboardMessage, setDashboardMessage] = useState(null);
  const [dashboardRoster, setDashboardRoster] = useState(null);

  useEffect(() => {
    if (!dashboardEdit || !teams.data || currentUser?.role !== 'core') return;
    const item = events.find(event => event._id === dashboardEdit._id);
    if (item && !canManageResource(currentUser, item) && !teams.data[item._id]?.mine?.canEdit) {
      setDashboardEdit(null);
    }
  }, [dashboardEdit, events, currentUser, teams.data]);

  const [profileDropdownOpen, setProfileDropdownOpen] = useState(false);

  // ✅ Fetch events from backend
  const [eventsVersion, setEventsVersion] = useState(0);
  useEffect(() => {
    if (currentPage !== "dashboard" && currentPage !== "home" && currentUser?.role !== "admin") return;
    const request = new AbortController();
    setLoadingEvents(true);
    setEventsError("");
    axios
      .get(`${API_BASE}/api/events`, { signal: request.signal })
      .then((res) => {
        if (request.signal.aborted) return;
        setEvents(res.data);
        setLoadingEvents(false);
      })
      .catch((err) => {
        if (request.signal.aborted) return;
        setEventsError(
          getErrorMessage(err, "Failed to load events. Check backend/MongoDB.")
        );
        setLoadingEvents(false);
      });
    return () => request.abort();
  }, [currentPage, eventsVersion, currentUser?.role]);
  const retryEvents = () => setEventsVersion((version) => version + 1);

  const updateRegistration = async (id, leaving) => {
    const token = getStoredToken();
    if (!token) {
      navigate('/login');
      return;
    }

    setJoinMessage(null);
    setLoadingJoinId(id);

    try {
      const { data } = await axios.request({
        url: `${API_BASE}/api/events/join/${id}`,
        method: leaving ? 'DELETE' : 'POST',
        headers: authHeaders(token),
      });
      if (token !== getStoredToken()) return;
      const waitlisted = Boolean(data.waitlisted);
      setJoinedEventIds((prev) => leaving || waitlisted ? prev.filter((item) => item !== id) : [...new Set([...prev, id])]);
      setWaitlistedEventIds((prev) => leaving || !waitlisted ? prev.filter((item) => item !== id) : [...new Set([...prev, id])]);
      setWaitlistPositions((prev) => {
        const { [id]: _removed, ...rest } = prev;
        return waitlisted && data.waitlistPosition ? { ...rest, [id]: data.waitlistPosition } : rest;
      });
      setEvents((prev) => data.event
        ? prev.map((item) => (item._id || item.id) === id ? data.event : item)
        : prev.filter((item) => (item._id || item.id) !== id));
      setDashboardRoster(null);
      setDashboardShowParticipantsId(null);
      setDashboardShowVolunteersId(null);
      setDashboardShowCoreId(null);
      setJoinMessage({ type: "success", text: data.message });
    } catch (err) {
      if (token === getStoredToken()) {
        setJoinMessage({ type: "error", text: getErrorMessage(err, "Could not update registration.") });
      }
    } finally {
      setLoadingJoinId(null);
    }
  };

  // ✅ Fetch joined events to persist state
  useEffect(() => {
    if (!currentUser) {
      setAttended([]);
      setJoinedEventIds([]);
      setWaitlistedEventIds([]);
      setWaitlistPositions({});
      setNotices([]);
      setRegistrationStatus(null);
      setJoinMessage(null);
      return;
    }
    const token = getStoredToken();
    if (!token) return;
    const request = new AbortController();
    setRegistrationStatus('loading');
    axios
      .get(`${API_BASE}/api/events/joined-events`, {
        headers: authHeaders(token), signal: request.signal,
      })
      .then((res) => {
        if (request.signal.aborted) return;
        setAttended(res.data.filter(e => e.checkedIn).map(e => e._id));
        setJoinedEventIds(res.data.filter(e => !e.waitlisted).map(e => e._id || e.id));
        setWaitlistedEventIds(res.data.filter(e => e.waitlisted).map(e => e._id || e.id));
        setWaitlistPositions(Object.fromEntries(res.data.filter(e => e.waitlisted).map(e => [e._id || e.id, e.waitlistPosition])));
        setRegistrationStatus('ready');
      })
      .catch(() => {
        if (!request.signal.aborted) setRegistrationStatus('error');
      });
    return () => request.abort();
  }, [currentUser, currentPage, teams.version]);

  // One-time messages such as a waitlist promotion.
  useEffect(() => {
    if (!currentUser) return;
    const token = getStoredToken();
    if (!token) return;
    const request = new AbortController();
    axios
      .get(`${API_BASE}/api/auth/notices`, { headers: authHeaders(token), signal: request.signal })
      .then((res) => { if (request.signal.aborted || !Array.isArray(res.data)) return;
        const messages = res.data.filter((notice) => typeof notice?.message === "string");
        if (messages.length) setNotices(messages);
      })
      .catch(() => {});
    return () => request.abort();
  }, [currentUser]);

  // ✅ LOGIN HANDLER (REAL BACKEND)
  const handleLoginSubmit = async (e) => {
    e.preventDefault();
    setLoginMessage(null);
    setLoadingLogin(true);

    try {
      const res = await axios.post(
        `${API_BASE}/api/auth/login`,
        loginForm
      );

      if (portalRole && res.data.user?.role !== portalRole) {
        setLoginMessage({ type: "error", text: "Please use a " + portalLabel + " account for this login." });
        setLoadingLogin(false);
        return;
      }
      saveSession(res.data);
      if (res.data.user) setCurrentUser(res.data.user);
      setLoginMessage({ type: "success", text: "Login Successful!" });

      setTimeout(() => {
        navigate(res.data.user?.role === "admin" ? "/dashboard" : "/home");
        setLoadingLogin(false);
      }, 800);
    } catch (err) {
      setLoginMessage({ type: "error", text: getErrorMessage(err, "Login failed") });
      setLoadingLogin(false);
    }
  };

  const handleRegisterSubmit = async (e) => {
    e.preventDefault();
    setRegisterMessage(null);

    const passwordRegex = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[@$!%*?&])[A-Za-z\d@$!%*?&]{8,}$/;
    if (!passwordRegex.test(registerForm.password)) {
      setRegisterMessage({
        type: "error",
        text: "Password must be at least 8 characters long, contain an uppercase letter, a lowercase letter, a number, and a special character."
      });
      return;
    }

    setLoadingRegister(true);

    try {
      await axios.post(
        `${API_BASE}/api/auth/register`,
        registerForm
      );

      setRegisterMessage({ type: "success", text: "Registration successful! Please login." });
      setRegisterForm({
        name: "",
        email: "",
        password: "",
        role: portalRole || "volunteer",
      });
      setTimeout(() => {
        setAuthMode("login");
        setRegisterMessage(null);
        setLoadingRegister(false);
      }, 1500);
    } catch (err) {
      setRegisterMessage({ type: "error", text: getErrorMessage(err, "Registration failed") });
      setLoadingRegister(false);
    }
  };

  // ✅ CREATE EVENT
  const handleCreateSubmit = async (e) => {
    e.preventDefault();
    setCreateMessage(null);
    setLoadingCreate(true);

    const token = getStoredToken();
    if (!token) {
      setCreateMessage({
        type: "error",
        text: "You must log in to create an event. Use Login, then try again.",
      });
      setLoadingCreate(false);
      navigate("/login");
      return;
    }

    try {
      await axios.post(
        `${API_BASE}/api/events/create`,
        createForm,
        {
          headers: authHeaders(token),
        }
      );

      setCreateMessage({ type: "success", text: "Event Created successfully!" });

      setCreateForm({
        title: "",
        date: "",
        location: "",
        category: "",
        description: "",
      });

      // refresh events
      const res = await axios.get(
        `${API_BASE}/api/events`
      );
      setEvents(res.data);
      navigate("/dashboard");
    } catch (err) {
      setCreateMessage({ type: "error", text: getErrorMessage(err, "Error creating event.") });
    } finally {
      setLoadingCreate(false);
    }
  };

  // ✅ UI COMPONENTS

  const renderHome = () => (
    <section className="page-section home-page-container">
      <Home currentUser={currentUser} events={events} loading={loadingEvents} error={eventsError} onRetry={retryEvents} />
    </section>
  );

  const renderLogin = () => (
    <Login
      authMode={authMode}
      loginForm={loginForm}
      onLoginFormChange={setLoginForm}
      onLoginSubmit={handleLoginSubmit}
      loadingLogin={loadingLogin}
      loginMessage={loginMessage}
      registerForm={registerForm}
      onRegisterFormChange={setRegisterForm}
      onRegisterSubmit={handleRegisterSubmit}
      loadingRegister={loadingRegister}
      registerMessage={registerMessage}
      onSwitchToRegister={() => {
        setAuthMode("register");
        navigate("/login?mode=register", { replace: true });
      }}
      onSwitchToLogin={() => {
        setAuthMode("login");
        navigate("/login", { replace: true });
      }}
    />
  );

  const renderCreate = () => {
    if (!getStoredToken()) {
      return (
        <section className="page-section narrow">
          <h2 className="page-title">Create Event</h2>
          <div className="alert-error" style={{ marginBottom: "14px" }}>
            You must be logged in to create an event.{" "}
            <button
              type="button"
              className="link-button"
              onClick={() => navigate("/login")}
            >
              Go to Login
            </button>
          </div>
        </section>
      );
    }

    if (!isStaff(currentUser)) {
      return (
        <section className="page-section narrow">
          <h2 className="page-title">Create Event</h2>
          <div className="alert-error" style={{ marginBottom: "14px" }}>
            Access Denied. Only Core Team members can create new events.
          </div>
        </section>
      );
    }

    return (
      <section className="page-section narrow">
        <h2 className="page-title">Create Event</h2>
        <form className="form-card" onSubmit={handleCreateSubmit}>
          <label htmlFor="title">Title</label>
          <input
            id="title"
            placeholder="Title"
            value={createForm.title}
            onChange={(e) =>
              setCreateForm({ ...createForm, title: e.target.value })
            }
          />
          <label htmlFor="date">Date</label>
          <input
            id="date"
            type="date"
            value={createForm.date}
            onChange={(e) =>
              setCreateForm({ ...createForm, date: e.target.value })
            }
          />
          <label htmlFor="location">Location</label>
          <input
            id="location"
            placeholder="Location"
            value={createForm.location}
            onChange={(e) =>
              setCreateForm({
                ...createForm,
                location: e.target.value,
              })
            }
          />
          {createForm.location && createForm.location.trim().length > 2 && (
            <div className="mt-2 rounded-xl overflow-hidden border border-slate-200 dark:border-slate-800 shadow-sm" style={{ height: '200px', width: '100%', marginBottom: '12px' }}>
              <iframe
                title="Event Location Map"
                width="100%"
                height="100%"
                style={{ border: 0 }}
                loading="lazy"
                allowFullScreen
                src={`https://www.google.com/maps?q=${encodeURIComponent(createForm.location.trim())}&output=embed`}
              ></iframe>
            </div>
          )}
          <label htmlFor="category">Category</label>
          <input
            id="category"
            placeholder="Category"
            value={createForm.category}
            onChange={(e) =>
              setCreateForm({
                ...createForm,
                category: e.target.value,
              })
            }
          />
          <label htmlFor="description">Description</label>
          <textarea
            id="description"
            placeholder="Description"
            value={createForm.description}
            onChange={(e) =>
              setCreateForm({
                ...createForm,
                description: e.target.value,
              })
            }
          />
          <button type="submit" disabled={loadingCreate}>
            {loadingCreate ? "Creating..." : "Create"}
          </button>
          {createMessage && (
            <div className={`alert-${createMessage.type}`}>
              {createMessage.text}
            </div>
          )}
        </form>
      </section>
    );
  };

  const renderDashboard = () => {
    const currentUserId = currentUser?.id || currentUser?._id;
    const core = currentUser?.role === 'core';
    const volunteer = currentUser?.role === "volunteer";
    const sections = (volunteer || core) && sectionsFor(events, currentUser, teams.data);
    const participant = currentUser?.role === 'participant';
    const schedule = participant && agenda.sections(events, joinedEventIds, waitlistedEventIds);
    const visibleEvents = sections ? sections[teams.tab] : participant ? schedule[agenda.tab] : events;

    const loadRoster = async (id) => {
      setDashboardRoster(null);
      try {
        const { data } = await axios.get(`${API_BASE}/api/events/${id}/roster`, {
          headers: authHeaders(),
        });
        setDashboardRoster({ id, members: data });
      } catch (err) {
        setDashboardMessage({ type: "error", text: getErrorMessage(err, "Could not load the roster.") });
      }
    };

    const toggleExpand = (ev) => {
      const id = ev._id || ev.id;
      setDashboardExpandedId((prev) => (prev === id ? null : id));
      setDashboardEdit(null);
      setDashboardMessage(null);
      setDashboardShowParticipantsId(null);
      setDashboardShowVolunteersId(null);
      setDashboardShowCoreId(null);
    };

    const toggleParticipants = (ev) => {
      const id = ev._id || ev.id;
      if (dashboardShowParticipantsId !== id) loadRoster(id);
      setDashboardShowParticipantsId((prev) => (prev === id ? null : id));
      setDashboardShowVolunteersId(null);
      setDashboardShowCoreId(null);
      setDashboardExpandedId(null);
      setDashboardEdit(null);
      setDashboardMessage(null);
    };

    const toggleVolunteers = (ev) => {
      const id = ev._id || ev.id;
      if (dashboardShowVolunteersId !== id) loadRoster(id);
      setDashboardShowVolunteersId((prev) => (prev === id ? null : id));
      setDashboardShowParticipantsId(null);
      setDashboardShowCoreId(null);
      setDashboardExpandedId(null);
      setDashboardEdit(null);
      setDashboardMessage(null);
    };

    const toggleCore = (ev) => {
      const id = ev._id || ev.id;
      if (dashboardShowCoreId !== id) loadRoster(id);
      setDashboardShowCoreId((prev) => (prev === id ? null : id));
      setDashboardShowParticipantsId(null);
      setDashboardShowVolunteersId(null);
      setDashboardExpandedId(null);
      setDashboardEdit(null);
      setDashboardMessage(null);
    };

    const handleDashboardRemoveParticipant = async (eventId, participantId) => {
      if (!window.confirm("Remove this participant?")) return;
      const auth = getStoredToken();
      if (!auth) return;
      try {
        const res = await axios.delete(`${API_BASE}/api/events/${eventId}/participants/${participantId}`, {
          headers: authHeaders(auth),
        });

        const { participants, ...event } = res.data;
        setDashboardRoster({ id: eventId, members: participants });
        setEvents(prev => prev.map(item => item._id === eventId ? event : item));
        setDashboardMessage({ type: "success", text: "Participant removed." });
      } catch (err) {
        setDashboardMessage({ type: "error", text: getErrorMessage(err, "Failed to remove participant.") });
      }
    };

    const startEdit = (ev) => {
      const id = ev._id || ev.id;
      setDashboardExpandedId(id);
      setDashboardEdit({
        _id: id,
        title: ev.title,
        description: ev.description || "",
        date: toDateInputValue(ev.date),
        durationMinutes: ev.durationMinutes ?? ((Date.parse(ev.endsAt) - Date.parse(ev.date)) / 60000 || 120),
        location: ev.location || "",
        category: ev.category || "",
        capacity: ev.capacity ?? "",
      });
      setDashboardMessage(null);
    };

    const handleDashboardSave = async (e) => {
      e.preventDefault();
      if (!dashboardEdit) return;
      const auth = getStoredToken();
      if (!auth) {
        setDashboardMessage({ type: "error", text: "Log in to save changes." });
        return;
      }
      setDashboardSaving(true);
      setDashboardMessage(null);
      try {
        const { _id, ...body } = dashboardEdit;
        const original = events.find(event => event._id === _id);
        // A title edit must not reset the existing event time to midnight.
        if (original && body.date === toDateInputValue(original.date)) delete body.date;
        else body.date = new Date(body.date).toISOString();
        body.durationMinutes = Number(body.durationMinutes);
        if (original && body.durationMinutes === (original.durationMinutes ?? (Date.parse(original.endsAt) - Date.parse(original.date)) / 60000)) delete body.durationMinutes;
        if (original && String(body.capacity) === String(original.capacity ?? '')) delete body.capacity;
        await axios.put(`${API_BASE}/api/events/${_id}`, body, {
          headers: authHeaders(auth),
        });
        const res = await axios.get(`${API_BASE}/api/events`);
        setEvents(res.data);
        setDashboardMessage({ type: "success", text: "Changes saved." });
        setDashboardEdit(null);
        setDashboardExpandedId(null);
      } catch (err) {
        setDashboardMessage({
          type: "error",
          text: getErrorMessage(err, "Could not save changes."),
        });
      } finally {
        setDashboardSaving(false);
      }
    };

    const handleDashboardDelete = async (id) => {
      if (!window.confirm("Are you sure you want to delete this event? This action cannot be undone.")) return;
      const auth = getStoredToken();
      if (!auth) {
        setDashboardMessage({ type: "error", text: "Log in to perform actions." });
        return;
      }
      try {
        await axios.delete(`${API_BASE}/api/events/${id}`, {
          headers: authHeaders(auth),
        });
        const res = await axios.get(`${API_BASE}/api/events`);
        setEvents(res.data);
        setDashboardMessage({ type: "success", text: "Event deleted successfully." });
        setDashboardExpandedId(null);
        setDashboardEdit(null);
      } catch (err) {
        setDashboardMessage({
          type: "error",
          text: getErrorMessage(err, "Could not delete event."),
        });
      }
    };

    return (
      <section className="page-section">
        <h2 className="page-title">Dashboard</h2>
        {!participant && <div className="dashboard-next-step">
          <p>
            Plan your event with the AI assistant — timelines, requirements, and
            saved prep in one place.
          </p>
          <button
            type="button"
            className="dashboard-next-step-btn"
            onClick={() => navigate("/event-prep")}
          >
            Go to Event Prep
          </button>
        </div>}
        <p className="page-subtitle">
          {core ? "Manage requests on your events or explore other teams to offer your help."
            : "Choose View details to see the full description and schedule."}
        </p>
        {currentUser && <Inbox key={currentUserId} user={currentUser} version={teams.version} />}
        {participant && <AgendaTabs agenda={agenda} sections={schedule} />}
        {sections && <TeamTabs sections={sections} teams={teams} />}
        {teams.error && <p role="alert" className="alert-error">{teams.error} <button onClick={teams.refresh}>Retry</button></p>}
        {notices.map((notice) => (
          <div key={`${notice.createdAt}-${notice.message}`} role="status" className="alert-success">
            {notice.message}{" "}
            <button type="button" className="link-button" onClick={() => setNotices((items) => items.filter((item) => item !== notice))}>Dismiss</button>
          </div>
        ))}
        {joinMessage && <div role={joinMessage.type === 'error' ? 'alert' : 'status'} className={`alert-${joinMessage.type}`}>{joinMessage.text}</div>}
        {registrationStatus === 'error' && <p role="alert">Registrations could not be loaded. Refresh the dashboard to try again.</p>}
        {dashboardMessage && (
          <div
            className={`alert-${dashboardMessage.type}`}
            style={{ marginBottom: "16px" }}
          >
            {dashboardMessage.text}
          </div>
        )}
        {loadingEvents ? (
          <div className="spinner"></div>
        ) : eventsError ? (
          <div role="alert" className="alert-error">
            {eventsError}{" "}
            <button type="button" className="link-button" onClick={retryEvents}>Retry</button>
          </div>
        ) : core && !teams.data && !teams.error && ['My Requests', 'My Collaborations'].includes(teams.tab) ? (
          <p role="status">Loading your teams...</p>
        ) : participant && !visibleEvents.length ? (
          <p className="empty-text">{{'My calendar': 'Join an event to see your schedule here.', Saved: 'Save an event to find it here.', History: 'Completed registrations will appear here.'}[agenda.tab] || 'No events yet.'}</p>
        ) : sections && !visibleEvents.length ? (
          <p className="empty-text">{({
            'My Applications': 'No applications yet. Explore events to apply.',
            'Approved Events': 'Approved volunteer events will appear here.',
            'My Events': 'No events of your own yet. Create an event or explore other teams.',
            'Explore Events': 'No events from other organizers yet.',
            'My Collaborations': 'Teams you join will appear here.',
            'My Requests': 'You have not requested to join a team yet.',
          })[teams.tab]}</p>
        ) : events.length === 0 ? (
          <p className="empty-text">No events yet. Create one from Create.</p>
        ) : (
          <div className="event-grid">
            {visibleEvents.map((ev) => {
              const id = ev._id || ev.id;
              const expanded = dashboardExpandedId === id;
              const showingParticipants = dashboardShowParticipantsId === id;
              const showingVolunteers = dashboardShowVolunteersId === id;
              const showingCore = dashboardShowCoreId === id;
              const closed = ev.cancelledAt || ev.archivedAt;
              const canManage = !closed && canManageResource(currentUser, ev);
              const team = teams.data?.[id];
              const delegated = !closed && core && team?.mine?.status === 'approved' && team.mine.canEdit;
              const editing = (canManage || delegated) && dashboardEdit && String(dashboardEdit._id) === String(id);
              const joined = joinedEventIds.includes(id);
              const waitlisted = waitlistedEventIds.includes(id);
              const full = ev.spotsLeft === 0;

              return (
                <div key={id} className="event-card dashboard-event-card">
                  <h3>{ev.title}</h3>
                  {closed && <p><strong>{ev.cancelledAt ? "Cancelled" : "Archived"}</strong></p>}
                  <div className="card-badges">
                    <span
                      className={`badge badge-${ev.category
                        ? ev.category.toLowerCase().replace(/\s+/g, "-")
                        : "other"
                        }`}
                    >
                      {ev.category || "Other"}
                    </span>
                  </div>
                  <p>
                    <span>Date:</span> {formatEventDate(ev.date)}{ev.endsAt && " to " + formatEventDate(ev.endsAt)}
                  </p>
                  <p>
                    <span>Location:</span> {ev.location}
                  </p>
                  <p><span>Attendees:</span> {ev.participantCount ?? 0}</p>
                  {ev.capacity != null && (
                    <p><span>Seats:</span> {full ? 'Full' : `${ev.spotsLeft} of ${ev.capacity} left`}{ev.waitlistCount > 0 && ` · ${ev.waitlistCount} on waitlist`}</p>
                  )}
                  {!closed && waitlisted && waitlistPositions[id] && (
                    <p><span>Your place:</span> #{waitlistPositions[id]} on the waitlist</p>
                  )}
                  {!closed && (isStaff(currentUser) || volunteer) && <TeamPanel user={currentUser} event={ev} info={team} manage={canManage} refresh={teams.refresh} />}
                  {!ev.cancelledAt && Date.parse(ev.endsAt) <= Date.now() && (canManageResource(currentUser, ev) || (currentUser?.role === 'participant' && attended.includes(id))) &&
                    <EventFeedback key={currentUserId} id={id} manage={canManage} />}
                  {delegated && <button className="btn-dashboard btn-dashboard-edit" type="button"
                    onClick={() => editing ? setDashboardEdit(null) : startEdit(ev)}>
                    {editing ? "Cancel edit" : "Edit"}
                  </button>}
                  {participant && <>
                    {joined && !ev.cancelledAt && <p>{attended.includes(id) ? 'Checked in' : ended(ev) ? 'Not checked in' : 'Registered'}</p>}
                    {(!ended(ev) || agenda.saved?.includes(id)) &&
                      <button type="button" className="btn-dashboard btn-dashboard-edit" disabled={!agenda.saved || agenda.busy}
                        onClick={() => agenda.toggle(id)}>{agenda.saved?.includes(id) ? 'Remove from saved' : 'Save event'}</button>}
                  </>}
                  {!ended(ev) && !volunteer && !core && String(ev.createdBy) !== currentUserId && <button
                    type="button"
                    className="btn-dashboard btn-dashboard-view"
                    onClick={() => updateRegistration(id, joined || waitlisted)}
                    disabled={Boolean(loadingJoinId) || Boolean(currentUser && registrationStatus !== 'ready')}
                  >
                    {loadingJoinId === id ? 'Saving…' : joined ? 'Leave event' : waitlisted ? 'Leave waitlist' : full ? 'Join waitlist' : 'Join event'}
                  </button>}
                  {!ended(ev) && (joined || waitlisted) && (
                    <a className="calendar-link" href={`${API_BASE}/api/events/${id}/calendar.ics`} download>Add to calendar</a>
                  )}
                  {!ended(ev) && joined && ev.participantCount != null && currentUser?.role === 'participant' && (
                    <TicketButton apiBase={API_BASE} eventId={id} getToken={getStoredToken} getErrorMessage={getErrorMessage} />
                  )}
                  {canManage && (
                    <CheckInPanel apiBase={API_BASE} eventId={id} getToken={getStoredToken} getErrorMessage={getErrorMessage} />
                  )}
                  {canManage && (
                    <div className="dashboard-actions">
                      <button
                        type="button"
                        className="btn-dashboard btn-dashboard-view"
                        onClick={() => toggleExpand(ev)}
                      >
                        {expanded ? "Hide details" : "View details"}
                      </button>
                      <button
                        type="button"
                        className="btn-dashboard btn-dashboard-view"
                        onClick={() => toggleParticipants(ev)}
                        style={{ backgroundColor: showingParticipants ? '#cbd5e1' : '#f97316', color: showingParticipants ? '#1e293b' : 'white' }}
                      >
                        {showingParticipants ? "Hide Participants" : "View Participants"}
                      </button>
                      <button
                        type="button"
                        className="btn-dashboard btn-dashboard-view"
                        onClick={() => toggleVolunteers(ev)}
                        style={{ backgroundColor: showingVolunteers ? '#cbd5e1' : '#10b981', color: showingVolunteers ? '#1e293b' : 'white' }}
                      >
                        {showingVolunteers ? "Hide Volunteers" : "View Volunteers"}
                      </button>
                      <button
                        type="button"
                        className="btn-dashboard btn-dashboard-view"
                        onClick={() => toggleCore(ev)}
                        style={{ backgroundColor: showingCore ? '#cbd5e1' : '#8b5cf6', color: showingCore ? '#1e293b' : 'white' }}
                      >
                        {showingCore ? "Hide Core registrations" : "Core registrations"}
                      </button>
                      <button
                        type="button"
                        className="btn-dashboard btn-dashboard-edit"
                        onClick={() =>
                          editing ? setDashboardEdit(null) : startEdit(ev)
                        }
                      >
                        {editing ? "Cancel edit" : "Edit"}
                      </button>
                      <button
                        type="button"
                        className="btn-dashboard btn-dashboard-delete"
                        onClick={() => handleDashboardDelete(id)}
                      >
                        Delete
                      </button>
                    </div>
                  )}

                  {!canManage && (
                    <div className="dashboard-actions">
                      <button
                        type="button"
                        className="btn-dashboard btn-dashboard-view"
                        onClick={() => toggleExpand(ev)}
                      >
                        {expanded ? "Hide details" : "View details"}
                      </button>
                    </div>
                  )}

                  {canManage && dashboardRoster?.id === id && (showingParticipants || showingVolunteers || showingCore) && !editing && (
                    <div className="dashboard-detail">
                      {(() => {
                        const filteredList = dashboardRoster.members.filter(p => {
                          // Catch cases where role is exactly missing and normalize casing
                          const rawRole = p.role ? String(p.role).toLowerCase() : '';

                          if (showingCore) return rawRole === 'core';
                          if (showingVolunteers) return rawRole === 'volunteer';

                          // For Participants view, it should strictly be 'participant'.
                          // But if there's any fallback/undefined role in legacy DB rows, 
                          // safely bin them as a general participant rather than skipping them entirely.
                          if (showingParticipants) {
                            return rawRole === 'participant' || (rawRole !== 'core' && rawRole !== 'volunteer');
                          }
                          return false;
                        });

                        let titleLabel = "Participants";
                        if (showingVolunteers) titleLabel = "Volunteers";
                        if (showingCore) titleLabel = "Core registrations (attendance only)";

                        return (
                          <>
                            <p className="dashboard-detail-label" style={{ marginBottom: '10px' }}>{titleLabel} ({filteredList.length})</p>
                            {filteredList.length === 0 ? (
                              <p style={{ fontSize: '14px', color: '#64748b' }}>No {titleLabel.toLowerCase()} yet.</p>
                            ) : (
                              <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>
                                {filteredList.map(p => {
                                  const pId = p._id || p;
                                  const isMe = pId === currentUserId;
                                  return (
                                    <li key={pId} style={{ padding: '10px', borderBottom: '1px solid #e2e8f0', display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: '#f8fafc', borderRadius: '6px', marginBottom: '6px' }}>
                                      <div>
                                        <span style={{ fontWeight: '600', color: '#1e293b', display: 'block' }}>{p.name || 'Unknown User'} {isMe && '(You)'}</span>
                                        <span style={{ fontSize: '12px', color: '#64748b' }}>{p.email || 'No email provided'} &bull; {p.role || 'user'}</span>
                                      </div>
                                      {!isMe && String(ev.createdBy) !== String(pId) && (
                                        <button
                                          onClick={() => handleDashboardRemoveParticipant(id, pId)}
                                          style={{ background: 'rgba(239, 68, 68, 0.1)', color: '#ef4444', border: 'none', padding: '6px 12px', borderRadius: '4px', fontSize: '12px', cursor: 'pointer', fontWeight: 'bold' }}
                                        >
                                          Remove
                                        </button>
                                      )}
                                    </li>
                                  );
                                })}
                              </ul>
                            )}
                          </>
                        );
                      })()}
                    </div>
                  )}

                  {expanded && !editing && (
                    <div className="dashboard-detail">
                      <p className="dashboard-detail-label">Description</p>
                      <p className="dashboard-detail-desc">
                        {ev.description || "No description provided."}
                      </p>
                      <p className="dashboard-detail-meta">
                        <span>Category:</span> {ev.category}
                      </p>
                      {ev.schedule?.length > 0 && (
                        <div className="dashboard-schedule">
                          <p className="dashboard-detail-meta"><span>Schedule:</span></p>
                          <ul>
                            {ev.schedule.map((slot, index) => (
                              <li key={`${slot.time}-${index}`}><strong>{slot.time}</strong> {slot.title}{slot.notes && ` — ${slot.notes}`}</li>
                            ))}
                          </ul>
                        </div>
                      )}
                    </div>
                  )}

                  {expanded && editing && dashboardEdit && (
                    <form
                      className="dashboard-edit-form"
                      onSubmit={handleDashboardSave}
                    >
                      <label htmlFor={`dash-title-${id}`}>Title</label>
                      <input
                        id={`dash-title-${id}`}
                        value={dashboardEdit.title}
                        onChange={(e) =>
                          setDashboardEdit({
                            ...dashboardEdit,
                            title: e.target.value,
                          })
                        }
                        required
                      />
                      <label htmlFor={`dash-desc-${id}`}>Description</label>
                      <textarea
                        id={`dash-desc-${id}`}
                        value={dashboardEdit.description}
                        onChange={(e) =>
                          setDashboardEdit({
                            ...dashboardEdit,
                            description: e.target.value,
                          })
                        }
                        required
                      />
                      <label htmlFor={`dash-date-${id}`}>Date</label>
                      <input
                        id={`dash-date-${id}`}
                        type="datetime-local"
                        value={dashboardEdit.date}
                        onChange={(e) =>
                          setDashboardEdit({
                            ...dashboardEdit,
                            date: e.target.value,
                          })
                        }
                        required
                      />
                      <label htmlFor={`dash-duration-${id}`}>Duration (minutes)</label>
                      <input id={`dash-duration-${id}`} type="number" min="1" max="10080" required
                        value={dashboardEdit.durationMinutes}
                        onChange={e => setDashboardEdit({ ...dashboardEdit, durationMinutes: e.target.value })} />
                      <label htmlFor={`dash-loc-${id}`}>Location</label>
                      <input
                        id={`dash-loc-${id}`}
                        value={dashboardEdit.location}
                        onChange={(e) =>
                          setDashboardEdit({
                            ...dashboardEdit,
                            location: e.target.value,
                          })
                        }
                        required
                      />
                      <label htmlFor={`dash-cat-${id}`}>Category</label>
                      <input
                        id={`dash-cat-${id}`}
                        value={dashboardEdit.category}
                        onChange={(e) =>
                          setDashboardEdit({
                            ...dashboardEdit,
                            category: e.target.value,
                          })
                        }
                        required
                      />
                      <label htmlFor={`dash-cap-${id}`}>Participant seats (empty = unlimited)</label>
                      <input
                        id={`dash-cap-${id}`}
                        type="number"
                        min="1"
                        max="100000"
                        step="1"
                        value={dashboardEdit.capacity ?? ""}
                        onChange={(e) =>
                          setDashboardEdit({ ...dashboardEdit, capacity: e.target.value })
                        }
                      />
                      <div className="dashboard-form-actions">
                        <button
                          type="submit"
                          disabled={dashboardSaving}
                        >
                          {dashboardSaving ? "Saving…" : "Save changes"}
                        </button>
                      </div>
                    </form>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>
    );
  };

  const renderPage = () => {
    switch (currentPage) {
      case "landing":
        return <Landing />;
      case "home":
        return renderHome();
      case "login":
        return renderLogin();
      case "create":
        return <CreateEvent currentUser={currentUser} />;
      case "dashboard":
        return renderDashboard();
      case "eventPrep":
        return (
          <EventPrep
            key={currentUser?.id ?? currentUser?._id ?? 'guest'}
            apiBase={API_BASE}
            getToken={getStoredToken}
            getErrorMessage={getErrorMessage}
            currentUser={currentUser}
            onNavigateLogin={() => navigate("/login")}
          />
        );
      case "chatbox":
        return (
          <Groups
            teamVersion={teams.version}
            apiBase={API_BASE}
            getToken={getStoredToken}
            getErrorMessage={getErrorMessage}
            currentUser={currentUser}
            onNavigateLogin={() => navigate("/login")}
          />
        );
      case "profile":
        return <Profile currentUser={currentUser} />;
      default:
        return <Landing />;
    }
  };

  if (checkingAdmin) return <p role="status">Checking account...</p>;
  if (portalRole === 'admin' && !['landing','login'].includes(currentPage) &&
      (!getStoredToken() || currentUser?.role !== 'admin')) return <Navigate replace to="/login" />;
  if (currentUser?.role === 'admin' && getStoredToken() && !['landing','login'].includes(currentPage)) {
    if (currentPage === 'home') return <Navigate replace to="/dashboard" />;
    return <Suspense fallback={<p role="status">Opening administration...</p>}>
      <AdminShell teams={teams} user={currentUser} events={events} version={teams.version}
        dark={darkMode} toggleTheme={() => setDarkMode(d => !d)}
        logout={() => { clearSession(); setCurrentUser(null); navigate('/login', { replace: true }); }}>
        {currentPage !== 'dashboard' && renderPage()}
      </AdminShell>
    </Suspense>;
  }

  const isLanding = currentPage === "landing";
  const isLogin = currentPage === "login";
  const isFullBleed = isLanding || isLogin;

  return (
    <div 
      className={`app-shell${isLogin ? " app-shell--fullbleed" : ""}${(currentPage === "home" || currentPage === "create" || currentPage === "dashboard" || currentPage === "chatbox" || currentPage === "eventPrep" || currentPage === "profile") ? " bg-slate-950 text-slate-100" : ""}`}
    >
      {currentPage === "home" && (
        <>
          {/* Premium background grid overlay (from Login) - Animated for Create Page */}
          <div className={`absolute inset-0 bg-[linear-gradient(to_right,#0f172a_1px,transparent_1px),linear-gradient(to_bottom,#0f172a_1px,transparent_1px)] bg-[size:4rem_4rem] [mask-image:radial-gradient(ellipse_60%_50%_at_50%_0%,#000_70%,transparent_100%)] opacity-40 pointer-events-none ${currentPage === "create" ? "animate-grid-movement" : ""}`} />
          
          {/* Glowing backdrop aurora spheres (from Login) - Animated for Create Page */}
          <div className={`absolute -top-40 -left-40 h-[600px] w-[600px] rounded-full bg-violet-600/5 blur-[120px] pointer-events-none ${currentPage === "create" ? "animate-aurora-1" : ""}`} />
          <div className={`absolute -bottom-40 -right-40 h-[600px] w-[600px] rounded-full bg-rose-600/5 blur-[120px] pointer-events-none ${currentPage === "create" ? "animate-aurora-2" : ""}`} />
        </>
      )}

      {(currentPage === "create" || currentPage === "dashboard" || currentPage === "chatbox" || currentPage === "eventPrep" || currentPage === "profile") && (
        <div className="dashboard-bubble-bg overflow-hidden absolute inset-0 pointer-events-none z-0">
          {/* Multi-colored Random Popping Bubbles */}
          {[...Array(35)].map((_, i) => {
             const size = Math.random() * 50 + 20; // 20px to 70px
             const colors = [
               'rgba(59, 130, 246, 0.2)',  // Blue
               'rgba(168, 85, 247, 0.2)',  // Purple
               'rgba(236, 72, 153, 0.2)',  // Pink
               'rgba(16, 185, 129, 0.2)',  // Emerald
               'rgba(147, 51, 234, 0.2)',  // Violet
               'rgba(6, 182, 212, 0.2)'    // Cyan
             ];
             const randomColor = colors[Math.floor(Math.random() * colors.length)];
             
             return (
               <div 
                 key={i} 
                 className="floating-bubble" 
                 style={{
                   left: `${Math.random() * 100}%`,
                   top: `${Math.random() * 100}%`,
                   width: `${size}px`,
                   height: `${size}px`,
                   background: `radial-gradient(circle at 30% 30%, ${randomColor}, transparent)`,
                   animationDuration: `${Math.random() * 6 + 4}s`, // Pop up speed (4s to 10s)
                   animationDelay: `${Math.random() * 10}s` // Stagger them heavily
                 }}
               ></div>
             );
          })}
        </div>
      )}

      {!isFullBleed && currentPage !== "home" && currentPage !== "create" && currentPage !== "dashboard" && currentPage !== "profile" && (
        <>
          <div className="global-orb orb-1"></div>
          <div className="global-orb orb-2"></div>
          <div className="global-orb orb-3"></div>
        </>
      )}

      {!isFullBleed && (
        <nav className="top-navbar futuristic-nav">
          <div className="nav-left">
            <h2 className="navbar-brand">
              <button
                type="button"
                className="navbar-brand-btn"
                onClick={() => navigate("/home")}
              >
                <div className="navbar-logo-icon"></div>
                MeetSphere
              </button>
            </h2>
          </div>
          <div className="nav-center">
            <button type="button" className={`nav-link ${currentPage === 'home' ? 'active' : ''}`} onClick={() => navigate("/home")}>
              <span className="icon">🏠</span> Home
            </button>
            <button type="button" className="nav-link" onClick={() => navigate("/create")}>
              <span className="icon">⊕</span> Create
            </button>
            <button type="button" className={`nav-link ${currentPage === 'dashboard' ? 'active' : ''}`} onClick={() => navigate("/dashboard")}>
              <span className="icon">⊞</span> Dashboard
            </button>
            <button type="button" className={`nav-link ${currentPage === 'eventPrep' ? 'active' : ''}`} onClick={() => navigate("/event-prep")}>
              <span className="icon">🗓️</span> Event Prep
            </button>
            <button type="button" className={`nav-link ${currentPage === 'chatbox' ? 'active' : ''}`} onClick={() => navigate("/chatbox")}>
              <span className="icon">💬</span> Chatbox
            </button>
          </div>
          <div className="nav-right">
            <button type="button" className="icon-btn" onClick={() => setDarkMode(!darkMode)}>
              {darkMode ? "☀️" : "🌙"}
            </button>
            <div className="relative">
              <div className="user-profile-nav" onClick={() => setProfileDropdownOpen(!profileDropdownOpen)}>
                <div className="avatar-circle">
                  {currentUser?.name ? currentUser.name.split(' ').map(n => n[0]).join('').substring(0, 2).toUpperCase() : 'U'}
                </div>
                <span className="user-name">{currentUser?.name || "User"}</span>
                <span className="dropdown-arrow" style={{ transform: profileDropdownOpen ? 'rotate(180deg)' : 'none', transition: 'transform 0.2s' }}>▼</span>
              </div>
              {profileDropdownOpen && (
                <div className="absolute right-0 mt-2 w-48 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xl overflow-hidden z-[100] transition-all">
                  {currentUser && (
                    <div className="px-4 py-3 border-b border-slate-100 dark:border-slate-800">
                      <p className="text-sm font-semibold text-slate-800 dark:text-slate-200 truncate">{currentUser.name}</p>
                      <p className="text-xs text-slate-500 truncate">{currentUser.email || 'user@example.com'}</p>
                    </div>
                  )}
                  <div className="py-1">
                    <button 
                      type="button"
                      onClick={() => {
                        setProfileDropdownOpen(false);
                        navigate("/profile");
                      }}
                      className="w-full text-left px-4 py-2 text-sm text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                    >
                      Your Profile
                    </button>
                    <button 
                      type="button"
                      onClick={() => {
                        setProfileDropdownOpen(false);
                        clearSession();
                        setCurrentUser(null);
                        navigate("/login");
                      }}
                      className="w-full text-left px-4 py-2 text-sm text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-900/20"
                    >
                      Sign out
                    </button>
                  </div>
                </div>
              )}
            </div>
            {!currentUser && (
               <button type="button" className="nav-link" onClick={() => navigate("/login")}>
                 Login
               </button>
            )}
          </div>
        </nav>
      )}

      {isLogin ? (
        renderLogin()
      ) : (
        <main
          className={
            isLanding ? "page-content page-content--landing" : "page-content"
          }
        >
          {teams.notice && <div className="team-notice" role="status">
            {teams.notice}<button type="button" onClick={teams.dismiss}>Dismiss</button>
          </div>}
          {renderPage()}
        </main>
      )}
    </div>
  );
}

export default App;
