import { api } from './api.js';

const ONLY_MINE_KEY = 'onlyMine';

/** Everything the page shows. Change it only through the functions below. */
export const model = {
  me: null,
  users: [],
  notes: [],
  onlyMine: localStorage.getItem(ONLY_MINE_KEY) === '1', // show only items assigned to me
};

const listeners = new Set();

/** Registers a function to run whenever the model changed in a way that needs a redraw. */
export function subscribe(listener) {
  listeners.add(listener);
}

function changed() {
  for (const listener of listeners) listener();
}

// ---- reading ---------------------------------------------------------------
export const isMine = (item) => item.assignee_id === model.me.id;

export function visibleNotes() {
  return model.onlyMine ? model.notes.filter((note) => note.items.some(isMine)) : model.notes;
}

export function visibleItems(note) {
  return model.onlyMine ? note.items.filter(isMine) : note.items;
}

// ---- loading ---------------------------------------------------------------
export async function load() {
  const { user, users } = await api('GET', '/me');
  model.me = user;
  model.users = users;
  await reloadNotes();
}

export const fetchNotes = () => api('GET', '/notes');

export function showNotes(notes) {
  model.notes = notes;
  changed();
}

export async function reloadNotes() {
  showNotes(await fetchNotes());
}

// ---- notes -----------------------------------------------------------------
export async function createNote(title) {
  const note = await api('POST', '/notes', { title });
  model.notes.unshift(note);
  changed();
  return note;
}

/** Reloads afterwards: an edited note moves to the top. */
export async function renameNote(note, title) {
  await api('PATCH', `/notes/${note.id}`, { title });
  await reloadNotes();
}

/** Only assignees see a note, so it leaves the model when the user is no longer one. */
export async function setNoteAssignees(note, userIds) {
  Object.assign(note, await api('PATCH', `/notes/${note.id}`, { assignee_ids: userIds }));
  if (!note.assignee_ids.includes(model.me.id)) removeNote(note);
  changed();
}

export async function deleteNote(note) {
  await api('DELETE', `/notes/${note.id}`);
  removeNote(note);
  changed();
}

function removeNote(note) {
  model.notes = model.notes.filter((other) => other.id !== note.id);
}

// ---- items -----------------------------------------------------------------
/** No redraw: the caller inserts the new row, so a half-typed next item survives. */
export async function addItem(note, text) {
  const item = await api('POST', `/notes/${note.id}/items`, { text });
  note.items.push(item);
  return item;
}

/** Reloads afterwards: the note moves to the top, and an assignee may have joined it. */
export async function updateItem(item, patch) {
  await api('PATCH', `/items/${item.id}`, patch);
  await reloadNotes();
}

/** Who changed what on the item, newest first. */
export const fetchItemChanges = (item) => api('GET', `/items/${item.id}/changes`);

export async function deleteItem(item) {
  await api('DELETE', `/items/${item.id}`);
  await reloadNotes();
}

// ---- view settings -----------------------------------------------------------
export function setOnlyMine(onlyMine) {
  model.onlyMine = onlyMine;
  localStorage.setItem(ONLY_MINE_KEY, onlyMine ? '1' : '0');
  changed();
}
