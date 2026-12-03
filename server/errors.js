export class HandoffError extends Error {
  constructor(code, message, status = 400) {
    super(message);
    this.name = 'HandoffError';
    this.code = code;
    this.status = status;
  }
}

export function demand(condition, code, message, status = 400) {
  if (!condition) throw new HandoffError(code, message, status);
}
