import LocalAuthentication

/** How this device recognizes its user, by the name the system uses: iPads have Touch ID or Face ID. */
package enum Biometry {
    private static let type: LABiometryType = {
        let context = LAContext()
        // The type is known only after asking, whatever the answer
        _ = context.canEvaluatePolicy(.deviceOwnerAuthenticationWithBiometrics, error: nil)
        return context.biometryType
    }()

    package static var name: String {
        switch type {
        case .touchID: "Touch ID"
        case .opticID: "Optic ID"
        default: "Face ID"
        }
    }

    /** SF Symbol. */
    package static var symbol: String {
        switch type {
        case .touchID: "touchid"
        case .opticID: "opticid"
        default: "faceid"
        }
    }
}
