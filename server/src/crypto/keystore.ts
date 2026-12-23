// The key hierarchy: a random data key encrypts the database. On disk it exists only wrapped,
// once per user with a key derived from that user's password and once with a key derived from the
// recovery key. A password is right when it unwraps the data key; there is no other password hash.
// Changing a password re-wraps the data key; the database stays as it is.
// A passkey is one more slot: the WebAuthn PRF extension gives 32 random
// bytes only that passkey can produce, and a key derived from them (HKDF) wraps the data key.

import { createCipheriv, createDecipheriv, createHash, createHmac, hkdfSync, randomBytes, scrypt as scryptCb, type DecipherGCM, type ScryptOptions } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { writeDurably } from "../durable.js";

interface Wrapped {
    salt: string;
    iv: string;
    tag: string;
    data: string;
}

interface UserSlot extends Wrapped {
    userId: number;
    /** HMAC of the name, so the locked server finds the slot without the name lying on disk. */
    nameHash: string;
}

/**
 * A passkey's slot. Credential id and public key are not secret: the locked server needs them to
 * check a signature before anything is opened. The passkey's name lies in the database.
 */
interface PasskeySlot {
    credentialId: string;
    userId: number;
    /** COSE public key, base64url. */
    publicKey: string;
    rpId: string;
    iv: string;
    tag: string;
    data: string;
}

/** The public part of a passkey's slot. */
export type PasskeyInfo = Pick<PasskeySlot, "credentialId" | "userId" | "publicKey" | "rpId">;

interface KeyStoreFile {
    version: 2;
    kdf: { name: "scrypt"; N: number; r: number; p: number };
    nameSalt: string;
    users: UserSlot[];
    recovery: Wrapped;
    createdAt: string;
    /** Optional, so older versions read the file and keep the field when they write it. */
    passkeys?: PasskeySlot[];
    /** The fixed PRF input of this installation, created with the first passkey. */
    prfSalt?: string;
}

export interface KdfParams {
    N: number;
    r: number;
    p: number;
}

/** scrypt with 128 MiB of memory: about half a second per attempt. */
export const STRONG_KDF: KdfParams = { N: 2 ** 17, r: 8, p: 1 };
/** For tests only. */
export const FAST_KDF: KdfParams = { N: 2 ** 10, r: 8, p: 1 };

export class WrongSecretError extends Error {
    constructor() {
        super("wrong password or recovery key");
    }
}

/** The name hash belongs to another user already. */
export class NameTakenError extends Error {
    constructor() {
        super("name hash in use");
    }
}

/** A key store written by an older version (with a passphrase); there is no way over. */
export class OldKeyStoreError extends Error {
    constructor(file: string) {
        super(`${file} stammt aus einer älteren Version (mit Passphrase). Bitte das Datenverzeichnis leeren und MBM neu einrichten.`);
    }
}

/** Who a password belongs to: found by name while locked, by id once the database is open. */
export type UserRef = { name: string } | { userId: number };

/** Derives a 32-byte key from a secret (scrypt with the key store's parameters). */
export function scrypt(secret: string, salt: Buffer, kdf: KdfParams): Promise<Buffer> {
    const options: ScryptOptions = { N: kdf.N, r: kdf.r, p: kdf.p, maxmem: 256 * 1024 * 1024 };
    return new Promise((resolve, reject) => {
        scryptCb(secret.normalize("NFKC"), salt, 32, options, (err, key) => (err ? reject(err) : resolve(key)));
    });
}

const userAad = (userId: number): string => `mbm-data-key-v2:user:${userId}`;
const RECOVERY_AAD = "mbm-data-key-v2:recovery";
const passkeyInfo = (credentialId: string): string => `mbm-data-key-v2:passkey:${credentialId}`;

/** The PRF output is 32 random bytes: HKDF suffices, a slow key derivation adds nothing. */
const passkeyKek = (prf: Buffer, credentialId: string): Buffer => Buffer.from(hkdfSync("sha256", prf, Buffer.alloc(0), passkeyInfo(credentialId), 32));

function seal(kek: Buffer, plain: Buffer, aad: string): Pick<Wrapped, "iv" | "tag" | "data"> {
    const iv = randomBytes(12);
    const cipher = createCipheriv("aes-256-gcm", kek, iv);
    cipher.setAAD(Buffer.from(aad));
    const data = Buffer.concat([cipher.update(plain), cipher.final()]);
    return { iv: iv.toString("base64"), tag: cipher.getAuthTag().toString("base64"), data: data.toString("base64") };
}

/** The plain bytes of a cipher; the piece they are put together from is overwritten. */
export function decrypted(decipher: DecipherGCM, data: Buffer): Buffer {
    const first = decipher.update(data);
    try {
        return Buffer.concat([first, decipher.final()]);
    } finally {
        first.fill(0);
    }
}

/** Runs `fn` with a derived key and overwrites the key right after. */
export function withKey<T>(key: Buffer, fn: (key: Buffer) => T): T {
    try {
        return fn(key);
    } finally {
        key.fill(0);
    }
}

function open(kek: Buffer, w: Pick<Wrapped, "iv" | "tag" | "data">, aad: string): Buffer {
    const decipher = createDecipheriv("aes-256-gcm", kek, Buffer.from(w.iv, "base64"));
    decipher.setAAD(Buffer.from(aad));
    decipher.setAuthTag(Buffer.from(w.tag, "base64"));
    try {
        return decrypted(decipher, Buffer.from(w.data, "base64"));
    } catch {
        throw new WrongSecretError();
    }
}

async function wrap(dataKey: Buffer, secret: string, kdf: KdfParams, aad: string): Promise<Wrapped> {
    const salt = randomBytes(16);
    const kek = await scrypt(secret, salt, kdf);
    return { salt: salt.toString("base64"), ...withKey(kek, (k) => seal(k, dataKey, aad)) };
}

async function unwrap(w: Wrapped, secret: string, kdf: KdfParams, aad: string): Promise<Buffer> {
    return withKey(await scrypt(secret, Buffer.from(w.salt, "base64"), kdf), (k) => open(k, w, aad));
}

/** Names compare like in the database (NOCASE folds ASCII letters only). */
function hashName(nameSalt: string, name: string): string {
    const folded = name.trim().normalize("NFKC").replace(/[A-Z]/g, (c) => c.toLowerCase());
    return createHmac("sha256", Buffer.from(nameSalt, "base64")).update(folded).digest("base64");
}

const RECOVERY_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

/** 32 characters from an alphabet without 0/O and 1/I, in groups of four: 160 bits. */
export function newRecoveryKey(): string {
    const bytes = randomBytes(32);
    const chars = [...bytes].map((b) => RECOVERY_ALPHABET[b % 32]).join("");
    return chars.match(/.{4}/g)!.join("-");
}

export const normalizeRecoveryKey = (s: string): string => s.toUpperCase().replace(/[^A-Z0-9]/g, "");

export class KeyStore {
    constructor(
        private readonly file: string,
        private readonly kdf: KdfParams = STRONG_KDF,
    ) {}

    exists(): boolean {
        return existsSync(this.file);
    }

    private read(): KeyStoreFile {
        const content = JSON.parse(readFileSync(this.file, "utf8")) as KeyStoreFile;
        if (content.version !== 2) throw new OldKeyStoreError(this.file);
        return content;
    }

    /** Throws when the file is from an older version. */
    check(): void {
        if (this.exists()) this.read();
    }

    /**
     * Survives a power failure: without this file nothing opens the database. The former content is not
     * kept: it would let a changed password, a removed user or a lost passkey open it for good.
     */
    private write(content: KeyStoreFile): void {
        writeDurably(this.file, JSON.stringify(content, null, 2));
    }

    /** Creates the data key with the first user's slot. The recovery key is shown once. */
    async create(first: { userId: number; name: string; password: string }): Promise<{ dataKey: Buffer; recoveryKey: string }> {
        if (this.exists()) throw new Error("key store exists");
        const dataKey = randomBytes(32);
        const recoveryKey = newRecoveryKey();
        const nameSalt = randomBytes(32).toString("base64");
        try {
            this.write({
                version: 2,
                kdf: { name: "scrypt", ...this.kdf },
                nameSalt,
                users: [{ userId: first.userId, nameHash: hashName(nameSalt, first.name), ...(await wrap(dataKey, first.password, this.kdf, userAad(first.userId))) }],
                recovery: await wrap(dataKey, normalizeRecoveryKey(recoveryKey), this.kdf, RECOVERY_AAD),
                createdAt: new Date().toISOString(),
            });
        } catch (err) {
            dataKey.fill(0);
            throw err;
        }
        return { dataKey, recoveryKey };
    }

    /**
     * Unwraps the data key with a user's password. An unknown user costs the same time as a wrong
     * password, so the answer does not tell which names exist.
     */
    async unlockWithPassword(who: UserRef, password: string): Promise<{ dataKey: Buffer; userId: number }> {
        const ks = this.read();
        const slot = "userId" in who ? ks.users.find((u) => u.userId === who.userId) : ks.users.find((u) => u.nameHash === hashName(ks.nameSalt, who.name));
        if (!slot) {
            await scrypt(password, Buffer.alloc(16), ks.kdf);
            throw new WrongSecretError();
        }
        return { dataKey: await unwrap(slot, password, ks.kdf, userAad(slot.userId)), userId: slot.userId };
    }

    async unlockWithRecoveryKey(recoveryKey: string): Promise<Buffer> {
        const ks = this.read();
        return unwrap(ks.recovery, normalizeRecoveryKey(recoveryKey), ks.kdf, RECOVERY_AAD);
    }

    /** Adds a user's slot or replaces it (new password, new name). */
    async setUser(dataKey: Buffer, userId: number, name: string, password: string): Promise<void> {
        const ks = this.read();
        const nameHash = hashName(ks.nameSalt, name);
        if (ks.users.some((u) => u.nameHash === nameHash && u.userId !== userId)) throw new NameTakenError();
        const slot: UserSlot = { userId, nameHash, ...(await wrap(dataKey, password, ks.kdf, userAad(userId))) };
        this.write({ ...ks, users: [...ks.users.filter((u) => u.userId !== userId), slot] });
    }

    /** The user's password and passkeys open nothing any more. */
    removeUser(userId: number): void {
        const ks = this.read();
        this.write({ ...ks, users: ks.users.filter((u) => u.userId !== userId), passkeys: (ks.passkeys ?? []).filter((p) => p.userId !== userId) });
    }

    // ---------- Passkeys ----------

    hasPasskeys(): boolean {
        return this.exists() && (this.read().passkeys ?? []).length > 0;
    }

    /** The public part of a passkey's slot; null for an unknown credential. */
    passkey(credentialId: string): PasskeyInfo | null {
        if (!this.exists()) return null;
        const slot = (this.read().passkeys ?? []).find((p) => p.credentialId === credentialId);
        return slot ? { credentialId: slot.credentialId, userId: slot.userId, publicKey: slot.publicKey, rpId: slot.rpId } : null;
    }

    passkeyIds(userId: number): string[] {
        return (this.read().passkeys ?? []).filter((p) => p.userId === userId).map((p) => p.credentialId);
    }

    /**
     * The PRF input of this installation. Without passkeys there is none yet: then a value made
     * from the name salt, so the answer looks the same and tells nothing.
     */
    prfSalt(): string {
        const ks = this.read();
        return ks.prfSalt ?? createHash("sha256").update(`mbm-prf-none:${ks.nameSalt}`).digest("base64url");
    }

    /** Creates the PRF input with the first passkey; returns it. */
    ensurePrfSalt(): string {
        const ks = this.read();
        if (ks.prfSalt) return ks.prfSalt;
        const prfSalt = randomBytes(32).toString("base64url");
        this.write({ ...ks, prfSalt });
        return prfSalt;
    }

    /** Stable WebAuthn user handle of a user: no name, no visible id. */
    userHandle(userId: number): string {
        const ks = this.read();
        return createHmac("sha256", Buffer.from(ks.nameSalt, "base64")).update(`mbm-user-handle:${userId}`).digest().subarray(0, 16).toString("base64url");
    }

    addPasskey(dataKey: Buffer, info: PasskeyInfo, prf: Buffer): void {
        const ks = this.read();
        if (!ks.prfSalt) throw new Error("no PRF input yet");
        const slot: PasskeySlot = { ...info, ...withKey(passkeyKek(prf, info.credentialId), (k) => seal(k, dataKey, passkeyInfo(info.credentialId))) };
        this.write({ ...ks, passkeys: [...(ks.passkeys ?? []).filter((p) => p.credentialId !== info.credentialId), slot] });
    }

    /** Unwraps the data key with a passkey's PRF output; throws WrongSecretError. */
    unlockWithPasskey(credentialId: string, prf: Buffer): { dataKey: Buffer; userId: number } {
        const slot = (this.read().passkeys ?? []).find((p) => p.credentialId === credentialId);
        if (!slot) throw new WrongSecretError();
        return { dataKey: withKey(passkeyKek(prf, credentialId), (k) => open(k, slot, passkeyInfo(credentialId))), userId: slot.userId };
    }

    removePasskeys(credentialIds: readonly string[]): void {
        const ks = this.read();
        const passkeys = (ks.passkeys ?? []).filter((p) => !credentialIds.includes(p.credentialId));
        if (passkeys.length !== (ks.passkeys ?? []).length) this.write({ ...ks, passkeys });
    }

    removeUserPasskeys(userId: number): void {
        this.removePasskeys(this.passkeyIds(userId));
    }

    async replaceRecoveryKey(dataKey: Buffer): Promise<string> {
        const ks = this.read();
        const recoveryKey = newRecoveryKey();
        this.write({ ...ks, recovery: await wrap(dataKey, normalizeRecoveryKey(recoveryKey), ks.kdf, RECOVERY_AAD) });
        return recoveryKey;
    }
}
