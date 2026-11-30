import Foundation
import UIKit
import Capacitor
import StoreKit

// Zag Pro purchases through Apple's StoreKit 2.
// Registered through Capacitor's packageClassList by native-widget/install.rb (same as ZagWidgetPlugin).
// StoreKit verifies every transaction's signature on the device; only verified, unrevoked,
// unexpired Zag Pro transactions count as Pro.
@objc(ZagPurchasesPlugin)
public class ZagPurchasesPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "ZagPurchasesPlugin"
    public let jsName = "ZagPurchases"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "products", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "purchase", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "restore", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "entitlement", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "manageSubscriptions", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "requestReview", returnType: CAPPluginReturnPromise)
    ]

    private let monthlyId = "com.zagscience.app.pro.monthly"
    private let lifetimeId = "com.zagscience.app.pro.lifetime"
    private var proProductIds: Set<String> { [monthlyId, lifetimeId] }
    private var updatesTask: Task<Void, Never>?

    override public func load() {
        // Renewals, refunds, Ask to Buy approvals and purchases made on other devices arrive here.
        updatesTask = Task.detached { [weak self] in
            for await update in Transaction.updates {
                if case .verified(let transaction) = update {
                    await transaction.finish()
                }
                guard let strongSelf = self else { return }
                let state = await strongSelf.currentEntitlement()
                strongSelf.notifyListeners("entitlementChanged", data: state)
            }
        }
    }

    deinit {
        updatesTask?.cancel()
    }

    // The best current Zag Pro entitlement. Lifetime wins over a subscription.
    private func currentEntitlement() async -> [String: Any] {
        var best: Transaction?
        for await result in Transaction.currentEntitlements {
            guard case .verified(let transaction) = result else { continue }
            guard proProductIds.contains(transaction.productID), transaction.revocationDate == nil else { continue }
            if let expires = transaction.expirationDate, expires < Date() { continue }
            if best == nil || transaction.productID == lifetimeId {
                best = transaction
            }
        }
        guard let transaction = best else {
            return ["active": false, "verified": true]
        }
        var out: [String: Any] = [
            "active": true,
            "verified": true,
            "productId": transaction.productID,
            "lifetime": transaction.productID == lifetimeId
        ]
        if let expires = transaction.expirationDate {
            out["expiresAt"] = expires.timeIntervalSince1970 * 1000
        }
        return out
    }

    private func periodText(_ period: Product.SubscriptionPeriod) -> String {
        let unit: String
        switch period.unit {
        case .day: unit = "day"
        case .week: unit = "week"
        case .month: unit = "month"
        case .year: unit = "year"
        @unknown default: unit = "period"
        }
        return period.value == 1 ? "1 \(unit)" : "\(period.value) \(unit)s"
    }

    @objc func products(_ call: CAPPluginCall) {
        Task {
            do {
                let items = try await Product.products(for: Array(proProductIds))
                var list: [[String: Any]] = []
                for product in items {
                    var row: [String: Any] = [
                        "id": product.id,
                        "displayName": product.displayName,
                        "displayPrice": product.displayPrice
                    ]
                    if let subscription = product.subscription {
                        row["period"] = periodText(subscription.subscriptionPeriod)
                        let eligible = await subscription.isEligibleForIntroOffer
                        if eligible, let intro = subscription.introductoryOffer {
                            row["introOffer"] = [
                                "displayPrice": intro.displayPrice,
                                "period": periodText(intro.period),
                                "free": intro.paymentMode == .freeTrial
                            ]
                        }
                    }
                    list.append(row)
                }
                call.resolve(["products": list])
            } catch {
                call.reject("Could not load Zag Pro prices: \(error.localizedDescription)")
            }
        }
    }

    @objc func purchase(_ call: CAPPluginCall) {
        guard let productId = call.getString("productId"), proProductIds.contains(productId) else {
            call.reject("Unknown Zag Pro product")
            return
        }
        Task {
            do {
                guard let product = try await Product.products(for: [productId]).first else {
                    call.reject("This purchase is not available right now. Please try again later.")
                    return
                }
                let result = try await product.purchase()
                switch result {
                case .success(let verification):
                    guard case .verified(let transaction) = verification else {
                        call.reject("The purchase could not be verified by Apple.")
                        return
                    }
                    await transaction.finish()
                    var state = await currentEntitlement()
                    state["outcome"] = "purchased"
                    call.resolve(state)
                case .userCancelled:
                    call.resolve(["outcome": "cancelled"])
                case .pending:
                    call.resolve(["outcome": "pending"])
                @unknown default:
                    call.resolve(["outcome": "unknown"])
                }
            } catch {
                call.reject("The purchase could not be completed: \(error.localizedDescription)")
            }
        }
    }

    @objc func restore(_ call: CAPPluginCall) {
        Task {
            do {
                try await AppStore.sync()
            } catch {
                call.reject("Could not restore purchases: \(error.localizedDescription)")
                return
            }
            call.resolve(await currentEntitlement())
        }
    }

    @objc func entitlement(_ call: CAPPluginCall) {
        Task {
            call.resolve(await currentEntitlement())
        }
    }

    @objc func manageSubscriptions(_ call: CAPPluginCall) {
        Task { @MainActor in
            guard let scene = self.bridge?.viewController?.view.window?.windowScene else {
                call.reject("Subscription settings are not available right now.")
                return
            }
            do {
                try await AppStore.showManageSubscriptions(in: scene)
                call.resolve()
            } catch {
                call.reject("Could not open subscription settings: \(error.localizedDescription)")
            }
        }
    }

    // Apple's "Enjoying Zag Science?" rating prompt. Apple decides whether it actually appears
    // (at most three times a year per person), so this always resolves.
    @objc func requestReview(_ call: CAPPluginCall) {
        Task { @MainActor in
            if let scene = self.bridge?.viewController?.view.window?.windowScene {
                if #available(iOS 16.0, *) {
                    AppStore.requestReview(in: scene)
                } else {
                    SKStoreReviewController.requestReview(in: scene)
                }
            }
            call.resolve()
        }
    }
}
