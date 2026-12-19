// Where a request comes from (plans/passkeys-prf.md): with `passwordNetworks` set, password, TOTP
// and recovery key work only from these networks; from everywhere else only a passkey signs in.
// The address is the client's as Fastify sees it: behind a reverse proxy only with `trustProxy`.

import { BlockList, isIPv4 } from "node:net";
import type { FastifyRequest } from "fastify";
import type { Config } from "../config.js";
import { AppError } from "../errors.js";

/** An IPv4 address written as IPv6 (`::ffff:192.168.1.5`) counts as IPv4. */
export function plainAddress(address: string): string {
    const m = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(address);
    return m ? m[1]! : address;
}

export interface Networks {
    /** False without `passwordNetworks`: every request may use the password. */
    restricted: boolean;
    contains(address: string): boolean;
}

export function networks(list: readonly string[]): Networks {
    const block = new BlockList();
    for (const entry of list) {
        const [address, prefix] = entry.trim().split("/") as [string, string | undefined];
        const type = isIPv4(address) ? "ipv4" : "ipv6";
        if (prefix === undefined) block.addAddress(address, type);
        else block.addSubnet(address, Number(prefix), type);
    }
    return {
        restricted: list.length > 0,
        contains(address) {
            const plain = plainAddress(address);
            try {
                return block.check(plain, isIPv4(plain) ? "ipv4" : "ipv6");
            } catch {
                return false;
            }
        },
    };
}

/** The proxy's header for internal requests, from "Name: value". */
function parseHeader(spec: string | undefined): { name: string; value: string } | null {
    if (!spec) return null;
    const i = spec.indexOf(":");
    return { name: spec.slice(0, i).trim().toLowerCase(), value: spec.slice(i + 1).trim() };
}

export interface Connection {
    /** `passwordNetworks` is set. */
    restricted: boolean;
    /** Address in `passwordNetworks` and, if configured, the proxy's header present. */
    internal: boolean;
    address: string;
}

export class NetworkPolicy {
    private readonly nets: Networks;
    private readonly header: { name: string; value: string } | null;

    constructor(config: Pick<Config, "passwordNetworks" | "internalHeader">) {
        this.nets = networks(config.passwordNetworks);
        this.header = parseHeader(config.internalHeader);
    }

    connection(request: FastifyRequest): Connection {
        const address = plainAddress(request.ip);
        const headerOk = !this.header || request.headers[this.header.name] === this.header.value;
        return { restricted: this.nets.restricted, internal: this.nets.contains(address) && headerOk, address };
    }

    /** Password, TOTP and recovery key are allowed for this request. */
    passwordAllowed(request: FastifyRequest): boolean {
        if (!this.nets.restricted) return true;
        return this.connection(request).internal;
    }

    /** Throws 403 `password_not_allowed` for a request from outside; before any key is derived. */
    requirePasswordAllowed(request: FastifyRequest): void {
        if (this.passwordAllowed(request)) return;
        throw new AppError("forbidden", "password_not_allowed", "Von außerhalb meldest du dich mit einem Passkey an.");
    }
}

/** The origin the browser shows for this request (default ports left out), behind a trusted proxy from its headers. */
export function ownOrigin(request: FastifyRequest): string {
    return new URL(`${request.protocol}://${request.host}`).origin;
}

/** The relying party id of passkeys: configured, or the host name the request names. */
export function rpIdOf(request: FastifyRequest, config: Pick<Config, "passkeyRpId">): string {
    return config.passkeyRpId ?? request.hostname;
}

/** Where a passkey check expects the browser: MBM's own origin (and `allowedOrigins`), its relying party. */
export function expectedFor(request: FastifyRequest, config: Pick<Config, "passkeyRpId" | "allowedOrigins">): { origins: string[]; rpId: string } {
    return { origins: [ownOrigin(request), ...config.allowedOrigins.map((o) => new URL(o).origin)], rpId: rpIdOf(request, config) };
}
