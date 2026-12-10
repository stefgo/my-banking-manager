import { afterEach, describe, expect, it, vi } from "vitest";
import { routes } from "@mbm/shared";
import { ApiFailure, call, onAuthProblem } from "./api";

const answer = (status: number, body: string) => vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(body || null, { status })));

const failure = async (p: Promise<unknown>): Promise<ApiFailure> => {
    try {
        await p;
    } catch (err) {
        expect(err).toBeInstanceOf(ApiFailure);
        return err as ApiFailure;
    }
    throw new Error("no failure");
};

describe("call", () => {
    afterEach(() => vi.unstubAllGlobals());

    it("returns the server's answer", async () => {
        answer(200, JSON.stringify({ ok: true }));
        await expect(call(routes.logout)).resolves.toEqual({ ok: true });
    });

    it("returns undefined for an empty answer", async () => {
        answer(200, "");
        await expect(call(routes.logout)).resolves.toBeUndefined();
    });

    it("hands on the server's code and German message", async () => {
        answer(400, JSON.stringify({ error: "invalid", message: "Das geht so nicht." }));
        const f = await failure(call(routes.logout));
        expect([f.status, f.code, f.message]).toEqual([400, "invalid", "Das geht so nicht."]);
    });

    it("says the server cannot be reached when a proxy answers with its own page", async () => {
        answer(502, "<html><body>Bad Gateway</body></html>");
        const f = await failure(call(routes.logout));
        expect([f.status, f.code, f.message]).toEqual([502, "bad_response", "Der Server ist nicht erreichbar (Fehler 502)."]);
    });

    it("says so when a successful answer cannot be read", async () => {
        answer(200, "<html></html>");
        const f = await failure(call(routes.logout));
        expect([f.status, f.code, f.message]).toEqual([200, "bad_response", "Der Server hat unerwartet geantwortet."]);
    });

    it("says the server is offline when no answer comes", async () => {
        vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("Failed to fetch")));
        const f = await failure(call(routes.logout));
        expect([f.status, f.code]).toEqual([0, "offline"]);
    });

    it("reports an ended session", async () => {
        const seen = vi.fn();
        const off = onAuthProblem(seen);
        answer(401, JSON.stringify({ error: "signed_out", message: "Abgemeldet" }));
        await failure(call(routes.logout));
        off();
        expect(seen).toHaveBeenCalledWith("signed_out");
    });
});
