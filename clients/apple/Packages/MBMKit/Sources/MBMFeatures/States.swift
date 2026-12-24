import MBMCore
import MBMDesign
import SwiftUI

// Nothing there, on the way, did not come: the same on every page (web client: Empty, Loaded).

/** A list without rows: what is missing and how it gets here. */
struct EmptyState: View {
    let title: String
    let symbol: String
    let text: String

    init(_ title: String, symbol: String, text: String) {
        self.title = title
        self.symbol = symbol
        self.text = text
    }

    var body: some View {
        ContentUnavailableView(title, systemImage: symbol, description: Text(text))
            .frame(maxWidth: .infinity)
            .listRowBackground(Color.clear)
            .listRowSeparator(.hidden)
    }
}

/** Data on its way for the first time; a refresh keeps the old data instead. */
struct LoadingState: View {
    var body: some View {
        ProgressView()
            .controlSize(.large)
            .frame(maxWidth: .infinity, minHeight: 160)
            .listRowBackground(Color.clear)
            .listRowSeparator(.hidden)
            .accessibilityLabel("Wird geladen")
    }
}

/** Data that did not come, with the reason and a retry. */
struct FailedState: View {
    let title: String
    let message: String
    let retry: () async -> Void

    var body: some View {
        ContentUnavailableView {
            Label(title, systemImage: "exclamationmark.triangle")
        } description: {
            Text(message)
        } actions: {
            Button("Erneut versuchen") { Task { await retry() } }.buttonStyle(.glass)
        }
        .frame(maxWidth: .infinity)
        .listRowBackground(Color.clear)
        .listRowSeparator(.hidden)
    }
}
