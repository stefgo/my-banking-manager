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
/** Open challenges of one address or one session; the next one replaces its oldest. */
export const MAX_CHALLENGES_EACH = 20;
/** Open challenges for signing in, and as many again in sessions; beyond, the oldest go. */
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
    /** Whose place it takes: the session, or the address of somebody not signed in. */
    holder: string;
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
    /**
     * Open challenges, oldest first. Those of sessions have places of their own: whoever asks for
     * challenges without signing in never takes one from a session.
     */
    private readonly signingIn = new Map<string, Pending>();
    private readonly inSession = new Map<string, Pending>();

    constructor(
        private readonly now: () => number = Date.now,
        private readonly maxChallenges = MAX_CHALLENGES,
    ) {}

    /** A new challenge (base64url, 32 bytes) to sign in, for somebody at `address` (see limitKey). */
    loginChallenge(address: string): string {
        return this.add(this.signingIn, { purpose: "login", deviceId: null, holder: address });
    }

    /** A new challenge bound to its purpose and to the session. */
    challenge(purpose: Exclude<ChallengePurpose, "login">, deviceId: number): string {
        return this.add(this.inSession, { purpose, deviceId, holder: String(deviceId) });
    }

    /** Never refuses: a full place gives up its oldest challenge, first that of the same holder. */
    private add(places: Map<string, Pending>, p: Omit<Pending, "expires">): string {
        const now = this.now();
        const own: string[] = [];
        for (const [k, v] of places) {
            if (v.expires < now) places.delete(k);
            else if (v.holder === p.holder) own.push(k);
        }
        for (const k of own.slice(0, Math.max(0, own.length - MAX_CHALLENGES_EACH + 1))) places.delete(k);
        for (const k of places.keys()) {
            if (places.size < this.maxChallenges) break;
            places.delete(k);
        }
        const challenge = randomBytes(32).toString("base64url");
        places.set(challenge, { ...p, expires: now + CHALLENGE_MS });
        return challenge;
    }

    /** Uses up the challenge of a response: once, for its purpose and session only. */
    private take(clientDataJSON: string, purpose: ChallengePurpose, deviceId: number | null): string {
        const challenge = challengeOf(clientDataJSON);
        if (!challenge) throw wrongPasskey();
        const places = deviceId === null ? this.signingIn : this.inSession;
        const p = places.get(challenge);
        if (!p || p.expires < this.now() || p.purpose !== purpose || p.deviceId !== deviceId) throw expired();
        places.delete(challenge);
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
