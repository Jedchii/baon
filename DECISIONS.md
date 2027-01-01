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
- Splits always log the full bill as my spending (the spec's default). The "log only my share" setting is not built.

## Features
- "Ask Claude about my money" (More and Settings) turns all data into one markdown message: a short brief, balances, loans, recurring, utang, goals, monthly and category tables, and every transaction as CSV. It can be copied, shared, or downloaded. Nothing is sent anywhere by the app and no data goes into URLs.
- `settings.name` holds an optional first name for the greeting.
