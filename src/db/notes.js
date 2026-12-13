/** Notes with their checklist items and assignees. */
export class NoteRepository {
  constructor(db) {
    this.db = db;
  }

  // ---- notes -------------------------------------------------------------
  /** Notes assigned to the user, the most recently edited first. */
  listFor(userId) {
    return this.db
      .prepare(
        `SELECT n.id FROM notes n JOIN note_assignees a ON a.note_id = n.id
         WHERE a.user_id = ?
         ORDER BY COALESCE(n.updated_at, n.created_at) DESC, n.id DESC`
      )
      .all(userId)
      .map((row) => this.get(row.id));
  }

  get(id) {
    const note = this.db.prepare('SELECT * FROM notes WHERE id = ?').get(id);
    if (!note) return null;
    const items = this.db
      .prepare('SELECT * FROM items WHERE note_id = ? ORDER BY position, id')
      .all(id);
    const assignees = this.db
      .prepare('SELECT user_id FROM note_assignees WHERE note_id = ? ORDER BY user_id')
      .all(id);
    return { ...note, assignee_ids: assignees.map((a) => a.user_id), items: items.map(toItem) };
  }

  /** A new note is assigned to its creator. */
  create(title, userId) {
    const result = this.db
      .prepare("INSERT INTO notes (title, created_by, updated_at) VALUES (?, ?, datetime('now'))")
      .run(title, userId);
    const id = Number(result.lastInsertRowid);
    this.#setAssignees(id, [userId]);
    return this.get(id);
  }

  update(id, { title, assignee_ids }) {
    if (title !== undefined) this.db.prepare('UPDATE notes SET title = ? WHERE id = ?').run(title, id);
    if (assignee_ids !== undefined) this.#setAssignees(id, assignee_ids);
    this.#touch(id);
    return this.get(id);
  }

  delete(id) {
    this.db.prepare('DELETE FROM notes WHERE id = ?').run(id);
  }

  #touch(noteId) {
    this.db.prepare("UPDATE notes SET updated_at = datetime('now') WHERE id = ?").run(noteId);
  }

  #setAssignees(noteId, userIds) {
    this.transaction(() => {
      this.db.prepare('DELETE FROM note_assignees WHERE note_id = ?').run(noteId);
      for (const userId of userIds) this.addAssignee(noteId, userId);
    });
  }

  /** Assigns the note to one more person; no effect if they already are. */
  addAssignee(noteId, userId) {
    this.db
      .prepare('INSERT OR IGNORE INTO note_assignees (note_id, user_id) VALUES (?, ?)')
      .run(noteId, userId);
  }

  /** Unassigns every item of the note that belongs to someone not on the note. */
  clearItemAssigneesOutsideNote(noteId) {
    this.db
      .prepare(
        `UPDATE items SET assignee_id = NULL WHERE note_id = ?1 AND assignee_id NOT IN
           (SELECT user_id FROM note_assignees WHERE note_id = ?1)`
      )
      .run(noteId);
  }

  // ---- items -------------------------------------------------------------
  getItem(id) {
    const row = this.db.prepare('SELECT * FROM items WHERE id = ?').get(id);
    return row ? toItem(row) : null;
  }

  /** Adds the item at the end of the note and starts its history. */
  createItem(noteId, text, userId) {
    let id;
    this.transaction(() => {
      const { next } = this.db
        .prepare('SELECT COALESCE(MAX(position), 0) + 1 AS next FROM items WHERE note_id = ?')
        .get(noteId);
      const result = this.db
        .prepare(
          `INSERT INTO items (note_id, text, position, updated_at, updated_by)
           VALUES (?, ?, ?, datetime('now'), ?)`
        )
        .run(noteId, text, next, userId);
      id = Number(result.lastInsertRowid);
      this.#recordChange(id, userId, { field: 'created', from: null, to: text });
      this.#touch(noteId);
    });
    return this.getItem(id);
  }

  /**
   * Applies field changes, and records each one with who made it and when.
   * @param {{ field: string, from: unknown, to: unknown }[]} changes  see item-changes.js
   */
  updateItem(id, changes, userId) {
    this.transaction(() => {
      for (const change of changes) {
        this.#applyChange(id, change);
        this.#recordChange(id, userId, change);
      }
      this.db
        .prepare("UPDATE items SET updated_at = datetime('now'), updated_by = ? WHERE id = ?")
        .run(userId, id);
      this.#touch(this.getItem(id).note_id);
    });
    return this.getItem(id);
  }

  /** The item's history, newest first. */
  listItemChanges(itemId) {
    return this.db
      .prepare(
        `SELECT id, user_id, changed_at, field, old_value, new_value
         FROM item_changes WHERE item_id = ? ORDER BY id DESC`
      )
      .all(itemId)
      .map(({ old_value, new_value, ...change }) => ({
        ...change,
        from: JSON.parse(old_value),
        to: JSON.parse(new_value),
      }));
  }

  deleteItem(id) {
    const item = this.getItem(id);
    this.db.prepare('DELETE FROM items WHERE id = ?').run(id);
    this.#touch(item.note_id);
  }

  #applyChange(id, { field, to }) {
    const apply = ITEM_WRITERS[field];
    apply(this.db, id, to);
  }

  #recordChange(itemId, userId, { field, from, to }) {
    this.db
      .prepare(
        'INSERT INTO item_changes (item_id, user_id, field, old_value, new_value) VALUES (?, ?, ?, ?, ?)'
      )
      .run(itemId, userId, field, JSON.stringify(from), JSON.stringify(to));
  }

  /** Runs `work` so that it takes effect completely or not at all. Calls may nest. */
  transaction(work) {
    if (this.db.isTransaction) return work();
    this.db.exec('BEGIN');
    try {
      const result = work();
      this.db.exec('COMMIT');
      return result;
    } catch (error) {
      this.db.exec('ROLLBACK');
      throw error;
    }
  }
}

// How each item field is written. Adding a field means adding an entry here.
const ITEM_WRITERS = {
  text: (db, id, text) => db.prepare('UPDATE items SET text = ? WHERE id = ?').run(text, id),
  details: (db, id, details) =>
    db.prepare('UPDATE items SET details = ? WHERE id = ?').run(details, id),
  // Completing an item stamps the time; reopening clears it.
  done: (db, id, done) =>
    db
      .prepare(
        `UPDATE items SET done = ?1,
           completed_at = CASE WHEN ?1 = 1 THEN datetime('now') ELSE NULL END
         WHERE id = ?2`
      )
      .run(Number(done), id),
  assignee_id: (db, id, userId) =>
    db.prepare('UPDATE items SET assignee_id = ? WHERE id = ?').run(userId, id),
};

function toItem(row) {
  return { ...row, done: Boolean(row.done) };
}
