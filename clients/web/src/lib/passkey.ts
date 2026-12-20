// Passkeys in the browser (plans/passkeys-prf.md): navigator.credentials with the PRF extension, and
// the answers in the JSON form the server takes (binary fields base64url). The PRF output lives only
// in memory, until the request that needs it is sent; nothing is stored.

import { routes, type PasskeyAssertion, type PasskeyLoginOptions, type PasskeyRegisterOptions, type PasskeyRegistration } from "@mbm/shared";
import { call } from "./api";

const toB64u = (buf: ArrayBuffer | ArrayBufferView): string => {
    const bytes = buf instanceof ArrayBuffer ? new Uint8Array(buf) : new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength);
    let s = "";
    for (const b of bytes) s += String.fromCharCode(b);
    return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
};

const fromB64u = (s: string): Uint8Array<ArrayBuffer> => {
    const bin = atob(s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4));
    const out = new Uint8Array(new ArrayBuffer(bin.length));
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
};

/** The browser can use passkeys here (WebAuthn needs HTTPS or localhost). */
export function passkeysSupported(): boolean {
    return typeof window !== "undefined" && window.isSecureContext === true && typeof window.PublicKeyCredential === "function" && !!navigator.credentials;
}

/** A message for what the browser or the user refused; null for errors of another kind. */
export function passkeyErrorText(err: unknown): string | null {
    if (err instanceof PasskeyError) return err.message;
    if (!(err instanceof DOMException)) return null;
    if (err.name === "NotAllowedError" || err.name === "AbortError") return "Abgebrochen oder abgelaufen.";
    if (err.name === "InvalidStateError") return "Auf diesem Gerät gibt es schon einen Passkey für MBM.";
    if (err.name === "SecurityError") return "Passkeys gehen nur über HTTPS unter dem richtigen Namen von MBM.";
    return "Der Passkey hat nicht geklappt.";
}

export class PasskeyError extends Error {}

const NO_PRF_TEXT = "Dieser Passkey bzw. Browser kann MBM nicht entsperren (keine PRF-Erweiterung).";
// Signing in: perhaps a passkey from a failed attempt to add one was picked
const NO_PRF = `${NO_PRF_TEXT} Wähle einen Passkey, der unter Einstellungen → Profil → Passkeys steht.`;
// Adding: the device has stored the passkey already, the server has not
const NO_PRF_CREATE =
    `${NO_PRF_TEXT} Nicht jeder Passwort-Manager beherrscht sie. Lege den Passkey stattdessen im Browser ` +
    "bzw. im System (etwa im Schlüsselbund), auf dem Smartphone oder auf einem Sicherheitsschlüssel an. " +
    "Den eben angelegten Passkey nutzt MBM nicht: Lösche ihn dort, wo er gespeichert wurde.";

interface PrfResults {
    prf?: { enabled?: boolean; results?: { first?: ArrayBuffer | ArrayBufferView } };
}

function assertionJson(cred: PublicKeyCredential): PasskeyAssertion {
    const r = cred.response as AuthenticatorAssertionResponse;
    return {
        id: cred.id,
        rawId: toB64u(cred.rawId),
        type: "public-key",
        response: {
            clientDataJSON: toB64u(r.clientDataJSON),
            authenticatorData: toB64u(r.authenticatorData),
            signature: toB64u(r.signature),
            ...(r.userHandle ? { userHandle: toB64u(r.userHandle) } : {}),
        },
        // The PRF output goes separately; it never belongs in what is signed or logged
        clientExtensionResults: {},
        ...(cred.authenticatorAttachment ? { authenticatorAttachment: cred.authenticatorAttachment } : {}),
    };
}

/** navigator.credentials.get() with the PRF extension; returns the answer and the PRF output, if asked. */
async function getAssertion(opts: { challenge: string; rpId: string; timeout: number; allow?: string[]; prfSalt?: string }): Promise<{ assertion: PasskeyAssertion; prf: string | null }> {
    const cred = (await navigator.credentials.get({
        publicKey: {
            challenge: fromB64u(opts.challenge),
            rpId: opts.rpId,
            timeout: opts.timeout,
            userVerification: "required",
            allowCredentials: opts.allow?.map((id) => ({ type: "public-key" as const, id: fromB64u(id) })),
            extensions: opts.prfSalt ? ({ prf: { eval: { first: fromB64u(opts.prfSalt) } } } as AuthenticationExtensionsClientInputs) : undefined,
        },
    })) as PublicKeyCredential | null;
    if (!cred) throw new PasskeyError("Abgebrochen.");
    const first = (cred.getClientExtensionResults() as PrfResults).prf?.results?.first;
    return { assertion: assertionJson(cred), prf: first ? toB64u(first) : null };
}

/** Sign in or unlock with a passkey: the server opens the database with its PRF output. */
export async function signInWithPasskey(options?: PasskeyLoginOptions) {
    const o = options ?? (await call(routes.passkeyLoginOptions));
    const { assertion, prf } = await getAssertion({ challenge: o.challenge, rpId: o.rpId, timeout: o.timeout, prfSalt: o.prfSalt });
    if (!prf) throw new PasskeyError(NO_PRF);
    return call(routes.passkeyLogin, { body: { assertion, prf, client: "web" } });
}

/** A passkey answer to confirm a step in this session (in place of code and/or password). */
export async function passkeyProof(): Promise<{ passkey: PasskeyAssertion }> {
    const c = await call(routes.passkeyChallenge);
    const { assertion } = await getAssertion({ challenge: c.challenge, rpId: c.rpId, timeout: c.timeout, allow: c.allowCredentials });
    return { passkey: assertion };
}

/**
 * Creates a passkey and signs in with it right away, which brings the PRF output (some browsers give
 * it only then). Two prompts of the device.
 */
export async function createPasskey(o: PasskeyRegisterOptions): Promise<{ registration: PasskeyRegistration; assertion: PasskeyAssertion; prf: string }> {
    const cred = (await navigator.credentials.create({
        publicKey: {
            challenge: fromB64u(o.challenge),
            rp: o.rp,
            user: { id: fromB64u(o.user.id), name: o.user.name, displayName: o.user.displayName },
            pubKeyCredParams: [
                { type: "public-key", alg: -7 },
                { type: "public-key", alg: -8 },
                { type: "public-key", alg: -257 },
            ],
            timeout: o.timeout,
            attestation: "none",
            authenticatorSelection: { residentKey: "required", requireResidentKey: true, userVerification: "required" },
            excludeCredentials: o.excludeCredentials.map((id) => ({ type: "public-key" as const, id: fromB64u(id) })),
            extensions: { prf: {} } as AuthenticationExtensionsClientInputs,
        },
    })) as PublicKeyCredential | null;
    if (!cred) throw new PasskeyError("Abgebrochen.");
    // Without PRF the passkey could never open the database: better to stop here
    if ((cred.getClientExtensionResults() as PrfResults).prf?.enabled === false) throw new PasskeyError(NO_PRF_CREATE);
    const r = cred.response as AuthenticatorAttestationResponse;
    const registration: PasskeyRegistration = {
        id: cred.id,
        rawId: toB64u(cred.rawId),
        type: "public-key",
        response: {
            clientDataJSON: toB64u(r.clientDataJSON),
            attestationObject: toB64u(r.attestationObject),
            ...(typeof r.getTransports === "function" ? { transports: r.getTransports() } : {}),
        },
        clientExtensionResults: {},
        ...(cred.authenticatorAttachment ? { authenticatorAttachment: cred.authenticatorAttachment } : {}),
    };
    const { assertion, prf } = await getAssertion({ challenge: o.proveChallenge, rpId: o.rp.id, timeout: o.timeout, allow: [cred.id], prfSalt: o.prfSalt });
    if (!prf) throw new PasskeyError(NO_PRF_CREATE);
    return { registration, assertion, prf };
}
