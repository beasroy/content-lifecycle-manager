
export class AppError extends Error {
  constructor(
    readonly status: number,
    message: string
  ) {
    super(message);
    this.name = new.target.name;
  }
}

/** 400 — malformed body / missing required field / bad client-supplied id. */
export class BadRequestError extends AppError {
  constructor(message: string) {
    super(400, message);
  }
}

/** 403 — wrong role for this action/stage, or wrong agency for this content. */
export class ForbiddenError extends AppError {
  constructor(message: string) {
    super(403, message);
  }
}

/** 404 — the resource addressed by the URL doesn't exist. */
export class NotFoundError extends AppError {
  constructor(message: string) {
    super(404, message);
  }
}

/** 409 — stale expectedVersion / already-decided / concurrent update. */
export class ConflictError extends AppError {
  constructor(message: string) {
    super(409, message);
  }
}

/**
 * 422 — the action is well-formed and the caller is allowed to attempt it,
 * but it's invalid for the content's current state (skipping a stage, editing
 * outside DRAFT, or a no-op resubmit).
 */
export class UnprocessableError extends AppError {
  constructor(message: string) {
    super(422, message);
  }
}
