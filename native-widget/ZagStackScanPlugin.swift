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
        // Let the app show "Reading the numbers..." while this runs.
        notifyListeners("reading", data: [:])
        DispatchQueue.global(qos: .userInitiated).async {
            let items = ZagStackScanPlugin.readStack(cgImage)
            call.resolve(["cancelled": false, "items": items])
        }
    }

    // Reads the whole photo, then overlapping close-up sections of it. Labels on a stack are small in a
    // photo of the whole machine, and reading sections gives each label many more pixels. The app
    // merges the repeats. Positions are returned as 0-1 fractions of the photo, measured from the top-left.
    static func readStack(_ image: CGImage) -> [[String: Any]] {
        let W = CGFloat(image.width), H = CGFloat(image.height)
        var rects: [CGRect] = [CGRect(x: 0, y: 0, width: W, height: H)]
        let cols = W > H ? 3 : 2, rows = W > H ? 2 : 3
        let tw = W / CGFloat(cols), th = H / CGFloat(rows)
        let ox = tw * 0.15, oy = th * 0.15
        for r in 0..<rows {
            for c in 0..<cols {
                let x0 = max(0, CGFloat(c) * tw - ox), y0 = max(0, CGFloat(r) * th - oy)
                let x1 = min(W, CGFloat(c + 1) * tw + ox), y1 = min(H, CGFloat(r + 1) * th + oy)
                rects.append(CGRect(x: x0, y: y0, width: x1 - x0, height: y1 - y0).integral)
            }
        }
        var items: [[String: Any]] = []
        for (index, rect) in rects.enumerated() {
            items.append(contentsOf: recognise(image, rect: rect, fullW: W, fullH: H, minHeight: index == 0 ? 0.005 : 0.01, pass: index))
        }
        return items
    }

    static func recognise(_ image: CGImage, rect: CGRect, fullW: CGFloat, fullH: CGFloat, minHeight: Float, pass: Int) -> [[String: Any]] {
        guard let crop = image.cropping(to: rect) else { return [] }
        let request = VNRecognizeTextRequest()
        request.recognitionLevel = .accurate
        request.usesLanguageCorrection = false
        request.minimumTextHeight = minHeight
        request.recognitionLanguages = ["en-US"]
        let handler = VNImageRequestHandler(cgImage: crop, orientation: .up, options: [:])
        do {
            try handler.perform([request])
        } catch {
            return []
        }
        // Vision boxes are 0-1 within the section, from the bottom-left; convert to the whole photo, top-left.
        func place(_ b: CGRect) -> [String: Double] {
            let x = (rect.minX + b.midX * rect.width) / fullW
            let y = (rect.minY + (1 - b.midY) * rect.height) / fullH
            return ["x": Double(x), "y": Double(y), "w": Double(b.width * rect.width / fullW), "h": Double(b.height * rect.height / fullH)]
        }
        let digits = try? NSRegularExpression(pattern: "\\d+(?:[.,]\\d+)?")
        var out: [[String: Any]] = []
        for observation in (request.results as? [VNRecognizedTextObservation]) ?? [] {
            let candidates = observation.topCandidates(3)
            guard let first = candidates.first else { continue }
            // Prefer a reading that contains digits (e.g. "100" over "IOO").
            let best = candidates.first(where: { $0.string.rangeOfCharacter(from: .decimalDigits) != nil }) ?? first
            let text = best.string
            let box = place(observation.boundingBox)
            var numbers: [[String: Any]] = []
            if let digits = digits {
                let whole = NSRange(text.startIndex..<text.endIndex, in: text)
                for match in digits.matches(in: text, options: [], range: whole) {
                    guard let range = Range(match.range, in: text) else { continue }
                    var number: [String: Any] = ["text": String(text[range])]
                    // Each number's own position (a "20  9" label has two numbers side by side).
                    let where_: [String: Double]
                    if let sub = try? best.boundingBox(for: range) {
                        where_ = place(sub.boundingBox)
                    } else {
                        where_ = box
                    }
                    for (k, v) in where_ { number[k] = v }
                    numbers.append(number)
                }
            }
            var item: [String: Any] = ["text": text, "confidence": Double(best.confidence), "numbers": numbers, "pass": pass]
            for (k, v) in box { item[k] = v }
            out.append(item)
        }
        return out
    }
}
