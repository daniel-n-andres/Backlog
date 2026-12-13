import { randomBytes } from 'node:crypto';
import { isAllowed } from './access.js';
import { safeEqual, sha256 } from './crypto.js';
import { AuthError } from './errors.js';

const SESSION_COOKIE = 'sid';
const STATE_COOKIE = 'oauth_state';
const SESSION_SECONDS = 365 * 24 * 3600;
const GOOGLE_AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
const GOOGLE_TOKEN_URL = 'https://oauth2.googleapis.com/token';
const GOOGLE_ISSUERS = ['https://accounts.google.com', 'accounts.google.com'];

const redirectUri = (baseUrl) => `${baseUrl}/auth/callback`;
const isSecure = (baseUrl) => baseUrl.startsWith('https');
const sessionToken = (req) => parseCookies(req.headers.cookie)[SESSION_COOKIE];

export function parseCookies(header = '') {
  const out = {};
  for (const part of header.split(';')) {
    const i = part.indexOf('=');
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}

function cookie(name, value, { maxAge, secure }) {
  return [
    `${name}=${encodeURIComponent(value)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${maxAge}`,
    secure ? 'Secure' : '',
  ]
    .filter(Boolean)
    .join('; ');
}

export class Auth {
  /**
   * @param {import('./db/users.js').UserRepository} users
   * @param {import('./db/sessions.js').SessionRepository} sessions
   * @param {{googleClientId?: string, googleClientSecret?: string, allowedEmails: string[]}} config
   * @param {typeof fetch} fetchImpl  replaceable for tests
   */
  constructor(users, sessions, config, fetchImpl = fetch) {
    this.users = users;
    this.sessions = sessions;
    this.config = config;
    this.fetch = fetchImpl;
  }

  currentUser(req) {
    const token = sessionToken(req);
    if (!token) return null;
    const user = this.sessions.findUser(sha256(token), Date.now());
    if (!user) return null;
    // Someone taken off the allowlist loses access at once, not when the cookie expires.
    if (!isAllowed(user.email, this.config.allowedEmails)) {
      this.sessions.delete(sha256(token));
      return null;
    }
    return user;
  }

  /** Step 1: send the browser to Google. */
  loginRedirect(baseUrl) {
    const state = randomBytes(16).toString('hex');
    const params = new URLSearchParams({
      client_id: this.config.googleClientId ?? '',
      redirect_uri: redirectUri(baseUrl),
      response_type: 'code',
      scope: 'openid email profile',
      state,
      prompt: 'select_account',
    });
    return {
      location: `${GOOGLE_AUTH_URL}?${params}`,
      setCookie: cookie(STATE_COOKIE, state, { maxAge: 600, secure: isSecure(baseUrl) }),
    };
  }

  /** Step 2: Google sent the browser back with a code. Returns a Set-Cookie value. */
  async handleCallback(req, url, baseUrl) {
    const expected = parseCookies(req.headers.cookie)[STATE_COOKIE];
    const state = url.searchParams.get('state');
    const code = url.searchParams.get('code');
    if (!expected || !state || !code || !safeEqual(expected, state)) {
      throw new AuthError('Sign-in could not be verified. Please try again.');
    }

    const claims = this.#readClaims(await this.#exchangeCode(code, baseUrl));
    return this.signIn(
      { email: claims.email.toLowerCase(), name: claims.name, picture: claims.picture },
      baseUrl
    );
  }

  /** Creates the user row and a one-year session; returns the Set-Cookie value. */
  signIn({ email, name, picture }, baseUrl) {
    if (!isAllowed(email, this.config.allowedEmails)) {
      throw new AuthError(`${email} is not allowed to use this app.`);
    }
    const user = this.users.upsert({ email, name, picture });
    const token = randomBytes(32).toString('hex');
    this.sessions.deleteExpired(Date.now());
    this.sessions.create(sha256(token), user.id, Date.now() + SESSION_SECONDS * 1000);
    return cookie(SESSION_COOKIE, token, { maxAge: SESSION_SECONDS, secure: isSecure(baseUrl) });
  }

  signOut(req) {
    const token = sessionToken(req);
    if (token) this.sessions.delete(sha256(token));
    return cookie(SESSION_COOKIE, '', { maxAge: 0, secure: false });
  }

  /** Trades the one-time code for Google's ID token. */
  async #exchangeCode(code, baseUrl) {
    const response = await this.fetch(GOOGLE_TOKEN_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code,
        client_id: this.config.googleClientId,
        client_secret: this.config.googleClientSecret,
        redirect_uri: redirectUri(baseUrl),
        grant_type: 'authorization_code',
      }),
    });
    if (!response.ok) throw new AuthError('Google rejected the sign-in.');
    return (await response.json()).id_token;
  }

  // The ID token arrives directly from Google's token endpoint over TLS, so its
  // claims are read without a signature check (OpenID Connect Core 3.1.3.7).
  #readClaims(idToken) {
    let claims;
    try {
      claims = JSON.parse(Buffer.from(idToken.split('.')[1], 'base64url').toString('utf8'));
    } catch {
      throw new AuthError('Google returned an unreadable identity.');
    }
    const valid =
      claims.aud === this.config.googleClientId &&
      GOOGLE_ISSUERS.includes(claims.iss) &&
      claims.exp * 1000 > Date.now() &&
      claims.email &&
      claims.email_verified === true;
    if (!valid) throw new AuthError('Google returned an identity that failed validation.');
    return claims;
  }
}
