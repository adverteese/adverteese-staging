# Adverteese: final apply checklist (live Supabase)

STATUS (2 Dec 2026): backup, secrets, Stripe destination, migrations 1-22 plus the New Signup alert (migration 24, applied 2 Dec) and 12 functions are LIVE (social-connect-callback v122 fixes the Google/Meta redirect). Facebook, Google, YouTube and TikTok are connected; Instagram is waiting on the Meta app setup (Facebook Login for Business configuration, needs Admin on the Meta app). Google OAuth is In production. Still to do: merge the branch to main (new website code), then migration #23 (section D, step 7), Postgres upgrade after 5 Dec. If a step fails, STOP and tell Claude the exact message. Never paste keys or passwords into chat (names of secrets are fine, values are not).

Plain-English rule of thumb: BACK UP FIRST, run the database files, THEN deploy the functions that need them, THEN set the schedules, THEN test. (Order corrected: some functions, e.g. stripe-webhook, call database functions that the SQL files create.) The secret-column lock (#23) is the one exception: it goes LAST, right after the new website code is live.

---
## A. Before you start (about 15 minutes)

1. **Backup.** Supabase > your project > Database > Backups. Take a manual backup ("Backup now" or the nearest button). Write down the time. Do not continue until it shows as completed.
2. **Right project.** Confirm the project name is the live Adverteese project (top-left of the dashboard).
3. **Where the site lives (Vercel / Namecheap).**
   - Namecheap > Domain List > Manage > Advanced DNS. Look at the A Record for `@` and the CNAME for `www`.
     - `76.76.21.21` or a name ending `vercel-dns.com` means Vercel.
     - `...netlify.app` means Netlify.
     - A Namecheap hosting (cPanel) IP means Namecheap hosting.
   - Nameservers: "Namecheap BasicDNS" means the records above are the live ones. Custom nameservers mean DNS is managed elsewhere: note the name.
   - vercel.com > sign in with your Adverteese email or GitHub. If you see a project for this site, that is the live site. Note which GitHub repo it is connected to (Project > Settings > Git).
   - Send Claude the A record and CNAME values (not passwords).
4. **Enterprise switch must be OFF.** Check these places yourself:
   - Supabase > Project Settings > Edge Functions > Secrets: `ADS_USE_PLATFORM_MANAGED_PUBLISHING_FOR_ENTERPRISE` must be missing or `false` (not `true`, `1`, `yes` or `on`).
   - Vercel > Project > Settings > Environment Variables: `NEXT_PUBLIC_ADS_USE_PLATFORM_MANAGED_PUBLISHING_FOR_ENTERPRISE` the same.
   - (Claude already checked the database: the setting is not stored there.)

---
## B. Add the missing secrets (Supabase > Project Settings > Edge Functions > Secrets)

How to make a random secret: use your password manager's generator (48+ characters, letters and numbers). Paste it as the VALUE and keep a copy in your password manager. Never share it in chat.

| Secret name | Value |
|---|---|
| `CSRF_SECRET` | random, 48+ characters |
| `PAYMENT_VERIFY_CRON_SECRET` | random, 48+ characters |
| `VERIFY_PAYMENT_STATUS_CRON_SECRET` | random, 48+ characters |
| `PUBLISH_SCHEDULED_POSTS_CRON_SECRET` | random, 48+ characters |
| `PRODUCTION_HOST` | your live domain only, e.g. `adverteese.com` (no https://) |
| `STRIPE_WEBHOOK_SECRET` | Stripe > Developers > Webhooks > open your endpoint > "Signing secret" > Reveal (starts `whsec_`) |

If Stripe has no webhook endpoint yet: Stripe > Developers > Webhooks > Add endpoint. URL `https://<project-ref>.supabase.co/functions/v1/stripe-webhook`. Events: `checkout.session.completed`, `checkout.session.async_payment_failed` (new: sends the failed-payment reminder), `invoice.payment_succeeded`, `invoice.payment_failed`. If the endpoint already exists, open it and add `checkout.session.async_payment_failed` to its events.

Keep these secrets that already exist, even though the GitHub code does not use some of them: your live project has extra functions (Paystack, `render`, `secure-credentials`) that do. Do not delete `PAYSTACK_SECRET_KEY`, `RENDER_API_ALLOWED_ORIGIN`, `ENCRYPTION_KEY`, `GROQ_API_KEY` or `ASSET_GCS_BUCKET`.

No new secrets are needed for the email alerts or the exchange-rate refresh. Both use the backend key that Supabase's own Cron adds for you.

---
## C. Deploy the functions AFTER the SQL in section D, except platform-config (Dashboard > Edge Functions, or the CLI `supabase functions deploy <name>`)

Deploy in this order, after section D steps 1-6 are applied. The two big ones (`publish-to-platforms`, `openai-campaign-agent`) go through the manual GitHub Action: see docs/DEPLOY-BIG-FUNCTIONS-HOWTO.md. `report-meta-conversion` and `public-currency-rates` must have login (verify_jwt) OFF; `stripe-webhook` too. Deploying only these names leaves your other live functions untouched.

1. `platform-config` (must be first: the database lock in step D7 depends on it)
2. `social-connect-init`
3. `publish-to-platforms`
4. `stripe-webhook`
5. `create-stripe-payment`
6. `openai-campaign-agent`
7. `update-currency-rates` (replaces a stub that used fixed fake rates)
8. `send-alert-emails` (new)
9. `report-meta-conversion` (new; Meta enquiry reporting, see section G)
10. `public-currency-rates` (new; pricing page estimates)
11. Any other new functions listed in the Guide, Item 1.

After deploying, open each function's Logs for one minute and check there are no red errors.

---
## D. Run the SQL files (SQL Editor > New query > paste the whole file > Run)

Run each file ONCE, in this order. Every file is safe to run twice. Results show 100 rows at most; that is fine.

Earlier migrations (the 16 older ones in `supabase/migrations`, in date order). Optional safety check first: `supabase/test-clone/dry-run-all-new-migrations.sql` runs them and undoes itself, only reporting what would happen.

Then these seven, in order:

| # | File | What it does |
|---|---|---|
| 1 | `20261119120000_security_fixes.sql` | admin-role lock, job applications/CVs, public views, approval rules, open tables, secret credentials |
| 2 | `20261119120100_subscription_admin_helpers.sql` | extending a lapsed plan brings it back |
| 3 | `20261119120200_add_basic_plan.sql` | adds the Basic plan |
| 4 | `20261119120300_usd_prices_from_gbp.sql` | dollar prices follow pound prices (Basic £25, Premium £85) |
| 5 | `20261119120400_ai_credit_period_reset.sql` | AI credits reset each renewal |
| 6 | `20261119120500_admin_notifications_and_alerts.sql` | admin bell table and the daily alert job (credits, plan ending/ended, ads expiring, ad accounts, platform access, stale exchange rate) |
| 7 | `20261119120600_lock_platform_secret_columns.sql` | platform keys can no longer be read from a browser. **HOLD: run this only AFTER the new website code (which loads settings through `platform-config`) is live.** The old live site's admin Platform Settings page breaks if this runs first. |

Then the one-off file:
8. `supabase/test-clone/extend-overdue-enterprise-account.sql`: DONE on 24 Nov 2026 (1 row extended to 24 Nov 2027, approved by the owner). Do not run again.

After file 4, check Admin > Plans. NOTE: the dollar price only changes when the saved exchange rate is less than 14 days old. Until the refresh-exchange-rates job in section E has run once, dollar prices stay as they are. That is safe.

---
## E. Schedules

Supabase's scheduler (pg_cron) is already ON for your project.

The database files set up three jobs automatically:

| Job | When (UTC) | What it does |
|---|---|---|
| expire-lapsed-subscriptions | every hour | moves ended paid plans to Free |
| refresh-plan-usd-prices | daily 03:15 | updates dollar prices from the pound price |
| send-scheduled-alerts | daily 08:30 | creates the in-app alerts |

You add THREE more (all three now created). NOTE: each job must send `Authorization: Bearer <service_role key>`, read from Vault secret `service_role_key`, or it gets a 401. You add THREE more by hand: Supabase > Integrations > Cron (or Database > Cron) > Create job > type "Supabase Edge Function". Supabase fills in the backend key for you.

| Job name | Function | Schedule | Why |
|---|---|---|---|
| refresh-exchange-rates | `update-currency-rates` | daily at 02:30 | keeps the rate fresh so the price job never stalls (it runs at 03:15) |
| send-alert-emails | `send-alert-emails` | daily at 09:00 | emails the alerts created at 08:30 |
| weekly-analyst | `analyze-ad-results` | weekly, Monday 06:00 UTC (DONE 24 Nov 2026) | Anabel's weekly learning |

Until this job has run once, dollar prices stay stale (safe). Run `refresh-exchange-rates` once by hand right after creating it (the job's "Run" button), then in the SQL Editor run `select from_currency, to_currency, rate, updated_at from currency_rates;` to confirm the dates are today.

Already in your project and currently OFF: "payment verification" and "publish-faillures-monitor" (set to every 30 seconds, which is too often). Do not switch them on as they are. Ask Claude to set sensible schedules.

Email alerts respect Admin > Settings > Email notifications. If that switch is off, no alert emails are sent.

---
## F. Check that it worked

1. Admin > Platforms page loads and shows dots in the key boxes (no real keys).
2. Admin > Plans shows Basic £25 and Premium £85, with dollar prices.
3. A free test account cannot approve its own ad.
4. Pricing page shows the right amounts (UK visitors see pounds).
5. Edge Function logs for `platform-config` show no errors.
6. Admin bell shows alerts such as "Google access needs refreshing" (platform access has expired).
7. Check one alert email arrives for a test account (use a test account you own).

---
## G. Meta enquiry reporting: test end to end (private test only)

Feature is OFF by default for every client. It can only be switched on after the client ticks the confirmation: "I confirm that this Meta Pixel belongs to my business, that my Privacy Policy informs visitors about Meta ad conversion measurement, and that I authorize Adverteese to transmit consented conversion events to Meta on my behalf."

Test steps:
1. Make sure `report-meta-conversion` is deployed (section C) and the Meta tables exist (section D, earlier migrations).
2. Log in as a test business > Analytics > "Tell Meta when an ad leads to an enquiry". Enter a test Meta Pixel ID and a Test Event Code from Meta Events Manager. Tick the confirmation and switch it on.
3. Open that business's public ad page in a private window, arriving from a link that carries `?fbclid=test1234567890`. Send an enquiry and tick the visitor box (it names IP address, browser details, ad-click ID and links to /privacy).
4. In Meta Events Manager > Test Events, confirm one "Lead" event appears with no name, email, phone or message.
5. Send a second enquiry WITHOUT ticking the box: it must send normally and no event must appear.
6. **Before public launch only (these do NOT block sandbox testing):**
   - A lawyer reviews the visitor checkbox wording, the owner confirmation wording and `/privacy`.
   - Meta approves your app. Then change the `partner_agent` name: it is the single line `export const META_PARTNER_AGENT = "adverteese";` in `supabase/functions/_shared/meta-conversion.ts`. Ask Claude to update it and redeploy `report-meta-conversion`.
   - Platform approvals for Enterprise accounts run through Adverteese's own ad accounts (this stays OFF; the secret `ADS_USE_PLATFORM_MANAGED_PUBLISHING_FOR_ENTERPRISE` has been deleted).

---
## H. Reconnect ad platforms (after the database fixes)

Do these in Admin > Platforms. Never paste keys in chat.
1. **Meta (Facebook / Instagram):** last test failed on 13 Oct 2025. Create a new long-lived access token for the ad account and replace it. Press Test.
2. **Google Ads:** token expired 8 Mar 2026. Re-authorise Google (the repo has `get-refresh-token.py` for this), replace the refresh token, press Test.
3. **YouTube:** same Google re-authorisation. Never tested before.
4. **TikTok:** last test 22 Oct 2025. Press Test; if it fails, re-authorise.
5. Tell Claude when done. Read-only platform checks run only after that, with the preview live.

---
## I. Preview (safe test copy of the website)

Vercel: open the project > Settings > Git. If it is connected to `adverteeseinc/adverteese-campaign-creator`, every push to a branch gets an automatic "Preview" link under Deployments (use branch `fix/auto-publish-approval-gate`). If it is connected to another repo, use Add New > Project and import this repo.

Environment variables for the preview (names only): `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `NEXT_PUBLIC_SUPABASE_FUNCTIONS_URL`, `NEXT_PUBLIC_HCAPTCHA_SITE_KEY`, `NEXT_PUBLIC_SUPABASE_ALLOWED_ORIGINS`. Add the preview link to `ALLOWED_ORIGINS` (Supabase secret) and to Supabase > Authentication > URL Configuration > Redirect URLs (also add `<your site>/reset-password`).

Note: Vercel's free "Hobby" plan is for non-commercial use. A preview test is fine; the live commercial site normally needs a paid plan.

---
## J. If something goes wrong
- Restore the backup from step A (Database > Backups > Restore). This overwrites changes made since the backup.
- Edge Functions can be re-deployed from the previous commit on GitHub.
- Stop and message Claude with the exact words of the error.

---
## K. For later (not started, nothing deleted)
- **Storage clean-up, review before deleting:** Claude gives the owner the list of 644 candidate files, grouped by month, FIRST. Nothing is removed until the owner confirms. Option: move them aside for a trial period instead of deleting. No storage file is touched without written approval.

---
## K. For later (not urgent)

- **Storage clean-up, review before deleting.** Claude gives the owner the list of 644 candidate files, grouped by month, first. The owner confirms before anything is removed. Files can instead be moved aside for a trial period rather than deleted. Nothing is deleted without written approval.
- Re-check storage size once more videos are uploaded (images 529 and videos 154 at last count).

---
## L. Status as of 29 Nov 2026

**Done**
- Preview site live at `adverteese-staging.vercel.app` (Vercel Hobby, clean single-commit copy of this branch; no scripts, `.env.example` blanked).
- Backend fixes live: `stripe-webhook` and `social-connect-callback` no longer blocked by the browser-origin check; 8 backend-only SQL functions locked.
- Platforms reconnected from the preview admin screen: Facebook (login expires 26 Jan 2027), Google Ads, YouTube Ads, TikTok.
- Scheduled jobs all ran (alerts 08:30, alert emails 09:00, FX 02:30, USD prices 03:15). `weekly-analyst` first runs Mon 30 Nov 06:00 UTC.
- Site links: 4 dead targets fixed (`/Doc`, `/cookies`, `/admin/categories`, `/auth/login`).

**Waiting**
- Instagram: add `instagram_basic` and `pages_read_engagement` to the Meta app use cases, then reconnect.
- Meta app is in development mode: only app admins/testers can connect Facebook/Instagram until Meta App Review approves the permissions.
- Privacy page: sidebar lists "Cookies and Tracking" but there is no matching section (needs reviewed wording, not invented text).
- Stripe test event, leaked-password protection, Postgres upgrade after backup, Supabase token revoked and GitHub secret deleted.
- Rotate exposed Google OAuth, Resend and hCaptcha keys (found in old commit history of the original repo).
- Remove old `192.168...` addresses from allowed origins once the developer confirms they are unused.
- "New signup" alert; reconnect Facebook before 26 Jan 2027.

**At final sign-off:** merge to `main` (owner commit), apply migration #23, delete stray Vercel variables incl. `NEXT_PUBLIC_HCAPTCHA_SECRET_KEY`.
