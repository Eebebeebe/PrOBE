/**
 * The worker protocol version (plan section 3). Every message carries it, and
 * an unknown version is answered with an error rather than guessed at.
 */
export const PROTOCOL_VERSION = 1
