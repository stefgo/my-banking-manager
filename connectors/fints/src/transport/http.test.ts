import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, describe, expect, it, vi } from "vitest";
import { isLocalAddress } from "./address.js";
import { httpTransport } from "./http.js";

let server: Server | undefined;
afterEach(async () => {
    vi.unstubAllGlobals();
    server?.closeAllConnections();
    await new Promise<void>((r) => (server ? server.close(() => r()) : r()));
    server = undefined;
});

async function serve(answer: Parameters<typeof createServer>[1]): Promise<string> {
    server = createServer(answer);
    await new Promise<void>((r) => server!.listen(0, "127.0.0.1", r));
    return `http://127.0.0.1:${(server.address() as AddressInfo).port}/`;
}
const ANSWER = Buffer.from("HNHBK:1:3+000000000020+300+0+1'").toString("base64");

describe("answers of the bank", () => {
    it("stops reading an answer without end", async () => {
        let sent = 0;
        let closed = false;
        const url = await serve((_req, res) => {
            const more = () => {
                while (!closed && res.write("A".repeat(64 * 1024))) sent += 64 * 1024;
            };
            res.on("drain", more).on("close", () => (closed = true));
            more();
        });
        await expect(httpTransport(url, { allowInsecure: true }).send(Buffer.from("x"))).rejects.toMatchObject({ kind: "too_large" });
        await vi.waitFor(() => expect(closed).toBe(true));
        expect(sent).toBeLessThan(40 * 1024 * 1024);
    });

    it("bounds all answers of a connection together", async () => {
        const url = await serve((_req, res) => void res.end(ANSWER));
        const t = httpTransport(url, { allowInsecure: true, maxTotalBytes: ANSWER.length * 2 + 1 });
        await t.send(Buffer.from("x"));
        await t.send(Buffer.from("x"));
        await expect(t.send(Buffer.from("x"))).rejects.toMatchObject({ kind: "too_large" });
    });

    it("names an answer that breaks off or stalls as what it is", async () => {
        const url = await serve((_req, res) => {
            res.writeHead(200, { "content-length": 1000 });
            res.write("abc");
            setTimeout(() => res.destroy(), 20);
        });
        await expect(httpTransport(url, { allowInsecure: true }).send(Buffer.from("x"))).rejects.toMatchObject({ kind: "network" });
        server!.removeAllListeners("request").on("request", (_req, res) => void res.write("abc"));
        await expect(httpTransport(url, { allowInsecure: true, timeoutMs: 150 }).send(Buffer.from("x"))).rejects.toMatchObject({ kind: "timeout" });
    });
});

describe("addresses in the own network", () => {
    const LOCAL = ["127.0.0.1", "10.1.2.3", "172.31.0.1", "192.168.178.1", "169.254.1.1", "100.64.0.1", "0.0.0.0", "255.255.255.255", "::", "::1", "fd00::1", "fe80::1%en0", "ff02::1", "::ffff:192.168.1.1", "::ffff:7f00:1", "64:ff9b::10.0.0.1"];
    const PUBLIC = ["193.99.144.80", "172.32.0.1", "100.128.0.1", "2a02:2e0:3fe:1001::1", "::ffff:193.99.144.80", "64:ff9b::193.99.144.80"];

    it("tells them from addresses on the internet", () => {
        expect(LOCAL.filter((a) => !isLocalAddress(a))).toEqual([]);
        expect(PUBLIC.filter(isLocalAddress)).toEqual([]);
    });

    const send = (options: Parameters<typeof httpTransport>[1], url = "https://bank.example.invalid/fints") => {
        const fetch = vi.fn(async () => new Response(ANSWER));
        vi.stubGlobal("fetch", fetch);
        return { fetch, answer: httpTransport(url, options).send(Buffer.from("x")) };
    };

    it("sends nothing there, also when only one of several addresses is local", async () => {
        const { fetch, answer } = send({ lookup: async () => ["193.99.144.80", "192.168.1.1"] });
        await expect(answer).rejects.toMatchObject({ kind: "local_address" });
        expect(fetch).not.toHaveBeenCalled();
        const literal = send({}, "https://[::1]/fints");
        await expect(literal.answer).rejects.toMatchObject({ kind: "local_address" });
        expect(literal.fetch).not.toHaveBeenCalled();
    });

    it("talks to the internet, and to the own network when allowed", async () => {
        const out = send({ lookup: async () => ["193.99.144.80"] });
        await out.answer;
        expect(out.fetch).toHaveBeenCalledOnce();
        const lookup = vi.fn(async () => ["192.168.1.1"]);
        const allowed = send({ lookup, allowLocal: true });
        await allowed.answer;
        expect(allowed.fetch).toHaveBeenCalledOnce();
        expect(lookup).not.toHaveBeenCalled();
    });

    it("counts a name without address as not reachable", async () => {
        await expect(send({ lookup: async () => Promise.reject(new Error("ENOTFOUND")) }).answer).rejects.toMatchObject({ kind: "network" });
    });
});
