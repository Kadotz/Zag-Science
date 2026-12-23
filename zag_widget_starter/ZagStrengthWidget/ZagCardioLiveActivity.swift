import ActivityKit
import SwiftUI
import WidgetKit

// Lock Screen + Dynamic Island view for a running Cardio timer (1.5).
// The clock uses Text(date, style: .timer), which iOS updates every second on its own,
// so nothing has to be sent from the app while the timer runs.
private let laPurple = Color(red: 0.906, green: 0.235, blue: 1.0)      // #e73cff
private let laLilac = Color(red: 0.867, green: 0.647, blue: 1.0)       // #dda5ff
private let laBackground = Color(red: 0.035, green: 0.031, blue: 0.067)

struct ZagCardioLiveActivity: Widget {
    var body: some WidgetConfiguration {
        ActivityConfiguration(for: ZagCardioActivityAttributes.self) { context in
            HStack(spacing: 12) {
                Text(context.attributes.icon).font(.system(size: 32))
                VStack(alignment: .leading, spacing: 3) {
                    Text(context.attributes.activity)
                        .font(.system(size: 17, weight: .bold))
                        .foregroundColor(.white)
                    if !context.state.detail.isEmpty {
                        Text(context.state.detail)
                            .font(.system(size: 13, weight: .medium))
                            .foregroundColor(laLilac)
                            .lineLimit(1)
                    }
                    Text("Zag Science · tap to finish")
                        .font(.system(size: 11))
                        .foregroundColor(.white.opacity(0.55))
                }
                Spacer(minLength: 6)
                Text(context.state.startedAt, style: .timer)
                    .font(.system(size: 32, weight: .heavy, design: .rounded))
                    .monospacedDigit()
                    .foregroundColor(laPurple)
                    .multilineTextAlignment(.trailing)
                    .frame(maxWidth: 140, alignment: .trailing)
            }
            .padding(.horizontal, 16)
            .padding(.vertical, 14)
            .activityBackgroundTint(laBackground)
            .activitySystemActionForegroundColor(.white)
            .widgetURL(URL(string: "zagscience://cardio"))
        } dynamicIsland: { context in
            DynamicIsland {
                DynamicIslandExpandedRegion(.leading) {
                    HStack(spacing: 6) {
                        Text(context.attributes.icon).font(.system(size: 22))
                        Text(context.attributes.activity)
                            .font(.system(size: 16, weight: .bold))
                            .foregroundColor(.white)
                    }
                    .padding(.leading, 4)
                }
                DynamicIslandExpandedRegion(.trailing) {
                    Text(context.state.startedAt, style: .timer)
                        .font(.system(size: 24, weight: .heavy, design: .rounded))
                        .monospacedDigit()
                        .foregroundColor(laPurple)
                        .multilineTextAlignment(.trailing)
                        .frame(maxWidth: 110, alignment: .trailing)
                }
                DynamicIslandExpandedRegion(.bottom) {
                    Text(context.state.detail.isEmpty ? "Tap to open Zag Science and finish" : context.state.detail)
                        .font(.system(size: 13, weight: .medium))
                        .foregroundColor(laLilac)
                        .lineLimit(1)
                }
            } compactLeading: {
                Text(context.attributes.icon).font(.system(size: 15))
            } compactTrailing: {
                Text(context.state.startedAt, style: .timer)
                    .font(.system(size: 14, weight: .bold, design: .rounded))
                    .monospacedDigit()
                    .foregroundColor(laPurple)
                    .multilineTextAlignment(.trailing)
                    .frame(width: 54)
            } minimal: {
                Text(context.attributes.icon).font(.system(size: 14))
            }
            .widgetURL(URL(string: "zagscience://cardio"))
            .keylineTint(laPurple)
        }
    }
}
