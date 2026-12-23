import { describe, expect, it } from "vitest";
import { isUnencrypted } from "./connection";

describe("unencrypted connections", () => {
    it("are HTTP to another machine, not HTTPS and not the own machine", () => {
        for (const url of ["http://mbm.local:3040", "http://192.168.178.20", "http://127.0.0.1.example.invalid"]) expect(isUnencrypted(new URL(url)), url).toBe(true);
        for (const url of ["https://mbm.example.invalid", "http://localhost:5173", "http://127.0.0.1:3040", "http://[::1]:3040"]) expect(isUnencrypted(new URL(url)), url).toBe(false);
    });
});
