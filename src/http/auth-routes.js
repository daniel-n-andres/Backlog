import { OAuthSignIn } from '../oauth.js';
import { redirect, sendJson } from './respond.js';

const open = { public: true };

/**
 * Sign-in and sign-out. All public: they are how a session comes to exist.
 *
 * @param {import('./router.js').Router} router
 * @param {import('../auth.js').Auth} auth
 * @param {import('../providers/oidc.js').OidcProvider[]} providers
 * @param {{ devLogin: boolean, allowedEmails: string[] }} config
 * @param {typeof fetch} fetchImpl
 */
export function registerAuthRoutes(router, auth, providers, config, fetchImpl) {
  for (const provider of providers) {
    registerProvider(router, new OAuthSignIn(provider, auth, fetchImpl), provider.paths);
  }

  // What the sign-in page offers.
  const choices = providers.map(({ id, label, paths }) => ({ id, label, loginPath: paths.login }));
  router.add('GET', '/auth/providers', ({ res }) => sendJson(res, 200, choices), open);

  router.add('POST', '/auth/logout', ({ req, res }) => redirect(res, '/', auth.signOut(req)), open);

  if (config.devLogin) registerDevLogin(router, auth, config.allowedEmails);
}

function registerProvider(router, signIn, paths) {
  router
    .add('GET', paths.login, ({ res, baseUrl }) => {
      const { location, setCookie } = signIn.start(baseUrl);
      redirect(res, location, setCookie);
    }, open)
    .add('GET', paths.callback, async ({ req, res, url, baseUrl }) => {
      redirect(res, '/', await signIn.finish(req, url, baseUrl));
    }, open);
}

// Password-less sign-in for local development and tests. The allowlist still applies.
function registerDevLogin(router, auth, allowedEmails) {
  router.add('GET', '/auth/dev', ({ res, url, baseUrl }) => {
    const email = (url.searchParams.get('email') || allowedEmails[0] || '').toLowerCase();
    redirect(res, '/', auth.signIn({ email, name: email.split('@')[0] }, baseUrl));
  }, open);
}
