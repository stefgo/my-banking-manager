// Errors the server refuses a request with: what kind of refusal, a code for the client and a German
// message. Only the HTTP layer knows which status a kind becomes (http/errors.ts).

export type ErrorKind =
    | "invalid"
    | "unauthorized"
    | "forbidden"
    | "not_found"
    | "conflict"
    | "unprocessable"
    | "locked"
    | "too_many"
    | "internal"
    | "bank"
    | "unavailable"
    | "timeout";

export class AppError extends Error {
    constructor(
        readonly kind: ErrorKind,
        readonly code: string,
        message: string,
    ) {
        super(message);
    }
}

export const notFound = (what = "Eintrag"): AppError => new AppError("not_found", "not_found", `${what} nicht gefunden`);
export const badRequest = (message: string, code = "invalid"): AppError => new AppError("invalid", code, message);
export const conflict = (message: string, code = "conflict"): AppError => new AppError("conflict", code, message);
export const unprocessable = (message: string, code: string): AppError => new AppError("unprocessable", code, message);
