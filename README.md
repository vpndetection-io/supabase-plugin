# [<img src="https://s3.vpndetection.io/vpndetection-public/brand/mark.svg" alt="VPNDetection" height="28"/>](https://vpndetection.io/?utm_source=readme&utm_medium=referral&utm_campaign=supabase-plugin) VPNDetection for Supabase Auth

[![license](https://img.shields.io/github/license/vpndetection-io/supabase-plugin)](LICENSE)

Refuse sign-ups that come through a VPN, Tor or a proxy in your [Supabase](https://supabase.com) project. This is an Edge Function for Supabase Auth's [Before User Created hook](https://supabase.com/docs/guides/auth/auth-hooks/before-user-created-hook): before Auth creates a user, it looks up the address the sign-up came from with the [VPNDetection](https://vpndetection.io/?utm_source=readme&utm_medium=referral&utm_campaign=supabase-plugin) API, then lets the sign-up through or refuses it with a message the visitor sees.

## Getting Started

Get a key at [app.vpndetection.io](https://app.vpndetection.io/?utm_source=readme&utm_medium=referral&utm_campaign=supabase-plugin), then copy the function into your project and set the key as one of its secrets:

```console
git clone --depth 1 https://github.com/vpndetection-io/supabase-plugin
cp -r supabase-plugin/supabase/functions/before-user-created supabase/functions/
supabase secrets set VPNDETECTION_API_KEY=<your key>
supabase functions deploy before-user-created --no-verify-jwt
```

Auth signs each call with the hook's own secret rather than a user's JWT, hence `--no-verify-jwt`. In your project's dashboard, open Authentication, then Auth Hooks, and add a Before User Created hook of type HTTPS with the function's URL, `https://<project-ref>.supabase.co/functions/v1/before-user-created`. Generate its secret there and give it to the function:

```console
supabase secrets set BEFORE_USER_CREATED_HOOK_SECRET='v1,whsec_<the secret>'
```

Last, have Auth take the sign-up's address from Supabase's own edge. By default it takes the first address in `X-Forwarded-For`, which the visitor's own request can set, so the hook would check whatever address they wrote there. With a [personal access token](https://supabase.com/dashboard/account/tokens):

```console
curl -X PATCH https://api.supabase.com/v1/projects/<project-ref>/config/auth \
  -H 'Authorization: Bearer <your access token>' -H 'Content-Type: application/json' \
  -d '{"security_sb_forwarded_for_enabled": true}'
```

## Settings

Each is a secret on the function (`supabase secrets set NAME=value`).

| Secret | What it does |
|---|---|
| `VPNDETECTION_API_KEY` | Your VPNDetection key. Without it, every sign-up goes through unchecked. |
| `BEFORE_USER_CREATED_HOOK_SECRET` | The hook's secret, from the dashboard. A call not signed with it is refused. |
| `VPNDETECTION_REFUSE` | What refuses a sign-up, comma-separated: `vpn`, `tor`, `relay`, `proxy` and `hosting`. `vpn,tor,proxy` when unset. |
| `VPNDETECTION_NEVER_CHECK` | Addresses it never checks, comma-separated: your own servers'. An invite, or a sign-up link your server generates, carries that server's address. |

## How it decides

- A refused sign-up gets a 403 with a message naming what it came through, such as "Sign-ups through a VPN aren't accepted here. Try again without it."
- A relay, like iCloud Private Relay or a browser's built-in one, is a privacy feature rather than a way around a ban, so it goes through unless you add `relay`. So do hosting networks, where offices and cloud desktops sign up from, unless you add `hosting`.
- When the VPNDetection API doesn't answer within 3 seconds, or answers with an error, the sign-up goes through: a lookup never locks people out.
- A field your key doesn't answer refuses nothing, and the function's log names it.
- `auth.admin.createUser` never calls the hook, so users your own server creates aren't checked.

## What it sends

For each sign-up, the address it came from, with your key, to https://api.vpndetection.io, naming `vpndetection-supabase/<version>` in the User-Agent. Nothing about the user, such as their email, leaves your project. Our privacy policy is at [vpndetection.io/privacy](https://vpndetection.io/privacy?utm_source=readme&utm_medium=referral&utm_campaign=supabase-plugin), and questions go to support@vpndetection.io.

## Other Libraries

There are official VPNDetection client libraries available for many languages including PHP, Python, Go, Java, and Ruby. See our GitHub at https://github.com/vpndetection-io for more.

## About VPNDetection

VPN Detection API: Accurate anonymity detection identifying VPNs, residential proxies, hosting servers, Tor nodes, CDNs, relays and more.

[<picture><source media="(prefers-color-scheme: dark)" srcset="https://s3.vpndetection.io/vpndetection-public/brand/logo-dark.svg"><img src="https://s3.vpndetection.io/vpndetection-public/brand/logo.svg" alt="VPNDetection" height="40"/></picture>](https://vpndetection.io/?utm_source=readme&utm_medium=referral&utm_campaign=supabase-plugin)

## License

This project is licensed under the [MIT License](LICENSE).
