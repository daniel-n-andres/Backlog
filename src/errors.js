/** The thing asked for does not exist, or not for this user. */
export class NotFoundError extends Error {}

/** The input cannot be accepted; the message says why. */
export class ValidationError extends Error {}

/** Sign-in failed; the message is shown to the person on the sign-in page. */
export class AuthError extends Error {}
