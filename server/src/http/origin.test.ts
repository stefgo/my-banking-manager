import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { routes, type RouteDef } from "@mbm/shared";
import { createTestApp, setUpSignedIn, type TestApp } from "../testing/testApp.js";

let t: TestApp;
let session = "";

beforeEach(async () => {
    t = await createTestApp({ allowedOrigins: ["https://mbm.example.org"] });
    ({ session } = await setUpSignedIn(t));
});
afterEach(() => t.close());

const FOREIGN = "http://other.localhost";
const send = (method: string, url: string, origin?: string) => t.app.inject({ method: method as "GET", url, headers: { cookie: session, host: "localhost", ...(origin ? { origin } : {}) } });
/** The same address as written, and with an encoded letter, which the router reads alike. */
const spellings = (url: string) => [url, url.replace("/api/", "/%61pi/"), url.replace("/api/", "/ap%69/")];

describe("requests of another page", () => {
    it("change nothing, however the address is written", async () => {
        const writing = (Object.values(routes) as RouteDef[]).filter((r) => r.method !== "GET");
        expect(writing.length).toBeGreaterThan(50);
        for (const r of writing) {
            for (const url of spellings(r.path.replace(/:\w+/g, "1"))) {
                const res = await send(r.method, url, FOREIGN);
                expect([r.method, url, res.statusCode, (res.json() as { error: string }).error]).toEqual([r.method, url, 403, "foreign_origin"]);
            }
        }
        expect(t.vault.state()).toBe("ready");
    });

    it("do not open the channel of events", async () => {
        for (const url of [...spellings("/api/events"), "/api/%65vents", "/api/events?x=1"]) {
            const opened = t.app.injectWS(url, { headers: { cookie: session, host: "localhost", origin: FOREIGN } });
            await expect(opened, url).rejects.toThrow("403");
        }
        const own = await t.app.injectWS("/api/events", { headers: { cookie: session, host: "localhost", origin: "http://localhost" } });
        own.terminate();
    });

    it("pass from MBM itself, from an allowed address and without an origin", async () => {
        for (const origin of ["http://localhost", "https://mbm.example.org", undefined]) {
            const res = await send("POST", "/api/auth/passkey/challenge", origin);
            expect([origin, res.statusCode]).toEqual([origin, 200]);
        }
    });
});

it("keeps answers of the API out of the browser's cache, however the address is written", async () => {
    for (const url of spellings("/api/accounts")) expect([url, (await send("GET", url)).headers["cache-control"]]).toEqual([url, "no-store"]);
});
