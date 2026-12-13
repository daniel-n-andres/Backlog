/** People who may use the app. */
export class UserRepository {
  constructor(db) {
    this.db = db;
  }

  /** Inserts the user, or fills in name and picture once they are known. */
  upsert({ email, name = null, picture = null }) {
    this.db
      .prepare(
        `INSERT INTO users (email, name, picture) VALUES (?, ?, ?)
         ON CONFLICT(email) DO UPDATE SET
           name = COALESCE(excluded.name, users.name),
           picture = COALESCE(excluded.picture, users.picture)`
      )
      .run(email, name, picture);
    return this.db.prepare('SELECT * FROM users WHERE email = ?').get(email);
  }

  list() {
    return this.db.prepare('SELECT id, email, name, picture FROM users ORDER BY email').all();
  }

  exists(id) {
    return !!this.db.prepare('SELECT 1 FROM users WHERE id = ?').get(id);
  }
}
