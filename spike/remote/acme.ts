// Cliente ACME (RFC 8555) mínimo para a Let's Encrypt com desafio DNS-01: conta sem e-mail, um nome por certificado, ES256.
// Sem dependência: JWS com o `crypto` do Node. Toda URL seguida tem de ser https e da mesma origem do diretório (nada de ir para outro host).
import { createHash, createPublicKey, sign, type KeyObject } from 'node:crypto';
import { buildCsr } from './certs';

export const LE_DIRECTORY = 'https://acme-v02.api.letsencrypt.org/directory';
export const LE_STAGING = 'https://acme-staging-v02.api.letsencrypt.org/directory';
export type Fetch = (url: string, init?: {method?: string; headers?: Record<string, string>; body?: string; signal?: AbortSignal}) => Promise<Response>;
export interface AcmeDeps {
  fetch: Fetch; directory?: string; accountKey: KeyObject;
  /** Publica (valor) ou apaga (null) o TXT de `_acme-challenge.<nome>`. */
  setTxt(value: string | null): Promise<void>;
  sleep?: (ms: number) => Promise<void>;
  /** Espera depois de publicar o TXT (o DuckDNS responde na hora, mas os resolvedores da Let's Encrypt podem ter cache curto). */
  propagationMs?: number;
}
const MAX_BODY = 64 * 1024;
const b64u = (data: Buffer | string) => Buffer.from(data).toString('base64url');
export class AcmeError extends Error {}

/** JWK público (EC P-256) em ordem canônica e a impressão digital RFC 7638 usada na autorização do desafio. */
export function jwkOf(key: KeyObject): {crv: string; kty: string; x: string; y: string} {
  const j = createPublicKey(key).export({format: 'jwk'}) as {crv?: string; kty?: string; x?: string; y?: string};
  if (j.kty !== 'EC' || j.crv !== 'P-256' || !j.x || !j.y) throw new AcmeError('Chave da conta inválida');
  return {crv: j.crv, kty: j.kty, x: j.x, y: j.y};
}
export const thumbprint = (key: KeyObject) => b64u(createHash('sha256').update(JSON.stringify(jwkOf(key))).digest());
/** Valor do TXT do desafio DNS-01: base64url(SHA-256(token.impressão)). */
export const dnsValue = (token: string, key: KeyObject) => b64u(createHash('sha256').update(`${token}.${thumbprint(key)}`).digest());

async function bounded(res: Response): Promise<string> {
  const declared = Number(res.headers.get('content-length') ?? 0);
  if (declared > MAX_BODY) { await res.body?.cancel().catch(() => undefined); throw new AcmeError('Resposta grande demais'); }
  const text = await res.text();
  if (text.length > MAX_BODY) throw new AcmeError('Resposta grande demais');
  return text;
}
const obj = (text: string): Record<string, unknown> => { try { const v: unknown = JSON.parse(text); return typeof v === 'object' && v !== null && !Array.isArray(v) ? v as Record<string, unknown> : {}; } catch { return {}; } };
const str = (v: unknown) => typeof v === 'string' ? v : '';

/** Emite um certificado para `name` (ex.: meupc.duckdns.org). Devolve a cadeia PEM e a chave PEM do servidor (nova a cada emissão). */
export async function issueCertificate(deps: AcmeDeps, name: string, serverKey: KeyObject): Promise<{certPem: string}> {
  const sleep = deps.sleep ?? (ms => new Promise(r => setTimeout(r, ms)));
  const raw = deps.fetch, fetchT: Fetch = (url, init = {}) => raw(url, {...init, signal: AbortSignal.timeout(20_000)}); // conexão parada não trava a renovação para sempre
  deps = {...deps, fetch: fetchT};
  const dirUrl = deps.directory ?? LE_DIRECTORY, origin = new URL(dirUrl).origin;
  const safe = (u: unknown): string => { const s = str(u); let ok = false; try { const x = new URL(s); ok = x.protocol === 'https:' && x.origin === origin; } catch { /* inválida */ } if (!ok) throw new AcmeError('URL inesperada do ACME'); return s; };
  const dir = obj(await bounded(await deps.fetch(dirUrl, {method: 'GET'})));
  const urls = {nonce: safe(dir.newNonce), account: safe(dir.newAccount), order: safe(dir.newOrder)};
  let nonce = '', kid = '';
  const freshNonce = async () => { const r = await deps.fetch(urls.nonce, {method: 'HEAD'}); nonce = r.headers.get('replay-nonce') ?? ''; if (!nonce) throw new AcmeError('Sem nonce'); };
  /** POST assinado (payload null = POST-as-GET). Repete uma vez em `badNonce`. */
  async function post(url: string, payload: unknown, accept?: string): Promise<{res: Response; text: string}> {
    for (let attempt = 0; ; attempt++) {
      if (!nonce) await freshNonce();
      const prot = b64u(JSON.stringify({alg: 'ES256', nonce, url, ...(kid ? {kid} : {jwk: jwkOf(deps.accountKey)})}));
      const body = payload === null ? '' : b64u(JSON.stringify(payload));
      const sig = b64u(sign('sha256', Buffer.from(`${prot}.${body}`), {key: deps.accountKey, dsaEncoding: 'ieee-p1363'}));
      const res = await deps.fetch(url, {method: 'POST', headers: {'Content-Type': 'application/jose+json', ...(accept ? {Accept: accept} : {})}, body: JSON.stringify({protected: prot, payload: body, signature: sig})});
      nonce = res.headers.get('replay-nonce') ?? '';
      const text = await bounded(res);
      if (res.ok) return {res, text};
      const problem = obj(text);
      if (attempt === 0 && str(problem.type).endsWith(':badNonce')) continue;
      throw new AcmeError(str(problem.detail).slice(0, 200) || `ACME ${res.status}`);
    }
  }
  const poll = async (url: string, done: (o: Record<string, unknown>) => boolean, what: string) => {
    for (let i = 0; i < 40; i++) {
      const o = obj((await post(url, null)).text);
      if (o.status === 'invalid') { const ch = Array.isArray(o.challenges) ? o.challenges.map(c => obj(JSON.stringify(c))) : []; const err = ch.map(c => obj(JSON.stringify(c.error ?? {}))).find(e => e.detail); throw new AcmeError(str(err?.detail).slice(0, 200) || `${what} recusado`); }
      if (done(o)) return o;
      await sleep(3000);
    }
    throw new AcmeError(`${what}: tempo esgotado`);
  };

  const acct = await post(urls.account, {termsOfServiceAgreed: true});
  kid = safe(acct.res.headers.get('location'));
  const ord = await post(urls.order, {identifiers: [{type: 'dns', value: name}]});
  const orderUrl = safe(ord.res.headers.get('location')), order = obj(ord.text);
  const authzUrls = Array.isArray(order.authorizations) ? order.authorizations.map(safe) : [];
  if (authzUrls.length !== 1) throw new AcmeError('Pedido ACME inesperado');
  const authz = obj((await post(authzUrls[0]!, null)).text);
  if (authz.status !== 'valid') {
    const challenge = (Array.isArray(authz.challenges) ? authz.challenges : []).map(c => obj(JSON.stringify(c))).find(c => c.type === 'dns-01');
    const token = str(challenge?.token);
    if (!challenge || !/^[A-Za-z0-9_-]{16,128}$/.test(token)) throw new AcmeError('Sem desafio DNS-01');
    await deps.setTxt(dnsValue(token, deps.accountKey));
    try {
      await sleep(deps.propagationMs ?? 20_000);
      await post(safe(challenge.url), {});
      await poll(authzUrls[0]!, o => o.status === 'valid', 'Validação do domínio');
    } finally { await deps.setTxt(null).catch(() => undefined); }
  }
  await post(safe(order.finalize), {csr: b64u(buildCsr(serverKey, name))});
  const done = await poll(orderUrl, o => o.status === 'valid' && typeof o.certificate === 'string', 'Emissão');
  const cert = await post(safe(done.certificate), null, 'application/pem-certificate-chain');
  if (!cert.text.startsWith('-----BEGIN CERTIFICATE-----')) throw new AcmeError('Certificado inválido');
  return {certPem: cert.text};
}
