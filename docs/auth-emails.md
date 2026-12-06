# Auth email branding

Supabase sends the "Confirm signup" and "Reset password" e-mails from a
generic address (`Admin` / `no-reply@…`) with an unbranded template, which is
why the reset e-mail doesn't clearly come from DoPlan (DOP-127). This is
dashboard configuration — there is no repo-side code for it.

## 1. Sender name and address

Supabase → Authentication → Email Templates (or, if using a custom SMTP server,
`[auth.email.smtp]` in `supabase/config.toml`).

Set:

| Field | Value |
|---|---|
| Sender name | `DoPlan` |
| Sender e-mail | `no-reply@doplan.se` (requires custom SMTP / domain verification) |

Until a custom domain is wired up, keep the sender name as `DoPlan` on the
default Supabase transport so the display name at least reads correctly.

## 2. Branded templates

Each template must keep its placeholder token, otherwise the link breaks:

- Confirm signup — keep `{{ .ConfirmationURL }}`
- Reset password — keep `{{ .ConfirmationURL }}`
- Invite user — keep `{{ .ConfirmationURL }}`

Replace the body with a short, on-brand message. Example for the reset
password template:

```
Hi,

We received a request to reset your DoPlan password.

Reset password: {{ .ConfirmationURL }}

If you didn't ask for this, you can ignore this e-mail.

— The DoPlan team
```

The link itself resolves through Supabase's `/auth/v1/verify` endpoint and
redirects into the app via the configured `redirectTo` (`doplan://auth/callback`
or the HTTPS universal link); see `docs/auth-redirects.md`.

## 3. Custom SMTP (recommended for deliverability)

In Supabase → Authentication → SMTP Settings, add an SMTP provider (Postmark,
SendGrid, etc.) and verify `doplan.se` so the from address is not
`*.supabase.co`. The same `sender_name`/`admin_email` fields apply in
`supabase/config.toml` for local development.
