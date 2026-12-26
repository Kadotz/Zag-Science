import Foundation
import Capacitor
#if canImport(ActivityKit)
import ActivityKit
#endif

// Shows a running Cardio timer as a Live Activity (Lock Screen + Dynamic Island).
// start() replaces any Zag activity already showing; end() removes it.
// Registered through Capacitor's packageClassList by native-widget/install.rb.
@objc(ZagLiveActivityPlugin)
public class ZagLiveActivityPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "ZagLiveActivityPlugin"
    public let jsName = "ZagLiveActivity"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "isSupported", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "start", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "end", returnType: CAPPluginReturnPromise)
    ]

    @objc func isSupported(_ call: CAPPluginCall) {
        #if canImport(ActivityKit)
        if #available(iOS 16.2, *) {
            call.resolve(["supported": true, "enabled": ActivityAuthorizationInfo().areActivitiesEnabled])
            return
        }
        #endif
        call.resolve(["supported": false, "enabled": false])
    }

    @objc func start(_ call: CAPPluginCall) {
        #if canImport(ActivityKit)
        if #available(iOS 16.2, *) {
            let name = call.getString("activity") ?? "Cardio"
            let icon = call.getString("icon") ?? "🏃"
            let art = call.getString("art") ?? ""
            let detail = call.getString("detail") ?? ""
            let startMs = call.getDouble("start") ?? Date().timeIntervalSince1970 * 1000
            Task {
                await ZagLiveActivityPlugin.endAll()
                guard ActivityAuthorizationInfo().areActivitiesEnabled else {
                    call.resolve(["started": false, "reason": "Live Activities are turned off for Zag Science in Settings"])
                    return
                }
                do {
                    let attributes = ZagCardioActivityAttributes(activity: name, icon: icon, art: art)
                    let state = ZagCardioActivityAttributes.ContentState(
                        startedAt: Date(timeIntervalSince1970: startMs / 1000), detail: detail)
                    let activity = try Activity.request(
                        attributes: attributes,
                        content: ActivityContent(state: state, staleDate: nil),
                        pushType: nil)
                    call.resolve(["started": true, "id": activity.id])
                } catch {
                    call.resolve(["started": false, "reason": error.localizedDescription])
                }
            }
            return
        }
        #endif
        call.resolve(["started": false, "reason": "Needs iOS 16.2 or later"])
    }

    @objc func end(_ call: CAPPluginCall) {
        #if canImport(ActivityKit)
        if #available(iOS 16.2, *) {
            Task {
                await ZagLiveActivityPlugin.endAll()
                call.resolve(["ended": true])
            }
            return
        }
        #endif
        call.resolve(["ended": false])
    }

    #if canImport(ActivityKit)
    @available(iOS 16.2, *)
    static func endAll() async {
        for activity in Activity<ZagCardioActivityAttributes>.activities {
            await activity.end(nil, dismissalPolicy: .immediate)
        }
    }
    #endif
}
