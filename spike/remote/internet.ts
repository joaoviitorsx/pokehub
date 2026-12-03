// Acesso pela internet (porta aberta no roteador): mantém o DuckDNS em dia e o certificado da Let's Encrypt emitido/renovado.
// Não abre porta nem escuta nada: quem escuta é o servidor (server.ts → listenInternet), com o certificado que este módulo entrega.
import { X509Certificate, createPrivateKey, type KeyObject } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { issueCertificate, LE_DIRECTORY, type Fetch } from './acme';
import { duckHost, duckNameOk, duckTokenOk, duckUpdate } from './duckdns';
import { newEcKey, openKey, sealKey, type SecretBox } from './certs';

export const DDNS_EVERY_MS = 5 * 60_000, CERT_CHECK_MS = 12 * 3_600_000, RETRY_MS = [15 * 60_000, 3_600_000, 6 * 3_600_000, 24 * 3_600_000] as const;
export interface InternetConfig { enabled: boolean; name: string | null; port: number }
export type InternetPhase = 'desligado' | 'falta-config' | 'emitindo' | 'pronto' | 'erro';
export interface InternetStatus { enabled: boolean; name: string | null; host: string | null; port: number; tokenSet: boolean; ip: string | null; ipAt: number | null; certUntil: number | null; phase: InternetPhase; error: string | null; nextRetryAt: number | null }
export interface InternetCert { cert: string; key: string; host: string; until: number }
export interface InternetDeps {
  dir: string; box?: SecretBox; fetch: Fetch; config(): InternetConfig;
  /** Certificado pronto (ou null: sem certificado utilizável). O hub abre/atualiza/fecha o listener da internet com isto. */
  onCert(cert: InternetCert | null): void;
  onChanged?(): void; now?: () => number; directory?: string; propagationMs?: number; sleep?: (ms: number) => Promise<void>;
}
const KEY_MODE = {mode: 0o600};

/** Certificado vale para o host, já começou e ainda tem mais de 1/3 da validade (a Let's Encrypt recomenda renovar nesse ponto)? */
export function certFresh(pem: string, host: string, now: number): {ok: boolean; until: number} {
  try {
    const x = new X509Certificate(pem), from = Date.parse(x.validFrom), until = Date.parse(x.validTo);
    return {ok: x.checkHost(host) !== undefined && from <= now && until - now > (until - from) / 3, until};
  } catch { return {ok: false, until: 0}; }
}

export function createInternet(deps: InternetDeps) {
  const now = deps.now ?? Date.now, file = (n: string) => join(deps.dir, n);
  let ip: string | null = null, ipAt: number | null = null, error: string | null = null, issuing = false, fails = 0, nextRetryAt: number | null = null;
  let current: InternetCert | null = null, ddnsTimer: ReturnType<typeof setInterval> | undefined, certTimer: ReturnType<typeof setInterval> | undefined, running = false;
  const changed = () => { try { deps.onChanged?.(); } catch { /* ouvinte */ } };
  const write = (name: string, data: string | Buffer, mode?: {mode: number}) => { mkdirSync(deps.dir, {recursive: true, mode: 0o700}); writeFileSync(file(`${name}.tmp`), data, mode); renameSync(file(`${name}.tmp`), file(name)); };

  const token = (): string | null => { const t = /^-----BEGIN TOKEN-----\n(\S+)/.exec(openKey(file('duckdns.token'), deps.box)?.pem ?? '')?.[1] ?? null; return duckTokenOk(t) ? t : null; }; // gravado como pseudo-PEM: openKey só lê texto que começa com -----BEGIN
  function setToken(value: unknown): void {
    if (value === null) { if (existsSync(file('duckdns.token'))) write('duckdns.token', '', KEY_MODE); return; }
    if (!duckTokenOk(value)) throw new Error('Token inválido');
    write('duckdns.token', sealKey(`-----BEGIN TOKEN-----\n${value.toLowerCase()}\n`, deps.box), KEY_MODE);
  }
  const ready = () => { const c = deps.config(); return c.enabled && duckNameOk(c.name) && token() !== null ? {...c, name: c.name, token: token()!} : null; };
  /** Chave privada guardada (cifrada); cria e grava se não houver. */
  function key(name: string): KeyObject {
    const pem = openKey(file(name), deps.box)?.pem;
    if (pem) { try { return createPrivateKey(pem); } catch { /* ilegível: refaz */ } }
    const k = newEcKey(); write(name, sealKey(k.export({type: 'pkcs8', format: 'pem'}) as string, deps.box), KEY_MODE); return k;
  }
  function loadCert(host: string): InternetCert | null {
    try {
      if (!existsSync(file('le.crt.pem'))) return null;
      const cert = readFileSync(file('le.crt.pem'), 'utf8'), k = openKey(file('le.key.pem'), deps.box)?.pem;
      const fresh = certFresh(cert, host, now());
      if (new X509Certificate(cert).checkHost(host) === undefined) return null; // nome trocado: não serve o certificado do nome antigo
      return k && fresh.until > now() ? {cert, key: k, host, until: fresh.until} : null;
    } catch { return null; }
  }
  async function ddns(): Promise<void> {
    const c = ready(); if (!c) return;
    try { ip = await duckUpdate(deps.fetch, c.name, c.token); ipAt = now(); if (error?.startsWith('DuckDNS')) error = null; } catch (e) { error = (e as Error).message.startsWith('DuckDNS') ? (e as Error).message : 'DuckDNS fora do ar ou sem internet.'; }
    changed();
  }
  async function ensureCert(force = false): Promise<void> {
    const c = ready(); if (!c || issuing) return;
    const host = duckHost(c.name), have = loadCert(host);
    if (have && (current?.cert !== have.cert)) { current = have; deps.onCert(have); }
    if (have && !force && certFresh(have.cert, host, now()).ok) return;
    if (!force && nextRetryAt && now() < nextRetryAt) return; // a Let's Encrypt limita falhas por hora: espera crescente
    issuing = true; error = null; changed();
    try {
      const serverKey = newEcKey();
      const {certPem} = await issueCertificate({fetch: deps.fetch, directory: deps.directory ?? LE_DIRECTORY, accountKey: key('le.account.key.pem'), setTxt: v => duckUpdate(deps.fetch, c.name, c.token, v).then(() => undefined), sleep: deps.sleep, propagationMs: deps.propagationMs}, host, serverKey);
      const keyPem = serverKey.export({type: 'pkcs8', format: 'pem'}) as string;
      if (!certFresh(certPem, host, now()).ok) throw new Error('Certificado recebido não serve para este nome');
      write('le.key.pem', sealKey(keyPem, deps.box), KEY_MODE); write('le.crt.pem', certPem);
      current = {cert: certPem, key: keyPem, host, until: certFresh(certPem, host, now()).until}; fails = 0; nextRetryAt = null;
      if (running && ready()) deps.onCert(current);
    } catch (e) {
      error = `Certificado: ${(e as Error).message}`.slice(0, 240);
      nextRetryAt = now() + RETRY_MS[Math.min(fails, RETRY_MS.length - 1)]!; fails++;
    } finally { issuing = false; changed(); }
  }
  return {
    start(): void {
      this.stop();
      if (!ready()) { changed(); return; }
      running = true;
      const host = duckHost(ready()!.name), have = loadCert(host);
      current = have; deps.onCert(have);
      void ddns().then(() => ensureCert());
      ddnsTimer = setInterval(() => void ddns(), DDNS_EVERY_MS); ddnsTimer.unref?.();
      certTimer = setInterval(() => void ensureCert(), CERT_CHECK_MS); certTimer.unref?.();
    },
    stop(): void { running = false; clearInterval(ddnsTimer); clearInterval(certTimer); ddnsTimer = certTimer = undefined; if (current) { current = null; deps.onCert(null); } },
    /** Emitir de novo agora (botão no PC), ignorando a espera. */
    retry: () => { nextRetryAt = null; return ensureCert(true); },
    setToken, tokenSet: () => token() !== null,
    status(): InternetStatus {
      const c = deps.config(), host = duckNameOk(c.name) ? duckHost(c.name) : null;
      const phase: InternetPhase = !c.enabled ? 'desligado' : !host || !token() ? 'falta-config' : issuing ? 'emitindo' : current ? 'pronto' : 'erro';
      return {enabled: c.enabled, name: c.name, host, port: c.port, tokenSet: token() !== null, ip, ipAt, certUntil: current?.until ?? null, phase, error, nextRetryAt};
    },
    cert: () => current,
  };
}
export type Internet = ReturnType<typeof createInternet>;
