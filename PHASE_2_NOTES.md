# Zag Science — Phase 2: exercise names, per-position weeks, temporary swaps

Built on commit `27a0b0a` ("Zag Science v107", branch `ios-development`).

## Files changed
- `index.html` — all app changes (one new "ZAG data layer v4" block plus edits to the Workout page, split editor, backup export and cloud name handling).
- `tests/data-layer.test.cjs` — new, 16 automated tests (run by `npm test` and GitHub Actions).
- `tests/e2e/phase2.e2e.cjs` — new, browser run of the whole app (needs Playwright; not part of `npm test`).
- `PHASE_2_NOTES.md` — this file.

- `assets/images/tip-transparent-13.webp`, `assets/images/tip-transparent-14.webp` — new Tips & Tricks pages ("It's supposed to be brutal" and "Set it. Flip it. Lift it."), added at the end of the sequence.

- `zag_widget_starter/ZagStrengthWidget/ZagStrengthWidget.swift` — three small lines so the new Bodyweight series is selectable in Edit Widget but never counts towards "Overall strength". NOT compiled or tested here.

No Codemagic, Capacitor or package file was changed, and no existing image was changed.

## Bodyweight (added 13 Nov)
- Saving a bodyweight shows a pop-up with the new weight, date and time.
- Every saved weigh-in is kept with its date (`st.bodyweightLog`, one entry per day). The log starts from the weight already saved, dated when it was last saved.
- History graph: new "Bodyweight" option, in the chosen unit, with the same time-period filter.
- History graph: "Show bodyweight on this graph" toggle draws bodyweight as a white line on the strength graph, as change since the start of the period (same scale as strength). The setting is remembered.
- Widget: bodyweight is sent as its own "Bodyweight" series and appears in the Edit Widget exercise list.

## What changed in the app
1. **Four names merged**: Deadlifts → Deadlift, Dumbbell Flat Press → Dumbbell Flat Chest Press, Cable Fly → Cable Chest Fly, Pin Machine Cable Fly → Pin Machine Chest Fly (library, splits, maxes, reps, PB events, history, drafts, graphs, group lists).
2. **Weeks belong to positions, linked across days of the same kind** (updated 19 Nov). Days whose names match apart from the number (Pull 1/Pull 2, Chest 1/Chest 2, Shoulders 1/2, Push 1/2, both Arms, both Legs) share a week at every position where they have the same exercise. Finishing either day moves the shared positions on both; positions with a different exercise move only with their own day. Week 8 wraps to Week 1. The week selector and the realign prompt change linked positions too.
   - Pull: exercises 2, 3, 5 shared by all four Pull days; exercises 1 and 4 shared by the two Pull 1 days, and separately by the two Pull 2 days.
   - Chest: exercises 1-4 shared; exercise 5 (Decline on Chest 1, Incline on Chest 2) separate.
   - Push: only exercise 3 (Pin Machine Lateral Raise on both) is shared.
   - Arms, Legs, Shoulders: whole day shared.
   - Re-ordering a day changes which positions match; a newly matched position takes the week of the first matching day in the split.
3. **Workout-page swaps are temporary.** They use the position's week and the substitute's own max, are recorded under the exercise performed, survive tab changes and restarts, and clear when that day is finished. The Replace dialog offers "Back to planned".
4. **Chest 1 exercise 3** is put back to Cable Chest Fly once, on The Goat Split only, where a swap had displaced it.
5. **Shoulders 2 exercise 2 is now Dumbbell Seated Side Raise**, so both Shoulders days are identical (existing installs on The Goat Split are changed once; Dumbbell Side Raise keeps its own data and stays as an alternative).
6. **Shoulders alternatives**: Dumbbell Side Raise and Cable Side Raise added to Shoulders 1; Dumbbell Seated Side Raise and Cable Side Raise added to Shoulders 2; Cable Side Raise added to Push 1 and Push 2.
7. **Old names arriving from Supabase or a backup import** are converted on arrival.

## Migration (runs on first launch of this build, and again harmlessly on every launch)
- A safety copy of the saved data, exactly as it was, is stored on the phone under `zagScienceBackupBeforeDataV4` and included in Export Backup.
- Maxes: for the three names that were still selectable (Deadlifts, Dumbbell Flat Press, Pin Machine Cable Fly) the stronger record wins (heavier weight, then more reps). A manual max edit travels with the winning record.
- Retired pre-September names never override the current name's max; they are used only if the current name has none.
- PB events from both names are combined. History keeps every date, weight and rep; only the exercise label changes.
- Weeks: each position starts on the week it showed before the update.
- A swap that was in progress becomes a temporary swap.

## Old alias audit
Merged as plain renames: Close Pulldown B/R, Wide Pulldown B/R, Advanced Lat Pull Down, Shoulder Smyth Press, Shoulder Smyth Machine, Lateral Raise Pin, Cable Fly Pin, Pin Shoulder Blue, Close Grip Shoulder Machine Blue, Close Grip Shoulder Red, Front Raise Cable, Stand Square BB Shoulder, Arnold DB, Incline Smith, Incline Smyth, Bench, Upward cable fly, Upward Cable Fly, Dumbell Flat, Rear Delt Machine, Dumbell Side Raise, Tri Dips, DB Preacher Curl, Rope Curl, Single Rope Extension, Single Cable Curl, Single Spider, Double Rope Extension, Sitting Calfs, Lying Curl, Siting Hammy Curl, Sitting Hammy Curl.

Kept separate (data stays under the old name): Cable Side Raise, Free Weight Row, Single Lat Raise Pin, Chest pin red / blue / incline, Front raise db / plate, Db press / bench, Cable Fly / pin, Lateral Raise / pin, Uni Press / Leg Press, DB Press, Decline Machine Press, Decline Chest Machine, Incline Chest Machine, Bicep Machine, Tri EZ Extension, Press Calf, Stiff Deads, Leg Extension (R).

The old v3 migration no longer copies values. Maxes it copied in September are left in place.

## Tested
- `npm test`: 28/28 (12 existing + 16 new).
- Browser run (`tests/e2e/phase2.e2e.cjs`): 94/94 checks across fresh install, upgrade of an old install, swap lifecycle and split editing.
- All 53 inline scripts parse.

## Not tested
- On an iPhone or in TestFlight.
- Against live Supabase (cloud PB sync, cloud restore, group leaderboards).
- The widget (unchanged; a widget set to one of the old names needs its exercise re-picked once).

## Outstanding
- Old-name rows remain in Supabase `personal_bests`; the app folds them on read. A one-off server clean-up should follow once the schema is reviewed.
- Reloading while on History or Settings gives a blank page (older bug, logic audit).

## Later fixes (13 Nov)
- Tips: the Weight Converter page was listed twice (`tip-transparent-10.webp` and `tip-transparent-11.webp` are the same image). The second entry is removed from the sequence; the file itself is left in place.
- Day editor (Edit Split → Edit exercises in a day): × on a main exercise now moves it to the top of Extras instead of deleting it; extras show ＋, which moves the exercise to the end of the day's main exercises. Dragging still works.

## PB pop-up (28 Nov)
- A PB is now a heavier weight than your max, OR more reps at your max weight (e.g. 180 kg x 3 when the best was 180 kg x 2). The reps PB updates "reps at max" and is saved to PB history and the cloud like a weight PB.
- The Workout Complete pop-up shows a "NEW PB!" box under DAY STREAK and above the message and button, one line per exercise, from where it started the workout to the new best. PBs saved earlier in the workout by NEXT EXERCISE are included. Shows up to 5, then "+ N more". No box when there was no PB.

## Zag Pro purchases (28 Nov) — release step 2
- New `native-widget/ZagPurchasesPlugin.swift`: StoreKit 2 plugin (`ZagPurchases`): products (Apple prices, trial eligibility), purchase, restore (`AppStore.sync`), entitlement (verified, unrevoked, unexpired `com.zagscience.app.pro.monthly` / `com.zagscience.app.pro.lifetime`), manage subscriptions, and live `entitlementChanged` events from `Transaction.updates`. NOT compiled here (no Swift toolchain) — the first Codemagic build is the compile check.
- `native-widget/install.rb`: copies and registers the plugin (compile source + packageClassList), with checks that abort the build if either is missing.
- `codemagic.yaml`: the native bridge bundle also exposes `ZagPurchases` (both workflows; one line each).
- `index.html`: the paywall shows Apple's prices, the free trial only to eligible users, Restore Purchases, renewal terms, Terms of Use (Apple standard EULA) and Privacy Policy links; buying/restoring unlocks Pro only from Apple's verified answer; Settings has a Zag Pro card (status, Restore, Manage subscription). The last Apple-verified answer is cached so paying users don't see Free flash up on launch; Apple's fresh answer always replaces it.
- Developer Test Mode is unchanged (still TestFlight only).
- TODO before submission: the Privacy Policy link points to https://kadotz.github.io/Zag-Science/privacy.html, which must exist.
- Tests: `tests/e2e/purchases.e2e.cjs` (21 checks with a simulated StoreKit plugin).

## Account deletion (28 Nov) — release step 4
- `supabase/001_delete_my_account.sql`: database function `zag_delete_my_account()` (security definer, acts only on auth.uid(); execute granted to signed-in users only). Hands hosted groups to the longest-standing other member, then deletes the auth user; existing ON DELETE CASCADE keys remove profile, PBs, workout backups, push tokens and memberships. Must be run once in the Supabase SQL Editor.
- `index.html`: Settings → Account → "Delete account": explains what is deleted, that a Zag Pro subscription is billed by Apple (with Manage subscription), requires typing DELETE, calls the function, signs out, cancels pending reminders and erases all on-device data, then restarts fresh. On any error nothing is removed.
- Tests: `tests/e2e/delete-account.e2e.cjs` (13 checks with a simulated Supabase client).

## Email addresses hidden (28 Nov)
- Sign-in is by email address only. The username -> email lookup (`zag_login_email_for_username`) can no longer be called by the app or anyone else (`supabase/002_hide_login_emails.sql`). Password reset asks for an email address. Usernames still show in groups and leaderboards.
- Applied to the live Supabase project on 28 Nov, together with `001_delete_my_account.sql`, and verified: deletion function exists, callable by signed-in users only; email lookup callable by neither signed-out nor signed-in users.
- Tests: `tests/e2e/sign-in.e2e.cjs` (6 checks).

## Privacy (29 Nov) — release step 5
- `privacy.html`: the Privacy Policy page (UK GDPR). Contact address: K.ZagScience@gmail.com. Must be published where GitHub Pages serves it (currently a different branch from ios-development).
- `PRIVACY_DATA_INVENTORY.md`: data inventory and the App Store Connect App Privacy answers.
- `index.html`: Create Account needs a consent tick box (date and policy version saved with the account); Settings links to the Privacy Policy.
- Tests: sign-in suite now 10 checks.
