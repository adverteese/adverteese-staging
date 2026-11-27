# How to deploy the two big functions (simple guide)

Functions: `publish-to-platforms` and `openai-campaign-agent`. Login (verify_jwt) stays ON for both.
The workflow only runs when YOU click a button, and only from branch `fix/auto-publish-approval-gate`.
Never paste the token into chat.

## 1. Switch on GitHub Actions (once)
GitHub > your fork `adverteeseinc/adverteese-campaign-creator` > **Actions** tab. If it asks, click "I understand my workflows, go ahead and enable them".

## 2. Create a Supabase access token
1. Open https://supabase.com/dashboard/account/tokens (your avatar, bottom-left > Account preferences > Access Tokens).
2. Click **Generate new token**. Name it `deploy-big-functions-temp`.
3. Copy it (starts `sbp_`). It is shown once. This token can act on your WHOLE Supabase account, so treat it like a password.

## 3. Save it in GitHub Secrets
1. Fork > **Settings** > **Secrets and variables** > **Actions**.
2. **New repository secret**. Name: `SUPABASE_ACCESS_TOKEN`. Value: paste the token. **Add secret**.

## 4. Run the workflow
1. Fork > **Actions** tab > left list: **Deploy big Edge Functions (manual)**.
2. Click **Run workflow**. Set "Use workflow from" to branch `fix/auto-publish-approval-gate`. Click the green **Run workflow**.
3. Wait for a green tick. If red, open it and send Claude the exact words of the error (not the token).
4. Tell Claude. Claude then checks the two functions are live and login is ON.

## 5. Revoke the token straight away
1. Supabase > Account > Access Tokens > find `deploy-big-functions-temp` > **Revoke**.
2. GitHub > Settings > Secrets and variables > Actions > delete `SUPABASE_ACCESS_TOKEN`.
