const BACKEND_UNAVAILABLE =
  process.env.NODE_ENV === 'development'
    ? 'Cannot reach the backend API. Run npm run dev from the repository root and check /api/health before retrying.'
    : 'Cannot reach the MeetSphere API. Please try again shortly.';

export function getErrorMessage(err, fallbackMessage) {
  if (err.response?.data?.message) return err.response.data.message;

  if (!err.response) {
    const msg = err.message || '';
    if (msg === 'Network Error' || err.code === 'ERR_NETWORK') {
      return BACKEND_UNAVAILABLE;
    }
  }

  if (err.message) return err.message;
  return fallbackMessage;
}
