// What SwiftUI has on one platform only, under names of our own: the one place in the views that asks for
// the platform. Where it has nothing for a platform, the modifier does nothing there.

import MBMCore
import SwiftUI

// SwiftUI has a Transaction and another framework a Category: within the views both mean MBM's.
typealias Transaction = MBMCore.Transaction
typealias Category = MBMCore.Category

/** What the texts call the device in the user's hand. */
@MainActor
enum ThisDevice {
    static var name: String {
        #if os(iOS)
        UIDevice.current.userInterfaceIdiom == .pad ? "iPad" : "iPhone"
        #else
        "Gerät"
        #endif
    }
}

/** Which keys the keyboard on the screen shows. */
enum KeyboardKind { case url, digits, decimal, plain }

/** What the keyboard on the screen writes in capitals by itself. */
enum Capitalization { case never, words, characters }

extension View {
    /** Less room between the sections of a list, where the system lets one choose. */
    @ViewBuilder func compactSections() -> some View {
        #if os(iOS)
        listSectionSpacing(.compact)
        #else
        self
        #endif
    }

    /** The title small in the bar, for details and sheets. */
    func inlineTitle() -> some View {
        #if os(iOS)
        navigationBarTitleDisplayMode(.inline)
        #else
        self
        #endif
    }

    func keyboard(_ kind: KeyboardKind) -> some View {
        #if os(iOS)
        let type: UIKeyboardType = switch kind {
        case .url: .URL
        case .digits: .numberPad
        case .decimal: .decimalPad
        case .plain: .asciiCapable
        }
        return keyboardType(type)
        #else
        return self
        #endif
    }

    func capitalization(_ kind: Capitalization) -> some View {
        #if os(iOS)
        let input: TextInputAutocapitalization = switch kind {
        case .never: .never
        case .words: .words
        case .characters: .characters
        }
        return textInputAutocapitalization(input)
        #else
        return self
        #endif
    }
}

extension ToolbarItemPlacement {
    static var leadingEdge: ToolbarItemPlacement {
        #if os(iOS)
        .topBarLeading
        #else
        .navigation
        #endif
    }

    static var trailingEdge: ToolbarItemPlacement {
        #if os(iOS)
        .topBarTrailing
        #else
        .primaryAction
        #endif
    }
}

extension SearchFieldPlacement {
    /** The search field stays in sight while the list scrolls. */
    static var alwaysShown: SearchFieldPlacement {
        #if os(iOS)
        .navigationBarDrawer(displayMode: .always)
        #else
        .automatic
        #endif
    }
}
