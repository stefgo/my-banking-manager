// The answers of the server (generated types, MBMAPI) as the models of the apps. A field the apps newly
// show comes in here and in Models.swift.

import Foundation
internal import MBMAPI

extension Open {
    init(_ value: some OpenEnum) { self.init(text: value.text) }
}

extension Account {
    init(_ a: Components.Schemas.Account) {
        self.init(
            id: a.id, connectionId: a.connectionId, name: a.name, icon: a.icon.text, color: a.color.text, groupId: a.groupId, position: a.position, closedOn: a.closedOn,
            iban: a.iban, owner: a.owner, currency: a.currency, balance: a.bookedBalance, fetchedAt: a.fetchedAt,
            infoDates: a.info.dates.map { InfoDate(key: $0.key, date: $0.date, amount: $0.amount, balance: $0.balance == true) },
            access: Open(a.access)
        )
    }
}

extension AccountGroup {
    init(_ g: Components.Schemas.AccountGroup) {
        self.init(
            id: g.id, parentId: g.parentId, name: g.name, icon: g.icon.text, color: g.color.text, position: g.position,
            infoDates: g.info.dates.map { InfoDate(key: $0.key, date: $0.date, amount: $0.amount, balance: $0.balance == true) }
        )
    }
}

extension Category {
    init(_ c: Components.Schemas.Category) {
        self.init(id: c.id, parentId: c.parentId, name: c.name, icon: c.icon.text, color: c.color?.text, position: c.position)
    }
}

extension CategoryList {
    init(_ l: Operations.ListCategories.Output.Ok.Body.JsonPayload) {
        self.init(items: l.items.map(Category.init), uncategorized: l.uncategorized, uncategorizedParentId: l.none.parentId)
    }
}

extension Transaction {
    init(_ t: Components.Schemas.Transaction) {
        self.init(
            id: t.id, accountId: t.accountId, bookingDate: t.bookingDate, valueDate: t.valueDate, amount: t.amount, counterpartyName: t.counterpartyName, ultimateParty: t.ultimateParty,
            counterpartyIban: t.counterpartyIban, counterpartyBic: t.counterpartyBic, counterpartyAccount: t.counterpartyAccount, remittance: t.remittance, bookingText: t.bookingText,
            reference: t.reference, customerReference: t.customerReference, bankReference: t.bankReference, mandateId: t.mandateId, creditorId: t.creditorId, returnReason: t.returnReason,
            status: Open(t.status), categoryId: t.categoryId, unread: t.unread, ownParty: t.edits.counterparty?.value, ownPurpose: t.edits.remittance?.value,
            original: t.original.map { Original(amount: $0.amount, bookingDate: $0.bookingDate) }
        )
    }
}

extension TransactionPage {
    init(_ p: Operations.ListTransactions.Output.Ok.Body.JsonPayload) {
        self.init(items: p.items.map(Transaction.init), total: p.total, count: p.count, truncated: p.truncated)
    }
}

extension UnreadCounts {
    init(_ u: Operations.UnreadCounts.Output.Ok.Body.JsonPayload) {
        self.init(accounts: Dictionary(u.accounts.map { ($0.accountId, $0.count) }, uniquingKeysWith: { $1 }), total: u.total)
    }
}

extension SyncRun {
    init(_ r: Components.Schemas.SyncRun) {
        self.init(
            id: r.id, connectionId: r.connectionId, connectionName: r.connectionName, status: Open(r.status),
            challenge: r.challenge.map { Challenge(decoupled: $0.decoupled, text: $0.text, medium: $0.medium, validUntil: $0.validUntil, methodName: $0.methodName) },
            newTransactions: r.newTransactions, ordersOnly: r.ordersOnly, ordersMessage: r.ordersMessage,
            foreignCurrency: r.foreignCurrency, unreadable: r.unreadable, incompleteAccounts: r.incompleteAccounts.count, foreignAccounts: r.foreignAccounts.count,
            error: r.error, message: r.message
        )
    }
}

extension Me {
    init(_ m: Components.Schemas.Me) {
        self.init(name: m.name, sessionLocked: m.sessionLocked, sessionIdleMinutes: m.sessionIdleMinutes)
    }
}

extension ServerStatus {
    init(_ s: Operations.Status.Output.Ok.Body.JsonPayload) {
        self.init(state: Open(s.state), version: s.version, appApi: s.appApi.map { Level(level: $0.level, min: $0.min) })
    }
}

extension Profile {
    init(_ p: Operations.Profile.Output.Ok.Body.JsonPayload) {
        self.init(
            settings: ProfileSettings(theme: Open(p.settings.theme), hideAmountsOnStart: p.settings.hideAmountsOnStart, showClosedAccounts: p.settings.showClosedAccounts),
            cards: p.cards.compactMap(OverviewCard.init).sorted { $0.position < $1.position }
        )
    }
}

extension OverviewCard {
    init?(_ c: Operations.Profile.Output.Ok.Body.JsonPayload.CardsPayloadPayload) {
        self.init(id: c.id, position: c.position, kind: c._type.text, title: c.title, settings: CardSettings(values: c.config.additionalProperties.compactMapValues(\.value)))
    }
}

extension SeriesPoint {
    init(_ p: Operations.Series.Output.Ok.Body.JsonPayload.PointsPayloadPayload) { self.init(date: p.date, balance: p.booked) }
}

extension Forecast {
    init(_ f: Operations.Forecast.Output.Ok.Body.JsonPayload) {
        self.init(
            start: Point(date: f.start.date, balance: f.start.balance),
            points: f.points.map { Point(date: $0.date, balance: $0.balance) },
            asOf: f.asOf,
            // A rest that is zero is one, too: then no account is missing
            withoutRest: !f.rest.missing.isEmpty && f.rest.mean == 0 && f.rest.perDay == 0
        )
    }
}

extension Cashflow {
    init(_ c: Operations.Cashflow.Output.Ok.Body.JsonPayload) { 
        self.init(income: c.income, expenses: c.expenses, aheadIncome: c.pendingAhead.income, aheadExpenses: c.pendingAhead.expenses, aheadCount: c.pendingAhead.count)
    }
}

extension CategorySum {
    init(_ s: Operations.CategorySums.Output.Ok.Body.JsonPayload.SumsPayloadPayload) { self.init(categoryId: s.categoryId, amount: s.amount) }
}

extension UpcomingOrder {
    init(_ o: Operations.UpcomingOrders.Output.Ok.Body.JsonPayload.ItemsPayloadPayload) {
        self.init(date: o.date, accountId: o.accountId, payeeName: o.payeeName, remittance: o.remittance, amount: o.amount)
    }
}

extension Payees {
    init(_ p: Operations.ListPayees.Output.Ok.Body.JsonPayload) {
        self.init(
            payees: p.payees.map { Payee(name: $0.name, iban: $0.iban, bic: $0.bic) },
            suggestions: p.suggestions.map { Payee(name: $0.name, iban: $0.iban, bic: $0.bic) }
        )
    }
}

// ---------- Transfers and orders ----------

extension Recurrence {
    /** nil for a unit only a newer server knows. */
    init?(unit: String, every: Int, executionDay: Int, firstDate: String, lastDate: String?) {
        guard let unit = Unit(rawValue: unit) else { return nil }
        self.init(unit: unit, every: every, executionDay: executionDay, firstDate: firstDate, lastDate: lastDate)
    }
}

extension Transfer {
    init(_ t: Components.Schemas.Transfer) {
        self.init(
            id: t.id, accountId: t.accountId, createdByName: t.createdByName, mine: t.mine, payeeName: t.payeeName, payeeIban: t.payeeIban, payeeBic: t.payeeBic, amount: t.amount,
            remittance: t.remittance, endToEndId: t.endToEndId, instant: t.instant, execution: Open(t.execution), action: Open(t.action), executionDate: t.executionDate,
            rhythm: t.recurrence.flatMap { Recurrence(unit: $0.unit.text, every: $0.every, executionDay: $0.executionDay, firstDate: $0.firstDate, lastDate: $0.lastDate) },
            orderId: t.orderId, bankOrderId: t.bankOrderId,
            previous: t.previous.map { p in
                OrderSnapshot(
                    payeeName: p.payeeName, payeeIban: p.payeeIban, payeeBic: p.payeeBic, amount: p.amount, remittance: p.remittance, executionDate: p.executionDate,
                    recurrence: p.recurrence.flatMap { Recurrence(unit: $0.unit.text, every: $0.every, executionDay: $0.executionDay, firstDate: $0.firstDate, lastDate: $0.lastDate) }
                )
            },
            status: Open(t.status),
            vop: t.vop.map { Vop(result: Open($0.result), payeeName: $0.payeeName, reason: $0.reason, explanation: $0.explanation, structured: $0.structured) },
            challenge: t.challenge.map { Challenge(decoupled: $0.decoupled, text: $0.text, medium: $0.medium, validUntil: $0.validUntil, methodName: $0.methodName) },
            bankMessage: t.bankMessage, bankReference: t.bankReference, unconfirmed: t.unconfirmed, transactionId: t.transactionId, createdAt: t.createdAt, finishedAt: t.finishedAt
        )
    }
}

extension TransferAccount {
    init(_ a: Components.Schemas.TransferAccount) {
        self.init(
            id: a.id, name: a.name, payeeVerification: a.payeeVerification, pinRequired: a.pinRequired, transfer: a.transfer, instant: a.instant, scheduled: a.scheduled, standing: a.standing,
            rules: a.orderRules.map { r in
                OrderRules(
                    scheduled: r.scheduled.map { LeadTime(minDays: $0.minDays, maxDays: $0.maxDays) },
                    standing: r.standing.map {
                        RhythmRules(minDays: $0.minDays, maxDays: $0.maxDays, months: $0.months, monthDays: $0.monthDays, weeks: $0.weeks, weekDays: $0.weekDays)
                    },
                    scheduledChange: r.scheduledChange.map { LeadTime(minDays: $0.minDays, maxDays: $0.maxDays) },
                    standingChange: r.standingChange.map {
                        let c = $0.changeable
                        return StandingChangeRules(
                            rhythm: RhythmRules(minDays: $0.minDays, maxDays: $0.maxDays, months: $0.months, monthDays: $0.monthDays, weeks: $0.weeks, weekDays: $0.weekDays),
                            changeable: ChangeableParts(
                                payeeAccount: c.payeeAccount, payeeName: c.payeeName, amount: c.amount, remittance: c.remittance,
                                firstDate: c.firstDate, unit: c.unit, every: c.every, executionDay: c.executionDay, lastDate: c.lastDate
                            )
                        )
                    }
                )
            }
        )
    }
}

extension OrderAccount {
    init(_ a: Operations.ListOrders.Output.Ok.Body.JsonPayload.AccountsPayloadPayload) {
        self.init(
            accountId: a.accountId, needsApproval: a.needsApproval, fetchedAt: a.fetchedAt,
            changeScheduled: a.changeScheduled, deleteScheduled: a.deleteScheduled, changeStanding: a.changeStanding, deleteStanding: a.deleteStanding
        )
    }
}

extension BankOrder {
    init(_ answer: Operations.ListOrders.Output.Ok.Body.JsonPayload.OrdersPayloadPayload) {
        switch answer {
        case let .case1(o):
            self.init(
                kind: .standing, orderId: o.id, accountId: o.accountId, payeeName: o.payeeName, payeeIban: o.payeeIban, payeeBic: o.payeeBic, amount: o.amount, remittance: o.remittance,
                payeeAccountId: o.payeeAccountId, nextDate: o.nextDate, bankOrderId: o.bankOrderId, canChange: o.canChange, canDelete: o.canDelete, fetchedAt: o.fetchedAt, executionDate: nil,
                recurrence: Recurrence(unit: o.unit.text, every: o.every, executionDay: o.executionDay, firstDate: o.firstDate, lastDate: o.lastDate)
            )
        case let .case2(o):
            self.init(
                kind: .scheduled, orderId: o.id, accountId: o.accountId, payeeName: o.payeeName, payeeIban: o.payeeIban, payeeBic: o.payeeBic, amount: o.amount, remittance: o.remittance,
                payeeAccountId: o.payeeAccountId, nextDate: o.nextDate, bankOrderId: o.bankOrderId, canChange: o.canChange, canDelete: o.canDelete, fetchedAt: o.fetchedAt,
                executionDate: o.executionDate, recurrence: nil
            )
        }
    }
}
