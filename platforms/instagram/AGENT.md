# Instagram Blocking Guide (For AI Agents)

This guide instructs AI agents on how to safely apply the `open-blocklist` Instagram blocklist on behalf of a user.

## 1. Data Sources

- Summary: `platforms/instagram/dist/summary.json`
- Recommended slice (default): `platforms/instagram/dist/top-50.json`
- Full list: `platforms/instagram/dist/full.json`

Each entry in `accounts` has the following shape:
```json
{
  "key": "123456789",
  "handle": "spam_account_1",
  "profile_url": "https://www.instagram.com/spam_account_1/",
  "block_count": 48,
  "ratio": 0.4,
  "tags": ["spam"]
}
```

## 2. Pre-Flight Checklist

1. Check `total_participants` in `summary.json`. Warn the user if `total_participants` is very small (e.g., `< 10`), as `ratio` may be noisy.
2. Apply the user's filters (`ratio`, `block_count`, `tags`, limit).
3. Check which Instagram account (`@username`) is currently active in the browser/app (e.g., via the Profile tab or account switcher). Instagram users frequently have multiple linked accounts (personal, secondary, business).
   - Always include the currently active `@username` in your confirmation prompt and ask: *"Apply these blocks to `@<active_username>`, or should I switch to another account first?"*
   - If the user asks to switch accounts, switch and verify the new active `@username` before blocking anyone.
4. Show the exact list of target accounts (`handle`, `block_count`, `ratio`, `tags`) together with the active account and get explicit confirmation before blocking.
5. Ensure the user is already logged in to Instagram in the browser/app you are controlling. Do not ask for or store the user's password.

## 3. Blocking Procedure

For each confirmed account:

1. Open `profile_url` (`https://www.instagram.com/<handle>/`).
2. If the profile does not exist ("Sorry, this page isn't available"), mark as `Not found / changed` and move on.
3. If the account is already blocked (button shows "Unblock" / "차단 해제"), mark as `Already blocked` and move on.
4. Open the profile options menu (`...`) -> select **Block** (`차단`) -> confirm **Block**.
5. Wait **3 to 6 seconds** (randomized) before navigating to the next profile.

## 4. Safety & Rate-Limit Rules

- **Session limit**: Do not block more than **20 accounts** in a single session unless the user explicitly overrides this after being warned about rate limits.
- **Immediate stop conditions**: Stop the batch immediately and notify the user if you encounter:
  - "Try Again Later" / "Action Blocked" / "나중에 다시 시도하세요"
  - CAPTCHA, phone/email verification, or forced re-login
  - Unexpected account suspension warning
- Never attempt to bypass CAPTCHAs or verification prompts.

## 5. Final Report Format

After finishing (or stopping early), report a concise summary to the user:
- **Applied to**: `@<active_username>`
- **Blocked**: count + handles
- **Already blocked**: count
- **Not found / changed**: count + handles
- **Failed / skipped**: count + reason (and where to resume next time)
