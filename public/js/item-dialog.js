import { el } from './dom.js';
import { renderChange } from './item-history.js';
import { deleteItem, fetchItemChanges, updateItem } from './model.js';
import { displayName, handle, selectUser, selectedUserId, userOptions } from './people.js';
import { formatDateTime } from './time.js';

const dialog = document.getElementById('item-dialog');
const form = document.getElementById('item-form');
const stamps = document.getElementById('item-stamps');
const history = document.getElementById('item-history');

let openItem = null; // the item being edited while the dialog is open

export const isItemDialogOpen = () => dialog.open;

/** Shows the dialog for one item: its fields, its dates and its history. */
export function openItemDialog(item) {
  openItem = item;
  const { title, details, assignee } = form.elements;
  title.value = item.text;
  details.value = item.details || '';
  assignee.replaceChildren(
    ...userOptions('Nobody', (user) => `${handle(user)} (${displayName(user)})`)
  );
  selectUser(assignee, item.assignee_id);
  stamps.replaceChildren(...renderStamps(item));
  history.replaceChildren();
  dialog.showModal();
  fitToText(title);
  fitToText(details);
  title.focus();
  showHistory(item);
}

// Created and modified always; completed only while the item is done.
function renderStamps(item) {
  const rows = [
    ['Created', item.created_at],
    ['Modified', item.updated_at || item.created_at],
    ['Completed', item.completed_at],
  ];
  return rows
    .filter(([, stamp]) => stamp)
    .flatMap(([label, stamp]) => [
      el('dt', { textContent: label }),
      el('dd', { textContent: formatDateTime(stamp) }),
    ]);
}

async function showHistory(item) {
  const changes = await fetchItemChanges(item);
  if (openItem !== item) return; // another item was opened meanwhile
  history.replaceChildren(...changes.map(renderChange));
}

// Grows or shrinks a text area so that all of its text shows, without a scrollbar.
function fitToText(textarea) {
  textarea.style.height = 'auto';
  textarea.style.height = `${textarea.scrollHeight + 2}px`; // + top and bottom border
}

// The title wraps when long but stays one line of text: Enter saves.
function saveOnEnter(event) {
  if (event.key !== 'Enter') return;
  event.preventDefault();
  form.requestSubmit();
}

async function save(event) {
  event.preventDefault();
  const { title, details, assignee } = form.elements;
  const text = title.value.replace(/\s+/g, ' ').trim();
  if (!text) return title.focus();
  await updateItem(openItem, {
    text,
    details: details.value.trim(),
    assignee_id: selectedUserId(assignee),
  });
  dialog.close();
}

async function remove() {
  if (!confirm('Delete this item?')) return;
  await deleteItem(openItem);
  dialog.close();
}

form.addEventListener('submit', save);
form.addEventListener('input', (event) => {
  if (event.target instanceof HTMLTextAreaElement) fitToText(event.target);
});
form.elements.title.addEventListener('keydown', saveOnEnter);
document.getElementById('item-delete').addEventListener('click', remove);
document.getElementById('item-cancel').addEventListener('click', () => dialog.close());
// A click on the backdrop, outside the form, closes without saving.
dialog.addEventListener('click', (event) => {
  if (event.target === dialog) dialog.close();
});
