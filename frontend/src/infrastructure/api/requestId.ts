import type { Middleware } from 'openapi-fetch';
import { uuidv7 } from 'uuidv7';

// Reads go out without the header: any custom header makes a cross-origin GET pay a CORS preflight, and the APIs mint an id when it is absent.
export const requestIdMiddleware: Middleware = {
  onRequest({ request }) {
    if (request.method !== 'GET' && !request.headers.has('X-Request-Id')) {
      request.headers.set('X-Request-Id', uuidv7());
    }
    return request;
  },
};
