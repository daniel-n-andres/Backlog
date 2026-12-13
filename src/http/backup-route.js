import os from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { readFile, unlink } from 'node:fs/promises';
import { safeEqual } from '../crypto.js';
import { HttpError } from './respond.js';

/**
 * Download of the whole database, for the off-site backup job. It has no
 * session; the caller proves itself with the backup token.
 *
 * @param {import('./router.js').Router} router
 * @param {(path: string) => void} writeSnapshot  writes a database copy to a path
 * @param {string} backupToken  empty disables the route
 */
export function registerBackupRoute(router, writeSnapshot, backupToken) {
  router.add('GET', '/api/backup', async ({ req, res }) => {
    if (!backupToken || !safeEqual(bearerToken(req), backupToken)) {
      throw new HttpError(401, 'Invalid backup token');
    }
    const file = path.join(os.tmpdir(), `backlog-${randomUUID()}.db`);
    try {
      writeSnapshot(file);
      const data = await readFile(file);
      res.writeHead(200, {
        'Content-Type': 'application/vnd.sqlite3',
        'Content-Length': data.length,
        'Content-Disposition': 'attachment; filename="backlog.db"',
      });
      res.end(data);
    } finally {
      await unlink(file).catch(() => {});
    }
  }, { public: true });
}

function bearerToken(req) {
  const header = req.headers.authorization || '';
  return header.startsWith('Bearer ') ? header.slice('Bearer '.length) : '';
}
