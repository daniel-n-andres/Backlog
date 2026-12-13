import { redirect } from './respond.js';

/**
 * Sign-in and sign-out. All public: they are how a session comes to exist.
 *
 * @param {import('./router.js').Router} router
 * @param {import('../auth.js').Auth} auth
 * @param {{ devLogin: boolean, allowedEmails: string[] }} config
 */
export function registerAuthRoutes(router, auth, config) {
  const open = { public: true };

  router
    .add('GET', '/auth/login', ({ res, baseUrl }) => {
      const { location, setCookie } = auth.loginRedirect(baseUrl);
      redirect(res, location, setCookie);
    }, open)
    .add('GET', '/auth/callback', async ({ req, res, url, baseUrl }) => {
      redirect(res, '/', await auth.handleCallback(req, url, baseUrl));
    }, open)
    .add('POST', '/auth/logout', ({ req, res }) => {
      redirect(res, '/', auth.signOut(req));
    }, open);

  if (config.devLogin) registerDevLogin(router, auth, config.allowedEmails);
}

// Password-less sign-in for local development and tests. The allowlist still applies.
function registerDevLogin(router, auth, allowedEmails) {
  router.add('GET', '/auth/dev', ({ res, url, baseUrl }) => {
    const email = (url.searchParams.get('email') || allowedEmails[0] || '').toLowerCase();
    redirect(res, '/', auth.signIn({ email, name: email.split('@')[0] }, baseUrl));
  }, { public: true });
}
