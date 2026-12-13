/**
 * Compares an item with the values a user submitted.
 * @param {object} item   the item as stored
 * @param {object} patch  validated new values, by field name
 * @returns {{ field: string, from: unknown, to: unknown }[]}  only what differs
 */
export function diffItem(item, patch) {
  return Object.entries(patch)
    .filter(([field, value]) => item[field] !== value)
    .map(([field, value]) => ({ field, from: item[field], to: value }));
}
