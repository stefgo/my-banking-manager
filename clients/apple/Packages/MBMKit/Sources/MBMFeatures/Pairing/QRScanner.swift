import SwiftUI

public enum ScanOutcome: Equatable, Sendable {
    case code(String)
    case failed(String)
}

/** Reads the QR code to pair with. The app brings it, with what its platform has; without one the user types. */
public struct QRScanner {
    /** Whether this device has a camera that can do it. */
    let isSupported: Bool
    /** The picture of the camera; the first code, or the reason why there is none, ends the scan. */
    let view: (@escaping (ScanOutcome) -> Void) -> AnyView

    public init(isSupported: Bool, view: @escaping (@escaping (ScanOutcome) -> Void) -> AnyView) {
        self.isSupported = isSupported
        self.view = view
    }
}

extension EnvironmentValues {
    @Entry public var qrScanner: QRScanner?
}
