// What the server tells its clients, as the parts outside the HTTP layer see it. The WebSocket hub
// (http/events.ts) implements it.

import type { ServerEvent, Topic } from "@mbm/shared";

export interface Notifier {
    /** Shared data changed: every signed-in client refetches what it shows of these topics. */
    changed(...topics: Topic[]): void;
    /** Data of one user changed on `fromDevice`; their other clients refetch it. */
    changedForUser(userId: number, fromDevice: number | null, ...topics: Topic[]): void;
    /** The profile of `userId` changed on `fromDevice`; its other clients reload it. */
    profileChanged(userId: number, fromDevice: number): void;
    /** An event for every client of one user (fetch progress). */
    toUser(userId: number, event: ServerEvent): void;
}
