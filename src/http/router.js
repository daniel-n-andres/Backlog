/**
 * Maps a method and path to a handler. A pattern segment that starts with ":"
 * matches an integer and is passed to the handler as a parameter.
 */
export class Router {
  #routes = [];

  /**
   * @param {string} method
   * @param {string} pattern  e.g. "/api/notes/:id/items"
   * @param {(context: object) => unknown} handler
   * @param {{ public?: boolean }} [options]  public routes need no session
   */
  add(method, pattern, handler, options = {}) {
    this.#routes.push({ method, segments: pattern.split('/'), handler, public: !!options.public });
    return this;
  }

  /** @returns {{ route: object, params: Record<string, number> } | null} */
  match(method, pathname) {
    const segments = pathname.split('/');
    for (const route of this.#routes) {
      if (route.method !== method) continue;
      const params = matchSegments(route.segments, segments);
      if (params) return { route, params };
    }
    return null;
  }
}

function matchSegments(pattern, actual) {
  if (pattern.length !== actual.length) return null;
  const params = {};
  for (const [index, expected] of pattern.entries()) {
    if (!expected.startsWith(':')) {
      if (expected !== actual[index]) return null;
      continue;
    }
    if (!/^\d+$/.test(actual[index])) return null;
    params[expected.slice(1)] = Number(actual[index]);
  }
  return params;
}
