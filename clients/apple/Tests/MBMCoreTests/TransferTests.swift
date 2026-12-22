// The form of a transfer and its texts, without a server.

import Foundation
import Testing
@testable import MBMCore

extension Transfer {
    /** An executed transfer to an invented payee. */
    static func sample(execution: String = "now", instant: Bool = false, action: String = "create", unconfirmed: Bool = false, executionDate: String? = nil, recurrence: Recurrence? = nil) -> Transfer {
        Transfer(
            id: 1, accountId: 1, createdByName: "Anna", mine: true, payeeName: "Erika Mustermann", payeeIban: "DE89370400440532013000", payeeBic: nil, amount: 123_456,
            remittance: "Rechnung 4711", endToEndId: "MBM-1", instant: instant,
            execution: .init(ExecutionPayload.Value1Payload(rawValue: execution)!), action: .init(ActionPayload.Value1Payload(rawValue: action)!), executionDate: executionDate,
            recurrence: recurrence.map { .init(firstDate: $0.firstDate, unit: .init($0.unit == .month ? .month : .week), every: $0.every, executionDay: $0.executionDay, lastDate: $0.lastDate) },
            orderId: nil, bankOrderId: nil, previous: nil, status: .init(.executed), vop: nil, challenge: nil, bankMessage: nil, bankReference: nil,
            unconfirmed: unconfirmed, transactionId: nil, createdAt: "2026-12-22T10:00:00Z", finishedAt: nil
        )
    }
}

@Suite("Überweisung erfassen")
struct TransferTests {
    /// What is typed past the end of a line goes on in the next one, without losing what stood there.
    @Test func remittanceMovesOn() {
        let empty = ["", "", "", ""]
        #expect(Sepa.typed("Miete", in: empty, at: 0).lines == ["Miete", "", "", ""])
        let long = Sepa.typed("Rechnung 4711 vom November fuer Dach", in: empty, at: 0)
        #expect(long.lines == ["Rechnung 4711 vom November fuer", "Dach", "", ""])
        #expect(long.focus == 1)
        let kept = Sepa.typed("Rechnung 4711 vom November fuer Dach", in: ["", "Danke", "", ""], at: 0)
        #expect(kept.lines == ["Rechnung 4711 vom November fuer", "Dach", "Danke", ""])
        // Too much for four lines: nothing is dropped, the check says so
        let much = Sepa.typed(String(repeating: "Wort ", count: 40), in: empty, at: 0)
        #expect(much.lines.count == 4)
        #expect(Sepa.join(much.lines).split(separator: " ").count == 40)
        #expect(Sepa.problem(much.lines) != nil)
    }

    @Test func plainCharacters() {
        #expect(Sepa.plain("Anna’s – Laden…") == "Anna's - Laden...")
        #expect(Sepa.charsMessage(Sepa.plain("Anna’s – Laden…")) == nil)
    }

    @Test func rebookingTakesTheAccount() {
        var form = TransferForm()
        form.rebook(to: 2, iban: "DE89370400440532013000", owner: nil, payees: [(name: "Anna Muster", iban: "DE89 3704 0044 0532 0130 00")])
        #expect(form.payeeName == "Anna Muster")
        #expect(form.payeeIban == "DE89 3704 0044 0532 0130 00")
        #expect(form.kindLabel == "Umbuchung")
        form.sendToAnyone()
        #expect(!form.isRebooking)
        #expect(form.payeeIban.isEmpty)
    }

    /// „unbefristet“ has to reach the server as null; the generated encoder leaves it out.
    @Test func openEndIsSentAsNull() throws {
        let body = Data(#"{"requestId":"x","execution":{"kind":"standing","firstDate":"2027-01-01"}}"#.utf8)
        let keys = try #require(ServerMiddleware.requiredNullKeys["createTransfer"])
        let filled = try #require(try JSONSerialization.jsonObject(with: ServerMiddleware.fillNulls(body, keys: keys)) as? [String: Any])
        #expect((filled["execution"] as? [String: Any])?["lastDate"] is NSNull)
        let now = Data(#"{"execution":{"kind":"now"}}"#.utf8)
        let kept = try #require(try JSONSerialization.jsonObject(with: ServerMiddleware.fillNulls(now, keys: keys)) as? [String: [String: String]])
        #expect(kept == ["execution": ["kind": "now"]])
    }

    @Test func explanationWithoutMarkup() {
        let vop = Transfer.VopPayload(result: .init(.closeMatch), payeeName: "Erika Musterfrau", reason: nil, explanation: "<p>Der Name <b>weicht</b> ab.</p><ul><li>Bitte pr&amp;fen</li></ul>", structured: true)
        #expect(vop.plainExplanation == "Der Name weicht ab.\n• Bitte pr&fen")
        #expect(!vop.needsSecondConfirm)
        // A result only a newer server knows never goes through without a deliberate step
        let new = Transfer.VopPayload(result: .init(value1: nil, value2: "later"), payeeName: nil, reason: nil, explanation: "a < b", structured: false)
        #expect(new.needsSecondConfirm)
        #expect(new.plainExplanation == "a < b")
    }
}
