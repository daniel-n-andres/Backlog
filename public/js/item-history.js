import { el } from './dom.js';
import { displayName, handle, userById } from './people.js';
import { formatDateTime } from './time.js';

// How each kind of change reads in the history. A new tracked field needs an entry here.
const DESCRIBE = {
  created: () => 'created the item',
  text: ({ from, to }) => `changed the title from “${from}” to “${to}”`,
  details: ({ from, to }) => {
    if (!from) return 'added details';
    return to ? 'changed the details' : 'removed the details';
  },
  done: ({ to }) => (to ? 'marked it complete' : 'reopened it'),
  assignee_id: ({ to }) => {
    const assignee = userById(to);
    return assignee ? `assigned it to ${handle(assignee)}` : 'removed the assignee';
  },
};

function describe(change) {
  const describeField = DESCRIBE[change.field];
  return describeField ? describeField(change) : `changed ${change.field}`;
}

/** One history line: who did what, and when. */
export function renderChange(change) {
  const author = userById(change.user_id);
  return el(
    'li',
    {},
    el('span', { className: 'who', textContent: author ? displayName(author) : 'Someone' }),
    ` ${describe(change)}`,
    el('time', { textContent: formatDateTime(change.changed_at) })
  );
}
