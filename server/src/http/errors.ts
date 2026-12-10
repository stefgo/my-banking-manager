import type { AppError, ErrorKind } from "../errors.js";

/** The HTTP status of each kind of refusal; the only place that maps them. */
const STATUS: Record<ErrorKind, number> = {
    invalid: 400,
    unauthorized: 401,
    forbidden: 403,
    not_found: 404,
    conflict: 409,
    unprocessable: 422,
    locked: 423,
    too_many: 429,
    internal: 500,
    bank: 502,
    unavailable: 503,
    timeout: 504,
};

export const httpStatus = (e: AppError): number => STATUS[e.kind];
