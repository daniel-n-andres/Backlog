import { OidcProvider } from './oidc.js';

// Everything that tells one provider from another. Endpoints and issuers come
// from each provider's /.well-known/openid-configuration document.
const KNOWN_PROVIDERS = [
  {
    id: 'google',
    label: 'Google',
    paths: { login: '/auth/login', callback: '/auth/callback' },
    authorizationEndpoint: 'https://accounts.google.com/o/oauth2/v2/auth',
    tokenEndpoint: 'https://oauth2.googleapis.com/token',
    issuers: ['https://accounts.google.com', 'accounts.google.com'],
    extraAuthParams: { prompt: 'select_account' },
  },
  {
    id: 'yahoo',
    label: 'Yahoo',
    paths: { login: '/auth/yahoo/login', callback: '/auth/yahoo/callback' },
    authorizationEndpoint: 'https://api.login.yahoo.com/oauth2/request_auth',
    tokenEndpoint: 'https://api.login.yahoo.com/oauth2/get_token',
    userinfoEndpoint: 'https://api.login.yahoo.com/openid/v1/userinfo',
    // Yahoo's discovery document names the first; its older samples use the second.
    issuers: ['https://api.login.yahoo.com', 'https://login.yahoo.com'],
  },
];

/**
 * The sign-in providers this deployment has credentials for.
 * @param {Record<string, { clientId?: string, clientSecret?: string }>} credentials  by provider id
 * @returns {OidcProvider[]}
 */
export function configuredProviders(credentials) {
  return KNOWN_PROVIDERS.filter(({ id }) => credentials[id]?.clientId && credentials[id]?.clientSecret).map(
    (settings) => new OidcProvider({ ...settings, ...credentials[settings.id] })
  );
}
