import type { ErrorCode, SerializedError } from './types.ts';

export class OllamaClientError extends Error {
  readonly code: ErrorCode;
  readonly retryable: boolean;
  readonly status: number | undefined;

  constructor(
    code: ErrorCode,
    message: string,
    options?: { retryable?: boolean; status?: number; cause?: unknown },
  ) {
    super(message, options?.cause !== undefined ? { cause: options.cause } : undefined);
    this.name = 'OllamaClientError';
    this.code = code;
    this.retryable = options?.retryable ?? false;
    this.status = options?.status;
  }

  toJSON(): SerializedError {
    const serialized: SerializedError = {
      code: this.code,
      message: this.message,
      retryable: this.retryable,
    };
    if (this.status !== undefined) {
      serialized.status = this.status;
    }
    return serialized;
  }
}

export function serializeError(error: unknown): SerializedError {
  if (error instanceof OllamaClientError) {
    return error.toJSON();
  }
  if (error instanceof Error) {
    return {
      code: 'HTTP_ERROR',
      message: error.message,
      retryable: false,
    };
  }
  return {
    code: 'HTTP_ERROR',
    message: 'An unexpected error occurred.',
    retryable: false,
  };
}
