import { AuthError } from '../errors.js';

/**
 * One "Sign in with …" service that speaks OpenID Connect (authorization code
 * flow). Google and Yahoo differ only in the settings passed in.
 */
export class OidcProvider {
  /**
   * @param {object} settings
   * @param {string} settings.id     short name used in URLs, e.g. "yahoo"
   * @param {string} settings.label  name shown to people, e.g. "Yahoo"
   * @param {{ login: string, callback: string }} settings.paths  this app's routes for the provider
   * @param {string} settings.authorizationEndpoint
   * @param {string} settings.tokenEndpoint
   * @param {string} [settings.userinfoEndpoint]  asked when the ID token carries no email
   * @param {string[]} settings.issuers  accepted "iss" values
   * @param {Record<string, string>} [settings.extraAuthParams]
   * @param {string} settings.clientId
   * @param {string} settings.clientSecret
   */
  constructor(settings) {
    Object.assign(this, { extraAuthParams: {}, ...settings });
  }

  /** Where to send the browser so the person can sign in. */
  authorizationUrl({ redirectUri, state, nonce }) {
    const params = new URLSearchParams({
      client_id: this.clientId,
      redirect_uri: redirectUri,
      response_type: 'code',
      scope: 'openid email profile',
      state,
      nonce,
      ...this.extraAuthParams,
    });
    return `${this.authorizationEndpoint}?${params}`;
  }

  /**
   * Trades the one-time code for the person's verified identity.
   * @returns {Promise<{ email: string, name?: string, picture?: string }>}
   */
  async identify({ code, redirectUri, nonce }, fetchImpl) {
    const tokens = await this.#exchangeCode(code, redirectUri, fetchImpl);
    const claims = this.#readClaims(tokens.id_token, nonce);
    const profile = claims.email ? claims : await this.#fetchUserinfo(tokens, claims, fetchImpl);
    if (!profile.email || profile.email_verified !== true) {
      throw new AuthError(`${this.label} did not confirm a verified email address.`);
    }
    return { email: profile.email.toLowerCase(), name: profile.name, picture: profile.picture };
  }

  async #exchangeCode(code, redirectUri, fetchImpl) {
    const response = await fetchImpl(this.tokenEndpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code,
        client_id: this.clientId,
        client_secret: this.clientSecret,
        redirect_uri: redirectUri,
        grant_type: 'authorization_code',
      }),
    });
    if (!response.ok) throw new AuthError(`${this.label} rejected the sign-in.`);
    return response.json();
  }

  // The ID token arrives directly from the provider's token endpoint over TLS,
  // so its claims are read without a signature check (OpenID Connect Core 3.1.3.7).
  #readClaims(idToken, nonce) {
    const claims = decodeJwtPayload(idToken);
    const audiences = [claims?.aud].flat();
    const valid =
      claims &&
      audiences.includes(this.clientId) &&
      this.issuers.includes(claims.iss) &&
      claims.exp * 1000 > Date.now() &&
      claims.nonce === nonce;
    if (!valid) throw new AuthError(`${this.label} returned an identity that failed validation.`);
    return claims;
  }

  // Some providers leave the email out of the ID token and serve it here instead.
  async #fetchUserinfo(tokens, claims, fetchImpl) {
    if (!this.userinfoEndpoint || !tokens.access_token) return claims;
    const response = await fetchImpl(this.userinfoEndpoint, {
      headers: { Authorization: `Bearer ${tokens.access_token}` },
    });
    if (!response.ok) return claims;
    const userinfo = await response.json();
    // The answer must describe the same person as the ID token.
    return userinfo.sub === claims.sub ? { ...claims, ...userinfo } : claims;
  }
}

function decodeJwtPayload(token) {
  try {
    return JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString('utf8'));
  } catch {
    return null;
  }
}
