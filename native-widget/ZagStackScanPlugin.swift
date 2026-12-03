import Foundation
import UIKit
import Capacitor
import Vision

// Weight-stack scanner: takes (or picks) one photo and reads the numbers printed on a machine's
// weight stack with Apple's on-device text recognition (Vision). Nothing is uploaded and the photo
// is not saved; only the recognised text is returned to the app.
@objc(ZagStackScanPlugin)
public class ZagStackScanPlugin: CAPPlugin, CAPBridgedPlugin, UIImagePickerControllerDelegate, UINavigationControllerDelegate {
    public let identifier = "ZagStackScanPlugin"
    public let jsName = "ZagStackScan"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "scan", returnType: CAPPluginReturnPromise)
    ]

    private var pendingCall: CAPPluginCall?

    // source: "camera" (default) or "library".
    @objc func scan(_ call: CAPPluginCall) {
        let wantsLibrary = call.getString("source") == "library"
        DispatchQueue.main.async {
            guard let presenter = self.bridge?.viewController else {
                call.reject("The camera is not available right now.")
                return
            }
            if self.pendingCall != nil {
                call.reject("A scan is already open.")
                return
            }
            let picker = UIImagePickerController()
            if !wantsLibrary && UIImagePickerController.isSourceTypeAvailable(.camera) {
                picker.sourceType = .camera
            } else {
                picker.sourceType = .photoLibrary
            }
            picker.delegate = self
            self.pendingCall = call
            presenter.present(picker, animated: true)
        }
    }

    @MainActor public func imagePickerControllerDidCancel(_ picker: UIImagePickerController) {
        picker.dismiss(animated: true)
        pendingCall?.resolve(["cancelled": true, "items": []])
        pendingCall = nil
    }

    @MainActor public func imagePickerController(_ picker: UIImagePickerController, didFinishPickingMediaWithInfo info: [UIImagePickerController.InfoKey: Any]) {
        picker.dismiss(animated: true)
        guard let call = pendingCall else { return }
        pendingCall = nil
        guard let image = info[.originalImage] as? UIImage else {
            call.reject("Could not read the photo.")
            return
        }
        // Redraw the photo upright (and no bigger than 3000 px) so text recognition always sees the
        // numbers the right way up, whatever way the phone was held.
        let longest = max(image.size.width, image.size.height)
        let scale = longest > 3000 ? 3000 / longest : 1
        let target = CGSize(width: floor(image.size.width * scale), height: floor(image.size.height * scale))
        let format = UIGraphicsImageRendererFormat.default()
        format.scale = 1
        let upright = UIGraphicsImageRenderer(size: target, format: format).image { _ in
            image.draw(in: CGRect(origin: .zero, size: target))
        }
        guard let cgImage = upright.cgImage else {
            call.reject("Could not read the photo.")
            return
        }
        let orientation = CGImagePropertyOrientation.up
        let request = VNRecognizeTextRequest { request, error in
            if let error = error {
                call.reject("Could not read numbers from the photo: \(error.localizedDescription)")
                return
            }
            var items: [[String: Any]] = []
            for observation in (request.results as? [VNRecognizedTextObservation]) ?? [] {
                let candidates = observation.topCandidates(3)
                guard let first = candidates.first else { continue }
                // Prefer a reading that contains digits (e.g. "100" over "IOO").
                let best = candidates.first(where: { $0.string.rangeOfCharacter(from: .decimalDigits) != nil }) ?? first
                let box = observation.boundingBox
                items.append([
                    "text": best.string,
                    "confidence": Double(best.confidence),
                    "x": Double(box.midX),
                    "y": Double(box.midY),
                    "h": Double(box.height)
                ])
            }
            call.resolve(["cancelled": false, "items": items])
        }
        request.recognitionLevel = .accurate
        request.usesLanguageCorrection = false
        // Weight-stack labels are small in a photo of the whole stack; the default minimum
        // (1/32 of the photo height) skips them. Read text down to 0.5% of the height.
        request.minimumTextHeight = 0.005
        request.recognitionLanguages = ["en-US"]
        DispatchQueue.global(qos: .userInitiated).async {
            let handler = VNImageRequestHandler(cgImage: cgImage, orientation: orientation, options: [:])
            do {
                try handler.perform([request])
            } catch {
                call.reject("Could not read numbers from the photo: \(error.localizedDescription)")
            }
        }
    }
}
