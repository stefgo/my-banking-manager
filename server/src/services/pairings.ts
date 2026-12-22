// Pairing codes under way: the web client shows one as a QR code, the app exchanges it for its own
// device token. A photo of the QR code is thus worth nothing once the app has used it, or after five
// minutes. In memory only; each holds a copy of the user key, overwritten when the code ends.

import { hashToken, newToken } from "../crypto/secrets.js";

export const PAIRING_SECONDS = 5 * 60;

export interface Pairing {
    userId: number;
    /** The session that started it: the code ends with it. */
    deviceId: number;
    /** Name of the new device. */
    name: string;
    /** For the bank logins; null if the session has none. Whoever takes the pairing zeroes it. */
    userKey: Buffer | null;
}

interface Entry {
    /** Null once used: kept until it expires, to tell a second use from a wrong code. */
    pairing: Pairing | null;
    userId: number;
    timer: NodeJS.Timeout;
}

export class Pairings {
    // By the hash of the code, like the tokens of the devices
    private readonly entries = new Map<string, Entry>();

    /** A new code; an unused one of the same session ends. */
    start(pairing: Pairing): string {
        this.drop((p) => p.deviceId === pairing.deviceId);
        const code = newToken();
        const key = hashToken(code);
        const timer = setTimeout(() => this.end(key), PAIRING_SECONDS * 1000);
        timer.unref();
        this.entries.set(key, { pairing, userId: pairing.userId, timer });
        return code;
    }

    /** Uses the code up. "used": it was right, but somebody was faster; null: wrong or expired. */
    take(code: string): Pairing | { used: true; userId: number } | null {
        const entry = this.entries.get(hashToken(code));
        if (!entry) return null;
        const { pairing } = entry;
        if (!pairing) return { used: true, userId: entry.userId };
        entry.pairing = null;
        return pairing;
    }

    /** Ends unused codes. */
    drop(which: (p: Pairing) => boolean): void {
        for (const [key, { pairing }] of this.entries) if (pairing && which(pairing)) this.end(key);
    }

    /** Forgets everything, used codes as well. */
    clear(): void {
        for (const key of [...this.entries.keys()]) this.end(key);
    }

    private end(key: string): void {
        const entry = this.entries.get(key);
        if (!entry) return;
        clearTimeout(entry.timer);
        entry.pairing?.userKey?.fill(0);
        this.entries.delete(key);
    }
}
