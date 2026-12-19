// Checks passkey registrations and sign-ins (WebAuthn) with @simplewebauthn/server. Challenges live in
// memory only, five minutes, once each, and only for what and whom they were made.
//
// Attestation is not wanted: MBM trusts the passkey, not the maker of the device. A registration
// is therefore checked as format "none". The library would otherwise check the certificates of
// other formats and could load their revocation lists from the maker's server.

import { randomBytes } from "node:crypto";
import { verifyAuthenticationResponse, verifyRegistrationResponse, type AuthenticationResponseJSON, type RegistrationResponseJSON } from "@simplewebauthn/server";
import { decodeAttestationObject, decodeClientDataJSON, isoBase64URL, isoCBOR } from "@simplewebauthn/server/helpers";
import type { PasskeyAssertion, PasskeyRegistration } from "@mbm/shared";
import { AppError } from "../errors.js";
import type { PasskeyInfo } from "./keystore.js";

const CHALLENGE_MS = 5 * 60_000;
const MAX_CHALLENGES = 10_000;

/**
 * login:    sign in or unlock, nobody signed in yet
 * register: create a passkey in a session
 * prove:    the sign-in right after creating it, which brings the PRF output
 * confirm:  confirm a step in a session
 */
export type ChallengePurpose = "login" | "register" | "prove" | "confirm";

interface Pending {
    purpose: ChallengePurpose;
    deviceId: number | null;
    expires: number;
}

/** Where a check expects the browser to have been. */
export interface Expected {
    origins: string[];
    rpId: string;
}

const wrongPasskey = () => new AppError("unauthorized", "wrong_passkey", "Der Passkey wurde nicht erkannt.");
const expired = () => new AppError("unauthorized", "passkey_expired", "Die Anfrage ist abgelaufen. Bitte noch einmal.");

/** The challenge a response answers, read from its client data; null if unreadable. */
function challengeOf(clientDataJSON: string): string | null {
    try {
        return decodeClientDataJSON(clientDataJSON).challenge;
    } catch {
        return null;
    }
}

export class WebAuthn {
    private readonly pending = new Map<string, Pending>();

    constructor(private readonly now: () => number = Date.now) {}

    /** A new challenge (base64url, 32 bytes), bound to its purpose and, in a session, to it. */
    challenge(purpose: ChallengePurpose, deviceId: number | null = null): string {
        const now = this.now();
        for (const [k, v] of this.pending) if (v.expires < now) this.pending.delete(k);
        if (this.pending.size >= MAX_CHALLENGES) throw new AppError("too_many", "throttled", "Zu viele Anfragen. Bitte gleich noch einmal.");
        const challenge = randomBytes(32).toString("base64url");
        this.pending.set(challenge, { purpose, deviceId, expires: now + CHALLENGE_MS });
        return challenge;
    }

    /** Uses up the challenge of a response: once, for its purpose and session only. */
    private take(clientDataJSON: string, purpose: ChallengePurpose, deviceId: number | null): string {
        const challenge = challengeOf(clientDataJSON);
        if (!challenge) throw wrongPasskey();
        const p = this.pending.get(challenge);
        if (!p || p.expires < this.now() || p.purpose !== purpose || p.deviceId !== deviceId) throw expired();
        this.pending.delete(challenge);
        return challenge;
    }

    /** Checks a new passkey; returns its credential id and public key (base64url). */
    async registration(response: PasskeyRegistration, deviceId: number, expected: Expected): Promise<{ credentialId: string; publicKey: string }> {
        const challenge = this.take(response.response.clientDataJSON, "register", deviceId);
        let attestationObject: string;
        try {
            const authData = decodeAttestationObject(isoBase64URL.toBuffer(response.response.attestationObject)).get("authData");
            attestationObject = isoBase64URL.fromBuffer(isoCBOR.encode(new Map<string, unknown>([["fmt", "none"], ["attStmt", new Map()], ["authData", authData]]) as never));
        } catch {
            throw wrongPasskey();
        }
        let result: Awaited<ReturnType<typeof verifyRegistrationResponse>>;
        try {
            result = await verifyRegistrationResponse({
                response: { ...response, response: { ...response.response, attestationObject } } as RegistrationResponseJSON,
                expectedChallenge: challenge,
                expectedOrigin: expected.origins,
                expectedRPID: expected.rpId,
                requireUserVerification: true,
            });
        } catch {
            throw wrongPasskey();
        }
        if (!result.verified) throw wrongPasskey();
        const { credential } = result.registrationInfo;
        return { credentialId: credential.id, publicKey: isoBase64URL.fromBuffer(credential.publicKey) };
    }

    /**
     * Checks a sign-in with a passkey whose slot is known: signature, challenge, origin, relying
     * party and that the user was verified (biometrics or the device's PIN).
     */
    async assertion(response: PasskeyAssertion, slot: PasskeyInfo, purpose: ChallengePurpose, deviceId: number | null, expected: Expected): Promise<void> {
        const challenge = this.take(response.response.clientDataJSON, purpose, deviceId);
        if (response.id !== slot.credentialId) throw wrongPasskey();
        if (slot.rpId !== expected.rpId) throw new AppError("unauthorized", "wrong_passkey", "Dieser Passkey gehört zu einer anderen Adresse von MBM.");
        let verified: boolean;
        try {
            const result = await verifyAuthenticationResponse({
                response: response as AuthenticationResponseJSON,
                expectedChallenge: challenge,
                expectedOrigin: expected.origins,
                expectedRPID: expected.rpId,
                credential: { id: slot.credentialId, publicKey: isoBase64URL.toBuffer(slot.publicKey), counter: 0 },
                requireUserVerification: true,
            });
            verified = result.verified && result.authenticationInfo.userVerified;
        } catch {
            verified = false;
        }
        if (!verified) throw wrongPasskey();
    }
}

/** The PRF output a browser sends: exactly 32 bytes. */
export function prfBytes(prf: string): Buffer {
    const bytes = Buffer.from(prf, "base64url");
    if (bytes.length !== 32) throw new AppError("invalid", "invalid", "prf: 32 Bytes erwartet");
    return bytes;
}
