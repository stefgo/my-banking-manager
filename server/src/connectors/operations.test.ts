import { afterEach, describe, expect, it, vi } from "vitest";
import { ConnectorCallError } from "./client.js";
import { bankCodeText, Expired, UserWait } from "./operations.js";

afterEach(() => {
    vi.useRealTimers();
});

describe("waiting for the user", () => {
    it("gives the answer to whoever waits, once", async () => {
        const w = new UserWait<string, "tan" | "confirm">();
        const waiting = w.wait("tan", 1000);
        expect(w.kind).toBe("tan");
        expect(w.take("confirm")).toBeNull();
        const taken = w.take("tan");
        expect(w.take()).toBeNull();
        expect(w.kind).toBeNull();
        taken!.resolve("done");
        await expect(waiting).resolves.toBe("done");
    });

    it("ends with Expired after the time limit, unless stopped", async () => {
        vi.useFakeTimers();
        const w = new UserWait<string>();
        const expiring = w.wait("tan", 1000);
        const rejected = expect(expiring).rejects.toBeInstanceOf(Expired);
        vi.advanceTimersByTime(1000);
        await rejected;
        expect(w.kind).toBeNull();

        const stopped = w.wait("tan", 1000);
        const taken = w.take()!;
        taken.stop();
        vi.advanceTimersByTime(5000);
        taken.reject(new Error("bank"));
        await expect(stopped).rejects.toThrow("bank");
    });
});

describe("return codes of the bank", () => {
    it("joins code and text", () => {
        expect(bankCodeText(new ConnectorCallError("bank_error", "x", [{ code: "9942", text: "PIN falsch" }, { code: "3920", text: "TAN-Verfahren" }]))).toBe("9942 PIN falsch; 3920 TAN-Verfahren");
        expect(bankCodeText(new ConnectorCallError("bank_error", "x"))).toBe("");
    });
});
