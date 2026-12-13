const MAX_BODY_BYTES = 100_000;

/** A request the transport layer refuses; `status` is the HTTP status to send. */
export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export function sendJson(res, status, body) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(body));
}

export function redirect(res, location, setCookie) {
  res.writeHead(302, { Location: location, ...(setCookie && { 'Set-Cookie': setCookie }) });
  res.end();
}

/** Reads the request body as a JSON object. */
export async function readJson(req) {
  if (!(req.headers['content-type'] || '').startsWith('application/json')) {
    throw new HttpError(415, 'Expected application/json');
  }
  const raw = await readBody(req);
  try {
    const body = JSON.parse(raw || '{}');
    if (body && typeof body === 'object' && !Array.isArray(body)) return body;
  } catch {
    // falls through to the error below
  }
  throw new HttpError(400, 'Invalid JSON');
}

async function readBody(req) {
  let size = 0;
  const chunks = [];
  for await (const chunk of req) {
    size += chunk.length;
    if (size > MAX_BODY_BYTES) throw new HttpError(413, 'Body too large');
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString('utf8');
}

/**
 * Browsers attach the session cookie to cross-site form posts; rejecting a
 * foreign Origin on every write closes that door.
 */
export function assertSameOrigin(req) {
  const origin = req.headers.origin;
  if (origin && new URL(origin).host !== req.headers.host) {
    throw new HttpError(403, 'Cross-site request');
  }
}
