import { openDb } from './db/schema.js';
import { createApp } from './server.js';
import { parseEmailList } from './access.js';

const env = process.env;
const onFly = !!env.FLY_APP_NAME;

const config = {
  baseUrl: env.BASE_URL || '', // e.g. https://my-backlog.fly.dev; derived from the request if empty
  // A provider is offered on the sign-in page once both of its values are set.
  providers: {
    google: { clientId: env.GOOGLE_CLIENT_ID, clientSecret: env.GOOGLE_CLIENT_SECRET },
    yahoo: { clientId: env.YAHOO_CLIENT_ID, clientSecret: env.YAHOO_CLIENT_SECRET },
  },
  allowedEmails: parseEmailList(env.ALLOWED_EMAILS),
  backupToken: env.BACKUP_TOKEN || '',
  devLogin: env.DEV_LOGIN === '1' && !onFly, // password-less login, local use only
};

const hasProvider = Object.values(config.providers).some((p) => p.clientId && p.clientSecret);
if (!config.devLogin && !hasProvider) {
  console.warn('No sign-in provider is configured (GOOGLE_* or YAHOO_* client id and secret).');
}
if (config.allowedEmails.length === 0) {
  console.warn('ALLOWED_EMAILS is empty: nobody can sign in.');
}

const db = openDb(env.DB_PATH || 'backlog.db');
const port = Number(env.PORT || 8080);
createApp(db, config).listen(port, '0.0.0.0', () => {
  console.log(`Backlog listening on :${port}${config.devLogin ? ' (dev login enabled)' : ''}`);
});
