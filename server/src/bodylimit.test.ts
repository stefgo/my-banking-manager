// Limits on the size of requests (plans/gesamtanalyse-massnahmen.md, P4): 1 MiB everywhere, 25 MiB
// only for CSV files and long lists of choices, 64 KiB per message on the event socket.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { BODY_LIMIT, LARGE_BODY_LIMIT } from "./http/route.js";
import { createTestApp, setUpSignedIn, type TestApp } from "./testing/testApp.js";

let t: TestApp;

beforeEach(async () => {
    t = await createTestApp();
});
afterEach(async () => {
    await t.close();
});

/** A CSV text of about `bytes` bytes, invented data. */
const csv = (bytes: number): string => {
    const line = "01.12.2026;Testbuchung mit erfundenem Text;-12,34\n";
    return `Datum;Verwendungszweck;Betrag\n${line.repeat(Math.ceil(bytes / line.length))}`;
};

describe("size of requests", () => {
    it("refuses a large body without a sign-in before it is read", async () => {
        await setUpSignedIn(t);
        const res = await t.app.inject({
            method: "POST",
            url: "/api/auth/login",
            payload: { name: "Anna", password: "x".repeat(2 * BODY_LIMIT) },
        });
        expect(res.statusCode).toBe(413);
        expect(res.json()).toMatchObject({ error: "invalid", message: "Die Anfrage ist zu groß." });
    });

    it("takes a CSV file of several megabytes", async () => {
        const { session } = await setUpSignedIn(t);
        const res = await t.app.inject({
            method: "POST",
            url: "/api/import-formats/detect",
            payload: { content: csv(5 * 1024 * 1024) },
            headers: { cookie: session },
        });
        expect(res.statusCode).toBe(200);
    });

    it("refuses a file above the limit of the import", async () => {
        const { session } = await setUpSignedIn(t);
        const res = await t.app.inject({
            method: "POST",
            url: "/api/import-formats/detect",
            payload: { content: csv(LARGE_BODY_LIMIT + 1024) },
            headers: { cookie: session },
        });
        expect(res.statusCode).toBe(413);
        expect(res.json()).toMatchObject({ message: "Die Datei ist zu groß." });
    });

    it("keeps other routes of a signed-in user at the small limit", async () => {
        const { session } = await setUpSignedIn(t);
        const res = await t.app.inject({
            method: "POST",
            url: "/api/categories",
            payload: { name: "x".repeat(2 * BODY_LIMIT) },
            headers: { cookie: session },
        });
        expect(res.statusCode).toBe(413);
    });

    it("closes the event socket on a message above 64 KiB", async () => {
        const { session } = await setUpSignedIn(t);
        const ws = await t.app.injectWS("/api/events", { headers: { cookie: session } });
        const closed = new Promise<number>((resolve) => ws.on("close", (code) => resolve(code)));
        ws.send("x".repeat(65 * 1024));
        expect(await closed).toBe(1009);
    });
});
