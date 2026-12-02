export function getPostgresErrorCode(error: unknown): string | undefined {
  if (!error || typeof error !== 'object') {
    return undefined;
  }
  const pgError = error as { code?: unknown; cause?: unknown };
  if (typeof pgError.code === 'string') {
    return pgError.code;
  }
  if (pgError.cause && typeof pgError.cause === 'object') {
    const causeCode = (pgError.cause as { code?: unknown }).code;
    if (typeof causeCode === 'string') {
      return causeCode;
    }
  }
  return undefined;
}

export function isUniqueViolation(error: unknown): boolean {
  return getPostgresErrorCode(error) === '23505';
}
