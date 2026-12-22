// Backups every `backupHours` hours (db/backup.ts), open or locked. It looks every quarter of an hour
// whether the newest backup is old enough, so a restart neither skips one nor makes one too many.
// While locked nothing changes: then a backup is made only when the files changed since the last one,
// so a long locked time does not push the older backups out with copies of the same state.

import type { FastifyBaseLogger as Logger } from "fastify";
import type { Config } from "./config.js";
import { changedSince, listBackups } from "./db/backup.js";
import type { Vault } from "./vault.js";

const CHECK_MS = 15 * 60 * 1000;

export class BackupSchedule {
    private timer: NodeJS.Timeout | null = null;
    private running = false;

    constructor(
        private readonly vault: Vault,
        private readonly config: Pick<Config, "dataDir" | "backupHours" | "backupKeep">,
        private readonly log: Logger,
        private readonly now: () => Date = () => new Date(),
    ) {}

    start(): void {
        if (this.config.backupHours <= 0 || this.timer) return;
        this.timer = setInterval(() => void this.tick(), CHECK_MS);
        this.timer.unref();
        void this.tick();
    }

    stop(): void {
        if (this.timer) clearInterval(this.timer);
        this.timer = null;
    }

    /** Makes a backup when one is due; returns its name, or null. */
    async tick(): Promise<string | null> {
        const state = this.vault.state();
        if (this.running || state === "setup") return null;
        const newest = listBackups(this.config.dataDir)[0];
        const now = this.now();
        if (newest && now.getTime() - Date.parse(newest.at) < this.config.backupHours * 3600_000) return null;
        if (newest && state === "locked" && !changedSince(this.config.dataDir, newest.at)) return null;
        this.running = true;
        try {
            const made = await this.vault.backup(this.config.backupKeep, now);
            this.log.info({ backup: made.name, bytes: made.bytes }, "backup created");
            return made.name;
        } catch (err) {
            this.log.error({ err }, "backup failed");
            return null;
        } finally {
            this.running = false;
        }
    }
}
