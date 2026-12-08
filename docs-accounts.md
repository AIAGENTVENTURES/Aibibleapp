# Switching on accounts

Reading works for everyone. AI study (Ask, the ministry team and sermon breakdowns) needs a free account, then the reader's own Claude API key. Accounts use [Supabase](https://supabase.com) on its free plan: email sign-in with a 6-digit code, plus one table that keeps each person's highlights, notes, saved verses, plans, sermon studies and settings in sync across devices. AI chats and API keys never leave the device.

## One-time setup

1. Create a Supabase project (free plan is fine).
2. In **SQL Editor**, run `supabase/schema.sql` from this repo.
3. In **Authentication > Sign In / Providers**, keep **Email** on.
4. In **Authentication > Emails > Magic Link**, make the email show the code, so people on the installed app can type it in. For example:

   ```
   <h2>Your sign-in code</h2>
   <p>Enter this code in the app: <strong>{{ .Token }}</strong></p>
   <p>Or <a href="{{ .ConfirmationURL }}">tap here to sign in</a> on this device.</p>
   ```

5. In **Authentication > URL Configuration**, set **Site URL** to the app's address (for GitHub Pages, `https://<user>.github.io/<repo>/`) and add it under **Redirect URLs**.
6. Supabase's built-in email sender only allows a few emails an hour. Before launch, add your own sender under **Authentication > Emails > SMTP Settings** (Resend, Postmark, SendGrid and similar all work).
7. In **Project Settings > API Keys**, copy the **Project URL** and the **publishable** key (never the secret key). In this GitHub repo, add them under **Settings > Secrets and variables > Actions > Variables** as `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY`, then re-run the deploy.

## Updating an existing project

If you ran `supabase/schema.sql` before, run it again. It is safe to rerun, and it adds a 10 MB size limit per account so one person can't fill the free database.

## Shared devices

Each account's items stay with that account. If someone else signs in on the same device, the app swaps in their own highlights, notes, saved verses, plans and sermon studies instead of mixing the two. Anything the first person hadn't synced yet is set aside on the device and comes back when they sign in again. Display settings stay with the device.

## Managing users

Everyone who signs up shows in Supabase under **Authentication > Users**, where you can look people up, block or delete them. People can also delete their own account from **Me > Account** in the app.

## A note on the AI lock

Because AI calls go straight from the reader's device to Anthropic with the reader's own key, the sign-in requirement is enforced in the app, not on a server. Someone could edit the open-source code to skip it, but they would still be paying for their own AI use. If the app ever pays for AI itself, calls should move behind a server that checks the account first.
