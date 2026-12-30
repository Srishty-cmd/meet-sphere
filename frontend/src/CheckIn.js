import { useCallback, useEffect, useState } from "react";
import axios from "axios";
import QRCode from "qrcode";
import { io } from "socket.io-client";

// Attendee side: shows a signed QR ticket for an event they are registered for.
export function TicketButton({ apiBase, eventId, getToken, getErrorMessage }) {
  const [open, setOpen] = useState(false);
  const [ticket, setTicket] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!open) return undefined;
    const token = getToken();
    if (!token) return undefined;
    const request = new AbortController();
    setError("");
    axios.get(`${apiBase}/api/events/${eventId}/ticket`, {
      headers: { Authorization: `Bearer ${token}` }, signal: request.signal,
    })
      .then(async ({ data }) => {
        const image = await QRCode.toDataURL(data.token, { margin: 1, width: 220 });
        if (!request.signal.aborted) setTicket({ token: data.token, image });
      })
      .catch((err) => {
        if (!request.signal.aborted) setError(getErrorMessage(err, "Could not load your ticket."));
      });
    return () => request.abort();
  }, [apiBase, eventId, getErrorMessage, getToken, open]);

  return (
    <div className="ticket-box">
      <button type="button" className="btn-dashboard btn-dashboard-view" onClick={() => setOpen((value) => !value)}>
        {open ? "Hide ticket" : "Show ticket"}
      </button>
      {open && (error ? (
        <p role="alert" className="alert-error">{error}</p>
      ) : !ticket ? (
        <p role="status">Preparing your ticket…</p>
      ) : (
        <div className="ticket-body">
          <img src={ticket.image} alt="Check-in QR code" width="220" height="220" />
          <p className="ticket-hint">Show this code at the door. If the organizer cannot scan it, they can type this code:</p>
          <code className="ticket-code">{ticket.token}</code>
        </div>
      ))}
    </div>
  );
}

function Meter({ label, value }) {
  return (
    <div className="stat-meter">
      <span>{label}: {value == null ? "n/a" : `${value}%`}</span>
      <div className="stat-track" role="img" aria-label={`${label} ${value == null ? "not available" : `${value} percent`}`}>
        <div className="stat-fill" style={{ width: `${Math.min(100, value ?? 0)}%` }} />
      </div>
    </div>
  );
}

function EventStats({ stats }) {
  return (
    <div className="event-stats">
      {stats.capacity != null && <Meter label={`Seats filled (${stats.registered} of ${stats.capacity})`} value={stats.fillRate} />}
      <Meter label="Checked in" value={stats.checkInRate} />
      {stats.waitlistCount > 0 && <p>{stats.waitlistCount} on the waitlist</p>}
      {stats.arrivalsByHour.length > 0 && (
        <ul className="arrivals">
          {stats.arrivalsByHour.map((slot) => (
            <li key={slot.hour}>{new Date(slot.hour).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}: {slot.count} arrival{slot.count === 1 ? "" : "s"}</li>
          ))}
        </ul>
      )}
    </div>
  );
}

// Organizer side: check people in by pasting or scanning their ticket code and
// watch the arrival count update live.
export function CheckInPanel({ onCheckedIn, apiBase, eventId, getToken, getErrorMessage }) {
  const [open, setOpen] = useState(false);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);
  const [counts, setCounts] = useState(null);
  const [loadError, setLoadError] = useState("");
  const [version, setVersion] = useState(0);

  const loadCounts = useCallback(async (signal) => {
    const token = getToken();
    if (!token) return;
    try {
      const { data } = await axios.get(`${apiBase}/api/events/${eventId}/analytics`, {
        headers: { Authorization: `Bearer ${token}` }, signal,
      });
      setCounts({ checkedIn: data.checkedIn, total: data.registered, stats: data });
      setLoadError("");
    } catch (err) {
      if (!signal?.aborted) setLoadError(getErrorMessage(err, "Could not load check-in counts."));
    }
  }, [apiBase, eventId, getErrorMessage, getToken]);

  useEffect(() => {
    if (!open) return undefined;
    const request = new AbortController();
    loadCounts(request.signal);
    const token = getToken();
    const socket = io(apiBase, { auth: { token }, transports: ["websocket", "polling"] });
    const watch = () => socket.emit("watchEvent", eventId);
    socket.on("connect", watch);
    socket.on("checkInUpdate", (update) => {
      if (update?.eventId === eventId) loadCounts();
    });
    return () => {
      request.abort();
      socket.disconnect();
    };
  }, [apiBase, eventId, getToken, loadCounts, open, version]);

  const submit = async (e) => {
    e.preventDefault();
    const token = getToken();
    if (!token || !code.trim()) return;
    setBusy(true);
    setResult(null);
    try {
      const { data } = await axios.post(`${apiBase}/api/events/${eventId}/check-in`, { token: code.trim() }, {
        headers: { Authorization: `Bearer ${token}` },
      });
      setResult({
        type: data.status === "checked-in" ? "success" : "info",
        text: data.status === "checked-in" ? `${data.person.name} is checked in.` : `${data.person.name} was already checked in.`,
      });
      setCode("");
      loadCounts();
      onCheckedIn?.();
    } catch (err) {
      setResult({ type: "error", text: getErrorMessage(err, "Could not check in this ticket.") });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="checkin-panel">
      <button type="button" className="btn-dashboard btn-dashboard-view" onClick={() => setOpen((value) => !value)}>
        {open ? "Close check-in" : "Check-in"}
      </button>
      {open && (
        <div className="checkin-body">
          {loadError ? (
            <p role="alert" className="alert-error">
              {loadError}{" "}
              <button type="button" className="link-button" onClick={() => setVersion((value) => value + 1)}>Retry</button>
            </p>
          ) : counts ? (
            <p className="checkin-count" role="status">{counts.checkedIn} of {counts.total} registered attendees checked in</p>
          ) : (
            <p role="status">Loading check-in counts…</p>
          )}
          {counts?.stats && <EventStats stats={counts.stats} />}
          <form onSubmit={submit}>
            <label htmlFor={`checkin-${eventId}`}>Ticket code</label>
            <input
              id={`checkin-${eventId}`}
              value={code}
              onChange={(e) => setCode(e.target.value)}
              placeholder="Paste or scan the ticket code"
              autoComplete="off"
            />
            <button type="submit" disabled={busy || !code.trim()}>{busy ? "Checking…" : "Check in"}</button>
          </form>
          {result && (
            <p role={result.type === "error" ? "alert" : "status"} className={`alert-${result.type === "info" ? "success" : result.type}`}>{result.text}</p>
          )}
        </div>
      )}
    </div>
  );
}
