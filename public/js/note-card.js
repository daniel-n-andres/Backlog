import { el } from './dom.js';
import { renderItem } from './item-row.js';
import { addItem, deleteNote, model, renameNote, setNoteAssignees, visibleItems } from './model.js';
import { displayName, selectedUserId, userOptions } from './people.js';

// The server allows the same lengths (src/validation.js).
const MAX_TITLE_LENGTH = 200;
const MAX_ITEM_LENGTH = 2000;
const NOTE_ATTRIBUTE = 'data-note';

/**
 * One note as a card: title, open items in the order they were entered, the
 * "add item" field, completed items at the bottom, and the people it is
 * assigned to.
 * @param {object} note
 * @param {(item: object) => void} onOpenItem
 */
export function renderNote(note, onOpenItem) {
  const items = visibleItems(note);
  const open = items.filter((item) => !item.done);
  const done = items.filter((item) => item.done);

  return el(
    'article',
    { className: 'note', [NOTE_ATTRIBUTE]: note.id },
    renderTitle(note),
    ...open.map((item) => renderItem(item, onOpenItem)),
    // A new item is unassigned, so it would not show while filtering to "mine".
    model.onlyMine ? null : renderAddItem(note, onOpenItem),
    ...done.map((item) => renderItem(item, onOpenItem)),
    el('footer', {}, renderAssignees(note), renderDeleteButton(note))
  );
}

function renderTitle(note) {
  return el('input', {
    className: 'note-title',
    value: note.title,
    placeholder: 'Title',
    maxLength: MAX_TITLE_LENGTH,
    'aria-label': 'List title',
    onchange: (event) => renameNote(note, event.target.value),
  });
}

function renderAddItem(note, onOpenItem) {
  const submit = async (event) => {
    event.preventDefault();
    const form = event.target;
    const input = form.elements.text;
    const text = input.value.trim();
    if (!text) return;
    // Clear first and insert the row in place, so text typed while the
    // request is in flight stays in the field.
    input.value = '';
    form.before(renderItem(await addItem(note, text), onOpenItem));
  };
  return el(
    'form',
    { className: 'add-item', onsubmit: submit },
    el('span', { className: 'plus', textContent: '+' }),
    el('input', {
      name: 'text',
      placeholder: 'List item',
      autocomplete: 'off',
      maxLength: MAX_ITEM_LENGTH,
      'aria-label': 'New item',
    })
  );
}

function renderDeleteButton(note) {
  const confirmAndDelete = () => {
    const question = `Delete "${note.title || 'Untitled'}" and its ${note.items.length} item(s)?`;
    if (confirm(question)) deleteNote(note);
  };
  return el('button', {
    type: 'button',
    className: 'icon',
    title: 'Delete list',
    textContent: '🗑',
    onclick: confirmAndDelete,
  });
}

// Chips for the people a note is assigned to, plus a picker to add one.
function renderAssignees(note) {
  const assigned = model.users.filter((user) => note.assignee_ids.includes(user.id));
  const others = model.users.filter((user) => !note.assignee_ids.includes(user.id));
  const isLastAssignee = assigned.length === 1; // a note always keeps one

  return el(
    'div',
    { className: 'assignees' },
    ...assigned.map((user) => renderAssigneeChip(note, user, !isLastAssignee)),
    others.length > 0 ? renderAssignPicker(note, others) : null
  );
}

function renderAssigneeChip(note, user, removable) {
  const name = displayName(user);
  const unassign = () => {
    const isSelf = user.id === model.me.id;
    if (isSelf && !confirm('Unassign yourself? You will no longer see this list.')) return;
    setNoteAssignees(note, note.assignee_ids.filter((id) => id !== user.id));
  };
  return el(
    'span',
    { className: 'chip', title: user.email },
    name,
    removable
      ? el('button', {
          type: 'button',
          title: `Unassign ${name}`,
          'aria-label': `Unassign ${name}`,
          textContent: '×',
          onclick: unassign,
        })
      : null
  );
}

function renderAssignPicker(note, candidates) {
  return el(
    'select',
    {
      className: 'assign',
      'aria-label': 'Assign someone',
      onchange: (event) =>
        setNoteAssignees(note, [...note.assignee_ids, selectedUserId(event.target)]),
    },
    ...userOptions('+ Assign', displayName, candidates)
  );
}

/** Puts the cursor in the "add item" field of a note's card. */
export function focusNewItemField(board, noteId) {
  board.querySelector(`[${NOTE_ATTRIBUTE}="${noteId}"] .add-item input`)?.focus();
}
