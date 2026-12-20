import Foundation
import Testing
@testable import MBMCore

@Suite("Formatting")
struct FormattingTests {
    @Test func amounts() {
        #expect(Money.format(-123_456) == "−1.234,56 €")
        #expect(Money.format(5) == "0,05 €")
        #expect(Money.format(250, signed: true) == "+2,50 €")
        #expect(Money.format(0, signed: true) == "0,00 €")
        #expect(Money.format(100, currency: "USD") == "1,00 USD")
        #expect(Money.short(-123_456) == "−1.235 €")
        #expect(Money.short(-40) == "0 €")
        #expect(Money.short(250_000_00) == "250.000 €")
    }

    @Test func days() throws {
        let now = try #require(Day.date("2026-12-20"))
        #expect(Day.title("2026-12-20", now: now) == "Heute")
        #expect(Day.title("2026-12-19", now: now) == "Gestern")
        #expect(Day.title("2026-12-14", now: now) == "Mo., 14. Dez.")
        #expect(Day.title("2025-03-01", now: now) == "Sa., 1. März 2025")
        #expect(Day.adding(days: 1, to: "2026-12-31") == "2027-01-01")
        #expect(Day.monthStart("2026-12-20") == "2026-12-01")
        #expect(Day.short("2026-12-20") == "20.12.2026")
        #expect(Day.axis(try #require(Day.date("2026-10-25"))) == "25. Okt.")
    }

    @Test func iban() {
        #expect(formatIban("de89370400440532013000") == "DE89 3704 0044 0532 0130 00")
    }
}

@Suite("Pairing link")
struct PairingTests {
    @Test func readsServerAndToken() throws {
        // As shared/src/pairing.ts writes it
        let link = try #require(PairingLink("mbm://pair?server=https%3A%2F%2Fmbm.example.invalid&token=a%2Bb%2Fc%3D"))
        #expect(link.server.absoluteString == "https://mbm.example.invalid")
        #expect(link.token == "a+b/c=")
    }

    @Test func refusesOthers() {
        #expect(PairingLink("otpauth://totp/x") == nil)
        #expect(PairingLink("mbm://pair?server=https%3A%2F%2Fa.invalid") == nil)
        #expect(PairingLink("mbm://pair?server=https%3A%2F%2Fa.invalid%2Fx&token=t") == nil)
        #expect(PairingLink("mbm://pair?server=ftp%3A%2F%2Fa.invalid&token=t") == nil)
    }

    @Test func typedAddress() {
        #expect(PairingLink.origin("mbm.example.invalid/")?.absoluteString == "https://mbm.example.invalid")
        #expect(PairingLink.origin("http://127.0.0.1:3040")?.absoluteString == "http://127.0.0.1:3040")
        #expect(PairingLink.origin("https://mbm.example.invalid/api") == nil)
    }
}

@Suite("Errors and events")
struct ProtocolTests {
    @Test func requiredNullsAreSent() throws {
        let filled = ServerMiddleware.fillNulls(Data(#"{"ids":[1]}"#.utf8), keys: ["categoryId"])
        let object = try #require(try JSONSerialization.jsonObject(with: filled) as? [String: Any])
        #expect(object["categoryId"] is NSNull)
        let kept = ServerMiddleware.fillNulls(Data(#"{"ids":[1],"categoryId":4}"#.utf8), keys: ["categoryId"])
        #expect((try JSONSerialization.jsonObject(with: kept) as? [String: Any])?["categoryId"] as? Int == 4)
    }

    @Test func errorAnswers() {
        let body = { (code: String) in Data(#"{"error":"\#(code)","message":"Text"}"#.utf8) }
        #expect(APIError.from(status: 200, body: nil) == nil)
        #expect(APIError.from(status: 401, body: body("signed_out")) == .signedOut)
        #expect(APIError.from(status: 423, body: body("session_locked")) == .sessionLocked)
        #expect(APIError.from(status: 423, body: body("locked")) == .serverLocked)
        #expect(APIError.from(status: 409, body: body("transfer_running")) == .server(status: 409, code: "transfer_running", message: "Text"))
        #expect(APIError.from(status: 502, body: Data("<html>".utf8))?.code == "http_502")
    }

    @Test func eventMessages() throws {
        let decode = { (json: String) in try JSONDecoder().decode(EventMessage.self, from: Data(json.utf8)).event }
        #expect(try decode(#"{"type":"changed","topics":["accounts","unread","unknownTopic"]}"#) == .changed([.accounts, .unread]))
        #expect(try decode(#"{"type":"session_locked"}"#) == .sessionLocked)
        #expect(try decode(#"{"type":"locked"}"#) == .locked)
        #expect(try decode(#"{"type":"signed_out"}"#) == .signedOut)
        #expect(try decode(#"{"type":"profile"}"#) == .profile)
        #expect(try decode(#"{"type":"sync","runs":[]}"#) == .sync([]))
        #expect(try decode(#"{"type":"later"}"#) == nil)
    }

    @Test func scopes() {
        #expect(AccountScope.group(4).query == "group:4")
        #expect(AccountScope(query: "account:12") == .account(12))
        #expect(AccountScope(query: "group:1,account:2") == .all)
    }
}
