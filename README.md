# Salary Calci — SaaS edition

## Deploying this update (Phase 2 — daily attendance, calendar, locks & audit)

This update adds the features deferred in Phase 1:

- **Daily attendance records** for every employee/day, replacing the single
  present-days input with a day-by-day grid. Monthly totals are now calculated
  from those day records (older months that only have a monthly summary keep
  working unchanged).
- **7-day auto-absent flag (warning only):** after 7 consecutive eligible days
  with no entry, the UI shows a warning. It never writes absent days by itself.
  Holidays break the run and are skipped.
- **Holiday calendar:** the owner adds dated company holidays; holidays are
  never counted as present and never trigger the 7-day flag.
- **Deductions:** a real `deductions` table stores one amount per employee per
  month (plus an optional note), subtracted after gross salary and before
  advances/payments in every total, report and export.
  `monthly_records.deduction_amount` is kept as a mirrored total for older
  queries and is updated automatically by a database trigger.
- **Correction requests:** operators request a fix to a day/advance/payment
  they can no longer edit; the owner approves (change is applied automatically)
  or rejects with a note.
- **Month lock:** the owner locks a company/month; all attendance, advance and
  payment writes for that month are blocked for owners and operators alike
  until it is unlocked. Enforced by database triggers, not just the UI.
- **Activity log:** every meaningful create/update/delete is recorded with the
  actor, time and details. Owners see their account's log; operators see only
  their own actions.
- **Company-based employee IDs:** the owner sets each employee's ID by hand and
  it is saved exactly as typed (e.g. `LABOUR-12`). A short company prefix
  (e.g. `SBDI`) is only a fallback: employees whose ID is left blank get
  `SBDI-001`, `SBDI-002`, etc. Custom or existing IDs are never renumbered,
  even when the prefix changes.
- **Operator employee list:** the operator page has a search bar (by name or
  ID) and a compact employee list. Tapping an employee's name expands that
  employee's attendance calendar; tapping it again collapses it. Only one
  calendar is open at a time.

### Deployment steps

1. Supabase dashboard → **SQL Editor → New query**.
2. Paste the full contents of `supabase/phase2-migration.sql` and run it.
   It assumes `schema.sql`, `admin-migration.sql` and `operator-migration.sql`
   have already been applied. It is additive — no existing data is deleted.
3. Open **another new query** and run `supabase/phase2-fixes-migration.sql`.
   This adds the real `deductions` table (copying over any deduction amounts
   already entered) and changes the employee-ID trigger so IDs you type are
   never overwritten or renumbered. Safe to re-run.
4. Confirm `deductions` now appears in the **Table Editor**.
5. Push this folder to your GitHub repo; Vercel auto-deploys. No new
   environment variables are needed.
6. No new Edge Function is needed — the operator invite function is unchanged.

### If you see these errors

- **`date/time field value out of range: "2026-12-32"`** — fixed in the app code;
  push the latest version and hard-refresh the browser.
- **`record "new" has no field "deduction_amount"`** (including
  `Could not save attendance: …`) — the activity-log trigger function in your
  database is the old version. Run `supabase/hotfix-log-activity.sql` once in
  SQL Editor; it replaces that function and fixes every table's trigger at the
  same time. Re-running `phase2-migration.sql` also fixes it.
- **`Could not find the table 'public.deductions' in the schema cache`** — after
  re-running `phase2-migration.sql`, re-run `phase2-fixes-migration.sql`.
  That file now ends with a schema-cache reload. If the message persists, open
  **Settings → API** in Supabase and click **Reload schema cache**.

Run them in this order: `schema.sql` → `admin-migration.sql` →
`operator-migration.sql` → `phase2-migration.sql` → `phase2-fixes-migration.sql`
→ `hotfix-log-activity.sql` → `phase3-migration.sql` → `phase4-migration.sql`
→ `phase5-owner-code.sql` → `phase6-operator-direct-access.sql`
→ `phase7-transfer-employee.sql`.

Phase 3 adds late marks, per-company attendance cycles, the owner attendance
sheet, cycle-aware reports/locks, and operator wage isolation. Operators read
employee identity fields through `get_operator_employees()` only; direct
`employees` SELECT access is removed.

Phase 4 adds carried-forward advance balances and archived employees. An
advance is deducted only for the cycle where the owner records its use; the
unused balance stays on the employee for later cycles. Archived employees are
frozen and hidden from every normal screen until restored from **Archive**.
Permanent delete requires the owner's password and recommends archiving first.

Phase 5 removes the company prefix and per-employee typed IDs. There is one
code per owner account (at least 4 letters/numbers), set on **Companies →
Employee ID code**. Every employee of that owner is numbered `CODE-001`,
`CODE-002`, … across all companies; changing the owner code renumbers them in
the same order.

Phase 6 replaces the operator invite email with direct creation. The owner
just enters an email in **Team → Add Operator**; the login is created
immediately with password `11223344`, no email and no signup step. Operators
cannot change or reset that password (enforced in the database); the owner's
own forgot-password flow is unchanged. The `invite-operator` Edge Function
must be redeployed after pulling this code.

Phase 7 adds **employee transfer** and duplicate detection. Open an employee
and use **Transfer to…** to move them to another company of the same owner.
The employee ID, owner-wide code and all history (attendance, monthly records,
advances, payments, deductions) stay attached; only the company tag on
company-scoped rows moves, so locks and operator access follow the worker. The
transfer is one atomic database transaction — a locked cycle in the target
company rolls the whole move back. While adding or editing an employee, a live
warning lists existing employees with a matching/similar name and their
company/code; duplicates are still allowed.

### Testing checklist

1. On **Companies**, set an owner code (e.g. `SBDI`) and confirm every employee
   gets `SBDI-001`, `SBDI-002`, … even across different companies. Change the
   code to `FARM` and confirm all employees are renumbered in created order.
   Confirm there is no company prefix field and no per-employee ID field.
2. Open an employee → **Daily Attendance**; mark a few days and confirm the
   monthly totals, Overview and Reports all update.
3. Add a company holiday in **Calendar & Locks**; confirm it shows as `H` in
   the grid and is skipped by the 7-day warning.
4. Leave 7 eligible days unmarked and confirm the warning appears but no
   absent rows were written.
5. Lock a month in **Calendar & Locks**; confirm both owner and operator edits
   fail, then unlock and confirm they work again.
6. As an operator, mark a day and request a correction for an older entry;
   as owner, approve it in **Corrections** and confirm the change is applied.
7. Check **Activity** for entries covering the changes above.
8. Save a deduction for an employee/month and confirm a row appears in
   Supabase **Table Editor → deductions**, and that totals/reports reflect it.
9. As an operator, search for an employee by name and by ID; tap a name to
   open its calendar and tap it again to collapse it. Open a second name and
   confirm the first calendar closes.
10. Mark a present day with late marks and confirm the charge equals
    `late marks × OT rate`, appears in Overview/Reports/salary slip, and is
    zeroed if the day is changed to absent.
11. Create a company with a custom cycle (for example starts 25, ends 26,
    next month) and confirm the grid, totals, reports, advances/payments and
    lock labels all follow `25 Dec 2026 → 26 Jan 2027`.
12. Open **Attendance Sheet** as owner and export it; confirm the on-screen
    daily rows and exported `.xlsx` match for a worker, a company and all
    companies.
13. As an operator, confirm the employee list shows only names and IDs — no
    daily wage or OT rate — and that direct `employees` queries are blocked.
14. Unlock all cycles, edit a company's custom cycle, and confirm existing
    totals, deductions and correction months move to the new cycle keys. While
    any cycle is locked, the cycle edit should be rejected.
15. Record a large advance (for example ₹50,000), then use only ₹20,000 in one
    cycle. Confirm salary/reports deduct ₹20,000 and the other ₹30,000 is shown
    as carried forward; use part of it again in a later cycle.
16. Archive an employee and confirm they vanish from Employees, search,
    Attendance Sheet, Reports, Dashboard, operator view and Admin. Try to add
    attendance or an advance for them and confirm the write is refused.
17. Restore the same employee from **Archive** and confirm their records and
    editable state return unchanged.
18. Choose delete for an employee and confirm a password prompt appears with an
    archive recommendation. Cancel with the wrong password, then archive
    instead and confirm no history was lost.
19. In **Team**, add an operator by email only and confirm no email is sent.
    Log in as that operator with `11223344` and confirm they see only their
    assigned company.
20. Confirm the operator has no **Forgot password?** link; if a reset link was
    already sent, confirm setting a new password is rejected. Confirm the owner
    can still use **Forgot password?** normally.
21. Redeploy the `invite-operator` Edge Function after pulling this code:
    `supabase functions deploy invite-operator`.
22. Open an employee and use **Transfer to…** to move them to another company.
    Confirm the same ID/code and all attendance, advances and records follow
    them; lock a cycle in the target company and confirm the transfer is
    rejected with no partial move.
23. Start adding an employee whose name matches an existing worker; confirm a
    warning lists that worker and their company/code, and that you can still
    save if it is genuinely a different person.

---

## Deploying this update (Operator role — Phase 1)

This adds a second, restricted login type ("Operator") that an owner can
invite for any one of their companies. An operator can only mark attendance
and record advances for that single company's employees — nothing else,
enforced by the database itself, not just hidden in the interface.

> Phase 6 later replaced the invite-email/password-setup step with direct
> creation at a fixed password (`11223344`). See the deployment notes above.

**What Phase 1 did NOT include** (all of it is now added by Phase 2 above):
daily per-day attendance records, the 7-day auto-absent rule, holiday calendar
(no weekly offs), deductions column, correction-request workflow, month-lock,
activity log, and company-based employee IDs. Phase 1 only built the
role/permission/security foundation those features sit on.

### 1. Run the new SQL migration
1. Supabase dashboard → **SQL Editor → New query**
2. Paste the full contents of `supabase/operator-migration.sql` and run it
3. Requires `admin-migration.sql` to already have been run first (it is — see below)
4. Purely additive — does not touch any existing data

### 2. Deploy the Edge Function (this is the new, more involved step)
This function is what actually creates an operator's login. It must run on
Supabase's servers, never in the browser, because it needs a special admin
key.
1. Install the Supabase CLI if you don't have it: `npm install -g supabase`
2. From inside the `salary-saas` folder, log in and link your project:
   ```
   supabase login
   supabase link --project-ref YOUR_PROJECT_REF
   ```
   (Find `YOUR_PROJECT_REF` in your Supabase project's URL or Settings → General)
3. Deploy the function:
   ```
   supabase functions deploy invite-operator
   ```
4. No extra secrets to set — Supabase automatically gives every Edge
   Function access to your project's URL and service-role key.

### 3. Push the updated frontend code
Push this folder to your GitHub repo as usual; Vercel auto-deploys.

### What's new for users
- Owners see a new **Team** item in the sidebar: invite an operator by
  email for any one company, toggle their two permissions (mark
  attendance / add advances) on or off at any time, and suspend or
  reactivate their login.
- The invited operator gets Supabase's standard invite email, sets their
  own password, and on login sees a single-page view of just their
  company's employees — nothing else in the app.
  (Phase 6 replaces this with direct creation — see above.)
- The owner's own access is completely unchanged and always has full control.

### Testing checklist before telling anyone about this
1. Log in as the owner, go to Team, invite an operator using an email you
   personally control
2. Check that email, set the password, log in as that operator
3. Confirm they see ONLY the one company, cannot navigate anywhere else,
   and their attendance/advance entries actually save
4. Back in the owner's login, confirm the entry shows up correctly on
   that employee's normal dashboard view
5. Try suspending the operator and confirm they're locked out immediately

---

## Deploying this update (forgot password + admin role)

If you're updating an existing live deployment, do these two things **in order**:

### 1. Run the new SQL migration (database change — do this first)
1. Supabase dashboard → your project → **SQL Editor → New query**
2. Paste the full contents of `supabase/admin-migration.sql` and run it
3. This is additive only — it does **not** touch or delete any existing
   companies/employees/records/advances/payments. It adds a `profiles` table
   and widens the security rules so an admin account can also see everyone's data.
4. At the bottom of that file is a commented-out line — run it separately,
   with your own login email, to make your account an admin:
   ```sql
   update profiles set is_admin = true where email = 'your-login-email@example.com';
   ```

### 2. Set the password-reset redirect URL (one-time, if not already done)
1. Supabase dashboard → **Authentication → URL Configuration**
2. Set **Site URL** to your deployed app's URL
3. Add the same URL under **Redirect URLs**

### 3. Push the updated code
Push this folder's contents to your GitHub repo (replacing the old files).
Vercel will auto-deploy. No new environment variables are needed — it still
only uses the same `VITE_SUPABASE_URL` / `VITE_SUPABASE_ANON_KEY` as before.

### What's new for users
- A "Forgot password?" link on the login screen that emails a reset link
- Whoever you marked `is_admin = true` for sees an extra **Admin** item in
  the sidebar — a read-only list of every signed-up user with their
  companies, employees, and outstanding salary. Clicking a user drills into
  their companies/employees. Nothing can be edited from the admin view —
  edits still only happen inside each account's own login, by design.

---


This is the rebuilt version of your Salary Calci app: a proper Vite build (no CDN/Babel-in-browser),
real accounts via Supabase Auth, a shared Postgres database instead of localStorage, and real
PDF/Excel export in the Reports page.

## What changed from the original offline version

- **Build tooling**: React app now bundled with Vite instead of loading React/Babel/Tailwind from a CDN at runtime. This is what was likely causing your blank-page issue, and makes the app load much faster.
- **Auth**: Supabase email/password login. Each person who signs up gets their own private data.
- **Database**: `companies`, `employees`, `monthly_records`, `advances`, `payments` now live in Postgres (via Supabase) instead of one browser's localStorage — see `supabase/schema.sql`.
- **Reports**: "Generate Salary Slip" and "Export Excel" now produce **real downloadable files** (PDF via jsPDF, Excel via SheetJS) — the original version only showed a fake success toast.
- **Months**: no longer hardcoded to May–July 2026 — the app now always shows the last 6 months relative to today.

## One-time setup

1. **Create a free Supabase project** at https://supabase.com (takes ~2 minutes).
2. In your new project, go to **SQL Editor → New query**, paste the contents of `supabase/schema.sql`, and run it. This creates all 5 tables with the correct security rules (each user can only ever see their own data).
3. In your Supabase project, go to **Settings → API**. Copy the **Project URL** and the **anon public key**.
4. In this project folder, copy `.env.example` to a new file named `.env`, and paste in those two values:
   ```
   VITE_SUPABASE_URL=https://your-project.supabase.co
   VITE_SUPABASE_ANON_KEY=your-anon-key
   ```
5. Install dependencies and run it locally:
   ```
   npm install
   npm run dev
   ```
6. Open the local URL it prints (usually http://localhost:5173), click "Sign up", create an account, and you're in. Add your first company to get started — there's no sample data pre-loaded since this is now a real multi-user app.

## Building for deployment

```
npm run build
```
This produces a `dist/` folder you can deploy to Vercel, Netlify, or any static host. Remember to set the same two `VITE_SUPABASE_URL` / `VITE_SUPABASE_ANON_KEY` environment variables in your hosting provider's dashboard too — not just your local `.env`.

## What's intentionally NOT included yet

Per your request, this build does **not** include:
- Subscription/payment gating (Razorpay etc.)
- Deployment/domain setup

Both are natural next steps once you're happy with how this runs locally.

## Project structure

```
src/
  lib/            Supabase client, auth context, data-fetching hook, PDF/Excel export, utils
  components/      Shared UI: Icon, buttons, modals, forms, charts
  pages/           Login, Dashboard, Companies, Employees, EmployeeDetail, Reports
  App.jsx          App shell, navigation, routing between pages
supabase/
  schema.sql       Run this once in your Supabase SQL Editor
```
