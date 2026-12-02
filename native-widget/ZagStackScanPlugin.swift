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
        guard let image = info[.originalImage] as? UIImage, let cgImage = image.cgImage else {
            call.reject("Could not read the photo.")
            return
        }
        let orientation = ZagStackScanPlugin.cgOrientation(image.imageOrientation)
        let request = VNRecognizeTextRequest { request, error in
            if let error = error {
                call.reject("Could not read numbers from the photo: \(error.localizedDescription)")
                return
            }
            var items: [[String: Any]] = []
            for observation in (request.results as? [VNRecognizedTextObservation]) ?? [] {
                guard let best = observation.topCandidates(1).first else { continue }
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
        DispatchQueue.global(qos: .userInitiated).async {
            let handler = VNImageRequestHandler(cgImage: cgImage, orientation: orientation, options: [:])
            do {
                try handler.perform([request])
            } catch {
                call.reject("Could not read numbers from the photo: \(error.localizedDescription)")
            }
        }
    }

    private static func cgOrientation(_ orientation: UIImage.Orientation) -> CGImagePropertyOrientation {
        switch orientation {
        case .up: return .up
        case .down: return .down
        case .left: return .left
        case .right: return .right
        case .upMirrored: return .upMirrored
        case .downMirrored: return .downMirrored
        case .leftMirrored: return .leftMirrored
        case .rightMirrored: return .rightMirrored
        @unknown default: return .up
        }
    }
}
