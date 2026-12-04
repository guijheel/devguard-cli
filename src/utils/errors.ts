export type DevGuardErrorCode =
  | 'NO_PROJECT'
  | 'INVALID_MANIFEST'
  | 'INVALID_OPTION'
  | 'INVALID_CONFIG'
  | 'FRAMEWORK_MISMATCH'
  | 'INTERNAL';

/**
 * An error that DevGuard handles itself: the CLI turns it into a readable message and exit code 2
 * instead of a stack trace.
 */
export class DevGuardError extends Error {
  readonly code: DevGuardErrorCode;

  constructor(code: DevGuardErrorCode, message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = 'DevGuardError';
    this.code = code;
  }
}
