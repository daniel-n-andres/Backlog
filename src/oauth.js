import { randomBytes } from 'node:crypto';
import { safeEqual } from './crypto.js';
import { AuthError } from './errors.js';
import { isSecureUrl, parseCookies, serializeCookie } from './http/cookies.js';

const STATE_COOKIE = 'oauth_state';
const STATE_SECONDS = 600;
const randomToken = () => randomBytes(16).toString('hex');

/**
 * The two browser round trips of signing in through one provider: out to the
 * provider, and back with a code. State and nonce travel in a short-lived
 * cookie, so that only the browser that started a sign-in can finish it.
 */
export class OAuthSignIn {
  /**
   * @param {import('./providers/oidc.js').OidcProvider} provider
   * @param {import('./auth.js').Auth} auth
   * @param {typeof fetch} fetchImpl  replaceable for tests
   */
  constructor(provider, auth, fetchImpl) {
    this.provider = provider;
    this.auth = auth;
    this.fetch = fetchImpl;
  }

  /** Step 1. @returns {{ location: string, setCookie: string }} */
  start(baseUrl) {
    const state = randomToken();
    const nonce = randomToken();
    return {
      location: this.provider.authorizationUrl({ redirectUri: this.#redirectUri(baseUrl), state, nonce }),
      setCookie: serializeCookie(STATE_COOKIE, `${state}.${nonce}`, {
        maxAge: STATE_SECONDS,
        secure: isSecureUrl(baseUrl),
      }),
    };
  }

  /** Step 2. @returns {Promise<string>} the Set-Cookie value of the new session */
  async finish(req, url, baseUrl) {
    if (url.searchParams.has('error')) throw new AuthError('Sign-in was cancelled.');
    const [expectedState, nonce] = (parseCookies(req.headers.cookie)[STATE_COOKIE] || '').split('.');
    const state = url.searchParams.get('state');
    const code = url.searchParams.get('code');
    if (!expectedState || !nonce || !state || !code || !safeEqual(expectedState, state)) {
      throw new AuthError('Sign-in could not be verified. Please try again.');
    }
    const identity = await this.provider.identify(
      { code, nonce, redirectUri: this.#redirectUri(baseUrl) },
      this.fetch
    );
    return this.auth.signIn(identity, baseUrl);
  }

  #redirectUri(baseUrl) {
    return `${baseUrl}${this.provider.paths.callback}`;
  }
}
