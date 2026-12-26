import type { AuthClient } from '@/application/auth';

/** An in-memory auth client for a visitor with no session. */
export function signedOutAuthClient(): AuthClient {
  const unavailable = () => Promise.reject(new Error('no session'));
  return {
    whoami: () => Promise.resolve(null),
    getMe: unavailable,
    updateMe: unavailable,
    deleteMe: unavailable,
    logout: () => Promise.resolve(),
    logoutAll: () => Promise.resolve(),
    startEmailOtp: unavailable,
    verifyEmailOtp: unavailable,
    signInUrl: (provider, returnTo) => `https://auth.test/${provider}?return=${encodeURIComponent(returnTo)}`,
  };
}
