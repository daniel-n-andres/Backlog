/** Login sessions, keyed by the hash of the cookie token. */
export class SessionRepository {
  constructor(db) {
    this.db = db;
  }

  create(tokenHash, userId, expiresAt) {
    this.db
      .prepare('INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)')
      .run(tokenHash, userId, expiresAt);
  }

  /** The user behind an unexpired session, or null. */
  findUser(tokenHash, now) {
    const user = this.db
      .prepare(
        `SELECT u.id, u.email, u.name, u.picture FROM sessions s
         JOIN users u ON u.id = s.user_id
         WHERE s.token_hash = ? AND s.expires_at > ?`
      )
      .get(tokenHash, now);
    return user ?? null;
  }

  delete(tokenHash) {
    this.db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(tokenHash);
  }

  deleteExpired(now) {
    this.db.prepare('DELETE FROM sessions WHERE expires_at <= ?').run(now);
  }
}
