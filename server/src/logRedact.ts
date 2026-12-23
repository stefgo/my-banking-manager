// What the log never shows, wherever it lies in a logged object. A second layer: nothing should log these at all.

/** Fields with credentials or keys, removed on each of LEVELS levels, in lists as well. */
export const SECRET_FIELDS = ["password", "recoveryKey", "pin", "privateKey", "credentials", "state", "sessionId"] as const;

export const LEVELS = 5;

const below = Array.from({ length: LEVELS }, (_, depth) => "*.".repeat(depth));

export const redact = {
    paths: [
        "req.headers.cookie",
        "req.headers.authorization",
        // One level only: further down and at the top it names errors (SQLITE_BUSY), needed to find a fault
        "*.code",
        ...SECRET_FIELDS.flatMap((field) => below.map((prefix) => prefix + field)),
    ],
    remove: true,
};
