import { el } from './dom.js';
import { model } from './model.js';

const localPart = (user) => user.email.split('@')[0];

export const displayName = (user) => user.name || localPart(user);

/** The short tag shown on items, e.g. "@jane.doe". */
export const handle = (user) => `@${localPart(user)}`;

export const userById = (id) => model.users.find((user) => user.id === id);

/**
 * `<option>`s for choosing a person, led by one that stands for "nobody".
 * @param {string} nobodyLabel
 * @param {(user: object) => string} labelOf
 * @param {object[]} [users]  defaults to everyone
 */
export function userOptions(nobodyLabel, labelOf, users = model.users) {
  return [
    el('option', { value: '', textContent: nobodyLabel }),
    ...users.map((user) =>
      el('option', { value: String(user.id), textContent: labelOf(user), title: user.email })
    ),
  ];
}

/** The user id a person-`<select>` holds, or null for "nobody". */
export const selectedUserId = (select) => Number(select.value) || null;

export function selectUser(select, userId) {
  select.value = userId ? String(userId) : '';
}
