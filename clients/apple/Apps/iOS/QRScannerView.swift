import MBMFeatures
import SwiftUI
import VisionKit

extension QRScanner {
    /** The camera of this device. */
    @MainActor static let camera = QRScanner(isSupported: DataScannerViewController.isSupported) { done in AnyView(QRScannerView(done: done)) }
}

/**
 * The camera, looking for a QR code (VisionKit); the first one ends the scan. Scanning starts once the
 * scanner is on screen; if it cannot start, the scan ends with the reason.
 */
struct QRScannerView: UIViewControllerRepresentable {
    let done: (ScanOutcome) -> Void

    func makeUIViewController(context: Context) -> ScannerHost {
        ScannerHost(done: done)
    }

    func updateUIViewController(_ controller: ScannerHost, context: Context) {}

    final class ScannerHost: UIViewController, DataScannerViewControllerDelegate {
        private let done: (ScanOutcome) -> Void
        private let scanner = DataScannerViewController(
            recognizedDataTypes: [.barcode(symbologies: [.qr])],
            qualityLevel: .balanced,
            isHighlightingEnabled: true
        )
        private var finished = false

        init(done: @escaping (ScanOutcome) -> Void) {
            self.done = done
            super.init(nibName: nil, bundle: nil)
        }

        @available(*, unavailable)
        required init?(coder: NSCoder) { fatalError("init(coder:) is not used") }

        override func viewDidLoad() {
            super.viewDidLoad()
            scanner.delegate = self
            addChild(scanner)
            scanner.view.frame = view.bounds
            scanner.view.autoresizingMask = [.flexibleWidth, .flexibleHeight]
            view.addSubview(scanner.view)
            scanner.didMove(toParent: self)
        }

        override func viewDidAppear(_ animated: Bool) {
            super.viewDidAppear(animated)
            guard !finished, !scanner.isScanning else { return }
            guard DataScannerViewController.isAvailable else {
                finish(.failed("MBM hat keinen Zugriff auf die Kamera. Erlaube ihn in den Einstellungen unter Apps → MBM, oder gib Adresse und Token von Hand ein."))
                return
            }
            do {
                try scanner.startScanning()
            } catch {
                finish(.failed("Die Kamera ließ sich nicht starten. Gib Adresse und Token von Hand ein."))
            }
        }

        func dataScanner(_ scanner: DataScannerViewController, didAdd items: [RecognizedItem], allItems: [RecognizedItem]) {
            for item in items {
                if case let .barcode(code) = item, let text = code.payloadStringValue {
                    finish(.code(text))
                    return
                }
            }
        }

        private func finish(_ outcome: ScanOutcome) {
            guard !finished else { return }
            finished = true
            scanner.stopScanning()
            done(outcome)
        }
    }
}
