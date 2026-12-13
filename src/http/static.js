import path from 'node:path';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const PUBLIC_DIR = fileURLToPath(new URL('../../public/', import.meta.url));
const CONTENT_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
};

/**
 * Sends a file from the public folder.
 * @returns {Promise<boolean>} false when there is no such file to serve
 */
export async function sendPublicFile(res, relativePath) {
  const file = path.join(PUBLIC_DIR, relativePath);
  const type = CONTENT_TYPES[path.extname(file)];
  if (!type || !file.startsWith(PUBLIC_DIR)) return false;
  let content;
  try {
    content = await readFile(file);
  } catch {
    return false;
  }
  res.writeHead(200, { 'Content-Type': type, 'Cache-Control': 'no-cache' });
  res.end(content);
  return true;
}
