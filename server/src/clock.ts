// The time for decisions that depend on it: when an approval, a held list or a session runs out.
// Plain timestamps (created_at, updated_at) keep nowIso(). Tests pass their own clock.

export interface Clock {
    /** Milliseconds since 1970, as Date.now(). */
    now(): number;
}

export const systemClock: Clock = { now: () => Date.now() };
