import { authHeaders, clearSession, getStoredToken, getStoredUser, saveSession } from './session';

afterEach(() => localStorage.clear());

test('stores, reads and clears a session and ignores placeholder tokens', () => {
  expect(getStoredToken()).toBeNull();
  expect(authHeaders()).toEqual({});
  saveSession({ token: 'abc', user: { id: 'u1' } });
  expect(getStoredToken()).toBe('abc');
  expect(getStoredUser()).toEqual({ id: 'u1' });
  expect(authHeaders()).toEqual({ Authorization: 'Bearer abc' });
  clearSession();
  expect(getStoredToken()).toBeNull();
  localStorage.setItem('token', 'undefined');
  localStorage.setItem('user', '{bad');
  expect(getStoredToken()).toBeNull();
  expect(getStoredUser()).toBeNull();
});
