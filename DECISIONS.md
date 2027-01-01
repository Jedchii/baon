# Decisions

Choices made where the spec was silent, or where the build differs from it on purpose.

## Look and feel
- The app follows the restyled design (calm grouped lists, Gabarito and Figtree) instead of the original palette. No amber or yellow anywhere.
- "For bills" is slate, not amber. Coral is kept for the safe-to-spend block and the + button. Red is only for overdue.
- iPhone status bar style is `default`, not `black-translucent`. With black-translucent iOS draws a white clock and battery, which can't be read on the light theme.

## Libraries left out
- No Framer Motion: CSS animations, all off under reduced motion.
- No Recharts: small SVG charts in `src/components/charts`.
- No Playwright or ESLint yet. Logic is covered by Vitest (`pnpm test`).

## Money logic
- Safe to spend sets aside the planner's daily amount for each day until the next allowance, but never more than what is still unfunded. Otherwise a bill due in 2 days was reserved 7 times over.
- Daily costs (fare) are reserved for every day until the next allowance, and fare logged today is added back so the day's amount stays steady.
- Recurring costs inside the planner horizon are covered by the planner, so safe to spend only subtracts recurring costs that fall after the horizon.
- The planner's daily set-aside is rounded up to whole pesos.
- The income estimate and the "days until next allowance" ignore utang repayments, goal money and refunds.
- How much of For bills covers each obligation is worked out on the fly (earliest due first), not stored as `PotAllocation` rows.
- Goal money moves are stored in their own `goalMoves` table instead of transactions with `goalId`, since the money never leaves the wallet.
- Extra tables: `budgetDays` (safe amount per day, for streaks), `noSpendDays`, `recurringSkips`, `dismissedTips`.
- Loan interest is stored as schedule total minus price when the schedule is edited by hand.
- Splits log the full bill as my spending unless "Count only my share as spending" is on (added in 1.1, see below).

## Features
- "Ask Claude about my money" (More and Settings) turns all data into one markdown message: a short brief, balances, loans, recurring, utang, goals, monthly and category tables, and every transaction as CSV. It can be copied, shared, or downloaded. Nothing is sent anywhere by the app and no data goes into URLs.
- `settings.name` holds an optional first name for the greeting.

## Version 1.1 (2 January 2027)
- A late allowance is stretched over 3 days (or the usual gap if shorter). The spec's "min 1" freed all the money at once on the day the allowance was due, just when it might not come.
- With a fixed rhythm, only Allowance entries restart the count to the next allowance, so a small gift doesn't. If there are no recent Allowance entries, all counted income is used.
- The next allowance date can be set by hand in Settings. It stops applying once an Allowance is logged on or after the day it was set, or 14 days after it passes.
- Entries dated ahead count toward balances and stats on their own day, not before.
- A recurring entry remembers the due date it covers (`recurringDate`), so moving it to another day never logs it twice. Deleting an auto-logged entry skips that due date, and Undo brings it back.
- Editing a recurring cost's schedule, resuming it, or turning on auto-log counts from today. It never logs past dates.
- An auto-log item whose wallet is archived asks first instead of logging into a hidden wallet.
- Editing a loan payment's amount updates the loan: more than scheduled is a late fee, less is stored as `paidAmount`. The payment still counts as done.
- "Count only my share as spending" sits in the split form and is remembered for the next split. It is off by default, as the spec says. Each split keeps the way it was saved, so switching it never changes old ones.
- With it on, the wallet still pays the full bill. `notMine` on the entry holds the friends' part, which is left out of spending, stats, tips and safe to spend. Repayments raise the wallet but are not money in. Letting a friend off, or lowering what they owe, moves that part to my spending.
- Deleting a split removes its expense and what people owe for it. Repayments already logged stay in history.
- Merging a backup folds same-named categories into the ones on the phone.
- Goal money in an archived wallet isn't held back from spendable, since its balance already left the total.
- Home asks for a backup when there are 10 or more entries and 14 days have passed since the last copy. "Later" waits 7 days.
- Tips never suggest skipping meals, fare, school, health or bills.
- New fields are all optional, so there is no database migration and old backups still load.
