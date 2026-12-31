import { z } from "zod";
import { AccessLevel, Role } from "../access.js";
import { Cents, Id, IsoDate, Name, Timestamp } from "./common.js";
import { ACTIVITY_REF_KINDS } from "../activity.js";
import { ActivityRetention } from "../settings.js";

/** Records an entry of the activity log brings along in the list. */
export const ACTIVITY_REFS_INLINE = 5;
import { ConnectorStatus } from "./bankaccess.js";
import { ClientKind, Theme } from "./profile.js";
import { PASSWORD_MIN } from "../limits.js";

/**
 * setup:  no key store yet, the installation has to be set up with its first user
 * locked: key store exists, the database waits for a user's password
 * ready:  database open
 */
export const ServerState = z.enum(["setup", "locked", "ready"]);
export type ServerState = z.infer<typeof ServerState>;

/** Level of the app API (shared/src/appApi.ts, APP_API). */
export const AppApiLevel = z.object({
    level: z.number().int().positive(),
    min: z.number().int().positive(),
});
export type AppApiLevel = z.infer<typeof AppApiLevel>;

/**
 * The apps read this answer from servers of every version, before they know whether they fit:
 * change it only by adding optional fields.
 */
export const StatusResponse = z.object({
    state: ServerState,
    /** Some user has a passkey: the sign-in shows "Mit Passkey anmelden". */
    passkeys: z.boolean(),
    /** Password, TOTP and recovery key are allowed for this connection (passwordNetworks). */
    passwordAllowed: z.boolean(),
    /**
     * Visible without sign-in on purpose: the web client is
     * delivered without sign-in as well, and its build (`webBuild`, the files) can be matched against the
     * public images, so leaving the version out would hide nothing. What keeps it from strangers is not
     * delivering MBM to them at all: home network, VPN or a sign-in at the proxy (docs/sicherheit.md).
     * The apps read it here before sign-in.
     */
    version: z.string(),
    /** Build of the web client the server delivers (null without one); a window with another reloads. */
    webBuild: z.string().nullable(),
    /** Appearance of the web client before sign-in (start value from the server's configuration). */
    webTheme: Theme,
    /** Level of the app API this server serves; optional for the apps, as servers before it lack it (level 0). */
    appApi: AppApiLevel.optional(),
    /**
     * Only while locked, and only for the browser whose session cookie came along: who is signed in, so
     * a reloaded window asks just for the password. Missing after a restart of the server.
     */
    lockedAs: z.object({ name: z.string() }).optional(),
});
export type StatusResponse = z.infer<typeof StatusResponse>;

/** Versions of all modules of this installation, for signed-in users only. */
export const VersionsResponse = z.object({
    server: z.string(),
    /** Build of the web client the server delivers (null without one). */
    webBuild: z.string().nullable(),
    /** The configured connectors; one that is not configured is missing. */
    connectors: z.array(ConnectorStatus),
    node: z.string(),
    sqlite: z.string(),
    /** Version of SQLite3 Multiple Ciphers, which encrypts the database. */
    sqliteCiphers: z.string(),
    /** Last applied migration of the database, e.g. "0017-booking-edits". */
    schema: z.string().nullable(),
});
export type VersionsResponse = z.infer<typeof VersionsResponse>;

/** A user's password also wraps the key of the database, so it has to be long. */
export const Password = z.string().min(PASSWORD_MIN, `Mindestens ${PASSWORD_MIN} Zeichen`).max(1024);

/** A new TOTP secret to scan; `setupToken` confirms it with the first code. */
export const TotpSetup = z.object({ setupToken: z.string(), secret: z.string(), uri: z.string() });

export const SetupRequest = z.object({
    name: Name,
    password: Password,
    defaultCategories: z.boolean().default(true).describe("Create the start tree of categories"),
    defaultAccountGroups: z.boolean().default(true).describe("Create the start tree of account groups"),
});
export const SetupResponse = z.object({
    recoveryKey: z.string().describe("Shown once; opens the database when a password is lost"),
    totp: TotpSetup.describe("The first user's second factor, confirmed with `confirmTotp`"),
});

/** A code from the authenticator app. */
export const TotpCode = z.string().regex(/^\d{6}$/, "6 Ziffern");

const RecoveryKey = z.string().min(1).max(200);

/** Password lost: the recovery key opens the database and sets a new password for the user. */
export const RecoverRequest = z.object({
    recoveryKey: RecoveryKey,
    name: z.string().trim().min(1),
    password: Password,
    resetTotp: z.boolean().default(false).describe("The phone is lost as well: answer with a new TOTP secret to confirm"),
});
export const RecoverResponse = z.object({
    ok: z.literal(true),
    totp: TotpSetup.optional().describe("With `resetTotp`; confirmed with `confirmTotp`. Until then the old secret stays valid"),
});

/** Phone lost, password known: password and recovery key together allow a new TOTP secret. */
export const RecoverTotpRequest = z.object({
    recoveryKey: RecoveryKey,
    name: z.string().trim().min(1),
    password: z.string().min(1).max(1024),
});

// ---------- Passkeys ----------

const Base64Url = z.string().max(16_384).regex(/^[A-Za-z0-9_-]*$/, "base64url");
const CredentialId = Base64Url.min(1).max(1024);
/** The PRF output of a passkey: 32 bytes, base64url. */
const Prf = Base64Url.length(43).describe("PRF output of the passkey, 32 bytes base64url");
const ExtensionResults = z.record(z.string(), z.unknown()).default({});

/** A WebAuthn sign-in (`PublicKeyCredential` with an assertion), its binary fields base64url. */
export const PasskeyAssertion = z.object({
    id: CredentialId,
    rawId: CredentialId,
    type: z.literal("public-key"),
    response: z.object({
        clientDataJSON: Base64Url,
        authenticatorData: Base64Url,
        signature: Base64Url,
        userHandle: Base64Url.optional(),
    }),
    clientExtensionResults: ExtensionResults,
    authenticatorAttachment: z.string().max(40).optional(),
});
export type PasskeyAssertion = z.infer<typeof PasskeyAssertion>;

/** A WebAuthn registration (`PublicKeyCredential` with an attestation), its binary fields base64url. */
export const PasskeyRegistration = z.object({
    id: CredentialId,
    rawId: CredentialId,
    type: z.literal("public-key"),
    response: z.object({
        clientDataJSON: Base64Url,
        attestationObject: Base64Url,
        transports: z.array(z.string().max(40)).max(10).optional(),
    }),
    clientExtensionResults: ExtensionResults,
    authenticatorAttachment: z.string().max(40).optional(),
});
export type PasskeyRegistration = z.infer<typeof PasskeyRegistration>;

/** For `navigator.credentials.get()`: sign in or unlock with any passkey of this installation. */
export const PasskeyLoginOptions = z.object({
    challenge: Base64Url,
    rpId: z.string(),
    prfSalt: Base64Url.describe("Input of the PRF extension (eval.first)"),
    timeout: z.number().int(),
});
export type PasskeyLoginOptions = z.infer<typeof PasskeyLoginOptions>;

export const PasskeyLoginRequest = z.object({
    assertion: PasskeyAssertion,
    prf: Prf,
    client: ClientKind.default("web"),
    deviceName: z.string().trim().max(80).optional(),
});

/** Adding a passkey opens the database like a new password: password and code. */
export const PasskeyRegisterOptionsRequest = z.object({ password: z.string().min(1).max(1024), code: TotpCode.describe("Code of the signed-in user") });

/** For `navigator.credentials.create()` and the sign-in right after it, which brings the PRF output. */
export const PasskeyRegisterOptions = z.object({
    challenge: Base64Url.describe("For create()"),
    proveChallenge: Base64Url.describe("For the get() right after it"),
    rp: z.object({ id: z.string(), name: z.string() }),
    user: z.object({ id: Base64Url, name: z.string(), displayName: z.string() }),
    prfSalt: Base64Url,
    excludeCredentials: z.array(CredentialId).describe("The user's passkeys: an authenticator that has one refuses"),
    timeout: z.number().int(),
});
export type PasskeyRegisterOptions = z.infer<typeof PasskeyRegisterOptions>;

export const AddPasskeyRequest = z.object({ name: Name, registration: PasskeyRegistration, assertion: PasskeyAssertion.describe("Answer to proveChallenge"), prf: Prf });

export const Passkey = z.object({
    id: Id,
    name: z.string(),
    createdAt: Timestamp,
    lastUsedAt: Timestamp.nullable(),
    /** Opens the user's bank logins; false after the password was set by someone else. */
    userKey: z.boolean(),
});
export type Passkey = z.infer<typeof Passkey>;

export const RenamePasskeyRequest = z.object({ name: Name });

/** For confirming a step in a session with one of the own passkeys. */
export const PasskeyChallenge = z.object({ challenge: Base64Url, rpId: z.string(), allowCredentials: z.array(CredentialId), timeout: z.number().int() });
export type PasskeyChallenge = z.infer<typeof PasskeyChallenge>;

/** A passkey of the signed-in user in place of code and/or password (answer to passkeyChallenge). */
export const PasskeyProof = z.object({ passkey: PasskeyAssertion });
const ConfirmPassword = z.string().min(1).max(1024);
/** The current code from the authenticator app, or a passkey. */
export const CodeProof = z.union([z.object({ code: TotpCode.describe("Code of the signed-in user") }), PasskeyProof]);
/** The password, or a passkey. */
export const PasswordProof = z.union([z.object({ password: ConfirmPassword.describe("Password of the signed-in user") }), PasskeyProof]);
/** Password and code, or a passkey. */
export const PasswordCodeProof = z.union([z.object({ password: ConfirmPassword, code: TotpCode }), PasskeyProof]);

/** How the server sees this connection: for checking proxy and passwordNetworks. */
export const Connection = z.object({
    restricted: z.boolean().describe("passwordNetworks is set"),
    internal: z.boolean().describe("Password, TOTP and recovery key are allowed from here"),
    address: z.string().describe("The client address the server sees"),
});

/** A backup of key store and database below <dataDir>/backups/. */
export const BackupInfo = z.object({
    name: z.string().describe("Its directory below backups/: JJJJ-MM-TT-hhmmss in UTC"),
    at: Timestamp.describe("When it was made"),
    bytes: z.number().int().min(0).describe("Size of its files"),
});
export type BackupInfo = z.infer<typeof BackupInfo>;

export const BackupsResponse = z.object({
    hours: z.number().int().min(0).describe("A backup every so many hours (backupHours); 0 = by hand only"),
    keep: z.number().int().min(1).describe("How many backups stay (backupKeep)"),
    backups: z.array(BackupInfo).describe("Newest first"),
});
export type BackupsResponse = z.infer<typeof BackupsResponse>;

export const NewRecoveryKeyRequest = PasswordCodeProof;

/** Changing the own second factor: the password, and the current code or, without the phone, the recovery key; or a passkey. */
export const StartTotpChangeRequest = z.union([
    z.object({ password: z.string().min(1).max(1024), code: TotpCode }),
    z.object({ password: z.string().min(1).max(1024), recoveryKey: RecoveryKey }),
    PasskeyProof,
]);
export const ConfirmTotpChangeRequest = z.object({ setupToken: z.string().min(1), code: TotpCode.describe("First code of the new secret") });

/** Confirms a sensitive step with the signed-in user's current code from the authenticator app, or a passkey. */
export const ConfirmCodeRequest = CodeProof;
/** Confirms a step with the signed-in user's password, or a passkey. */
export const ConfirmPasswordRequest = PasswordProof;
export const RecoveryKeyResponse = z.object({ recoveryKey: z.string().describe("Shown once") });

// ---------- Users and sign-in ----------

export const Me = z.object({
    id: Id,
    name: z.string(),
    role: Role,
    deviceId: Id,
    /** Locked after inactivity: the client shows only the password prompt. */
    sessionLocked: z.boolean(),
    /** Minutes without input until the session locks (from config.yaml); 0 = never. */
    sessionIdleMinutes: z.number().int().min(0),
}).meta({ id: "Me" });
export type Me = z.infer<typeof Me>;

export const LoginRequest = z.object({
    name: z.string().trim().min(1),
    password: z.string().min(1),
    code: TotpCode.optional(),
    client: ClientKind.default("web"),
    deviceName: z.string().trim().max(80).optional(),
});

/**
 * ok:            signed in (web: session cookie is set; macOS: token in the answer), or the
 *                existing session of this user goes on (no code needed, no new cookie)
 * code_required: password right, the TOTP code is missing; a locked server stays locked
 * totp_setup:    password right, the user has no TOTP yet: scan the secret, then confirm
 */
export const LoginResponse = z.discriminatedUnion("status", [
    z.object({ status: z.literal("ok"), user: Me, token: z.string().optional() }),
    z.object({ status: z.literal("code_required") }),
    TotpSetup.extend({ status: z.literal("totp_setup") }),
]);

export const TotpConfirmRequest = z.object({
    setupToken: z.string().min(1),
    code: TotpCode,
    client: ClientKind.default("web"),
    deviceName: z.string().trim().max(80).optional(),
});

export const User = z.object({
    id: Id,
    name: z.string(),
    role: Role,
    totpActive: z.boolean(),
    createdAt: Timestamp,
    lastLoginAt: Timestamp.nullable(),
});
export type User = z.infer<typeof User>;

/** The level of a member on one account; accounts left out are not theirs to see. */
const AccountLevel = z.object({ accountId: Id, level: AccessLevel });
export const CreateUserRequest = z
    .object({ name: Name, password: Password, role: Role.default("member"), accounts: z.array(AccountLevel).max(1000).default([]).describe("Levels of a member; an administrator has none") })
    .and(CodeProof);

/** The level of one user on one account. */
export const AccessGrant = z.object({ userId: Id, accountId: Id, level: AccessLevel });
export type AccessGrant = z.infer<typeof AccessGrant>;
export const SetUserAccessRequest = z
    .object({ role: Role, accounts: z.array(AccountLevel).max(1000).describe("All levels of the member; what is left out is withdrawn. Without meaning for an administrator") })
    .and(CodeProof);
export const SetAccountAccessRequest = z
    .object({ users: z.array(z.object({ userId: Id, level: AccessLevel })).max(1000).describe("All members with access to the account; what is left out is withdrawn") })
    .and(CodeProof);
export const ChangePasswordRequest = z.object({ current: z.string().min(1), next: Password, code: TotpCode.describe("Code of the signed-in user") });
export const SetPasswordRequest = z.object({ password: Password }).and(CodeProof);

export const Device = z.object({
    id: Id,
    userId: Id,
    name: z.string(),
    kind: z.enum(["web", "device"]),
    createdAt: Timestamp,
    lastSeenAt: Timestamp.nullable(),
    current: z.boolean(),
});
export type Device = z.infer<typeof Device>;

export const StartPairingRequest = z.object({ name: Name.describe("Name of the new device") }).and(CodeProof);
export const StartPairingResponse = z.object({
    code: z.string().describe("Shown once, as a QR code; works once"),
    validSeconds: z.number().int().positive().describe("How long the code works"),
});
export const PairRequest = z.object({ code: z.string().trim().min(1).max(200).describe("The pairing code the web client shows") });
export const PairResponse = z.object({ user: Me, token: z.string().describe("The device token, only here") });

export const ActivityRefKind = z.enum(ACTIVITY_REF_KINDS);
export type ActivityRefKind = z.infer<typeof ActivityRefKind>;
export const ActivityAccount = z
    .object({
        ident: z.string().nullable().describe("Ident of the account; null: not known (entries of earlier versions) or not visible to the signed-in user"),
        name: z.string().describe("As the signed-in user calls it; of an account that is gone the name at the time"),
    })
    .describe("An account the log names");
export type ActivityAccount = z.infer<typeof ActivityAccount>;
export const ActivityValue = z.union([z.string(), z.number(), z.boolean(), z.null(), ActivityAccount]);
export type ActivityValue = z.infer<typeof ActivityValue>;
export const ActivityChange = z.object({ field: z.string().describe("See ACTIVITY_FIELDS"), before: ActivityValue, after: ActivityValue });
export type ActivityChange = z.infer<typeof ActivityChange>;
export const ActivitySnapshot = z
    .object({
        account: ActivityAccount.optional(),
        bookingDate: IsoDate.optional(),
        amount: Cents.optional(),
        counterparty: z.string().optional(),
        name: z.string().optional().describe("Name of a record other than a booking, e.g. the file of an import"),
    })
    .describe("The record as it was at the time of the entry, raw values");
export type ActivitySnapshot = z.infer<typeof ActivitySnapshot>;

export const ActivityRef = z.object({
    kind: ActivityRefKind,
    id: Id,
    accountId: Id.nullable().describe("Account of a booking or import, while it exists"),
    state: z.enum(["live", "deleted", "gone"]).describe("deleted: a booking the user deleted; gone: the record no longer exists"),
    snapshot: ActivitySnapshot,
    changes: z.array(ActivityChange),
});
export type ActivityRef = z.infer<typeof ActivityRef>;

export const ActivityEntry = z.object({
    id: Id,
    createdAt: Timestamp,
    userId: Id.nullable(),
    userName: z.string().nullable(),
    action: z.string(),
    target: z.string().nullable(),
    targetIdent: z.string().nullable().describe("The target is this account"),
    details: z.string().nullable(),
    refCount: z.number().int().describe("Records the entry names"),
    refs: z.array(ActivityRef).describe(`The first ${ACTIVITY_REFS_INLINE} of them; all through activityRefs`),
});
export type ActivityEntry = z.infer<typeof ActivityEntry>;
export const ActivityQuery = z
    .object({
        limit: z.coerce.number().int().min(1).max(500).default(100),
        kind: ActivityRefKind.optional(),
        ref: z.coerce.number().int().positive().optional().describe("With kind: only entries that name this record"),
    })
    .refine((q) => (q.kind === undefined) === (q.ref === undefined), { message: "kind und ref nur zusammen" });

export const ActivitySettings = z.object({ retention: ActivityRetention });
export type ActivitySettings = z.infer<typeof ActivitySettings>;
export const SetActivitySettingsRequest = z.object({ retention: ActivityRetention }).and(PasswordProof);
export const ActivityRetentionQuery = z.object({ months: z.coerce.number().int().positive().optional().describe("Without: for good") });
export const ActivityRetentionPreview = z.object({ removed: z.number().int().describe("Entries a retention of this many months removes now") });
