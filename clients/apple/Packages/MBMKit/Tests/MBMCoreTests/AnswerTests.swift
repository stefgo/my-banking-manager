// From the answers of the server to the models of the apps, on invented answers.

import Foundation
import MBMAPI
import Testing
@testable import MBMCore

@Suite("Antworten des Servers")
struct AnswerTests {
    private typealias ProfileAnswer = Operations.Profile.Output.Ok.Body.JsonPayload

    /** The own enums name every value of the contract, and none besides: a new one there belongs here as well. */
    @Test func enumsOfTheContract() {
        func same<K: CaseIterable & RawRepresentable>(_ own: K.Type, _ contract: (some OpenEnum).Type) where K.RawValue == String {
            #expect(K.allCases.map(\.rawValue).sorted() == contract.contractValues.sorted(), "\(own)")
        }
        same(Theme.self, ProfileAnswer.SettingsPayload.ThemePayload.self)
        same(ServerStatus.State.self, Operations.Status.Output.Ok.Body.JsonPayload.StatePayload.self)
        same(AccessLevel.self, Components.Schemas.Account.AccessPayload.self)
        same(Transaction.Status.self, Components.Schemas.Transaction.StatusPayload.self)
        same(SyncRun.Status.self, Components.Schemas.SyncRun.StatusPayload.self)
        same(TransferStatus.self, Components.Schemas.Transfer.StatusPayload.self)
        same(Transfer.Execution.self, Components.Schemas.Transfer.ExecutionPayload.self)
        same(Transfer.Action.self, Components.Schemas.Transfer.ActionPayload.self)
        same(VopResult.self, Components.Schemas.Transfer.VopPayload.ResultPayload.self)
        #expect(OverviewCard.kinds.sorted() == ProfileAnswer.CardsPayloadPayload._TypePayload.contractValues.sorted())
        for unit in Components.Schemas.Transfer.RecurrencePayload.UnitPayload.contractValues {
            #expect(Recurrence.Unit(rawValue: unit) != nil, "\(unit)")
        }
    }

    private func cards(_ json: String) throws -> [OverviewCard] {
        let answer = """
        {"settings":{"theme":"sepia","hideAmountsOnStart":true,"maxWidth":null,"showTechnical":false,"showClosedAccounts":false,"transferFilter":{"scope":"all","states":[],"range":"all"},"transferFrom":"all"},"cards":[\(json)]}
        """
        let profile = Profile(try JSONDecoder().decode(ProfileAnswer.self, from: Data(answer.utf8)))
        #expect(profile.settings.theme.known == nil)
        #expect(profile.settings.hideAmountsOnStart)
        return profile.cards
    }

    private func card(_ kind: String, _ config: String = "{}", id: Int = 1, position: Int = 0, title: String = "null") -> String {
        #"{"id":\#(id),"position":\#(position),"type":"\#(kind)","width":1,"height":null,"title":\#(title),"config":\#(config)}"#
    }

    @Test func cardsWithoutSettings() throws {
        let content = { (kind: String) in try cards(card(kind)).first?.content }
        #expect(try content("balance") == .balance(days: 30, forecast: true))
        #expect(try content("recent") == .recent(count: 8, filter: BookingFilter()))
        #expect(try content("groups") == .groups(GroupCardConfig()))
        #expect(try content("cashflow") == .cashflow(.month))
        #expect(try content("upcoming") == .upcoming(days: 30, count: 5))
        #expect(try content("category") == .category(.month, categoryId: nil))
        #expect(try content("dates") == .dates(days: 90, count: 5))
    }

    @Test func cardsWithSettings() throws {
        let first = { (kind: String, config: String) in try #require(try cards(card(kind, config)).first) }
        let balance = try first("balance", #"{"scope":"group:3,account:7","days":90,"forecast":false}"#)
        #expect(balance.scope == .several([.group(3), .account(7)]))
        #expect(balance.content == .balance(days: 90, forecast: false))
        #expect(try first("recent", #"{"count":3,"categoryId":4,"pendingOnly":true}"#).content == .recent(count: 3, filter: BookingFilter(category: .id(4), pendingOnly: true)))
        #expect(try first("groups", #"{"groupIds":[2,5],"rootGroupId":1,"depth":2,"empty":"hide","closed":"only"}"#).content
            == .groups(GroupCardConfig(groupIds: [2, 5], rootGroupId: 1, depth: 2, empty: .hide, closed: .only)))
        // null is as good as missing
        #expect(try first("groups", #"{"groupIds":null,"rootGroupId":null}"#).content == .groups(GroupCardConfig()))
        #expect(try first("category", #"{"period":"lastMonth","categoryId":9}"#).content == .category(.lastMonth, categoryId: 9))
    }

    @Test func cardsInOrderWithoutUnknownOnes() throws {
        let shown = try cards([card("dates", id: 1, position: 2, title: #""Eigene""#), card("weather", id: 2, position: 0), card("recent", id: 3, position: 1, title: #""""#)].joined(separator: ","))
        #expect(shown.map(\.id) == [3, 1])
        // An empty title counts as none
        #expect(shown.map(\.title) == [nil, "Eigene"])
    }

    @Test func cardsLeadToTheirBookings() throws {
        let target = { (kind: String, config: String) in try #require(try cards(card(kind, config)).first).bookings(in: .group(2)) }
        #expect(try target("recent", #"{"categoryId":4}"#) == BookingsTarget(scope: .group(2), period: .all, filter: BookingFilter(category: .id(4))))
        #expect(try target("cashflow", #"{"period":"90"}"#) == BookingsTarget(scope: .group(2), period: .days90, filter: BookingFilter(reportableOnly: true)))
        #expect(try target("category", "{}") == BookingsTarget(scope: .group(2), period: .month, filter: BookingFilter(category: .uncategorized)))
        #expect(try target("dates", "{}") == BookingsTarget(scope: .group(2)))
    }

    /** Which text a booking shows: the own one, also an empty one, before the bank's. */
    @Test func textsOfABooking() {
        let booking = { (ultimate: String, party: String?, purpose: String?) in
            Transaction(
                id: 1, accountId: 1, bookingDate: "2026-12-20", valueDate: nil, amount: -100, counterpartyName: "Zahlungsdienst", ultimateParty: ultimate, counterpartyIban: nil,
                counterpartyBic: "", counterpartyAccount: "", remittance: "Einkauf", bookingText: "", reference: "", customerReference: "", bankReference: "", mandateId: "", creditorId: "",
                returnReason: "", status: Open(.booked), categoryId: nil, unread: false, ownParty: party, ownPurpose: purpose, original: nil
            )
        }
        #expect(booking("", nil, nil).shownParty == "Zahlungsdienst")
        #expect(booking("Laden", nil, nil).shownParty == "Laden")
        #expect(booking("Laden", "Meiner", nil).shownParty == "Meiner")
        #expect(booking("", nil, nil).shownPurpose == "Einkauf")
        #expect(booking("", nil, "").shownPurpose == "")
    }

    @Test func payeesOnceAndByNameOrIban() {
        let payees = Payees(
            payees: [Payee(name: "Erika Mustermann", iban: "DE89370400440532013000", bic: nil)],
            suggestions: [Payee(name: "ERIKA M.", iban: "DE89370400440532013000", bic: nil), Payee(name: "Strom Beispiel", iban: "DE02120300000000202051", bic: nil)]
        )
        #expect(payees.matching("").map(\.name) == ["Erika Mustermann", "Strom Beispiel"])
        #expect(payees.matching(" erika ").map(\.name) == ["Erika Mustermann"])
        #expect(payees.matching("DE02 1203").map(\.name) == ["Strom Beispiel"])
        // Too short for an IBAN
        #expect(payees.matching("DE0").isEmpty)
    }
}
