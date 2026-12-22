import Testing
@testable import MBMCore

@Suite("Router") @MainActor
struct RouterTests {
    private let giro = Destination.bookings(BookingsTarget(scope: .account(1)))

    @Test func opensOnTopOfTheAreaInSight() {
        let router = Router()
        router.open(giro)
        router.open(.booking(7))
        #expect(router.area == .overview)
        #expect(router[path: .overview] == [giro, .booking(7)])
        #expect(router[path: .accounts].isEmpty)
    }

    @Test func everyAreaKeepsWhatIsOpen() {
        let router = Router()
        router.open(giro, in: .accounts)
        router.open(.order("standing:1"), in: .transfers)
        #expect(router.area == .transfers)
        router.area = .accounts
        router.open(.booking(7))
        #expect(router[path: .accounts] == [giro, .booking(7)])
        #expect(router[path: .transfers] == [.order("standing:1")])
        // Back, as a stack writes it
        router[path: .accounts].removeLast()
        #expect(router[path: .accounts] == [giro])
    }

    /** Another transfer is another sheet; the same one keeps it, whatever its form holds by now. */
    @Test func sheets() {
        let router = Router()
        router.start(.new(nil))
        #expect(router.sheet == .transfer(.new(nil)))
        #expect(router.sheet?.id == Router.Sheet.transfer(.new(TransferForm(), atCheck: true)).id)
        #expect(Router.Sheet.transfer(.run(1)).id != Router.Sheet.transfer(.run(2)).id)
        #expect(Router.Sheet.sync.id != Router.Sheet.device.id)
    }
}
