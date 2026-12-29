const DEFAULT_API_BASE = process.env.NODE_ENV === 'production'
  ? ''
  : 'http://127.0.0.1:5000';

export const API_BASE = process.env.REACT_APP_PORTAL_ROLE ? window.location.origin : (process.env.REACT_APP_API_BASE || DEFAULT_API_BASE).replace(/\/+$/, '');

