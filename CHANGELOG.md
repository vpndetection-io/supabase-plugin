# Changelog

What each release changed for you, newest first. Each line is a commit's summary, linked to its full description and diff.

## 1.1.2 - 2027-01-01

### Fixes

- Let people on a phone network sign up where one public proxy marks the address they all share. `proxy` no longer refuses a public proxy there, as it already let a residential or mobile one by. Datacenter and ISP proxies are still refused. The log names each sign-up let in this way, and adding `phoneproxy` to `VPNDETECTION_REFUSE` refuses them again ([`cdfa0f3`](https://github.com/vpndetection-io/supabase-plugin/commit/cdfa0f3ca2b9dd3ee467d3f6179b04b9dde618c9))

## 1.1.1 - 2026-12-27

### Fixes

- Start when the hook's secret was pasted with a space or a newline in front, which used to stop every sign-up ([`c6805b6`](https://github.com/vpndetection-io/supabase-plugin/commit/c6805b6c800791530106b4e6f980cd245630d6cc))
- Match an IPv6 address in `VPNDETECTION_NEVER_CHECK` however it's spelled, and name a range or a typo there in the log ([`c6805b6`](https://github.com/vpndetection-io/supabase-plugin/commit/c6805b6c800791530106b4e6f980cd245630d6cc))
- Log a sign-up that came with no address or a private one, since nobody checked it ([`c6805b6`](https://github.com/vpndetection-io/supabase-plugin/commit/c6805b6c800791530106b4e6f980cd245630d6cc))
- Have the first install step make the functions folder in a project that has none ([`c6805b6`](https://github.com/vpndetection-io/supabase-plugin/commit/c6805b6c800791530106b4e6f980cd245630d6cc))

## 1.1.0 - 2026-12-26

### Features

- Let people on a phone network sign up where one phone with a proxy app marks the address they all share. `proxy` no longer refuses a residential or mobile proxy there, and that includes proxies that really run on somebody's phone. The log names each one, and adding `phoneproxy` to `VPNDETECTION_REFUSE` refuses them again ([`d0fc1ab`](https://github.com/vpndetection-io/supabase-plugin/commit/d0fc1ab9305f24be179452632537a8678b1bf40d)), ([`95507a1`](https://github.com/vpndetection-io/supabase-plugin/commit/95507a13ce309003fd79dc2a5627a63bea8dbeb2))

## 1.0.3 - 2026-12-24

### Fixes

- Refuse VPNs, Tor and proxies when `VPNDETECTION_REFUSE` is blank, which used to refuse nobody ([`a3b7e9c`](https://github.com/vpndetection-io/supabase-plugin/commit/a3b7e9cfa320d29ed5c06291f69c11989dcded78))

## 1.0.2 - 2026-12-24

### Fixes

- Judge a privacy relay as a relay alone: people on iCloud Private Relay or behind a company gateway were refused as a proxy, or as hosting, though relays are allowed ([`b3d61d3`](https://github.com/vpndetection-io/supabase-plugin/commit/b3d61d37ee28e01dc54f10a7aa4df6d23d2c1470))

## 1.0.1 - 2026-12-23

### Fixes

- Count ISP proxies as proxies ([`30ce24d`](https://github.com/vpndetection-io/supabase-plugin/commit/30ce24d3be7eeb74076d4bbcf09cf0605f7151b6))

## 1.0.0 - 2026-12-16

### Features

- Refuse sign-ups to a Supabase project that come through a VPN, Tor or a proxy, from Auth's Before User Created hook ([`6f12128`](https://github.com/vpndetection-io/supabase-plugin/commit/6f12128248fb182e852a997b04cb06fbfe333fb5))

### Documentation

- Have Auth take the sign-up's address from Supabase's edge ([`b738f24`](https://github.com/vpndetection-io/supabase-plugin/commit/b738f243f59f61ccf02ad7a76e4aa8ebb4800319))
