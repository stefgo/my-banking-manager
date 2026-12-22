// Locks sessions after inactivity and the server when no active session is left.
//
// A browser session reports input over its WebSocket at most once a minute. Without input for
// `sessionIdleMinutes`, the session is locked and only the password opens it again. When no
// signed-in, unlocked window is connected any more, the server locks itself `autoLockMinutes`
// later and the data key leaves the memory.

import type { FastifyBaseLogger as Logger } from "fastify";
import type { Clock } from "./clock.js";
import type { Config } from "./config.js";
import type { EventHub } from "./http/events.js";
import type { SyncManager } from "./services/sync.js";
import type { TransferManager } from "./services/transfers.js";
import { actorOfDevice, connectedSessionState, logActivity, setIdleLocked, type Session } from "./services/users.js";
import type { Vault } from "./vault.js";

/** The client reports input at most once a minute; the server waits that much longer. */
const REPORT_INTERVAL_MS = 60_000;
/** How often connections are pinged and the time limits checked. */
export const TICK_MS = 30_000;

/** What the auto lock needs of the server. */
export interface AutoLockDeps {
    vault: Vault;
    events: EventHub;
    config: Pick<Config, "sessionIdleMinutes" | "autoLockMinutes">;
    /** A running fetch or transfer keeps sessions and the server open. */
    sync: Pick<SyncManager, "active">;
    transfers: Pick<TransferManager, "active">;
    clock: Clock;
}

export class AutoLock {
    private readonly lastActive = new Map<number, number>();
    private emptySince: number | null = null;
    private timer: ReturnType<typeof setInterval> | null = null;

    constructor(
        private readonly deps: AutoLockDeps,
        private readonly log: Logger,
    ) {
        deps.events.onChange(() => this.watchServer());
        deps.events.onActive((deviceId) => this.lastActive.set(deviceId, this.deps.clock.now()));
        deps.vault.onLock(() => {
            this.lastActive.clear();
            this.emptySince = null;
        });
    }

    start(): void {
        this.timer = setInterval(() => this.tick(), TICK_MS);
        this.timer.unref();
    }

    stop(): void {
        if (this.timer) clearInterval(this.timer);
        this.timer = null;
    }

    private get idleMs(): number {
        return this.deps.config.sessionIdleMinutes * 60_000;
    }

    /**
     * Whether the idle time of the session ran out; locks nothing. The caller locks it with
     * lockSession. At the first request since the server started or was unlocked, the time counts from
     * the last use before it: a lock of the server must not open a session left alone for long.
     * Browsers and device tokens (apps) alike: Face ID in the app does not replace it (plans/ios-app.md).
     */
    idleExpired(session: Session): boolean {
        if (this.idleMs === 0) return false;
        const now = this.deps.clock.now();
        const last = this.lastActive.get(session.deviceId);
        const expired = now - (last ?? session.lastSeen) > this.idleMs + REPORT_INTERVAL_MS;
        if (last === undefined && !expired) this.lastActive.set(session.deviceId, now);
        return expired;
    }

    /** Locks the session when its idle time ran out; true when it is locked (before or now). */
    lockIfIdle(session: Session): boolean {
        if (session.idleLocked) return true;
        if (!this.idleExpired(session)) return false;
        this.lockSession(session.deviceId);
        return true;
    }

    lockSession(deviceId: number): void {
        const db = this.deps.vault.database;
        setIdleLocked(db, deviceId, true);
        this.lastActive.delete(deviceId);
        logActivity(db, actorOfDevice(db, deviceId), "session_locked", null, "nach Inaktivität");
        this.deps.events.sessionLocked(deviceId);
        this.deps.events.changed("activity");
    }

    unlockSession(deviceId: number): void {
        setIdleLocked(this.deps.vault.database, deviceId, false);
        this.noteInput(deviceId);
    }

    /** The user of this session just did something, e.g. signed in: the time counts from now. */
    noteInput(deviceId: number): void {
        this.lastActive.set(deviceId, this.deps.clock.now());
    }

    /** Pings the connections, checks sessions and time limits. Runs every TICK_MS. */
    tick(): void {
        const { vault, events, config } = this.deps;
        if (vault.state() !== "ready") return;
        events.heartbeat();
        const db = vault.database;
        const now = this.deps.clock.now();
        for (const c of events.connections()) {
            const state = connectedSessionState(db, c.deviceId);
            if (state === "gone") events.signOutDevice(c.deviceId);
            else if (state === "idle_locked") events.sessionLocked(c.deviceId);
            // A session whose user waits for a fetch or a transfer (or its approval) does not lock meanwhile
            else if (this.idleMs > 0 && !this.deps.sync.active(c.userId) && !this.deps.transfers.active(c.userId)) {
                const last = this.lastActive.get(c.deviceId);
                if (last === undefined) this.lastActive.set(c.deviceId, now);
                else if (now - last > this.idleMs + REPORT_INTERVAL_MS) this.lockSession(c.deviceId);
            }
        }
        this.watchServer();
        // The server waits for running fetches and transfers; their approval runs out after a few minutes anyway
        if (this.emptySince !== null && config.autoLockMinutes > 0 && now - this.emptySince >= config.autoLockMinutes * 60_000 && !this.deps.sync.active() && !this.deps.transfers.active()) {
            logActivity(db, { userId: null, userName: null, deviceId: null }, "lock", null, "automatisch, keine aktive Sitzung");
            this.log.info("locked automatically: no active session");
            vault.lock();
        }
    }

    /** Starts the server's time limit when the last connection is gone, stops it on a new one. */
    private watchServer(): void {
        if (this.deps.vault.state() !== "ready" || this.deps.events.size > 0) this.emptySince = null;
        else this.emptySince ??= this.deps.clock.now();
    }
}
