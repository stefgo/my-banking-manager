#if DEBUG
import Foundation
import MBMCore

/**
 Debug builds only: environment variables that lead the app somewhere at launch, for looking at the
 simulator from the command line and for the pictures in the docs (clients/apple/README.md).
 */
@MainActor
enum LaunchOptions {
    private static func value(_ name: String) -> String? { ProcessInfo.processInfo.environment[name] }

    /**
     * MBM_PAIR holds a pairing link (`npm run dev:apple-server` prints one), so the simulator, which has
     * no camera, can be paired: `SIMCTL_CHILD_MBM_PAIR='mbm://pair?…' xcrun simctl launch booted local.mbm.ios`.
     */
    static func pair(_ session: AppSession) async {
        guard let text = value("MBM_PAIR"), let link = PairingLink(text) else { return }
        try? await session.pair(link)
    }

    /**
     * MBM_TAB picks the area, MBM_ACCOUNT and MBM_GROUP open the bookings of an account or group, MBM_BOOKING one booking. MBM_TRANSFER opens the form
     * (edit), the check (review) or the details of the transfer with that ID; MBM_ORDER shows the orders
     * (list), the details of one (standing:1), or the form that changes or deletes the first one (change,
     * remove).
     */
    static func apply(to router: Router, data: BankData) {
        if let area = value("MBM_TAB").flatMap(Area.init) { router.area = area }
        if let id = value("MBM_ACCOUNT").flatMap({ Int($0) }) { router[path: .accounts] = [.bookings(BookingsTarget(scope: .account(id)))] }
        if let id = value("MBM_GROUP").flatMap({ Int($0) }) { router[path: .accounts] = [.bookings(BookingsTarget(scope: .group(id)))] }
        if let id = value("MBM_BOOKING").flatMap({ Int($0) }) { router[path: .accounts] = [.booking(id)] }
        // Nothing covers a transfer that is on its way
        guard router.sheet == nil else { return }
        let what = value("MBM_TRANSFER")
        if let order = value("MBM_ORDER") {
            router.transferList = .orders
            switch order {
            case "list": break
            case "change": if let first = data.orders.first { router.start(.new(TransferForm(changing: first.ref), atCheck: what == "review")) }
            case "remove": if let first = data.orders.first { router.start(.remove(first.ref)) }
            default: router[path: .transfers] = [.order(order)]
            }
        } else if let what {
            if let id = Int(what) { router[path: .transfers] = [.transfer(id)] } else { router.start(what == "edit" ? .new(nil) : .new(sample(data.transferAccounts), atCheck: true)) }
        }
    }

    /** The invented payee of the test server; MBM_EXECUTION chooses how it runs. */
    private static func sample(_ accounts: [TransferAccount]) -> TransferForm {
        var form = TransferForm()
        if let first = accounts.first { form.choose(accountId: first.id, source: first, before: nil) }
        form.take(payee: "Erika Mustermann", iban: "DE89370400440532013000", bic: nil)
        form.amount = "42,50"
        form.remittance[0] = "Rechnung 4711"
        if let choice = value("MBM_EXECUTION").flatMap(ExecutionChoice.init) { form.choose(execution: choice, rules: accounts.first?.rules) }
        return form
    }
}
#endif
