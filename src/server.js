import http from 'node:http';
import { Auth } from './auth.js';
import { Board } from './board.js';
import { AuthError, NotFoundError, ValidationError } from './errors.js';
import { NoteRepository } from './db/notes.js';
import { snapshotTo } from './db/schema.js';
import { SessionRepository } from './db/sessions.js';
import { UserRepository } from './db/users.js';
import { registerApiRoutes } from './http/api-routes.js';
import { registerAuthRoutes } from './http/auth-routes.js';
import { registerBackupRoute } from './http/backup-route.js';
import { configuredProviders } from './providers/index.js';
import { HttpError, assertSameOrigin, redirect, sendJson } from './http/respond.js';
import { Router } from './http/router.js';
import { sendPublicFile } from './http/static.js';

// Which HTTP status a domain error becomes.
const STATUS_BY_ERROR = [
  [ValidationError, 400],
  [NotFoundError, 404],
];

/**
 * Wires the application together and returns its HTTP server.
 *
 * @param {import('node:sqlite').DatabaseSync} db
 * @param {object} config  see main.js
 * @param {typeof fetch} [fetchImpl]  replaceable for tests
 */
export function createApp(db, config, fetchImpl = fetch) {
  const users = new UserRepository(db);
  const auth = new Auth(users, new SessionRepository(db), config.allowedEmails);
  const board = new Board(new NoteRepository(db), users);

  // Allowed people can be assigned before their first sign-in.
  for (const email of config.allowedEmails) users.upsert({ email });

  const router = new Router();
  router.add('GET', '/healthz', ({ res }) => sendJson(res, 200, { ok: true }), { public: true });
  router.add('GET', '/', ({ res, user }) => sendPublicFile(res, user ? 'index.html' : 'login.html'), {
    public: true,
  });
  registerAuthRoutes(router, auth, configuredProviders(config.providers), config, fetchImpl);
  registerBackupRoute(router, (path) => snapshotTo(db, path), config.backupToken);
  registerApiRoutes(router, board);

  async function handle(req, res) {
    const url = new URL(req.url, 'http://internal');
    const match = router.match(req.method, url.pathname);
    if (!match) {
      if (req.method === 'GET' && (await sendPublicFile(res, url.pathname))) return;
      throw new HttpError(404, 'Not found');
    }
    const user = auth.currentUser(req);
    if (!match.route.public && !user) throw new HttpError(401, 'Not signed in');
    if (req.method !== 'GET') assertSameOrigin(req);
    await match.route.handler({
      req,
      res,
      url,
      user,
      params: match.params,
      // The public address of this server; only the sign-in routes need it.
      get baseUrl() {
        return config.baseUrl || `${req.headers['x-forwarded-proto'] || 'http'}://${req.headers.host}`;
      },
    });
  }

  return http.createServer(async (req, res) => {
    try {
      await handle(req, res);
    } catch (error) {
      sendError(res, error);
    }
  });
}

function sendError(res, error) {
  if (res.headersSent) return res.end();
  if (error instanceof AuthError) {
    return redirect(res, `/?error=${encodeURIComponent(error.message)}`);
  }
  const status = statusOf(error);
  if (!status) {
    console.error(error);
    return sendJson(res, 500, { error: 'Internal error' });
  }
  sendJson(res, status, { error: error.message });
}

function statusOf(error) {
  if (error instanceof HttpError) return error.status;
  const rule = STATUS_BY_ERROR.find(([ErrorClass]) => error instanceof ErrorClass);
  return rule?.[1];
}
