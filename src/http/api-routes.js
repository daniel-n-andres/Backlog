import { readJson, sendJson } from './respond.js';

/**
 * The JSON API of the board. Every route needs a session; what a user may see
 * or change is decided by the Board.
 *
 * @param {import('./router.js').Router} router
 * @param {import('../board.js').Board} board
 */
export function registerApiRoutes(router, board) {
  const respond = (status, produce) => async (context) =>
    sendJson(context.res, status, await produce(context));
  const done = { ok: true };

  router
    .add('GET', '/api/me', respond(200, ({ user }) => ({ user, users: board.people() })))
    .add('GET', '/api/notes', respond(200, ({ user }) => board.notesFor(user)))
    .add('POST', '/api/notes', respond(201, async ({ user, req }) =>
      board.createNote(user, await readJson(req))))
    .add('PATCH', '/api/notes/:id', respond(200, async ({ user, req, params }) =>
      board.updateNote(user, params.id, await readJson(req))))
    .add('DELETE', '/api/notes/:id', respond(200, ({ user, params }) => {
      board.deleteNote(user, params.id);
      return done;
    }))
    .add('POST', '/api/notes/:id/items', respond(201, async ({ user, req, params }) =>
      board.addItem(user, params.id, await readJson(req))))
    .add('GET', '/api/items/:id/changes', respond(200, ({ user, params }) =>
      board.itemHistory(user, params.id)))
    .add('PATCH', '/api/items/:id', respond(200, async ({ user, req, params }) =>
      board.updateItem(user, params.id, await readJson(req))))
    .add('DELETE', '/api/items/:id', respond(200, ({ user, params }) => {
      board.deleteItem(user, params.id);
      return done;
    }));
}
