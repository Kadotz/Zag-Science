# Zag Science: privacy data inventory and App Store privacy answers

Prepared 29 November 2026 from the app code (ios-development) and a read-only review of the live Supabase project (Frankfurt, EU). Not legal advice.

## Data inventory

| Data | Where stored | Why | Who can access | Retention | Export | Deletion |
|---|---|---|---|---|---|---|
| Workouts, sets, maxes, PBs, splits, bodyweight log, streak, settings | iPhone (app storage) | Core app, offline use | Only the user | Until deleted by the user or app removal | Export Backup | Delete account erases it; or delete the app |
| Latest bodyweight read from Apple Health (only if turned on; read only) | iPhone, then as bodyweight above | Keep bodyweight current | As bodyweight | As bodyweight | As bodyweight | Turn off in app or Health settings |
| Strength progress, streak, Pro flag | iPhone App Group (widget) | Home-screen widget | Only the user | Overwritten on each sync | n/a | Delete the app |
| Email, hashed password, username, display name, consent date | Supabase Auth + `profiles` | Account, sign-in | User; developer (dashboard) | Until account deletion | Email request | Delete account |
| Bodyweight (latest), streak | Supabase `profiles` | Leaderboards | All signed-in users | Until account deletion | Export Backup / request | Delete account |
| Personal bests (exercise, weight, reps, date) | Supabase `personal_bests` | Backup, leaderboards, group PR alerts | User; group members (best per exercise) | Until account deletion | Export Backup | Delete account |
| Workout backups (full app data snapshot) | Supabase `workouts` | Cloud backup / restore | Only the user | 5 newest (+1 legacy) | Export Backup | Delete account |
| Groups, memberships, group exercises | Supabase `groups`, `group_members`, `group_exercises` | Groups and leaderboards | Group members | Until deleted; hosted groups handed over on account deletion | Request | Leave/exile group; delete account |
| APNs device token, group alert choices | Supabase `push_tokens` | Group PR notifications | Server only | Until account deletion or token invalid | Request | Delete account |
| IP address, device/browser info | Supabase logs; GitHub Pages | Security, delivery | Providers | Provider log retention | n/a | n/a |
| Purchases (Zag Pro) | Apple; checked on device via StoreKit | Unlock Pro | Apple | Apple's policy | Apple | Apple |

No analytics, advertising, crash-reporting or tracking SDKs are used.

## App Store Connect → App Privacy answers

Data collection: **Yes, we collect data.** Tracking: **No** for every type.

| Apple category | Data type | Linked to user | Used for tracking | Purpose |
|---|---|---|---|---|
| Contact Info | Email Address | Yes | No | App Functionality |
| Health & Fitness | Health (bodyweight) | Yes | No | App Functionality |
| Health & Fitness | Fitness (workouts, PBs) | Yes | No | App Functionality |
| Identifiers | User ID (account ID, username) | Yes | No | App Functionality |
| User Content | Other User Content (group names, emblems) | Yes | No | App Functionality |

Not collected: purchases (checked on device only), location, contacts, browsing/search history, diagnostics, usage data, advertising data.

Judgement call: the APNs push token is stored to deliver group alerts. Apple's "Device ID" type is aimed at device or advertising identifiers; many apps do not declare push tokens. Declare it under Identifiers → Device ID (App Functionality) if you prefer to be cautious.

Privacy Policy URL: https://kadotz.github.io/Zag-Science/privacy.html

## Still to do

- Contact address set to K.ZagScience@gmail.com.
- Publish `privacy.html` on the branch GitHub Pages serves (the live site is the older web build, not `ios-development`).
- Check whether the ICO data protection fee applies (ico.org.uk "Do I need to pay?" self-assessment).
- Accounts created before 29 Nov 2026 (TestFlight testers) did not see the consent tick box.
