// FinTS over HTTPS: one POST per message, body Base64-encoded (filter "MIM" in HIKOM).
// Nothing of the content is logged here or anywhere else.

import { AnswerTooLargeError, MAX_ANSWER_BYTES, readAnswer } from "@mbm/shared";
import { isLocalAddress, systemLookup, type Lookup } from "./address.js";

export interface Transport {
    send(message: Uint8Array): Promise<Uint8Array>;
}

export type TransportErrorKind = "timeout" | "network" | "http" | "invalid" | "too_large" | "local_address";

export class FintsTransportError extends Error {
    constructor(
        readonly kind: TransportErrorKind,
        message: string,
        readonly status?: number,
    ) {
        super(message);
        this.name = "FintsTransportError";
    }
}

export interface HttpOptions {
    timeoutMs?: number;
    /** Plain HTTP, only for the simulated bank in tests. */
    allowInsecure?: boolean;
    /** Addresses in the own network as well (MBM_FINTS_PRIVATE_ADDRESSES=1). */
    allowLocal?: boolean;
    /** For tests: how to find the addresses of a host, and the upper bounds. */
    lookup?: Lookup;
    maxAnswerBytes?: number;
    maxTotalBytes?: number;
}

/** All answers of one connection together: many large parts would fill the memory as well. */
const MAX_TOTAL_BYTES = 100 * 1024 * 1024;

function noAnswer(e: unknown): FintsTransportError {
    const timeout = e instanceof Error && (e.name === "TimeoutError" || e.name === "AbortError");
    return new FintsTransportError(timeout ? "timeout" : "network", timeout ? "The bank did not answer in time" : "The bank could not be reached");
}

export function httpTransport(url: string, options: HttpOptions = {}): Transport {
    const target = new URL(url);
    if (target.protocol !== "https:" && !(options.allowInsecure && target.protocol === "http:")) {
        throw new FintsTransportError("invalid", "FinTS address must use HTTPS");
    }
    const timeoutMs = options.timeoutMs ?? 60_000;
    const maxAnswer = options.maxAnswerBytes ?? MAX_ANSWER_BYTES;
    let left = options.maxTotalBytes ?? MAX_TOTAL_BYTES;
    // The simulated bank of the tests runs on this computer
    let checked = !!(options.allowLocal || options.allowInsecure);

    /** Before the first message, so that neither login name nor PIN leave for a wrong place. */
    async function checkAddress(): Promise<void> {
        let addresses: string[];
        try {
            addresses = await (options.lookup ?? systemLookup)(target.hostname.replace(/^\[|\]$/g, ""));
        } catch (e) {
            throw noAnswer(e);
        }
        if (addresses.some(isLocalAddress)) throw new FintsTransportError("local_address", "The FinTS address lies in the own network");
        checked = true;
    }

    return {
        async send(message) {
            if (!checked) await checkAddress();
            let res: Response;
            try {
                res = await fetch(target, {
                    method: "POST",
                    headers: { "content-type": "text/plain; charset=us-ascii" },
                    body: Buffer.from(message).toString("base64"),
                    signal: AbortSignal.timeout(timeoutMs),
                    redirect: "error",
                });
            } catch (e) {
                throw noAnswer(e);
            }
            if (!res.ok) throw new FintsTransportError("http", `The bank answered with HTTP ${res.status}`, res.status);
            let body: Buffer;
            try {
                body = await readAnswer(res, Math.min(maxAnswer, left));
            } catch (e) {
                if (e instanceof AnswerTooLargeError) throw new FintsTransportError("too_large", "The bank's answer is too large");
                throw noAnswer(e);
            }
            left -= body.length;
            return decodeBody(body);
        },
    };
}

/** Base64 as agreed; a few servers answer unencoded, which starts with the message header. */
export function decodeBody(body: Buffer): Buffer {
    const raw = body.toString("latin1");
    if (raw.startsWith("HNHBK:")) return body;
    const compact = raw.replace(/\s+/g, "");
    if (!/^[A-Za-z0-9+/]*={0,2}$/.test(compact)) throw new FintsTransportError("invalid", "The bank's answer is not Base64");
    const decoded = Buffer.from(compact, "base64");
    if (!decoded.toString("latin1").startsWith("HNHBK:")) throw new FintsTransportError("invalid", "The bank's answer is not a FinTS message");
    return decoded;
}
