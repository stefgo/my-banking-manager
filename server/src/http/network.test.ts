import { describe, expect, it } from "vitest";
import { limitKey } from "./network.js";

describe("limitKey", () => {
    it("keeps IPv4 addresses, also written as IPv6", () => {
        expect(limitKey("203.0.113.7")).toBe("203.0.113.7");
        expect(limitKey("::ffff:203.0.113.7")).toBe("203.0.113.7");
    });

    it("names the /64 network of an IPv6 address, however it is written", () => {
        for (const a of ["2001:db8:0:1::1", "2001:0DB8:0000:0001:aaaa:bbbb:cccc:dddd", "2001:db8:0:1:1::"]) expect(limitKey(a)).toBe("2001:db8:0:1::/64");
        expect(limitKey("2001:db8::1")).toBe("2001:db8:0:0::/64");
        expect(limitKey("fe80::1%en0")).toBe("fe80:0:0:0::/64");
        expect(limitKey("::1")).toBe("0:0:0:0::/64");
    });
});
