import { NotFoundError, ValidationError } from './errors.js';
import { diffItem } from './item-changes.js';
import {
  MAX_DETAILS_LENGTH,
  MAX_TITLE_LENGTH,
  boolean,
  requiredText,
  text,
} from './validation.js';

/**
 * What a signed-in user can do with notes and items.
 *
 * The rules about who sees what live here:
 * - A note exists for a user only if it is assigned to them. Anything else is
 *   reported as not found, the same as a note that does not exist.
 * - Whoever is given an item joins its note, so they can see the item.
 * - Whoever leaves a note loses the items they had on it.
 */
export class Board {
  /**
   * @param {import('./db/notes.js').NoteRepository} notes
   * @param {import('./db/users.js').UserRepository} users
   */
  constructor(notes, users) {
    this.notes = notes;
    this.users = users;
  }

  people() {
    return this.users.list();
  }

  notesFor(user) {
    return this.notes.listFor(user.id);
  }

  createNote(user, input) {
    return this.notes.create(title(input.title ?? ''), user.id);
  }

  updateNote(user, noteId, input) {
    this.#visibleNote(noteId, user);
    const patch = {};
    if ('title' in input) patch.title = title(input.title);
    if ('assignee_ids' in input) patch.assignee_ids = this.#noteAssignees(input.assignee_ids);
    return this.notes.transaction(() => {
      const note = this.notes.update(noteId, patch);
      if (patch.assignee_ids) this.notes.clearItemAssigneesOutsideNote(noteId);
      return note;
    });
  }

  deleteNote(user, noteId) {
    this.#visibleNote(noteId, user);
    this.notes.delete(noteId);
  }

  addItem(user, noteId, input) {
    this.#visibleNote(noteId, user);
    return this.notes.createItem(noteId, requiredText(input.text, 'Text'), user.id);
  }

  /** Changes only what differs from the stored item; each change is logged. */
  updateItem(user, itemId, input) {
    const item = this.#visibleItem(itemId, user);
    const changes = diffItem(item, this.#itemPatch(input));
    if (changes.length === 0) return item;
    const newAssignee = changes.find((change) => change.field === 'assignee_id')?.to;
    return this.notes.transaction(() => {
      if (newAssignee) this.notes.addAssignee(item.note_id, newAssignee);
      return this.notes.updateItem(itemId, changes, user.id);
    });
  }

  /** Who changed what on the item, and when. Newest first. */
  itemHistory(user, itemId) {
    this.#visibleItem(itemId, user);
    return this.notes.listItemChanges(itemId);
  }

  #itemPatch(input) {
    const patch = {};
    if ('text' in input) patch.text = requiredText(input.text, 'Text');
    if ('details' in input) patch.details = text(input.details, 'Details', MAX_DETAILS_LENGTH);
    if ('done' in input) patch.done = boolean(input.done, 'Done');
    if ('assignee_id' in input) patch.assignee_id = this.#itemAssignee(input.assignee_id);
    return patch;
  }

  deleteItem(user, itemId) {
    this.#visibleItem(itemId, user);
    this.notes.deleteItem(itemId);
  }

  #visibleNote(noteId, user) {
    const note = this.notes.get(noteId);
    if (!note || !note.assignee_ids.includes(user.id)) throw new NotFoundError('Not found');
    return note;
  }

  #visibleItem(itemId, user) {
    const item = this.notes.getItem(itemId);
    if (!item) throw new NotFoundError('Not found');
    this.#visibleNote(item.note_id, user);
    return item;
  }

  #noteAssignees(value) {
    if (!Array.isArray(value) || value.length === 0) {
      throw new ValidationError('A list needs at least one assignee');
    }
    const ids = [...new Set(value)];
    if (!ids.every((id) => this.#isUser(id))) throw new ValidationError('Unknown assignee');
    return ids;
  }

  #itemAssignee(value) {
    if (value === null) return null;
    if (!this.#isUser(value)) throw new ValidationError('Unknown assignee');
    return value;
  }

  #isUser(id) {
    return Number.isInteger(id) && this.users.exists(id);
  }
}

const title = (value) => text(value, 'Title', MAX_TITLE_LENGTH);
