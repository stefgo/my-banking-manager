// The server API as the apps use it, with their own models: the generated client with the device token, without any
// cache on disk (ephemeral URLSession), and with the server's error answers as APIError.

import Foundation
internal import HTTPTypes
internal import MBMAPI
internal import OpenAPIRuntime
internal import OpenAPIURLSession

package enum LoginResult: Sendable, Equatable {
    /** Signed in or unlocked; `token` is set when the server started a new session for the app. */
    case ok(Me, token: String?)
    /** Password right, the TOTP code is missing. */
    case codeRequired
    /** The user has no second factor yet: that is set up in the web client. */
    case totpSetup
}

/** What a fetch from the banks takes: all accounts the own logins reach, one account or one group. */
package enum SyncTarget: Sendable, Hashable {
    case all
    case account(Int)
    case group(Int)
}

package final class MBMService: Sendable {
    package let server: URL
    private let client: Client
    private let deviceClass: DeviceClass

    /** `token` nil: only routes without sign-in (status, login). */
    package init(server: URL, token: String?, deviceClass: DeviceClass = .ios) {
        self.server = server
        self.deviceClass = deviceClass
        let configuration = URLSessionConfiguration.ephemeral
        configuration.urlCache = nil
        configuration.requestCachePolicy = .reloadIgnoringLocalCacheData
        configuration.httpCookieStorage = nil
        configuration.httpShouldSetCookies = false
        configuration.timeoutIntervalForRequest = 30
        let transport = URLSessionTransport(configuration: .init(session: URLSession(configuration: configuration)))
        client = Client(serverURL: server, transport: transport, middlewares: [ServerMiddleware(token: token)])
    }

    // ---------- Sign-in ----------

    package func status() async throws -> ServerStatus {
        try await ServerStatus(run { try await client.status().ok.body.json })
    }

    package func me() async throws -> Me {
        try await Me(run { try await client.me().ok.body.json })
    }

    /** Signs in or unlocks with the password; with the token of this device the session goes on without a code. */
    package func login(name: String, password: String, code: String?, deviceName: String) async throws -> LoginResult {
        let body = Operations.Login.Input.Body.JsonPayload(name: name, password: password, code: code, client: deviceClass == .ios ? .ios : .macos, deviceName: deviceName)
        let answer = try await run { try await client.login(body: .json(body)).ok.body.json }
        switch answer {
        case let .case1(ok): return .ok(Me(ok.user), token: ok.token)
        case .case2: return .codeRequired
        case .case3: return .totpSetup
        }
    }

    /** Exchanges a pairing code for this device's own token; the code is used up. */
    package func pair(code: String) async throws -> (user: Me, token: String) {
        let answer = try await run { try await client.pair(body: .json(.init(code: code))).ok.body.json }
        return (Me(answer.user), answer.token)
    }

    package func logout() async throws {
        _ = try await run { try await client.logout().ok }
    }

    // ---------- Profile, accounts and categories ----------

    package func profile() async throws -> Profile {
        try await Profile(run { try await client.profile(query: .init(client: deviceClass == .ios ? .ios : .macos)).ok.body.json })
    }

    /** Darstellung of the device class: for iOS all iPhones and iPads of the user. */
    package func setTheme(_ theme: Theme) async throws {
        try await setSetting(.theme, theme.rawValue)
    }

    /** Whether closed accounts are listed, for the device class. */
    package func setShowClosedAccounts(_ show: Bool) async throws {
        try await setSetting(.showClosedAccounts, show)
    }

    private func setSetting(_ key: Operations.SetSetting.Input.Path.KeyPayload, _ value: any Sendable) async throws {
        let body = Operations.SetSetting.Input.Body.JsonPayload(value: try .init(unvalidatedValue: value))
        _ = try await run { try await client.setSetting(path: .init(key: key), query: .init(client: deviceClass == .ios ? .ios : .macos), body: .json(body)).ok }
    }

    package func groups() async throws -> [AccountGroup] {
        try await run { try await client.listGroups().ok.body.json }.map(AccountGroup.init)
    }

    package func accounts() async throws -> [Account] {
        try await run { try await client.listAccounts().ok.body.json }.map(Account.init)
    }

    package func categories() async throws -> CategoryList {
        try await CategoryList(run { try await client.listCategories().ok.body.json })
    }

    // ---------- Bookings ----------

    /** Bookings of a scope, newest first; `search` in the search syntax of the web client. */
    package func transactions(scope: AccountScope = .all, search: String? = nil, from: String? = nil, to: String? = nil, filter: BookingFilter = BookingFilter(), limit: Int = 500) async throws -> TransactionPage {
        let category: String? = switch filter.category {
        case let .id(id): String(id)
        case .uncategorized: "none"
        case nil: nil
        }
        let query = Operations.ListTransactions.Input.Query(
            scope: scope.query,
            from: from,
            to: to,
            q: search?.isEmpty == false ? search : nil,
            category: category,
            dir: filter.direction.map { $0 == .income ? ._in : .out },
            stats: filter.reportableOnly ? .reportable : nil,
            pending: filter.pendingOnly ? ._true : nil,
            limit: limit
        )
        return try await TransactionPage(run { try await client.listTransactions(query: query).ok.body.json })
    }

    package func transaction(id: Int) async throws -> Transaction {
        try await Transaction(run { try await client.getTransaction(path: .init(id: id)).ok.body.json })
    }

    package func unread() async throws -> UnreadCounts {
        try await UnreadCounts(run { try await client.unreadCounts().ok.body.json })
    }

    /** Marks bookings as read, or as new again with `unread`. */
    package func mark(ids: [Int], unread: Bool = false) async throws {
        _ = try await run { try await client.markRead(body: .json(.init(ids: ids, unread: unread))).ok }
    }

    /** Marks all bookings of a scope as read. */
    package func markAllRead(scope: AccountScope) async throws {
        _ = try await run { try await client.markRead(body: .json(.init(scope: scope.query))).ok }
    }

    /** `categoryId` nil takes the category away. */
    package func assignCategory(ids: [Int], categoryId: Int?) async throws {
        _ = try await run { try await client.assignCategory(body: .json(.init(ids: ids, categoryId: categoryId))).ok }
    }

    // ---------- Figures ----------

    package func series(scope: AccountScope, days: Int) async throws -> [SeriesPoint] {
        try await run { try await client.series(query: .init(scope: scope.query, days: days)).ok.body.json.points }.map(SeriesPoint.init)
    }

    /**
     Balances of the days of a range of the server (`30`, `90`, `365`, `all` from the first booking, as
     well as `month`, `last`, `year`, `lastYear`), up to the newest booking. An unknown range falls back
     to the last 30 days, the default of the server.
     */
    package func series(scope: AccountScope, range: String) async throws -> [SeriesPoint] {
        try await run { try await client.series(query: .init(scope: scope.query, range: .init(rawValue: range))).ok.body.json.points }.map(SeriesPoint.init)
    }

    /** Balances of the days from `from` to `to`, both included. */
    package func series(scope: AccountScope, from: String, to: String) async throws -> [SeriesPoint] {
        try await run { try await client.series(query: .init(scope: scope.query, from: from, to: to)).ok.body.json.points }.map(SeriesPoint.init)
    }

    /** The expected balance of the next 30 days. */
    package func forecast(scope: AccountScope) async throws -> Forecast {
        try await Forecast(run { try await client.forecast(query: .init(scope: scope.query)).ok.body.json })
    }

    package func cashflow(scope: AccountScope, from: String, to: String) async throws -> Cashflow {
        try await Cashflow(run { try await client.cashflow(query: .init(scope: scope.query, from: from, to: to)).ok.body.json })
    }

    package func categorySums(scope: AccountScope, from: String, to: String) async throws -> [CategorySum] {
        try await run { try await client.categorySums(query: .init(scope: scope.query, from: from, to: to)).ok.body.json.sums }.map(CategorySum.init)
    }

    package func upcoming(scope: AccountScope, days: Int, count: Int) async throws -> [UpcomingOrder] {
        try await run { try await client.upcomingOrders(query: .init(scope: scope.query, days: days, count: count)).ok.body.json.items }.map(UpcomingOrder.init)
    }

    // ---------- Fetch from the banks ----------

    package func startSync(_ target: SyncTarget) async throws -> [SyncRun] {
        let body: Operations.StartSync.Input.Body.JsonPayload = switch target {
        case .all: .init()
        case let .account(id): .init(accountId: id)
        case let .group(id): .init(groupId: id)
        }
        return try await run { try await client.startSync(body: .json(body)).ok.body.json }.map(SyncRun.init)
    }

    package func syncRuns() async throws -> [SyncRun] {
        try await run { try await client.listSync().ok.body.json }.map(SyncRun.init)
    }

    package func syncTan(runId: String, tan: String) async throws -> SyncRun {
        try await SyncRun(run { try await client.syncTan(path: .init(id: runId), body: .json(.init(tan: tan))).ok.body.json })
    }

    package func cancelSync(runId: String) async throws {
        _ = try await run { try await client.cancelSync(path: .init(id: runId)).ok }
    }

    // ---------- Transfers ----------

    /** Accounts the user can send transfers from. */
    package func transferAccounts() async throws -> [TransferAccount] {
        try await run { try await client.transferAccounts().ok.body.json }.map(TransferAccount.init)
    }

    /** The history of all users, newest first. */
    package func transfers(limit: Int, offset: Int = 0) async throws -> [Transfer] {
        try await run { try await client.listTransfers(query: .init(limit: limit, offset: offset)).ok.body.json }.map(Transfer.init)
    }

    package func transfer(id: Int) async throws -> Transfer {
        try await Transfer(run { try await client.getTransfer(path: .init(id: id)).ok.body.json })
    }

    /**
     * Submits a transfer; the server sends it to the bank in the background. The same request ID gives the
     * same transfer, so a retry after a lost answer never sends twice.
     */
    package func createTransfer(_ form: TransferForm, requestId: String) async throws -> Transfer {
        guard let accountId = form.accountId, let amount = form.cents else { throw APIError.server(status: 400, code: "invalid", message: "Bitte Konto und Betrag prüfen.") }
        let r = form.recurrence
        let execution: Operations.CreateTransfer.Input.Body.JsonPayload.ExecutionPayload = switch form.execution {
        case .now, .instant: .case1(.init(kind: .now))
        case .date: .case2(.init(kind: .date, date: form.date))
        case .standing:
            .case3(.init(firstDate: r.firstDate, unit: r.unit == .month ? .month : .week, every: r.every, executionDay: r.executionDay, lastDate: r.lastDate, kind: .standing))
        }
        let body = Operations.CreateTransfer.Input.Body.JsonPayload(
            requestId: requestId,
            accountId: accountId,
            payeeName: form.payeeName.trimmed,
            payeeIban: Iban.clean(form.payeeIban),
            payeeBic: form.bicToSend,
            amount: amount,
            remittance: form.remittanceText,
            instant: form.execution == .instant,
            execution: execution,
            pin: form.pin.isEmpty ? nil : form.pin
        )
        return try await Transfer(run { try await client.createTransfer(body: .json(body)).ok.body.json })
    }

    /** Changes an order at the bank; from there it runs like a transfer. */
    package func changeOrder(_ form: TransferForm, requestId: String) async throws -> Transfer {
        guard let order = form.change, let amount = form.cents else { throw APIError.server(status: 400, code: "invalid", message: "Bitte den Betrag prüfen.") }
        let r = form.recurrence
        let execution: Operations.ChangeOrder.Input.Body.JsonPayload.ExecutionPayload = switch order.kind {
        case .scheduled: .case1(.init(kind: .date, date: form.date))
        case .standing:
            .case2(.init(firstDate: r.firstDate, unit: r.unit == .month ? .month : .week, every: r.every, executionDay: r.executionDay, lastDate: r.lastDate, kind: .standing))
        }
        let body = Operations.ChangeOrder.Input.Body.JsonPayload(
            requestId: requestId,
            payeeName: form.payeeName.trimmed,
            payeeIban: Iban.clean(form.payeeIban),
            payeeBic: form.bicToSend,
            amount: amount,
            remittance: form.remittanceText,
            execution: execution,
            pin: form.pin.isEmpty ? nil : form.pin
        )
        return try await Transfer(run { try await client.changeOrder(path: .init(kind: order.kind == .standing ? .standing : .scheduled, id: order.orderId), body: .json(body)).ok.body.json })
    }

    /** Deletes an order at the bank; from there it runs like a transfer. */
    package func deleteOrder(_ order: OrderRef, pin: String, requestId: String) async throws -> Transfer {
        let body = Operations.DeleteOrder.Input.Body.JsonPayload(requestId: requestId, pin: pin.isEmpty ? nil : pin)
        return try await Transfer(run { try await client.deleteOrder(path: .init(kind: order.kind == .standing ? .standing : .scheduled, id: order.orderId), body: .json(body)).ok.body.json })
    }

    /** The orders of all accounts as last fetched, next run first, and the accounts whose orders the user can fetch. */
    package func orders() async throws -> (orders: [BankOrder], accounts: [OrderAccount]) {
        let answer = try await run { try await client.listOrders().ok.body.json }
        return (answer.orders.map(BankOrder.init), answer.accounts.map(OrderAccount.init))
    }

    /** Fetches only the orders of these accounts from their banks, in the background like a fetch. */
    package func fetchOrders(accountIds: [Int]) async throws -> [SyncRun] {
        try await run { try await client.fetchOrders(body: .json(.init(accountIds: accountIds))).ok.body.json }.map(SyncRun.init)
    }

    /** Goes on although the payee's name differs or could not be checked. */
    package func confirmTransfer(id: Int) async throws -> Transfer {
        try await Transfer(run { try await client.confirmTransfer(path: .init(id: id)).ok.body.json })
    }

    package func transferTan(id: Int, tan: String) async throws -> Transfer {
        try await Transfer(run { try await client.transferTan(path: .init(id: id), body: .json(.init(tan: tan))).ok.body.json })
    }

    package func cancelTransfer(id: Int) async throws -> Transfer {
        try await Transfer(run { try await client.cancelTransfer(path: .init(id: id)).ok.body.json })
    }

    /** Saved payees and counterparties of earlier debits. */
    package func payees() async throws -> Payees {
        try await Payees(run { try await client.listPayees().ok.body.json })
    }

    /** The bank of a German bank code, from the server's directory; nil if it is not listed. */
    package func bankName(blz: String) async throws -> String? {
        let hits = try await run { try await client.searchBanks(query: .init(q: blz)).ok.body.json }
        return hits.first { $0.blz == blz }.map { $0.place.isEmpty ? $0.name : "\($0.name), \($0.place)" }
    }

    /** The password once more, which the server asks for before a transfer after a while. */
    package func confirmPassword(_ password: String) async throws {
        _ = try await run { try await client.confirmPassword(body: .json(.init(value1: .init(password: password)))).ok }
    }

    // ---------- Errors ----------

    /** Runs a call and gives its error as APIError where the server or the network caused it. */
    private func run<T>(_ call: () async throws -> T) async throws -> T {
        do {
            return try await call()
        } catch let error as ClientError {
            if let api = error.underlyingError as? APIError { throw api }
            if let url = error.underlyingError as? URLError { throw APIError.unreachable(url.localizedDescription) }
            throw APIError.unreachable(error.underlyingError.localizedDescription)
        }
    }
}

/** Adds the device token; turns an error answer into APIError before the generated code sees it. */
struct ServerMiddleware: ClientMiddleware {
    let token: String?

    func intercept(
        _ request: HTTPRequest,
        body: HTTPBody?,
        baseURL: URL,
        operationID: String,
        next: @Sendable (HTTPRequest, HTTPBody?, URL) async throws -> (HTTPResponse, HTTPBody?)
    ) async throws -> (HTTPResponse, HTTPBody?) {
        var request = request
        var body = body
        if let token { request.headerFields[.authorization] = "Bearer \(token)" }
        if let keys = Self.requiredNullKeys[operationID], let original = body {
            let data = try await Data(collecting: original, upTo: 1024 * 1024)
            let filled = Self.fillNulls(data, keys: keys)
            request.headerFields[.contentLength] = String(filled.count)
            body = HTTPBody(filled)
        }
        let (response, responseBody) = try await next(request, body, baseURL)
        guard response.status.code >= 400 else { return (response, responseBody) }
        let data: Data? = if let responseBody { try? await Data(collecting: responseBody, upTo: 64 * 1024) } else { nil }
        throw APIError.from(status: response.status.code, body: data) ?? APIError.server(status: response.status.code, code: "http", message: "Fehler \(response.status.code)")
    }

    /// Request fields the server requires but that may be null. The generated encoder leaves a nil
    /// out entirely, so they are put back as an explicit null here.
    /// `execution.lastDate`: the key within the object `execution`, filled only for a standing order.
    static let requiredNullKeys: [String: [String]] = ["assignCategory": ["categoryId"], "createTransfer": ["execution.lastDate"], "changeOrder": ["execution.lastDate"]]

    static func fillNulls(_ data: Data, keys: [String]) -> Data {
        guard var object = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any] else { return data }
        for key in keys {
            let path = key.split(separator: ".").map(String.init)
            if path.count == 2 {
                guard var inner = object[path[0]] as? [String: Any], inner["kind"] as? String == "standing", inner[path[1]] == nil else { continue }
                inner[path[1]] = NSNull()
                object[path[0]] = inner
            } else if object[key] == nil {
                object[key] = NSNull()
            }
        }
        return (try? JSONSerialization.data(withJSONObject: object)) ?? data
    }
}
