import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';
import { request } from 'node:https';
import { createHash, createPublicKey, randomBytes, randomUUID, verify, type JsonWebKey } from 'node:crypto';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRemoteServer, INET_COOKIE, INET_IDLE_MS, SESSION_COOKIE, STRANGER_LIMIT, type RemoteServer } from '../remote/server';
import { Pairing, PinGuard, hashPin } from '../remote/guards';
import { RemoteStore } from '../remote/store';
import { createCa, createLeaf, newEcKey } from '../remote/certs';
import { dnsValue, issueCertificate, thumbprint, type Fetch } from '../remote/acme';
import { duckNameOk, duckTokenOk, duckUpdate } from '../remote/duckdns';
import { certFresh, createInternet } from '../remote/internet';

const root = mkdtempSync(join(tmpdir(), 'pokehub-inet-'));
afterAll(() => rmSync(root, {recursive: true, force: true}));
const HOST = 'casa.duckdns.org', LOOP = {address: '127.0.0.1', netmask: '255.255.255.0', name: 'eth0'};
const sha = (s: string) => createHash('sha256').update(s).digest('hex');
interface Res { status: number; headers: Record<string, string | string[] | undefined>; body: string }
let n = 0, clock = Date.now(), store: RemoteStore, server: RemoteServer, lan = 0, inet = 0, deviceId = '', lanCookie = '';
const notes: string[] = [], closedScreens: string[] = [];
const screenOpen = new Set<string>();

function call(port: number, path: string, o: {method?: string; host?: string; cookie?: string; body?: unknown; origin?: string} = {}): Promise<Res> {
  const host = o.host ?? (port === inet ? `${HOST}:${port}` : `127.0.0.1:${port}`);
  const headers: Record<string, string> = {Host: host};
  if (o.cookie) headers.Cookie = o.cookie;
  if (o.method === 'POST') { headers.Origin = o.origin ?? `https://${host}`; headers['Content-Type'] = 'application/json'; }
  return new Promise((resolve, reject) => {
    const req = request({host: '127.0.0.1', port, path, method: o.method ?? 'GET', headers, rejectUnauthorized: false}, res => { const chunks: Buffer[] = []; res.on('data', c => chunks.push(c)); res.on('end', () => resolve({status: res.statusCode ?? 0, headers: res.headers, body: Buffer.concat(chunks).toString('utf8')})); });
    req.on('error', reject); req.end(o.body === undefined ? undefined : JSON.stringify(o.body));
  });
}
const cookie = (res: Res, name: string) => { const list = ([] as string[]).concat(res.headers['set-cookie'] ?? []); return list.find(c => c.startsWith(`${name}=`))?.split(';')[0] ?? ''; };

beforeEach(async () => {
  const dir = join(root, `t${++n}`); mkdirSync(join(dir, 'ui', 'assets'), {recursive: true});
  writeFileSync(join(dir, 'ui', 'remote.html'), '<!doctype html><title>app</title>');
  clock = Date.now(); notes.length = 0;
  store = new RemoteStore(join(dir, 'p.sqlite'));
  store.setPinHash(await hashPin('123456'));
  deviceId = randomUUID(); const secret = randomBytes(32).toString('base64url');
  store.addDevice({id: deviceId, name: 'Pixel', tokenHash: sha(secret), now: new Date(clock).toISOString(), nowMs: clock});
  lanCookie = `__Host-ph=${deviceId}.${secret}`;
  const ca = createCa(clock), leaf = createLeaf(ca.cert, ca.key, ['127.0.0.1'], clock, ['localhost', HOST]);
  const pin = new PinGuard(() => store.getPinHash(), () => clock);
  closedScreens.length = 0; screenOpen.clear();
  server = createRemoteServer({screen: {accept: ({device}: {device: {id: string}}) => { screenOpen.add(device.id); return null; }, closeDevice: (id: string) => { closedScreens.push(id); screenOpen.delete(id); }, closeAll: () => undefined, count: () => screenOpen.size} as never, store, certs: () => ({caDer: ca.der, leafCert: leaf.cert, leafKey: leaf.key}), api: {accounts: () => [], hunt: async () => ({}), market: async () => ({}), diag: () => ({})}, pairing: new Pairing(() => clock), confirmPair: async () => false, uiDir: join(dir, 'ui'), iconPath: join(dir, 'x.png'), now: () => clock,
    inet: {host: () => HOST, port: () => inet, pin: {check: (id, value) => pin.check(id, value)}, notify: (title, body) => { notes.push(`${title}: ${body}`); }}});
  lan = await server.listen([LOOP], 0);
  inet = await server.listenInternet([LOOP], 0, HOST, {cert: leaf.cert, key: leaf.key});
});
afterEach(async () => { await server.close(); store.close(); });

async function activate(): Promise<string> {
  const link = await call(lan, '/api/inet/link', {method: 'POST', cookie: lanCookie, body: {pin: '123456'}});
  expect(link.status).toBe(200);
  const url = new URL(JSON.parse(link.body).url as string);
  expect(url.hostname).toBe(HOST);
  const res = await call(inet, `${url.pathname}${url.search}`);
  expect(res.status).toBe(303);
  return cookie(res, INET_COOKIE);
}
async function unlock(phi: string, pinValue = '123456') { return call(inet, '/api/inet/unlock', {method: 'POST', cookie: phi, body: {pin: pinValue}}); }

describe('internet: quem não tem aparelho não vê nada', () => {
  it('sem cookie: 404 em tudo (nem o app, nem a tela de PIN); nome errado também', async () => {
    for (const path of ['/', '/sw.js', '/api/me', '/api/pair', '/ca.crt']) expect((await call(inet, path)).status).toBe(404);
    expect((await call(inet, '/', {host: `1.2.3.4:${inet}`})).status).toBe(404);
    expect((await call(inet, '/ativar?t=lixo')).status).toBe(404);
  });
  it(`${STRANGER_LIMIT} tentativas banem o IP (o soquete some sem resposta)`, async () => {
    for (let i = 0; i < STRANGER_LIMIT; i++) await call(inet, '/x');
    await expect(call(inet, '/')).rejects.toThrow();
    expect(store.listAudit(10).some(a => a.action === 'internet_ip_banido')).toBe(true);
  });
  it('a LAN continua igual (o IP de casa não é banido junto se for outro listener)', async () => {
    expect((await call(lan, '/api/me', {cookie: lanCookie})).status).toBe(200);
  });
});

describe('internet: ativar, PIN e sessão', () => {
  it('link exige PIN; uso único; o cookie da internet é outro', async () => {
    expect((await call(lan, '/api/inet/link', {method: 'POST', cookie: lanCookie, body: {pin: '000000'}})).status).toBe(403);
    expect((await call(lan, '/api/inet/link', {method: 'POST', body: {pin: '123456'}})).status).toBe(401);
    const link = await call(lan, '/api/inet/link', {method: 'POST', cookie: lanCookie, body: {pin: '123456'}});
    const url = new URL(JSON.parse(link.body).url as string), path = `${url.pathname}${url.search}`;
    const first = await call(inet, path);
    expect(first.status).toBe(303);
    expect(cookie(first, INET_COOKIE)).toMatch(new RegExp(`^${INET_COOKIE}=${deviceId}\\.`));
    expect((await call(inet, path)).status).toBe(404); // reuso
    expect((await call(inet, '/api/me', {cookie: lanCookie})).status).toBe(404); // cookie da LAN não vale na internet
    expect(notes.some(t => t.includes('ativado'))).toBe(true);
  });
  it('link vence em 30 min', async () => {
    const link = await call(lan, '/api/inet/link', {method: 'POST', cookie: lanCookie, body: {pin: '123456'}});
    const url = new URL(JSON.parse(link.body).url as string);
    clock += 31 * 60_000;
    expect((await call(inet, `${url.pathname}${url.search}`)).status).toBe(404);
  });
  it('com o aparelho: app abre, API pede PIN; PIN certo dá sessão; ociosa vence', async () => {
    const phi = await activate();
    expect((await call(inet, '/', {cookie: phi})).status).toBe(200);
    const locked = await call(inet, '/api/me', {cookie: phi});
    expect(locked.status).toBe(423);
    expect(JSON.parse(locked.body).code).toBe('pin_entrada');
    const wrong = await unlock(phi, '111111');
    expect(wrong.status).toBe(403);
    expect(JSON.parse(wrong.body).attemptsLeft).toBe(4);
    const ok = await unlock(phi);
    expect(ok.status).toBe(200);
    const session = `${phi}; ${cookie(ok, SESSION_COOKIE)}`;
    const me = await call(inet, '/api/me', {cookie: session});
    expect(me.status).toBe(200);
    expect(JSON.parse(me.body).inet).toEqual({via: true});
    expect(notes.some(t => t.startsWith('Entrada pela internet'))).toBe(true);
    expect((await call(inet, '/api/me', {cookie: `${phi}; ${SESSION_COOKIE}=${'a'.repeat(43)}`})).status).toBe(423); // sessão forjada
    clock += INET_IDLE_MS + 1000;
    expect((await call(inet, '/api/me', {cookie: session})).status).toBe(423);
  });
  it('pareamento e CA não existem pela internet, mesmo com sessão', async () => {
    const phi = await activate(), ok = await unlock(phi), session = `${phi}; ${cookie(ok, SESSION_COOKIE)}`;
    expect((await call(inet, '/api/pair', {method: 'POST', cookie: session, body: {code: 'ABCD1234'}})).status).toBe(404);
    expect((await call(inet, '/ca.crt', {cookie: session})).status).toBe(404);
    expect((await call(inet, '/api/pair/wait?id=x', {cookie: session})).status).toBe(404);
  });
  it('POST de outra origem é recusado', async () => {
    const phi = await activate();
    expect((await call(inet, '/api/inet/unlock', {method: 'POST', cookie: phi, body: {pin: '123456'}, origin: 'https://evil.example'})).status).toBe(403);
  });
  it('5 PINs errados bloqueiam o aparelho', async () => {
    const phi = await activate();
    for (let i = 0; i < 4; i++) expect((await unlock(phi, '111111')).status).toBe(403);
    expect((await unlock(phi, '111111')).status).toBe(423);
    expect((await unlock(phi)).status).toBe(423);
  });
  it('tirar o acesso pela internet ou revogar derruba na hora', async () => {
    const phi = await activate(), ok = await unlock(phi), session = `${phi}; ${cookie(ok, SESSION_COOKIE)}`;
    store.setInetHash(deviceId, null); server.dropInternetSessions(deviceId);
    expect((await call(inet, '/api/me', {cookie: session})).status).toBe(404);
    const phi2 = await activate(), ok2 = await unlock(phi2);
    server.revoke(deviceId);
    expect((await call(inet, '/api/me', {cookie: `${phi2}; ${cookie(ok2, SESSION_COOKIE)}`})).status).toBe(404);
  });
  it('fechar a internet não derruba a LAN', async () => {
    await server.closeInternet();
    expect(server.internetListening()).toBe(false);
    expect((await call(lan, '/api/me', {cookie: lanCookie})).status).toBe(200);
  });
});

describe('DuckDNS', () => {
  it('valida nome e token; manda IP, TXT e apaga', async () => {
    expect(duckNameOk('meu-pc')).toBe(true); expect(duckNameOk('a.b')).toBe(false); expect(duckNameOk('-x')).toBe(false);
    expect(duckTokenOk('a7c4d0ad-114e-40ef-ba1d-d217904a50f2')).toBe(true); expect(duckTokenOk('x')).toBe(false);
    const urls: string[] = [];
    const fetch: Fetch = async url => { urls.push(url); return new Response('OK\n203.0.113.9\n\nUPDATED'); };
    const tok = 'a7c4d0ad-114e-40ef-ba1d-d217904a50f2';
    expect(await duckUpdate(fetch, 'meu-pc', tok)).toBe('203.0.113.9');
    await duckUpdate(fetch, 'meu-pc', tok, 'x'.repeat(43)); await duckUpdate(fetch, 'meu-pc', tok, null);
    expect(urls[0]).toMatch(/^https:\/\/www\.duckdns\.org\/update\?domains=meu-pc&token=.+&verbose=true&ip=$/);
    expect(urls[1]).toContain(`txt=${'x'.repeat(43)}`); expect(urls[2]).toContain('clear=true');
    await expect(duckUpdate(async () => new Response('KO'), 'meu-pc', tok)).rejects.toThrow(/recusou/);
    await expect(duckUpdate(fetch, 'meu pc', tok)).rejects.toThrow();
  });
});

/** ACME falso: confere a assinatura ES256 de cada pedido e o TXT publicado antes de validar. */
function fakeAcme(host: string, txt: {value: string | null}) {
  const D = 'https://acme.test', ca = createCa();
  let jwk: JsonWebKey | null = null, valid = false, finalized = false, nonce = 0;
  const posts: string[] = [];
  const fetch: Fetch = async (url, init = {}) => {
    const h = {'replay-nonce': `n${++nonce}`};
    if (url === `${D}/dir`) return Response.json({newNonce: `${D}/nonce`, newAccount: `${D}/acct`, newOrder: `${D}/order`});
    if (url === `${D}/nonce`) return new Response(null, {headers: h});
    const body = JSON.parse(init.body ?? '{}') as {protected: string; payload: string; signature: string};
    const prot = JSON.parse(Buffer.from(body.protected, 'base64url').toString()) as {alg: string; url: string; jwk?: JsonWebKey; kid?: string};
    if (prot.jwk) jwk = prot.jwk;
    if (prot.alg !== 'ES256' || prot.url !== url || (!prot.jwk && prot.kid !== `${D}/acct/1`)) return Response.json({type: 'urn:ietf:params:acme:error:malformed'}, {status: 400, headers: h});
    if (!verify('sha256', Buffer.from(`${body.protected}.${body.payload}`), {key: createPublicKey({key: jwk!, format: 'jwk'}), dsaEncoding: 'ieee-p1363'}, Buffer.from(body.signature, 'base64url'))) return Response.json({type: 'x:badSignature'}, {status: 400, headers: h});
    posts.push(url.slice(D.length));
    const payload = body.payload ? JSON.parse(Buffer.from(body.payload, 'base64url').toString()) as Record<string, unknown> : null;
    if (url === `${D}/acct`) return Response.json({status: 'valid'}, {status: 201, headers: {...h, location: `${D}/acct/1`}});
    if (url === `${D}/order`) return Response.json({status: 'pending', authorizations: [`${D}/authz/1`], finalize: `${D}/fin/1`}, {status: 201, headers: {...h, location: `${D}/ord/1`}});
    if (url === `${D}/authz/1`) return Response.json({status: valid ? 'valid' : 'pending', challenges: [{type: 'dns-01', url: `${D}/chall/1`, token: 'tok_abcdefghijklmnop'}]}, {headers: h});
    if (url === `${D}/chall/1`) { valid = txt.value === dnsValue('tok_abcdefghijklmnop', newKeyHolder.key!); return Response.json({status: 'processing'}, {headers: h}); }
    if (url === `${D}/fin/1`) { finalized = typeof payload?.csr === 'string'; return Response.json({status: 'processing'}, {headers: h}); }
    if (url === `${D}/ord/1`) return Response.json(finalized ? {status: 'valid', certificate: `${D}/cert/1`} : {status: 'processing'}, {headers: h});
    if (url === `${D}/cert/1`) return new Response(createLeaf(ca.cert, ca.key, [], Date.now(), [host]).cert, {headers: h});
    return new Response('?', {status: 404, headers: h});
  };
  const newKeyHolder: {key: ReturnType<typeof newEcKey> | null} = {key: null};
  return {fetch, posts, dir: `${D}/dir`, holder: newKeyHolder};
}

describe('ACME (Let\'s Encrypt) com DNS-01', () => {
  it('conta, pedido, TXT certo, validação, CSR e certificado; apaga o TXT no fim', async () => {
    const txt = {value: null as string | null}, seen: (string | null)[] = [];
    const acme = fakeAcme(HOST, txt), key = newEcKey(); acme.holder.key = key;
    const out = await issueCertificate({fetch: acme.fetch, directory: acme.dir, accountKey: key, setTxt: async v => { txt.value = v; seen.push(v); }, sleep: async () => undefined, propagationMs: 0}, HOST, newEcKey());
    expect(out.certPem).toMatch(/^-----BEGIN CERTIFICATE-----/);
    expect(seen).toEqual([dnsValue('tok_abcdefghijklmnop', key), null]);
    expect(acme.posts).toEqual(['/acct', '/order', '/authz/1', '/chall/1', '/authz/1', '/fin/1', '/ord/1', '/cert/1']);
    expect(thumbprint(key)).toMatch(/^[A-Za-z0-9_-]{43}$/);
  });
  it('não segue URL de outro host', async () => {
    const fetch: Fetch = async url => url.endsWith('/dir') ? Response.json({newNonce: 'https://evil.test/n', newAccount: 'https://acme.test/a', newOrder: 'https://acme.test/o'}) : new Response('');
    await expect(issueCertificate({fetch, directory: 'https://acme.test/dir', accountKey: newEcKey(), setTxt: async () => undefined}, HOST, newEcKey())).rejects.toThrow(/URL inesperada/);
  });
});

describe('internet: DuckDNS + certificado', () => {
  it('renova com 1/3 da validade restante', () => {
    const ca = createCa(), now = Date.now(), leaf = createLeaf(ca.cert, ca.key, [], now, [HOST]).cert;
    expect(certFresh(leaf, HOST, now).ok).toBe(true);
    expect(certFresh(leaf, 'outro.duckdns.org', now).ok).toBe(false);
    expect(certFresh(leaf, HOST, now + 300 * 86_400_000).ok).toBe(false);
  });
  it('emite, grava cifrado e entrega o certificado; token nunca em texto puro com cifra', async () => {
    const dir = join(root, `inet${++n}`), txt = {value: null as string | null};
    const acme = fakeAcme(HOST, txt);
    const tok = 'a7c4d0ad-114e-40ef-ba1d-d217904a50f2';
    const fetch: Fetch = async (url, init) => {
      if (url.startsWith('https://www.duckdns.org/')) { const q = new URL(url).searchParams; if (q.get('clear') === 'true') txt.value = null; else if (q.get('txt')) txt.value = q.get('txt'); return new Response('OK\n203.0.113.9\n\nUPDATED'); }
      return acme.fetch(url, init);
    };
    const got: (string | null)[] = [];
    const box = {encrypt: (s: string) => Buffer.from(s).reverse(), decrypt: (b: Buffer) => Buffer.from(b).reverse().toString()};
    const inet = createInternet({dir, box, fetch, directory: acme.dir, propagationMs: 0, sleep: async () => undefined, config: () => ({enabled: true, name: 'casa', port: 47443}), onCert: c => got.push(c?.host ?? null)});
    expect(() => inet.setToken('nao-e-token')).toThrow();
    inet.setToken(tok);
    expect(inet.tokenSet()).toBe(true);
    const { readFileSync } = await import('node:fs');
    expect(readFileSync(join(dir, 'duckdns.token')).includes(tok)).toBe(false);
    // a chave da conta é criada no 1º pedido: o ACME falso precisa dela para conferir o TXT
    const { createPrivateKey } = await import('node:crypto');
    const origFetch = acme.fetch;
    acme.holder.key = null;
    const wrapped: Fetch = async (url, init) => { if (!acme.holder.key) { try { const { openKey } = await import('../remote/certs'); const pem = openKey(join(dir, 'le.account.key.pem'), box)?.pem; if (pem) acme.holder.key = createPrivateKey(pem); } catch { /* ainda não existe */ } } return url.startsWith('https://www.duckdns.org/') ? fetch(url, init) : origFetch(url, init); };
    let cfgName = 'casa';
    const inet2 = createInternet({dir, box, fetch: wrapped, directory: acme.dir, propagationMs: 0, sleep: async () => undefined, config: () => ({enabled: true, name: cfgName, port: 47443}), onCert: c => got.push(c?.host ?? null)});
    inet2.start();
    for (let i = 0; i < 100 && inet2.status().phase !== 'pronto'; i++) await new Promise(r => setTimeout(r, 20));
    expect(inet2.status()).toMatchObject({phase: 'pronto', ip: '203.0.113.9', host: HOST, error: null});
    expect(got.at(-1)).toBe(HOST);
    expect(readFileSync(join(dir, 'le.key.pem')).subarray(0, 7).toString()).toBe('PHENC1\n');
    inet2.stop();
    expect(got.at(-1)).toBeNull();
    cfgName = 'outro'; got.length = 0; inet2.start(); // nome trocado: o certificado antigo não é servido
    expect(got[0]).toBeNull();
    inet2.stop();
    void inet;
  });
});

describe('internet: fluxos presos à sessão', () => {
  it('bloquear fecha o SSE aberto pela internet', async () => {
    const phi = await activate(), ok = await unlock(phi), session = `${phi}; ${cookie(ok, SESSION_COOKIE)}`;
    const closed = new Promise<boolean>((resolve, reject) => {
      const req = request({host: '127.0.0.1', port: inet, path: '/api/events', headers: {Host: `${HOST}:${inet}`, Cookie: session}, rejectUnauthorized: false}, res => {
        expect(res.statusCode).toBe(200);
        res.once('data', () => void call(inet, '/api/inet/lock', {method: 'POST', cookie: session}));
        res.on('end', () => resolve(true)); res.on('close', () => resolve(true));
      });
      req.on('error', reject); req.end();
    });
    expect(await closed).toBe(true);
    expect(server.streamCount()).toBe(0);
  });
});

describe('internet: correções da revisão', () => {
  const openScreen = (session: string) => new Promise<() => void>(resolve => {
    const req = request({host: '127.0.0.1', port: inet, path: '/api/screen/acc-1', headers: {Host: `${HOST}:${inet}`, Origin: `https://${HOST}:${inet}`, Cookie: session, Connection: 'Upgrade', Upgrade: 'websocket', 'Sec-WebSocket-Version': '13', 'Sec-WebSocket-Key': 'dGhlIHNhbXBsZSBub25jZQ=='}, rejectUnauthorized: false});
    req.on('error', () => undefined); req.end();
    const t = setInterval(() => { if (screenOpen.size) { clearInterval(t); resolve(() => req.destroy()); } }, 10);
  });
  it('a tela aberta pela internet fecha ao bloquear, mesmo com a sessão já vencida', async () => {
    const phi = await activate(), ok = await unlock(phi), session = `${phi}; ${cookie(ok, SESSION_COOKIE)}`;
    const done = await openScreen(session);
    clock += INET_IDLE_MS + 1000;
    expect((await call(inet, '/api/me', {cookie: session})).status).toBe(423); // sessão parada venceu → a tela cai
    expect(closedScreens).toEqual([deviceId]);
    done();
  });
  it('tirar o acesso pela internet fecha a tela aberta por ela', async () => {
    const phi = await activate(), ok = await unlock(phi), session = `${phi}; ${cookie(ok, SESSION_COOKIE)}`;
    const done = await openScreen(session);
    server.dropInternetSessions(deviceId);
    expect(closedScreens).toEqual([deviceId]);
    done();
  });
  it('upgrade sem aparelho: 404 e conta como tentativa (não revela o app pelo 403)', async () => {
    const res = await new Promise<number>(resolve => { const req = request({host: '127.0.0.1', port: inet, path: '/api/screen/x', headers: {Host: `${HOST}:${inet}`, Connection: 'Upgrade', Upgrade: 'websocket'}, rejectUnauthorized: false}, r => resolve(r.statusCode ?? 0)); req.on('error', () => resolve(-1)); req.end(); });
    expect(res).toBe(404);
  });
});
