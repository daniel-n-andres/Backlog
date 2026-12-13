import { el } from './dom.js';
import { deleteItem, updateItem } from './model.js';
import { handle, selectUser, selectedUserId, userOptions } from './people.js';
import { formatShort } from './time.js';

/**
 * One checklist line: tick box, text (opens the item), last edit, assignee
 * and delete.
 * @param {object} item
 * @param {(item: object) => void} onOpen
 */
export function renderItem(item, onOpen) {
  return el(
    'div',
    { className: `item${item.done ? ' done' : ''}` },
    el('input', {
      type: 'checkbox',
      checked: item.done,
      'aria-label': 'Completed',
      onchange: (event) => updateItem(item, { done: event.target.checked }),
    }),
    el(
      'button',
      { type: 'button', className: 'item-text', title: 'Open item', onclick: () => onOpen(item) },
      item.text,
      item.details ? el('span', { className: 'has-details', title: 'Has details', textContent: ' ≡' }) : null,
      el('time', {
        className: 'item-edited',
        title: 'Last edited',
        textContent: formatShort(item.updated_at || item.created_at),
      })
    ),
    renderAssigneePicker(item),
    el('button', {
      type: 'button',
      className: 'icon remove',
      title: 'Delete item',
      textContent: '×',
      onclick: () => deleteItem(item),
    })
  );
}

// The person responsible for the item, shown as @handle.
function renderAssigneePicker(item) {
  const picker = el(
    'select',
    {
      className: `item-assignee${item.assignee_id ? ' set' : ''}`,
      title: 'Who does this item',
      'aria-label': 'Item assignee',
      onchange: () => updateItem(item, { assignee_id: selectedUserId(picker) }),
    },
    ...userOptions('@', handle)
  );
  selectUser(picker, item.assignee_id);
  return picker;
}
