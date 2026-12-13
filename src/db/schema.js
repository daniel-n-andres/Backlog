import { DatabaseSync } from 'node:sqlite';

const SCHEMA = `
PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS users (
  id         INTEGER PRIMARY KEY,
  email      TEXT NOT NULL UNIQUE,
  name       TEXT,
  picture    TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS notes (
  id         INTEGER PRIMARY KEY,
  title      TEXT NOT NULL DEFAULT '',
  created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT  -- last change to the note or any of its items
);

-- Who a note is assigned to. Only these users can see or change the note.
CREATE TABLE IF NOT EXISTS note_assignees (
  note_id INTEGER NOT NULL REFERENCES notes(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  PRIMARY KEY (note_id, user_id)
) WITHOUT ROWID;
CREATE INDEX IF NOT EXISTS note_assignees_user ON note_assignees(user_id);

CREATE TABLE IF NOT EXISTS items (
  id          INTEGER PRIMARY KEY,
  note_id     INTEGER NOT NULL REFERENCES notes(id) ON DELETE CASCADE,
  text        TEXT NOT NULL DEFAULT '',
  done        INTEGER NOT NULL DEFAULT 0,
  assignee_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  position    INTEGER NOT NULL DEFAULT 0,
  created_at  TEXT NOT NULL DEFAULT (datetime('now')),
  details     TEXT NOT NULL DEFAULT '',
  updated_at  TEXT,
  updated_by  INTEGER REFERENCES users(id) ON DELETE SET NULL,
  completed_at TEXT  -- set while the item is done
);
CREATE INDEX IF NOT EXISTS items_note ON items(note_id);

-- One row per changed field of an item. Values are JSON-encoded.
CREATE TABLE IF NOT EXISTS item_changes (
  id         INTEGER PRIMARY KEY,
  item_id    INTEGER NOT NULL REFERENCES items(id) ON DELETE CASCADE,
  user_id    INTEGER REFERENCES users(id) ON DELETE SET NULL,
  changed_at TEXT NOT NULL DEFAULT (datetime('now')),
  field      TEXT NOT NULL,
  old_value  TEXT,
  new_value  TEXT
);
CREATE INDEX IF NOT EXISTS item_changes_item ON item_changes(item_id);
`;

// Columns added after the first release, per table, in the order they appeared.
const COLUMNS_ADDED_LATER = {
  notes: [['updated_at', 'TEXT']],
  items: [
    ['assignee_id', 'INTEGER REFERENCES users(id) ON DELETE SET NULL'],
    ['details', "TEXT NOT NULL DEFAULT ''"],
    ['updated_at', 'TEXT'],
    ['updated_by', 'INTEGER REFERENCES users(id) ON DELETE SET NULL'],
    ['completed_at', 'TEXT'],
  ],
};

/** Opens the database file and brings it to the current schema. */
export function openDb(path) {
  const db = new DatabaseSync(path);
  db.exec(SCHEMA);
  migrate(db);
  return db;
}

function migrate(db) {
  for (const [table, columns] of Object.entries(COLUMNS_ADDED_LATER)) {
    const existing = db.prepare(`PRAGMA table_info(${table})`).all().map((column) => column.name);
    for (const [name, definition] of columns) {
      if (!existing.includes(name)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${name} ${definition}`);
    }
  }
}

/** Writes a consistent single-file copy of the database (no WAL sidecar) to `path`. */
export function snapshotTo(db, path) {
  db.prepare('VACUUM INTO ?').run(path);
}
