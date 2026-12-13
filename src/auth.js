import { randomBytes } from 'node:crypto';
import { isAllowed } from './access.js';
import { sha256 } from './crypto.js';
import { AuthError } from './errors.js';
import { isSecureUrl, parseCookies, serializeCookie } from './http/cookies.js';

const SESSION_COOKIE = 'sid';
const SESSION_SECONDS = 365 * 24 * 3600;

const sessionToken = (req) => parseCookies(req.headers.cookie)[SESSION_COOKIE];

/** Who is signed in: sessions, and the allowlist that guards them. */
export class Auth {
  /**
   * @param {import('./db/users.js').UserRepository} users
   * @param {import('./db/sessions.js').SessionRepository} sessions
   * @param {string[]} allowedEmails
   */
  constructor(users, sessions, allowedEmails) {
    this.users = users;
    this.sessions = sessions;
    this.allowedEmails = allowedEmails;
  }

  currentUser(req) {
    const token = sessionToken(req);
    if (!token) return null;
    const user = this.sessions.findUser(sha256(token), Date.now());
    if (!user) return null;
    // Someone taken off the allowlist loses access at once, not when the cookie expires.
    if (!isAllowed(user.email, this.allowedEmails)) {
      this.sessions.delete(sha256(token));
      return null;
    }
    return user;
  }

  /**
   * Starts a one-year session for a person whose email a provider has verified.
   * @returns {string} the Set-Cookie value
   */
  signIn({ email, name, picture }, baseUrl) {
    if (!isAllowed(email, this.allowedEmails)) {
      throw new AuthError(`${email} is not allowed to use this app.`);
    }
    const user = this.users.upsert({ email, name, picture });
    const token = randomBytes(32).toString('hex');
    this.sessions.deleteExpired(Date.now());
    this.sessions.create(sha256(token), user.id, Date.now() + SESSION_SECONDS * 1000);
    return serializeCookie(SESSION_COOKIE, token, {
      maxAge: SESSION_SECONDS,
      secure: isSecureUrl(baseUrl),
    });
  }

  /** @returns {string} the Set-Cookie value that clears the session cookie */
  signOut(req) {
    const token = sessionToken(req);
    if (token) this.sessions.delete(sha256(token));
    return serializeCookie(SESSION_COOKIE, '', { maxAge: 0, secure: false });
  }
}
