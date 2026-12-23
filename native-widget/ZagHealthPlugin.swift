import Foundation
import Capacitor
import HealthKit

// Apple Health: read-only access to the user's bodyweight (body mass) and, from 1.5, their
// workouts (runs, rides, swims...) for the Cardio page.
// Zag Science never writes to Health. Registered through Capacitor's packageClassList by
// native-widget/install.rb, like the other Zag plugins.
@objc(ZagHealthPlugin)
public class ZagHealthPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "ZagHealthPlugin"
    public let jsName = "ZagHealth"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "isAvailable", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "requestBodyweightAccess", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "latestBodyweight", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "requestWorkoutAccess", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "recentWorkouts", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "heartRateWindow", returnType: CAPPluginReturnPromise)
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

    // ---- Workouts (Cardio page) ----
    private var workoutReadTypes: Set<HKObjectType> {
        var set: Set<HKObjectType> = [HKObjectType.workoutType()]
        let ids: [HKQuantityTypeIdentifier] = [.distanceWalkingRunning, .distanceCycling, .distanceSwimming, .flightsClimbed, .heartRate, .activeEnergyBurned]
        for id in ids { if let t = HKQuantityType.quantityType(forIdentifier: id) { set.insert(t) } }
        return set
    }

    @objc func requestWorkoutAccess(_ call: CAPPluginCall) {
        guard HKHealthStore.isHealthDataAvailable() else {
            call.resolve(["available": false, "requested": false])
            return
        }
        store.requestAuthorization(toShare: nil, read: workoutReadTypes) { success, error in
            if let error = error {
                call.reject("Could not ask for Apple Health access: \(error.localizedDescription)")
                return
            }
            call.resolve(["available": true, "requested": success])
        }
    }

    private func activityName(_ t: HKWorkoutActivityType) -> String {
        switch t {
        case .running: return "running"
        case .walking: return "walking"
        case .hiking: return "hiking"
        case .cycling: return "cycling"
        case .swimming: return "swimming"
        case .rowing: return "rowing"
        case .elliptical: return "elliptical"
        case .stairClimbing, .stairs: return "stairs"
        default: return "other"
        }
    }

    // Workouts from the last `days` days (default 14), newest first. Only reads; never writes.
    @objc func recentWorkouts(_ call: CAPPluginCall) {
        guard HKHealthStore.isHealthDataAvailable() else {
            call.resolve(["available": false, "workouts": []])
            return
        }
        let days = max(1, min(60, call.getInt("days") ?? 14))
        let start = Calendar.current.date(byAdding: .day, value: -days, to: Date()) ?? Date()
        let predicate = HKQuery.predicateForSamples(withStart: start, end: Date(), options: [])
        let newestFirst = NSSortDescriptor(key: HKSampleSortIdentifierStartDate, ascending: false)
        let query = HKSampleQuery(sampleType: HKObjectType.workoutType(), predicate: predicate, limit: 60, sortDescriptors: [newestFirst]) { [weak self] _, samples, error in
            guard let self = self else { return }
            if let error = error {
                call.reject("Could not read workouts from Apple Health: \(error.localizedDescription)")
                return
            }
            let formatter = ISO8601DateFormatter()
            var out: [[String: Any]] = []
            for case let w as HKWorkout in samples ?? [] {
                let name = self.activityName(w.workoutActivityType)
                if name == "other" { continue }
                let meters = w.totalDistance?.doubleValue(for: HKUnit.meter()) ?? 0
                let floors = w.totalFlightsClimbed?.doubleValue(for: HKUnit.count()) ?? 0
                let indoor = (w.metadata?[HKMetadataKeyIndoorWorkout] as? Bool) ?? false
                out.append([
                    "id": w.uuid.uuidString,
                    "activity": name,
                    "indoor": indoor,
                    "start": formatter.string(from: w.startDate),
                    "end": formatter.string(from: w.endDate),
                    "duration": w.duration,
                    "distKm": meters / 1000.0,
                    "floors": floors,
                    "source": w.sourceRevision.source.name
                ])
            }
            call.resolve(["available": true, "workouts": out])
        }
        store.execute(query)
    }

    // Heart rate (average / max) and active calories recorded by any watch or band between two times,
    // e.g. the Start and Finish of the Zag Science cardio timer. Only reads.
    @objc func heartRateWindow(_ call: CAPPluginCall) {
        guard HKHealthStore.isHealthDataAvailable(),
              let hrType = HKQuantityType.quantityType(forIdentifier: .heartRate),
              let energyType = HKQuantityType.quantityType(forIdentifier: .activeEnergyBurned) else {
            call.resolve(["available": false, "count": 0])
            return
        }
        let parser = ISO8601DateFormatter()
        parser.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        let plain = ISO8601DateFormatter()
        func date(_ key: String) -> Date? {
            guard let s = call.getString(key) else { return nil }
            return parser.date(from: s) ?? plain.date(from: s)
        }
        guard let start = date("start"), let end = date("end"), end > start else {
            call.reject("Start and end times are needed")
            return
        }
        let predicate = HKQuery.predicateForSamples(withStart: start, end: end, options: [])
        let bpm = HKUnit.count().unitDivided(by: HKUnit.minute())
        let hrQuery = HKSampleQuery(sampleType: hrType, predicate: predicate, limit: HKObjectQueryNoLimit, sortDescriptors: nil) { [weak self] _, samples, error in
            guard let self = self else { return }
            if let error = error {
                call.reject("Could not read heart rate from Apple Health: \(error.localizedDescription)")
                return
            }
            let values = (samples as? [HKQuantitySample] ?? []).map { $0.quantity.doubleValue(for: bpm) }
            let sources = Array(Set((samples ?? []).map { $0.sourceRevision.source.name }))
            let energyQuery = HKStatisticsQuery(quantityType: energyType, quantitySamplePredicate: predicate, options: .cumulativeSum) { _, stats, _ in
                let kcal = stats?.sumQuantity()?.doubleValue(for: HKUnit.kilocalorie()) ?? 0
                var result: [String: Any] = ["available": true, "count": values.count, "kcal": kcal, "sources": sources]
                if !values.isEmpty {
                    result["avg"] = values.reduce(0, +) / Double(values.count)
                    result["max"] = values.max() ?? 0
                }
                call.resolve(result)
            }
            self.store.execute(energyQuery)
        }
        store.execute(hrQuery)
    }
}
