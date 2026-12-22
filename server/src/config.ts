import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { isIP } from "node:net";
import { parse } from "yaml";
import { ProfileDefaults } from "@mbm/shared";
import { z } from "zod";

/** An address or a network in CIDR notation, IPv4 or IPv6. */
const Network = z.string().refine((s) => {
    const [address, prefix, ...rest] = s.trim().split("/");
    const family = isIP(address ?? "");
    if (!family || rest.length) return false;
    if (prefix === undefined) return true;
    const bits = Number(prefix);
    return /^\d+$/.test(prefix) && bits <= (family === 4 ? 32 : 128);
}, "keine Adresse und kein Netz (z. B. 192.168.178.0/24)");

/** A connector on its Unix socket, or embedded in the server's process. Never both. */
const ConnectorConfig = z.union([z.strictObject({ socket: z.string().min(1) }), z.strictObject({ embedded: z.literal(true) })]);
export type ConnectorConfig = z.infer<typeof ConnectorConfig>;

const ConfigSchema = z.object({
    host: z.string().default("0.0.0.0"),
    port: z.number().int().default(3040),
    /** Directory for the encrypted database and the key store. */
    dataDir: z.string().default("./data"),
    /** Built web client; empty = no web client served. */
    webRoot: z.string().default(""),
    /**
     * Trust X-Forwarded-* from a reverse proxy (client address, protocol for secure cookies):
     * true, or the proxy's addresses and networks, comma-separated. Off by default, since
     * otherwise every client can set these headers.
     */
    trustProxy: z.union([z.boolean(), z.string().min(1)]).default(false),
    /**
     * Further addresses whose pages may send requests that change something, e.g.
     * "https://mbm.example.org". MBM's own address (Host, behind a trusted proxy X-Forwarded-Host)
     * is always allowed; only needed when a proxy passes neither.
     */
    allowedOrigins: z
        .array(z.string().url().refine((u) => /^https?:$/.test(new URL(u).protocol), "nur http:// oder https://"))
        .default([]),
    /**
     * Networks from which password, TOTP and recovery key are allowed (plans/passkeys-prf.md); from
     * everywhere else only a passkey signs in. Empty: no restriction.
     */
    passwordNetworks: z.array(Network).default([]),
    /** Relying party id of passkeys; empty = the host name MBM is called by. */
    passkeyRpId: z.string().regex(/^[a-z0-9.-]+$/i).optional(),
    /** Session cookie only over HTTPS. "auto" decides per request. */
    secureCookies: z.union([z.boolean(), z.literal("auto")]).default("auto"),
    /** A browser session ends after this many days without use. */
    sessionDays: z.number().int().min(1).max(365).default(30),
    /** A browser session locks after this many minutes without input; 0 = never. */
    sessionIdleMinutes: z.number().int().min(0).max(1440).default(10),
    /** The server locks this many minutes after the last active session ended; 0 = never. */
    autoLockMinutes: z.number().int().min(0).max(1440).default(10),
    /** A transfer asks for the password again if this session last entered it longer ago; 0 = never. */
    transferConfirmMinutes: z.number().int().min(0).max(1440).default(15),
    /** Start values of the profile per device class, until a user changes them. */
    profileDefaults: z
        .object({ web: ProfileDefaults.prefault({}), macos: ProfileDefaults.prefault({}), ios: ProfileDefaults.prefault({}) })
        .prefault({}),
    /** A backup of key store and database into <dataDir>/backups/ every so many hours; 0 = none (by hand only). */
    backupHours: z.number().int().min(0).max(8760).default(0),
    /** How many backups stay, those by hand included; the oldest beyond go. */
    backupKeep: z.number().int().min(1).max(1000).default(7),
    logLevel: z.enum(["fatal", "error", "warn", "info", "debug", "trace"]).default("info"),
    /**
     * Connectors by name ("fints", "enablebanking", "vwbank"): each reachable on its Unix socket, or (image
     * mbm-server-full) embedded in the server's process.
     */
    connectors: z.record(z.string(), ConnectorConfig).default({}),
    /** Milliseconds between status queries of a decoupled approval (the connector also honours the bank's hint). */
    bankPollMs: z.number().int().min(50).max(60_000).default(2000),
    /** Load the bank directory of the Bundesbank from bundesbank.de once a day (public data). */
    bankDirectoryUpdate: z.boolean().default(true),
    /** Download page of the bank directory; only changed for tests. */
    bankDirectoryUrl: z
        .string()
        .url()
        .default("https://www.bundesbank.de/de/aufgaben/unbarer-zahlungsverkehr/serviceangebot/bankleitzahlen/download-bankleitzahlen-602592"),
});

export type Config = z.infer<typeof ConfigSchema>;

/** Reads `config.yaml` (path in MBM_CONFIG), then environment variables MBM_PORT, MBM_DATA_DIR, … */
export function loadConfig(env = process.env, cwd = process.cwd()): Config {
    const file = env.MBM_CONFIG ?? path.join(cwd, "config.yaml");
    const fromFile = existsSync(file) ? (parse(readFileSync(file, "utf8")) ?? {}) : {};
    const fromEnv: Record<string, unknown> = {};
    if (env.MBM_HOST) fromEnv.host = env.MBM_HOST;
    if (env.MBM_PORT) fromEnv.port = Number(env.MBM_PORT);
    if (env.MBM_DATA_DIR) fromEnv.dataDir = env.MBM_DATA_DIR;
    if (env.MBM_WEB_ROOT) fromEnv.webRoot = env.MBM_WEB_ROOT;
    if (env.MBM_LOG_LEVEL) fromEnv.logLevel = env.MBM_LOG_LEVEL;
    if (env.MBM_SESSION_IDLE_MINUTES) fromEnv.sessionIdleMinutes = Number(env.MBM_SESSION_IDLE_MINUTES);
    if (env.MBM_AUTO_LOCK_MINUTES) fromEnv.autoLockMinutes = Number(env.MBM_AUTO_LOCK_MINUTES);
    if (env.MBM_TRANSFER_CONFIRM_MINUTES) fromEnv.transferConfirmMinutes = Number(env.MBM_TRANSFER_CONFIRM_MINUTES);
    if (env.MBM_BACKUP_HOURS) fromEnv.backupHours = Number(env.MBM_BACKUP_HOURS);
    if (env.MBM_BACKUP_KEEP) fromEnv.backupKeep = Number(env.MBM_BACKUP_KEEP);
    if (env.MBM_BANK_DIRECTORY_UPDATE) fromEnv.bankDirectoryUpdate = env.MBM_BANK_DIRECTORY_UPDATE !== "false";
    if (env.MBM_TRUST_PROXY) fromEnv.trustProxy = env.MBM_TRUST_PROXY === "true" ? true : env.MBM_TRUST_PROXY === "false" ? false : env.MBM_TRUST_PROXY;
    if (env.MBM_PASSWORD_NETWORKS) fromEnv.passwordNetworks = env.MBM_PASSWORD_NETWORKS.split(",").map((s) => s.trim()).filter(Boolean);
    if (env.MBM_PASSKEY_RP_ID) fromEnv.passkeyRpId = env.MBM_PASSKEY_RP_ID;
    if (env.MBM_ALLOWED_ORIGINS) fromEnv.allowedOrigins = env.MBM_ALLOWED_ORIGINS.split(",").map((s) => s.trim()).filter(Boolean);
    // Per connector: MBM_<NAME>_EMBEDDED=1 or MBM_<NAME>_SOCKET=<path>; they take precedence over config.yaml
    const connectors: Record<string, unknown> = { ...((fromFile as { connectors?: object }).connectors ?? {}) };
    let fromEnvConnectors = false;
    for (const [name, prefix, label] of [["fints", "MBM_FINTS", "FinTS"], ["enablebanking", "MBM_ENABLEBANKING", "Enable Banking"], ["vwbank", "MBM_VWBANK", "VW Bank"]] as const) {
        const flag = env[`${prefix}_EMBEDDED`];
        const socket = env[`${prefix}_SOCKET`];
        const embedded = flag === "1" || flag === "true";
        if (embedded && socket) throw new Error(`${prefix}_EMBEDDED and ${prefix}_SOCKET are both set: the ${label} connector is either embedded or on its socket, not both.`);
        if (embedded || socket) {
            connectors[name] = embedded ? { embedded: true } : { socket };
            fromEnvConnectors = true;
        } else if (name !== "fints" && (flag === "0" || flag === "false")) {
            // Switched off on purpose: the image mbm-server-full has it on (MBM_ENABLEBANKING_EMBEDDED=1, MBM_VWBANK_EMBEDDED=1)
            delete connectors[name];
            fromEnvConnectors = true;
        }
    }
    if (fromEnvConnectors) fromEnv.connectors = connectors;
    const config = ConfigSchema.parse({ ...fromFile, ...fromEnv });
    return { ...config, dataDir: path.resolve(cwd, config.dataDir), webRoot: config.webRoot ? path.resolve(cwd, config.webRoot) : "" };
}

export const testConfig = (overrides: Partial<Config> = {}): Config => ({ ...ConfigSchema.parse({}), logLevel: "fatal", bankDirectoryUpdate: false, ...overrides });
