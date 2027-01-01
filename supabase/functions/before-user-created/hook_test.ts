import { assertEquals, assertMatch, assertThrows } from '@std/assert';
import { Webhook } from 'standardwebhooks';
import { decide, handler, lookup, readSettings, refusal, type Settings, USER_AGENT, type Verdict } from './hook.ts';

const SECRET = btoa('a hook secret of thirty-two bytes!');
const SETTINGS: Settings = readSettings((name) =>
  ({
    VPNDETECTION_API_KEY: 'key',
    BEFORE_USER_CREATED_HOOK_SECRET: `v1,whsec_${SECRET}`,
    VPNDETECTION_NEVER_CHECK: '203.0.113.9',
  })[name]
);
const CLEAN = {
  ip: '8.8.8.8',
  is_bogon: false,
  is_vpn: false,
  is_tor: false,
  is_relay: false,
  is_hosting: true,
  is_resproxy: false,
  is_dcproxy: false,
  is_ispproxy: false,
  is_mobproxy: false,
  is_pubproxy: false,
  is_carrier: false,
};

function signed(ip: string, secret = SECRET): Request {
  const body = JSON.stringify({
    metadata: { uuid: crypto.randomUUID(), name: 'before-user-created', ip_address: ip },
    user: { email: 'a@example.com' },
  });
  const id = `msg_${crypto.randomUUID()}`;
  const timestamp = new Date();
  const signature = new Webhook(secret).sign(id, timestamp, body);
  const headers = {
    'webhook-id': id,
    'webhook-timestamp': String(Math.floor(timestamp.getTime() / 1000)),
    'webhook-signature': signature,
  };
  return new Request('http://localhost/', { method: 'POST', body, headers });
}

function stub(answer: (url: string) => Response): { fetch: typeof fetch; seen: Request[] } {
  const seen: Request[] = [];
  const fake = (input: RequestInfo | URL, init?: RequestInit) => {
    const request = new Request(input, init);
    seen.push(request);
    return Promise.resolve(answer(request.url));
  };
  return { fetch: fake as typeof fetch, seen };
}

Deno.test('settings refuse a VPN, Tor and proxies by default, and take a list', () => {
  assertEquals(SETTINGS.refuse, ['vpn', 'tor', 'proxy']);
  assertEquals(SETTINGS.hookSecret, SECRET);
  assertEquals(readSettings((name) => (name === 'VPNDETECTION_REFUSE' ? ' ' : undefined)).refuse, [
    'vpn',
    'tor',
    'proxy',
  ]);
  assertEquals(readSettings((name) => (name === 'VPNDETECTION_REFUSE' ? 'vpn, hosting' : undefined)).refuse, [
    'vpn',
    'hosting',
  ]);
  assertThrows(
    () => readSettings((name) => (name === 'VPNDETECTION_REFUSE' ? 'vpn,datacenter' : undefined)),
    Error,
    'datacenter',
  );
});

Deno.test('a raised flag refuses, a missing one is unknown, a bogon never refuses', () => {
  assertEquals(decide({ ...CLEAN, is_vpn: true }, SETTINGS.refuse), { refuse: true, signal: 'vpn' });
  for (const flag of ['is_resproxy', 'is_dcproxy', 'is_ispproxy', 'is_mobproxy', 'is_pubproxy']) {
    assertEquals(decide({ ...CLEAN, [flag]: true }, SETTINGS.refuse), { refuse: true, signal: 'proxy' }, flag);
  }
  assertEquals(decide(CLEAN, SETTINGS.refuse), { refuse: false, allowed: ['hosting'], unknown: [] });
  assertEquals(decide({ ip: '8.8.8.8', is_vpn: false, is_tor: false }, SETTINGS.refuse), {
    refuse: false,
    allowed: [],
    unknown: ['proxy'],
  });
  assertEquals(decide({ ip: '10.0.0.1', is_bogon: true, is_vpn: true }, SETTINGS.refuse), {
    refuse: false,
    allowed: [],
    unknown: [],
  });
  assertEquals(decide({ ...CLEAN, is_relay: true }, SETTINGS.refuse), {
    refuse: false,
    allowed: ['relay'],
    unknown: [],
  });
});

Deno.test('a relay is refused as a relay alone, never as a proxy or hosting', () => {
  const relay = { ...CLEAN, is_relay: true, is_hosting: true, is_resproxy: true };
  const allowed: Verdict = { refuse: false, allowed: ['relay'], unknown: [] };
  assertEquals(decide(relay, SETTINGS.refuse), allowed);
  assertEquals(decide(relay, ['vpn', 'proxy', 'phoneproxy', 'hosting']), allowed);
  assertEquals(decide(relay, ['proxy', 'relay']), { refuse: true, signal: 'relay' });
  assertEquals(decide({ ...relay, is_vpn: true }, SETTINGS.refuse), { refuse: true, signal: 'vpn' });
});

Deno.test('a proxy on a phone network is refused as phoneproxy alone, and logged where it goes through', async () => {
  const phone = { ...CLEAN, is_hosting: false, is_carrier: true, is_mobproxy: true };
  assertEquals(decide(phone, SETTINGS.refuse), { refuse: false, allowed: ['phoneproxy'], unknown: [] });
  assertEquals(decide(phone, ['proxy', 'phoneproxy']), { refuse: true, signal: 'phoneproxy' });
  assertEquals(decide({ ...phone, is_carrier: false }, ['phoneproxy']), {
    refuse: false,
    allowed: ['proxy'],
    unknown: [],
  });
  assertEquals(decide({ ...phone, is_vpn: true }, SETTINGS.refuse), { refuse: true, signal: 'vpn' });
  assertEquals(decide({ ...phone, is_ispproxy: true }, SETTINGS.refuse), { refuse: true, signal: 'proxy' });
  assertEquals(decide({ ...phone, is_dcproxy: true }, SETTINGS.refuse), { refuse: true, signal: 'proxy' });
  const open = { ...CLEAN, is_hosting: false, is_carrier: true, is_pubproxy: true };
  assertEquals(decide(open, SETTINGS.refuse), { refuse: false, allowed: ['phoneproxy'], unknown: [] });
  assertEquals(decide(open, ['proxy', 'phoneproxy']), { refuse: true, signal: 'phoneproxy' });
  assertEquals(decide({ ...open, is_carrier: false }, SETTINGS.refuse), { refuse: true, signal: 'proxy' });
  assertEquals(decide({ is_resproxy: true, is_mobproxy: false }, ['phoneproxy']), {
    refuse: false,
    allowed: ['proxy'],
    unknown: ['phoneproxy'],
  });
  assertEquals(decide({ is_vpn: false, is_tor: false }, ['phoneproxy']), {
    refuse: false,
    allowed: [],
    unknown: ['phoneproxy'],
  });

  const lines: string[] = [];
  const log = console.log;
  console.log = (line: string) => lines.push(line);
  try {
    const api = stub(() => Response.json(phone));
    assertEquals(await (await handler(SETTINGS, api.fetch)(signed('172.58.0.1'))).json(), {});
  } finally {
    console.log = log;
  }
  assertEquals(lines, ['allowed 172.58.0.1: a proxy on a phone network (phoneproxy)']);
});

Deno.test('the lookup sends the key and the brand first in the User-Agent, and fails open', async () => {
  const ok = stub(() => Response.json(CLEAN));
  assertEquals(await lookup('2606:4700:4700::1111', 'key', ok.fetch), CLEAN);
  assertEquals(ok.seen[0].url, 'https://api.vpndetection.io/2606%3A4700%3A4700%3A%3A1111');
  assertEquals(ok.seen[0].headers.get('authorization'), 'Bearer key');
  assertEquals(ok.seen[0].headers.get('user-agent'), USER_AGENT);
  assertMatch(USER_AGENT, /^vpndetection-supabase\/\d+\.\d+\.\d+$/);
  assertEquals(
    await lookup('8.8.8.8', 'key', stub(() => Response.json({ error: 'quota' }, { status: 429 })).fetch),
    null,
  );
  assertEquals(
    await lookup('8.8.8.8', 'key', (() => Promise.reject(new TypeError('network down'))) as typeof fetch),
    null,
  );
  assertEquals(await lookup('8.8.8.8', 'key', stub(() => Response.json(['8.8.8.8'])).fetch), null);
});

Deno.test('the hook refuses with a 200 carrying the error, never a 4xx status', async () => {
  const response = await handler(SETTINGS, stub(() => Response.json({ ...CLEAN, is_vpn: true })).fetch)(
    signed('198.51.100.7'),
  );
  assertEquals(response.status, 200);
  assertEquals(await response.json(), { error: { http_code: 403, message: refusal('vpn') } });
});

Deno.test('the hook allows a clean address, an API failure and the never-check list', async () => {
  const clean = stub(() => Response.json(CLEAN));
  assertEquals(await (await handler(SETTINGS, clean.fetch)(signed('8.8.8.8'))).json(), {});
  const down = stub(() => new Response('bad gateway', { status: 502 }));
  assertEquals(await (await handler(SETTINGS, down.fetch)(signed('8.8.8.8'))).json(), {});
  const server = stub(() => Response.json({ ...CLEAN, is_vpn: true }));
  assertEquals(await (await handler(SETTINGS, server.fetch)(signed('203.0.113.9'))).json(), {});
  assertEquals(server.seen, []);
});

Deno.test('a request not signed with the hook secret is refused before any lookup', async () => {
  const api = stub(() => Response.json(CLEAN));
  const response = await handler(SETTINGS, api.fetch)(signed('8.8.8.8', btoa('some other secret, not this hook!')));
  assertEquals(response.status, 401);
  assertEquals(api.seen, []);
});

// What the function writes to the log at error level while `run` runs.
async function errors(run: () => Promise<void> | void): Promise<string[]> {
  const lines: string[] = [];
  const error = console.error;
  console.error = (line: string) => lines.push(line);
  try {
    await run();
  } finally {
    console.error = error;
  }
  return lines;
}

Deno.test('a secret pasted with a space, and an address in another spelling, are read as meant', async () => {
  const rules = (name: string, value: string) => readSettings((asked) => (asked === name ? value : undefined));
  for (const pasted of [` v1,whsec_${SECRET}\n`, `v1,whsec_ ${SECRET}`]) {
    assertEquals(rules('BEFORE_USER_CREATED_HOOK_SECRET', pasted).hookSecret, SECRET);
  }
  const settings = { ...SETTINGS, neverCheck: rules('VPNDETECTION_NEVER_CHECK', '2001:DB8:0::1').neverCheck };
  const api = stub(() => Response.json({ ...CLEAN, is_vpn: true }));
  assertEquals(await (await handler(settings, api.fetch)(signed('2001:db8::1'))).json(), {});
  assertEquals(api.seen, []);
});

Deno.test('a range or a typo among the addresses never checked is named in the log', async () => {
  const lines = await errors(() => {
    const settings = readSettings((name) =>
      name === 'VPNDETECTION_NEVER_CHECK' ? '203.0.113.0/28, 203.0.113, 203.0.113.010, 203.0.113.9' : undefined
    );
    assertEquals([...settings.neverCheck], ['203.0.113.9']);
  });
  assertEquals(lines.length, 3);
  assertMatch(lines[0], /names 203\.0\.113\.0\/28, which is no whole IP address/);
});

Deno.test('a sign-up with no address, or a private one, is let in and logged', async () => {
  const lines = await errors(async () => {
    const api = stub(() => Response.json({ ip: '10.0.0.5', is_bogon: true }));
    for (const ip of ['', '10.0.0.5']) {
      assertEquals(await (await handler(SETTINGS, api.fetch)(signed(ip))).json(), {});
    }
  });
  assertEquals(lines.length, 2);
  assertMatch(lines[0], /no IP address/);
  assertMatch(lines[1], /^allowed 10\.0\.0\.5, not checked: it is a private address/);
});
