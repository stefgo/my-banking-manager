// Where a request comes from: with `passwordNetworks` set, password, TOTP
// and recovery key work only from these networks; from everywhere else only a passkey signs in.
// The address is the client's as Fastify sees it: behind a reverse proxy only with `trustProxy`.

import { BlockList, isIPv4, isIPv6 } from "node:net";
import type { FastifyRequest } from "fastify";
import type { Config } from "../config.js";
import { AppError } from "../errors.js";

/** An IPv4 address written as IPv6 (`::ffff:192.168.1.5`) counts as IPv4. */
export function plainAddress(address: string): string {
    const m = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(address);
    return m ? m[1]! : address;
}

/**
 * What counts as one address for the limits of sign-in tries: an IPv4 address, or the /64 network of an
 * IPv6 address, since a single connection has all addresses of such a network to itself.
 */
export function limitKey(address: string): string {
    const plain = plainAddress(address);
    if (!isIPv6(plain)) return plain;
    const [head = "", tail] = plain.split("%")[0]!.toLowerCase().split("::");
    const parts = (s: string) => (s ? s.split(":") : []);
    const before = parts(head);
    // `::` stands for as many zero groups as are missing; a dotted IPv4 end counts as two
    const after = tail === undefined ? [] : parts(tail).flatMap((g) => (g.includes(".") ? ["0", "0"] : [g]));
    const groups = [...before, ...Array.from({ length: Math.max(0, 8 - before.length - after.length) }, () => "0"), ...after];
    return `${groups.slice(0, 4).map((g) => parseInt(g, 16).toString(16)).join(":")}::/64`;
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

export interface Connection {
    /** `passwordNetworks` is set. */
    restricted: boolean;
    /** Address in `passwordNetworks`. */
    internal: boolean;
    address: string;
}

export class NetworkPolicy {
    private readonly nets: Networks;

    constructor(config: Pick<Config, "passwordNetworks">) {
        this.nets = networks(config.passwordNetworks);
    }

    connection(request: FastifyRequest): Connection {
        const address = plainAddress(request.ip);
        return { restricted: this.nets.restricted, internal: this.nets.contains(address), address };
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
