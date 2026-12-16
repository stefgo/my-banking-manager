import { describe, expect, it } from "vitest";
import { describeAnswer } from "./diagnose.js";

describe("describeAnswer", () => {
    it("shows names, scopes and codes, never values", () => {
        const headers = new Headers({ "content-type": "application/json", "x-request-key": "0f8fad5b-d9cb-469f-a165-70867728950e", "x-challenges": '[{"Type":"PushTan","DeviceName":"Telefon von Alex"}]' });
        headers.append("set-cookie", "SESSION=geheim123; Path=/; Domain=.example.de; Secure; HttpOnly; SameSite=None");
        headers.append("set-cookie", "OLD=; Max-Age=0");
        const lines = describeAnswer(headers, { Status: "Unauthorized", Message: "Sitzung von Alex Beispiel ungültig", Code: "Hallo Alex wie geht es" }).join("\n");
        expect(lines).toContain("content-type, x-challenges, x-request-key");
        expect(lines).toContain("x-request-key: length 36, UUID");
        expect(lines).toContain('"PushTan" 1');
        expect(lines).toContain("SESSION: Path=/; Domain=.example.de; Secure; HttpOnly; SameSite=None");
        expect(lines).toContain("OLD (empty): Max-Age");
        expect(lines).toContain('"Unauthorized" 1');
        for (const secret of ["0f8fad5b", "geheim123", "Telefon", "Alex", "Hallo"]) expect(lines).not.toContain(secret);
    });

    it("shows a list of plain challenge words", () => {
        expect(describeAnswer(new Headers({ "x-challenges": '["PushTan","Sms"]' }), {}).join("\n")).toContain('"PushTan" 1, "Sms" 1');
    });

    it("shows the form of the token, never the token", () => {
        const jwt = "eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJhbGV4In0.c2lnbmF0dXJl";
        const lines = describeAnswer(new Headers({ authorization: `Bearer ${jwt}`, "access-control-expose-headers": "Authorization, X-Request-Key, X-Challenges" }), {}).join("\n");
        expect(lines).toContain(`authorization: scheme Bearer, value length ${jwt.length}, JWT form`);
        expect(lines).toContain("exposed: Authorization, X-Request-Key, X-Challenges");
        expect(lines).not.toContain("eyJ");
    });

    it("names a body that is no JSON", () => {
        expect(describeAnswer(new Headers(), null).join("\n")).toContain("(no JSON body)");
    });
});
