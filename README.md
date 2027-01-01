# [<img src="https://s3.vpndetection.io/vpndetection-public/brand/mark.svg" alt="VPNDetection" height="28"/>](https://vpndetection.io/?utm_source=readme&utm_medium=referral&utm_campaign=supabase-plugin) VPNDetection for Supabase Auth

[![license](https://img.shields.io/github/license/vpndetection-io/supabase-plugin)](LICENSE)

Refuse sign-ups through a VPN, Tor or a proxy in [Supabase](https://supabase.com) Auth, with an Edge Function that answers before the user exists. It runs as Supabase's [Before User Created hook](https://supabase.com/docs/guides/auth/auth-hooks/before-user-created-hook) and looks the person's IP address up with [VPNDetection](https://vpndetection.io/?utm_source=readme&utm_medium=referral&utm_campaign=supabase-plugin).

## Getting Started

Say you run a pet adoption site, and people who sell puppies that don't exist keep opening accounts over a VPN. With the hook on, your form gets an error it can show them:

```js
const { error } = await supabase.auth.signUp({ email, password });
if (error) {
    showError(error.message);
}
```

```text
Sign-ups through a VPN aren't accepted here. Try again without it.
```

`error.status` is `403`, and there is no user to clean up.

### 1. Have Supabase use the real address

Do this first, because without it the hook can be lied to. In your project, open **Authentication** > **Rate Limits** and turn on **Enable IP address forwarding**. Until then Supabase believes the `X-Forwarded-For` header that came with the sign-up, and anybody can write that. From a terminal, with [an access token](https://supabase.com/dashboard/account/tokens):

```console
curl -X PATCH https://api.supabase.com/v1/projects/<project-ref>/config/auth \
  -H 'Authorization: Bearer <your access token>' -H 'Content-Type: application/json' \
  -d '{"security_sb_forwarded_for_enabled": true}'
```

### 2. Deploy the function

Take a key from [the console](https://app.vpndetection.io/api/keys?utm_source=readme&utm_medium=referral&utm_campaign=supabase-plugin). Then, in a project you've linked with `supabase link`:

```console
git clone --depth 1 https://github.com/vpndetection-io/supabase-plugin
mkdir -p supabase/functions
cp -r supabase-plugin/supabase/functions/before-user-created supabase/functions/
supabase secrets set VPNDETECTION_API_KEY=<your key>
supabase functions deploy before-user-created --no-verify-jwt
```

`--no-verify-jwt` is right here: somebody who is signing up has no token yet, and Supabase signs each call with the hook's secret.

### 3. Point the hook at it

Under **Authentication** > **Hooks**, add a **Before User Created** hook of the HTTPS kind with the URL `https://<project-ref>.supabase.co/functions/v1/before-user-created`, and generate its secret. Give the function that secret before you save the hook, since from then on a call it can't verify is a sign-up that fails:

```console
supabase secrets set BEFORE_USER_CREATED_HOOK_SECRET='v1,whsec_<the secret>'
```

## Tell it a lie

Sign up from a terminal and claim to be a Tor node in Vienna:

```console
curl https://<project-ref>.supabase.co/auth/v1/signup \
  -H 'apikey: <your publishable key>' -H 'Content-Type: application/json' \
  -H 'X-Forwarded-For: 109.70.100.1' \
  -d '{"email":"<a second address of yours>","password":"correct-horse-battery"}'
```

If it's refused, Supabase believed you, and step 1 isn't done:

```json
{"code":403,"error_code":"unknown","msg":"Sign-ups through Tor aren't accepted here. Try again without it."}
```

If you get a user, the lie was ignored. Delete that user, turn on a real VPN, and try your own form. The function's log then has a line such as `refused 103.214.20.88: vpn`.

## Who is judged by your server's address

The hook sees whoever talks to Supabase. When that is the visitor's browser or phone, all is well. When it is your server, it judges your server, and lets everybody in or keeps everybody out:

- **A form that posts to your own backend**, such as a Next.js server action that calls `signUp`. Have it pass the visitor's address on in `Sb-Forwarded-For`, with a secret key, [as Supabase describes](https://supabase.com/docs/guides/auth/rate-limits/ip-forwarding). Take that address from your framework and not from the raw header ([how, for each](https://docs.vpndetection.io/get-started/visitor-address?utm_source=readme&utm_medium=referral&utm_campaign=supabase-plugin)).
- **Invites and sign-up links** that your server creates. Put its address in `VPNDETECTION_NEVER_CHECK`. If your server has a private address such as `10.0.0.5`, those get in anyway, and the log says so.
- **`auth.admin.createUser`** never calls the hook, so those users aren't checked at all.

Every other way to become a user goes through it: a password, a magic link, a phone number, an anonymous session, "Continue with Google". After that last one your page has the message in its own URL, as `error_description`. Someone who already has an account isn't looked up when they sign in.

## Settings

All of them are secrets of the function (`supabase secrets set NAME=value`).

| Secret | What it does |
| --- | --- |
| `VPNDETECTION_REFUSE` | Which kinds to refuse, separated by commas: `vpn`, `tor`, `proxy`, `phoneproxy`, `relay`, `hosting`. The first three if you leave it out. |
| `VPNDETECTION_NEVER_CHECK` | Addresses to let through without a lookup, separated by commas. It takes no ranges, and the log names an entry it can't read. |
| `VPNDETECTION_API_KEY` | Your key. Without one everybody gets in. |
| `BEFORE_USER_CREATED_HOOK_SECRET` | The hook's secret from step 3. |

**Leave `relay` out**, since it means people on an iPhone with iCloud Private Relay, or at an office whose traffic leaves through a company gateway. Many relay addresses are in a hosting or a proxy network too, and the function doesn't hold that against them.

On [a phone network](https://docs.vpndetection.io/guides/relays?utm_source=readme&utm_medium=referral&utm_campaign=supabase-plugin), one phone with a proxy app, or one public proxy, marks an address that thousands of people share, so `proxy` lets a residential, mobile or public proxy there sign up, and the log has `allowed 172.58.0.1: a proxy on a phone network (phoneproxy)`. A datacenter or ISP proxy is still refused. Real proxies on a phone network get in that way too. If the log shows more of them than you can take, add `phoneproxy` to the list, and some people on their phone's own network go with them.

A kind your key's answers don't cover refuses nobody. The log says so each time, as in `allowed 128.100.5.23, unknown on this key: proxy`, and [the API reference](https://docs.vpndetection.io/api?utm_source=readme&utm_medium=referral&utm_campaign=supabase-plugin) shows which keys cover it.

## Two ways to fail

When our API is slow or refuses the lookup, people get in. The function waits three seconds, writes `VPNDetection answered 401 for 128.100.5.23` or the like in its log, and lets the sign-up go on. When [your quota](https://docs.vpndetection.io/api/rate-limits?utm_source=readme&utm_medium=referral&utm_campaign=supabase-plugin) is used or the key was revoked, that looks like a day with nobody to refuse. So search the log for `VPNDetection` every week, or set an alert on it if you send your logs somewhere that can. A line has that word in it only when a lookup failed.

When the function itself is broken, nobody gets in, since Supabase refuses every sign-up while its hook doesn't answer properly. A wrong hook secret does that (`Hook requires authorization token`), and so does a word in `VPNDETECTION_REFUSE` that isn't one of the five, because the function won't start. Sign up once after you change a secret.

## What it sends

For each new user, `https://api.vpndetection.io` gets their address, your key and the function's name and version (`vpndetection-supabase/<version>`). Their email stays in your project. The addresses are also in the function's log, which is yours. [Our privacy policy](https://vpndetection.io/privacy?utm_source=readme&utm_medium=referral&utm_campaign=supabase-plugin) covers our side, and support@vpndetection.io takes questions.

## Other Libraries

There are official VPNDetection client libraries available for many languages including PHP, Python, Go, Java, Ruby, and many popular frameworks such as Django, Rails, and Laravel. See our GitHub at https://github.com/vpndetection-io for more.

## About VPNDetection

VPN Detection API: Accurate anonymity detection identifying VPNs, residential proxies, hosting servers, Tor nodes, CDNs, relays and more.

[<picture><source media="(prefers-color-scheme: dark)" srcset="https://s3.vpndetection.io/vpndetection-public/brand/logo-dark.svg"><img src="https://s3.vpndetection.io/vpndetection-public/brand/logo.svg" alt="VPNDetection" height="40"/></picture>](https://vpndetection.io/?utm_source=readme&utm_medium=referral&utm_campaign=supabase-plugin)

## License

This project is licensed under the [MIT License](LICENSE).
