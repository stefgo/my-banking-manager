import { describe, expect, it } from "vitest";
import { pairUri, parsePairUri } from "./pairing.js";

describe("pairing URI", () => {
    it("carries server and token and reads them back", () => {
        const uri = pairUri("https://mbm.example.invalid", "a+b/c=");
        expect(uri).toBe("mbm://pair?server=https%3A%2F%2Fmbm.example.invalid&token=a%2Bb%2Fc%3D");
        expect(parsePairUri(uri)).toEqual({ server: "https://mbm.example.invalid", token: "a+b/c=" });
    });

    it("refuses other URIs, a missing token and a server with a path", () => {
        expect(parsePairUri("otpauth://totp/x")).toBeNull();
        expect(parsePairUri("mbm://pair?server=https%3A%2F%2Fa.invalid")).toBeNull();
        expect(parsePairUri("mbm://pair?server=https%3A%2F%2Fa.invalid%2Fx&token=t")).toBeNull();
    });
});
