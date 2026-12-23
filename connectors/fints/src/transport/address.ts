// Which addresses the connector talks to: banks on the internet. Every user may enter a FinTS
// address, so without this check the server could be sent into its own network.

import { lookup as dnsLookup } from "node:dns/promises";
import { BlockList, isIPv4 } from "node:net";

/** The addresses of a host name; for a literal address, that one. */
export type Lookup = (host: string) => Promise<string[]>;

export const systemLookup: Lookup = async (host) => (await dnsLookup(host, { all: true })).map((a) => a.address);

const local = new BlockList();
for (const [net, prefix] of [
    ["0.0.0.0", 8],
    ["10.0.0.0", 8],
    ["100.64.0.0", 10], // carrier NAT, also VPNs such as Tailscale
    ["127.0.0.0", 8],
    ["169.254.0.0", 16],
    ["172.16.0.0", 12],
    ["192.0.0.0", 24],
    ["192.168.0.0", 16],
    ["198.18.0.0", 15],
    ["224.0.0.0", 4],
    ["240.0.0.0", 4],
] as const) local.addSubnet(net, prefix, "ipv4");
for (const [net, prefix] of [
    ["::", 127], // unspecified and loopback
    ["fc00::", 7],
    ["fe80::", 9], // link local, and the former site local
    ["ff00::", 8],
] as const) local.addSubnet(net, prefix, "ipv6");

const nat64 = new BlockList();
nat64.addSubnet("64:ff9b::", 96, "ipv6");

/** The IPv4 address in the last 32 bits of an IPv6 address. */
function embeddedIPv4(ip: string): string {
    // URL writes every IPv6 address in the same short form, without a dotted part
    const groups = new URL(`http://[${ip}]/`).hostname.slice(1, -1).split(":").slice(-2);
    const [high, low] = groups.map((g) => parseInt(g || "0", 16)) as [number, number];
    return [high >> 8, high & 255, low >> 8, low & 255].join(".");
}

/** Private, loopback, link-local or otherwise not on the internet; also as IPv4 inside IPv6. */
export function isLocalAddress(address: string): boolean {
    if (isIPv4(address)) return local.check(address, "ipv4");
    const ip = address.split("%")[0]!;
    if (nat64.check(ip, "ipv6") || /^::ffff:/i.test(ip)) return local.check(embeddedIPv4(ip), "ipv4");
    return local.check(ip, "ipv6");
}
