import Foundation
import Capacitor
import HealthKit

// Apple Health: read-only access to the user's bodyweight (body mass).
// Zag Science never writes to Health. Registered through Capacitor's packageClassList by
// native-widget/install.rb, like the other Zag plugins.
@objc(ZagHealthPlugin)
public class ZagHealthPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "ZagHealthPlugin"
    public let jsName = "ZagHealth"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "isAvailable", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "requestBodyweightAccess", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "latestBodyweight", returnType: CAPPluginReturnPromise)
    ]

    private let store = HKHealthStore()

    private var bodyMassType: HKQuantityType? {
        HKQuantityType.quantityType(forIdentifier: .bodyMass)
    }

    @objc func isAvailable(_ call: CAPPluginCall) {
        call.resolve(["available": HKHealthStore.isHealthDataAvailable()])
    }

    // Shows Apple's Health permission sheet (only the first time; after that the person
    // changes it in Settings > Health > Data Access & Devices). Apple never tells apps
    // whether reading was allowed, so "requested" only means the sheet was handled.
    @objc func requestBodyweightAccess(_ call: CAPPluginCall) {
        guard HKHealthStore.isHealthDataAvailable(), let type = bodyMassType else {
            call.resolve(["available": false, "requested": false])
            return
        }
        store.requestAuthorization(toShare: nil, read: [type]) { success, error in
            if let error = error {
                call.reject("Could not ask for Apple Health access: \(error.localizedDescription)")
                return
            }
            call.resolve(["available": true, "requested": success])
        }
    }

    // The most recent bodyweight sample in Health, in kilograms. If access was not allowed,
    // Health simply returns nothing, so this resolves with found: false.
    @objc func latestBodyweight(_ call: CAPPluginCall) {
        guard HKHealthStore.isHealthDataAvailable(), let type = bodyMassType else {
            call.resolve(["found": false, "available": false])
            return
        }
        let newestFirst = NSSortDescriptor(key: HKSampleSortIdentifierEndDate, ascending: false)
        let query = HKSampleQuery(sampleType: type, predicate: nil, limit: 1, sortDescriptors: [newestFirst]) { _, samples, error in
            if let error = error {
                call.reject("Could not read bodyweight from Apple Health: \(error.localizedDescription)")
                return
            }
            guard let sample = samples?.first as? HKQuantitySample else {
                call.resolve(["found": false, "available": true])
                return
            }
            let kg = sample.quantity.doubleValue(for: HKUnit.gramUnit(with: .kilo))
            let formatter = ISO8601DateFormatter()
            call.resolve([
                "found": true,
                "available": true,
                "kg": kg,
                "date": formatter.string(from: sample.endDate),
                "source": sample.sourceRevision.source.name
            ])
        }
        store.execute(query)
    }
}
