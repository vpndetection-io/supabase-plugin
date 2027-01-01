import { Webhook } from 'standardwebhooks';

// The template's own version, held to CHANGELOG.md's newest by check.sh. The User-Agent names the brand
// first, as every VPNDetection client does.
export const VERSION = '1.1.2';
export const USER_AGENT = `vpndetection-supabase/${VERSION}`;

const API_URL = 'https://api.vpndetection.io';

// Supabase waits 5 s for the hook, then retries it. The lookup gets less, so a slow answer lets the
// sign-up through rather than failing it.
const LOOKUP_BUDGET_MS = 3000;

// What a phone network's address is marked as by a proxy app on one phone behind it, or by one public proxy. A
// datacenter or ISP proxy is a server on whatever network.
const PHONE_FLAGS = ['is_resproxy', 'is_mobproxy', 'is_pubproxy'];

// Each signal a project can refuse, with the flags that raise it and how the refusal names it.
const SIGNALS = {
  vpn: { flags: ['is_vpn'], label: 'a VPN' },
  tor: { flags: ['is_tor'], label: 'Tor' },
  relay: { flags: ['is_relay'], label: 'a privacy relay' },
  proxy: { flags: ['is_dcproxy', 'is_ispproxy', ...PHONE_FLAGS], label: 'a proxy' },
  phoneproxy: { flags: [...PHONE_FLAGS, 'is_carrier'], label: 'a proxy on a phone network' },
  hosting: { flags: ['is_hosting'], label: 'a hosting network' },
} as const;

export type Signal = keyof typeof SIGNALS;

// A relay (iCloud Private Relay, a browser's own) is a privacy feature, not a way round a ban, so it is
// allowed unless a project refuses it. So is hosting, where offices and cloud desktops sign up from.
const DEFAULT_REFUSE: Signal[] = ['vpn', 'tor', 'proxy'];

// Many addresses of iCloud Private Relay and company gateways are on hosting networks or seen in proxy pools as
// well, so neither counts against a relay: `relay` alone says what becomes of its people.
const NOT_FOR_RELAYS: Signal[] = ['hosting', 'proxy', 'phoneproxy'];

export type Settings = {
  apiKey: string;
  hookSecret: string;
  refuse: Signal[];
  neverCheck: Set<string>;
};

export type Lookup = Record<string, unknown>;

// `allowed` is what the answer raises and the project doesn't refuse.
export type Verdict = { refuse: false; allowed: Signal[]; unknown: Signal[] } | { refuse: true; signal: Signal };

export function readSettings(get: (name: string) => string | undefined): Settings {
  const list = (value: string | undefined) => (value ?? '').split(/[\s,]+/).filter((item) => item !== '');
  const named = list(get('VPNDETECTION_REFUSE'));
  const refuse = named.length > 0 ? named : DEFAULT_REFUSE;
  const unknown = refuse.filter((signal) => !(signal in SIGNALS));
  if (unknown.length > 0) {
    throw new Error(`VPNDETECTION_REFUSE names ${unknown.join(', ')}; it takes ${Object.keys(SIGNALS).join(', ')}`);
  }
  return {
    apiKey: (get('VPNDETECTION_API_KEY') ?? '').trim(),
    hookSecret: (get('BEFORE_USER_CREATED_HOOK_SECRET') ?? '').trim().replace(/^v1,whsec_/, '').trim(),
    refuse: refuse as Signal[],
    // The project's own servers: an invite or a generated link carries the caller's address, and nothing
    // in the payload says so.
    neverCheck: new Set(list(get('VPNDETECTION_NEVER_CHECK')).flatMap(neverChecked)),
  };
}

// One address has one spelling here, however the project or Supabase writes it. Null for text that is no address, and for
// an IPv4 one with a leading zero, which the URL parser would read as another address.
function canonical(text: string): string | null {
  if (!text.includes(':') && !/^(0|[1-9]\d{0,2})(\.(0|[1-9]\d{0,2})){3}$/.test(text)) {
    return null;
  }
  return URL.parse(text.includes(':') ? `http://[${text}]` : `http://${text}`)?.hostname ?? null;
}

// An entry that is no address matches nobody. It's named in the log and left out, since a function that didn't start would
// stop every sign-up.
function neverChecked(item: string): string[] {
  const address = canonical(item);
  if (address === null) {
    console.error(`VPNDETECTION_NEVER_CHECK names ${item}, which is no whole IP address, so it matches nobody`);
    return [];
  }
  return [address];
}

function counts(signal: Signal, answer: Lookup): boolean {
  return answer['is_relay'] !== true || !NOT_FOR_RELAYS.includes(signal);
}

// A phone network puts thousands of people behind one address, and one of them can mark it for all, so there `proxy`
// leaves PHONE_FLAGS to `phoneproxy`.
function raises(signal: Signal, answer: Lookup): boolean {
  if (!counts(signal, answer)) {
    return false;
  }
  const phone = answer['is_carrier'] === true;
  if (signal === 'phoneproxy') {
    return phone && PHONE_FLAGS.some((flag) => answer[flag] === true);
  }
  return SIGNALS[signal].flags.some((flag) => answer[flag] === true && !(phone && PHONE_FLAGS.includes(flag)));
}

// A flag the key's plan doesn't answer is missing, never false: it is reported as unknown, and refuses
// nothing. A private or reserved address is never refused.
export function decide(answer: Lookup, refuse: Signal[]): Verdict {
  if (answer['is_bogon'] === true) {
    return { refuse: false, allowed: [], unknown: [] };
  }
  const raised = (signal: Signal) => raises(signal, answer);
  const refused = refuse.find(raised);
  if (refused !== undefined) {
    return { refuse: true, signal: refused };
  }
  const unanswered = (signal: Signal) =>
    counts(signal, answer) && SIGNALS[signal].flags.some((flag) => answer[flag] === undefined);
  const allowed = (Object.keys(SIGNALS) as Signal[]).filter(raised);
  return { refuse: false, allowed, unknown: refuse.filter(unanswered) };
}

export function refusal(signal: Signal): string {
  return `Sign-ups through ${SIGNALS[signal].label} aren't accepted here. Try again without it.`;
}

// Any failure of ours answers null, which lets the sign-up through.
export async function lookup(ip: string, apiKey: string, fetchImpl: typeof fetch = fetch): Promise<Lookup | null> {
  try {
    const response = await fetchImpl(`${API_URL}/${encodeURIComponent(ip)}`, {
      headers: { Authorization: `Bearer ${apiKey}`, 'User-Agent': USER_AGENT },
      signal: AbortSignal.timeout(LOOKUP_BUDGET_MS),
    });
    if (!response.ok) {
      console.error(`VPNDetection answered ${response.status} for ${ip}: ${await response.text()}`);
      return null;
    }
    const answer: unknown = await response.json();
    if (typeof answer !== 'object' || answer === null || Array.isArray(answer)) {
      console.error(`VPNDetection answered ${ip} with no object: ${JSON.stringify(answer)}`);
      return null;
    }
    return answer as Lookup;
  } catch (error) {
    console.error(`VPNDetection lookup of ${ip} failed: ${error}`);
    return null;
  }
}

const ALLOW = () => Response.json({});

// To refuse, the hook answers 200 with an error object: Supabase shows the visitor its message and status.
// A 4xx status line would reach them as "Invalid payload sent to hook" instead.
const REFUSE = (signal: Signal) => Response.json({ error: { http_code: 403, message: refusal(signal) } });

export function handler(settings: Settings, fetchImpl: typeof fetch = fetch): (request: Request) => Promise<Response> {
  const webhook = new Webhook(settings.hookSecret);
  return async (request) => {
    const body = await request.text();
    let payload: { metadata?: { ip_address?: unknown } };
    try {
      payload = webhook.verify(body, Object.fromEntries(request.headers)) as typeof payload;
    } catch {
      return Response.json({ error: 'not signed with this hook secret' }, { status: 401 });
    }
    const ip = typeof payload.metadata?.ip_address === 'string' ? payload.metadata.ip_address.trim() : '';
    if (ip === '') {
      console.error('Supabase sent no IP address, so this sign-up is not checked');
      return ALLOW();
    }
    if (settings.neverCheck.has(canonical(ip) ?? ip)) {
      return ALLOW();
    }
    if (settings.apiKey === '') {
      console.error('VPNDETECTION_API_KEY is not set, so no sign-up is checked');
      return ALLOW();
    }
    const answer = await lookup(ip, settings.apiKey, fetchImpl);
    if (answer === null) {
      return ALLOW();
    }
    if (answer['is_bogon'] === true) {
      console.error(`allowed ${ip}, not checked: it is a private address, so Supabase saw your own server or proxy`);
      return ALLOW();
    }
    const verdict = decide(answer, settings.refuse);
    if (verdict.refuse) {
      console.log(`refused ${ip}: ${verdict.signal}`);
      return REFUSE(verdict.signal);
    }
    if (settings.refuse.includes('proxy') && verdict.allowed.includes('phoneproxy')) {
      console.log(`allowed ${ip}: ${SIGNALS.phoneproxy.label} (phoneproxy)`);
    }
    if (verdict.unknown.length > 0) {
      console.log(`allowed ${ip}, unknown on this key: ${verdict.unknown.join(', ')}`);
    }
    return ALLOW();
  };
}
