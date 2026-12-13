import { isItemDialogOpen, openItemDialog } from './item-dialog.js';
import {
  createNote,
  fetchNotes,
  load,
  model,
  setOnlyMine,
  showNotes,
  subscribe,
  visibleNotes,
} from './model.js';
import { focusNewItemField, renderNote } from './note-card.js';
import { displayName } from './people.js';

const board = document.getElementById('board');
const emptyHint = document.getElementById('empty');
const onlyMineButton = document.getElementById('only-mine');
const composer = document.getElementById('composer');

const EMPTY_HINT = {
  all: 'No lists assigned to you. Type a title above and press Enter.',
  onlyMine: 'No items are assigned to you.',
};

function renderBoard() {
  const notes = visibleNotes();
  board.replaceChildren(...notes.map((note) => renderNote(note, openItemDialog)));
  emptyHint.textContent = model.onlyMine ? EMPTY_HINT.onlyMine : EMPTY_HINT.all;
  emptyHint.hidden = notes.length > 0;
  onlyMineButton.setAttribute('aria-pressed', String(model.onlyMine));
}

composer.addEventListener('submit', async (event) => {
  event.preventDefault();
  const input = composer.elements.title;
  const title = input.value.trim();
  if (!title) return;
  input.value = '';
  if (model.onlyMine) setOnlyMine(false); // a new, empty list would be hidden by the filter
  const note = await createNote(title);
  focusNewItemField(board, note.id);
});

onlyMineButton.addEventListener('click', () => setOnlyMine(!model.onlyMine));

// Pick up other people's changes when returning to the tab, unless mid-edit.
// The check runs again after the fetch: a click that focuses the window also
// focuses a field, and redrawing then would pull that field away.
const isEditing = () =>
  isItemDialogOpen() || ['INPUT', 'SELECT', 'TEXTAREA'].includes(document.activeElement?.tagName);

window.addEventListener('focus', async () => {
  if (isEditing()) return;
  const notes = await fetchNotes();
  if (!isEditing()) showNotes(notes);
});

window.addEventListener('unhandledrejection', (event) => {
  alert(event.reason?.message || 'Something went wrong');
});

subscribe(renderBoard);
await load();
document.getElementById('me').textContent = displayName(model.me);
