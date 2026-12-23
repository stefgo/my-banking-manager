// Whether the events of the server have been missing for a while: what the app shows may then be
// outdated, and says so (Gate). Known in memory only; lib/socket.ts keeps it.

import { useSyncExternalStore } from "react";

let lost = false;
let retry: (() => void) | null = null;
const subs = new Set<() => void>();

export function setEventsLost(value: boolean): void {
    if (lost === value) return;
    lost = value;
    subs.forEach((f) => f());
}

export const eventsLost = (): boolean => lost;

/** What connects at once; null while nothing is to be connected. */
export function setReconnect(connect: (() => void) | null): void {
    retry = connect;
}

/** Tries now instead of after the current pause; nothing happens while connected or connecting. */
export const reconnect = (): void => retry?.();

export const useEventsLost = (): boolean =>
    useSyncExternalStore((cb) => {
        subs.add(cb);
        return () => void subs.delete(cb);
    }, eventsLost);
