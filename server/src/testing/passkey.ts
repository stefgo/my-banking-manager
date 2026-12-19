// A passkey in software for tests: an ES256 key pair, and the PRF extension as an HMAC over a secret
// of its own (as an authenticator's hmac-secret). Builds registrations and sign-ins the way a browser
// sends them. Never a real device.

import { createHash, createHmac, generateKeyPairSync, randomBytes, sign, type KeyObject } from "node:crypto";
import { isoCBOR } from "@simplewebauthn/server/helpers";
import type { PasskeyAssertion, PasskeyRegistration } from "@mbm/shared";

const b64u = (b: Uint8Array | Buffer): string => Buffer.from(b).toString("base64url");

const UP = 0x01;
const UV = 0x04;
const AT = 0x40;

export interface PasskeyContext {
    origin?: string;
    rpId?: string;
}

export class SoftPasskey {
    readonly credentialId = randomBytes(16);
    private readonly privateKey: KeyObject;
    private readonly publicKey: KeyObject;
    private readonly prfSecret = randomBytes(32);

    constructor(private readonly ctx: Required<PasskeyContext> = { origin: "http://localhost", rpId: "localhost" }) {
        const pair = generateKeyPairSync("ec", { namedCurve: "P-256" });
        this.privateKey = pair.privateKey;
        this.publicKey = pair.publicKey;
    }

    get id(): string {
        return b64u(this.credentialId);
    }

    private cose(): Uint8Array {
        const jwk = this.publicKey.export({ format: "jwk" });
        return isoCBOR.encode(
            new Map<number, number | Uint8Array>([
                [1, 2],
                [3, -7],
                [-1, 1],
                [-2, Buffer.from(jwk.x!, "base64url")],
                [-3, Buffer.from(jwk.y!, "base64url")],
            ]) as never,
        );
    }

    private authData(flags: number, attested: boolean, rpId = this.ctx.rpId): Buffer {
        const parts = [createHash("sha256").update(rpId).digest(), Buffer.from([flags | (attested ? AT : 0)]), Buffer.from([0, 0, 0, 0])];
        if (attested) {
            const len = Buffer.alloc(2);
            len.writeUInt16BE(this.credentialId.length);
            parts.push(Buffer.alloc(16), len, this.credentialId, Buffer.from(this.cose()));
        }
        return Buffer.concat(parts);
    }

    private clientData(type: "webauthn.create" | "webauthn.get", challenge: string, origin = this.ctx.origin): Buffer {
        return Buffer.from(JSON.stringify({ type, challenge, origin, crossOrigin: false }));
    }

    /** The answer of `navigator.credentials.create()`; `fmt` "packed" brings a statement with a certificate. */
    register(challenge: string, opts: { fmt?: "none" | "packed"; origin?: string } = {}): PasskeyRegistration {
        const authData = this.authData(UP | UV, true);
        const clientDataJSON = this.clientData("webauthn.create", challenge, opts.origin);
        const attStmt =
            opts.fmt === "packed"
                ? new Map<string, unknown>([
                      ["alg", -7],
                      ["sig", sign("sha256", Buffer.concat([authData, createHash("sha256").update(clientDataJSON).digest()]), this.privateKey)],
                      ["x5c", [randomBytes(64)]],
                  ])
                : new Map();
        const attestationObject = isoCBOR.encode(new Map<string, unknown>([["fmt", opts.fmt ?? "none"], ["attStmt", attStmt], ["authData", authData]]) as never);
        return {
            id: this.id,
            rawId: this.id,
            type: "public-key",
            response: { clientDataJSON: b64u(clientDataJSON), attestationObject: b64u(attestationObject), transports: ["internal"] },
            clientExtensionResults: { prf: { enabled: true } },
        };
    }

    /** The answer of `navigator.credentials.get()`. `uv: false`: the user was not verified. */
    assert(challenge: string, opts: { uv?: boolean; origin?: string; rpId?: string; tamper?: boolean } = {}): PasskeyAssertion {
        const authData = this.authData(UP | (opts.uv === false ? 0 : UV), false, opts.rpId);
        const clientDataJSON = this.clientData("webauthn.get", challenge, opts.origin);
        const signature = sign("sha256", Buffer.concat([authData, createHash("sha256").update(clientDataJSON).digest()]), this.privateKey);
        if (opts.tamper) signature.writeUInt8(signature.readUInt8(10) ^ 0x01, 10);
        return {
            id: this.id,
            rawId: this.id,
            type: "public-key",
            response: { clientDataJSON: b64u(clientDataJSON), authenticatorData: b64u(authData), signature: b64u(signature) },
            clientExtensionResults: {},
        };
    }

    /** The PRF output for an input, as the browser hands it over (it hashes the input first). */
    prf(salt: string): string {
        const input = createHash("sha256").update(Buffer.concat([Buffer.from("WebAuthn PRF\0"), Buffer.from(salt, "base64url")])).digest();
        return b64u(createHmac("sha256", this.prfSecret).update(input).digest());
    }
}
