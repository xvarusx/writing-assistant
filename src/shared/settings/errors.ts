export type SettingsArea = 'sync' | 'local';
export type SettingsOperation = 'read' | 'write' | 'remove';

/** A settings read/write/remove failure with the failing storage area. */
export class SettingsWriteError extends Error {
  readonly area: SettingsArea;
  readonly operation: SettingsOperation;
  override readonly cause?: unknown;

  constructor(
    message: string,
    area: SettingsArea,
    operation: SettingsOperation = 'write',
    cause?: unknown,
  ) {
    super(message);
    this.name = 'SettingsWriteError';
    this.area = area;
    this.operation = operation;
    this.cause = cause;
  }
}

export function isSettingsWriteError(error: unknown): error is SettingsWriteError {
  return error instanceof SettingsWriteError;
}
