/**
 * Decides whether a Google account may sign in.
 *
 * Current policy: the address must be on the ALLOWED_EMAILS list. An empty
 * list admits nobody, so a fresh deployment is closed until it is configured.
 *
 * This is the one place to change if you want a different rule, e.g. admit a
 * whole domain ("@example.com") or admit anyone with a Google account.
 *
 * @param {string} email      verified address from Google, already lower-cased
 * @param {string[]} allowed  lower-cased entries from ALLOWED_EMAILS
 * @returns {boolean}
 */
export function isAllowed(email, allowed) {
  return allowed.includes(email);
}

export function parseEmailList(value = '') {
  return value
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
}
