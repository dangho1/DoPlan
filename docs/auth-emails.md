# Auth email branding

DoPlan's signup and password-reset templates can show DoPlan branding while the
sender still appears as **Supabase Auth** (DOP-127). The From name and address
are set by the SMTP configuration.

## 1. Sender name and address

Enable custom SMTP under Supabase → Authentication → SMTP Settings. Verify
`doplan.se` with the SMTP provider and enter the provider's credentials there.
For local development, the equivalent settings live under `[auth.email.smtp]`
in `supabase/config.toml`.

Set:

| Field | Value |
|---|---|
| Sender name | `DoPlan` |
| Sender e-mail | `no-reply@doplan.se` (requires custom SMTP / domain verification) |

Supabase's default transport is intended for team testing. Test delivery and the
From header with a fresh message to an address outside the Supabase project team.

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

Verify both flows on an installed build. A fresh signup confirmation should
complete sign-in, and a fresh reset link should open the new-password screen.
When the browser landing page appears, use **Open in DoPlan** to verify the
fallback on the same device.
