import Foundation
#if canImport(ActivityKit)
import ActivityKit

// Live Activity data for a running Cardio timer (1.5). This one file is compiled into BOTH the app
// (which starts and ends the activity) and the widget extension (which draws it on the Lock Screen
// and in the Dynamic Island), so the two always agree on the shape of the data.
@available(iOS 16.1, *)
public struct ZagCardioActivityAttributes: ActivityAttributes {
    public struct ContentState: Codable, Hashable {
        // When Start was pressed. iOS counts the clock up from here by itself, so the time stays
        // right even when Zag Science is closed.
        public var startedAt: Date
        // Second line, e.g. "Training", "Mission · Long run · 8 km", "Run 5 km · beat 26:55".
        public var detail: String
        public init(startedAt: Date, detail: String) {
            self.startedAt = startedAt
            self.detail = detail
        }
    }
    public var activity: String   // "Run", "Swim", ...
    public var icon: String       // emoji for the activity (fallback)
    public var art: String        // picture key: run, treadmill, walk, bike, spin, swim, rower, cross, stairs
    public init(activity: String, icon: String, art: String = "") {
        self.activity = activity
        self.icon = icon
        self.art = art
    }
}
#endif
