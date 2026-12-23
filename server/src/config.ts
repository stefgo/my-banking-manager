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

const CONNECTORS = ["fints", "enablebanking", "vwbank"];
/** Names Fastify knows for private networks, besides addresses. */
const PROXY_NAMES = ["loopback", "linklocal", "uniquelocal"];

// Strict on every level: a misspelt protection must stop the start, not stay without effect
const ConfigSchema = z.strictObject({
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
    trustProxy: z
        .union([z.boolean(), z.string()])
        .refine((v) => typeof v === "boolean" || v.split(",").every((s) => PROXY_NAMES.includes(s.trim()) || Network.safeParse(s).success), "erwartet true, false oder Adressen und Netze, mit Komma getrennt (z. B. 172.16.0.0/12)")
        .default(false),
    /**
     * Further addresses whose pages may send requests that change something, e.g.
     * "https://mbm.example.org". MBM's own address (Host, behind a trusted proxy X-Forwarded-Host)
     * is always allowed; only needed when a proxy passes neither.
     */
    allowedOrigins: z
        .array(z.string().url().refine((u) => /^https?:$/.test(new URL(u).protocol), "nur http:// oder https://"))
        .default([]),
    /**
     * Networks from which password, TOTP and recovery key are allowed; from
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
        .strictObject({ web: ProfileDefaults.strict().prefault({}), macos: ProfileDefaults.strict().prefault({}), ios: ProfileDefaults.strict().prefault({}) })
        .prefault({}),
    /** A backup of key store and database into <dataDir>/backups/ every so many hours; 0 = none (by hand only). */
    backupHours: z.number().int().min(0).max(8760).default(24),
    /** How many backups stay, those by hand included; the oldest beyond go. */
    backupKeep: z.number().int().min(1).max(1000).default(7),
    logLevel: z.enum(["fatal", "error", "warn", "info", "debug", "trace"]).default("info"),
    /**
     * Connectors by name ("fints", "enablebanking", "vwbank"): each reachable on its Unix socket, or (image
     * mbm-server-full) embedded in the server's process.
     */
    connectors: z
        .record(z.string(), ConnectorConfig)
        .superRefine((c, ctx) => {
            const keys = Object.keys(c).filter((k) => !CONNECTORS.includes(k));
            if (keys.length) ctx.addIssue({ code: "unrecognized_keys", keys, input: c });
        })
        .default({}),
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

/** The configuration cannot be used; one German sentence per problem, for whoever runs the server. */
export class ConfigError extends Error {
    constructor(readonly problems: string[]) {
        super(problems.join("\n"));
        this.name = "ConfigError";
    }
}

/** One value or list from the environment; an empty variable counts as not set (Compose passes `${NAME:-}` like that). */
function envReader(env: NodeJS.ProcessEnv) {
    const YES = ["1", "true", "yes", "on"];
    const NO = ["0", "false", "no", "off"];
    const flagOf = (value: string) => (YES.includes(value.trim().toLowerCase()) ? true : NO.includes(value.trim().toLowerCase()) ? false : undefined);
    return {
        flag(name: string): boolean | undefined {
            const value = env[name];
            if (!value) return undefined;
            const flag = flagOf(value);
            if (flag === undefined) throw new ConfigError([`${name}: erwartet ${YES.join(", ")} oder ${NO.join(", ")}.`]);
            return flag;
        },
        list(name: string): string[] | undefined {
            const value = env[name];
            if (!value) return undefined;
            const entries = value.split(",").map((s) => s.trim()).filter(Boolean);
            if (!entries.length) throw new ConfigError([`${name}: Die Liste hat keinen Eintrag. Lass die Variable weg, wenn sie nicht gelten soll.`]);
            return entries;
        },
        /** "1" stays text and is refused: it could mean "trust everybody" or "one proxy in front". */
        proxy(name: string): boolean | string | undefined {
            const value = env[name];
            if (!value) return undefined;
            return value.trim().toLowerCase() === "true" ? true : flagOf(value) === false ? false : value;
        },
    };
}

/** Variables MBM, its connectors, Compose and the local tools know. */
const KNOWN_ENV = /^MBM_(HOST|PORT|CONFIG|DATA_DIR|WEB_ROOT|LOG_LEVEL|SESSION_IDLE_MINUTES|AUTO_LOCK_MINUTES|TRANSFER_CONFIRM_MINUTES|BACKUP_HOURS|BACKUP_KEEP|BANK_DIRECTORY_UPDATE|TRUST_PROXY|PASSWORD_NETWORKS|PASSKEY_RP_ID|ALLOWED_ORIGINS|VERSION|LISTEN|RECORD_TOPICS|PAIR|IMAGE_\w+|EB_\w+|TEST_\w+|VWBANK_DAYS|FINTS_(EMBEDDED|SOCKET|PRODUCT_ID|PRODUCT_VERSION|PRIVATE_ADDRESSES|TRACE|OFFICIAL)|(ENABLEBANKING|VWBANK)_(EMBEDDED|SOCKET))$/;

/** Names of MBM_ variables nobody reads, probably misspelt. */
export const unknownEnv = (env = process.env): string[] => Object.keys(env).filter((name) => name.startsWith("MBM_") && !KNOWN_ENV.test(name)).sort();

function problemOf(issue: z.core.$ZodIssue): string {
    const at = issue.path.join(".");
    if (issue.code === "unrecognized_keys") return `Unbekannte Einstellung ${issue.keys.map((k) => `„${[...issue.path, k].join(".")}“`).join(", ")}. Bitte die Schreibweise prüfen oder den Eintrag entfernen.`;
    return `${at || "config.yaml"}: ${issue.message}`;
}

/** Reads `config.yaml` (path in MBM_CONFIG), then environment variables MBM_PORT, MBM_DATA_DIR, … */
export function loadConfig(env = process.env, cwd = process.cwd()): Config {
    const file = env.MBM_CONFIG ?? path.join(cwd, "config.yaml");
    let fromFile: unknown;
    try {
        fromFile = existsSync(file) ? (parse(readFileSync(file, "utf8")) ?? {}) : {};
    } catch (e) {
        throw new ConfigError([`${file} ist nicht lesbar: ${e instanceof Error ? e.message : String(e)}`]);
    }
    if (typeof fromFile !== "object" || fromFile === null || Array.isArray(fromFile)) throw new ConfigError([`${file}: erwartet Einstellungen der Form „name: wert“.`]);
    const read = envReader(env);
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
    for (const [key, value] of [
        ["bankDirectoryUpdate", read.flag("MBM_BANK_DIRECTORY_UPDATE")],
        ["trustProxy", read.proxy("MBM_TRUST_PROXY")],
        ["passwordNetworks", read.list("MBM_PASSWORD_NETWORKS")],
        ["allowedOrigins", read.list("MBM_ALLOWED_ORIGINS")],
    ] as const) {
        if (value !== undefined) fromEnv[key] = value;
    }
    if (env.MBM_PASSKEY_RP_ID) fromEnv.passkeyRpId = env.MBM_PASSKEY_RP_ID;
    // Per connector: MBM_<NAME>_EMBEDDED=1 or MBM_<NAME>_SOCKET=<path>; they take precedence over config.yaml
    const connectors: Record<string, unknown> = { ...((fromFile as { connectors?: object }).connectors ?? {}) };
    let fromEnvConnectors = false;
    for (const [name, prefix, label] of [["fints", "MBM_FINTS", "FinTS"], ["enablebanking", "MBM_ENABLEBANKING", "Enable Banking"], ["vwbank", "MBM_VWBANK", "VW Bank"]] as const) {
        const embedded = read.flag(`${prefix}_EMBEDDED`);
        const socket = env[`${prefix}_SOCKET`];
        if (embedded && socket) throw new ConfigError([`${prefix}_EMBEDDED und ${prefix}_SOCKET sind beide gesetzt: Der Konnektor für ${label} ist entweder eingebaut oder am Socket, nicht beides.`]);
        if (embedded || socket) {
            connectors[name] = embedded ? { embedded: true } : { socket };
            fromEnvConnectors = true;
        } else if (name !== "fints" && embedded === false) {
            // Switched off on purpose: the image mbm-server-full has it on (MBM_ENABLEBANKING_EMBEDDED=1, MBM_VWBANK_EMBEDDED=1)
            delete connectors[name];
            fromEnvConnectors = true;
        }
    }
    if (fromEnvConnectors) fromEnv.connectors = connectors;
    const parsed = ConfigSchema.safeParse({ ...fromFile, ...fromEnv }, { error: z.locales.de().localeError });
    if (!parsed.success) throw new ConfigError(parsed.error.issues.map(problemOf));
    const config = parsed.data;
    return { ...config, dataDir: path.resolve(cwd, config.dataDir), webRoot: config.webRoot ? path.resolve(cwd, config.webRoot) : "" };
}

export const testConfig = (overrides: Partial<Config> = {}): Config => ({ ...ConfigSchema.parse({}), logLevel: "fatal", bankDirectoryUpdate: false, backupHours: 0, ...overrides });
