import { describe, expect, it } from 'vitest';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import FIX from '../dev/tracker-fixture.json';
import { avisosDevidos, avisoEm, proximoReset, proximosEventos, quando } from '../domain/agenda';
import { efetividade, melhorContra } from '../domain/tipos';
import { avisosRank, cobertura, minhaGuild, nickOk, quemResponde, resumoPartidas, sanitizeGolpes, sanitizeGuerra, sanitizeGuilds, sanitizeJogador, sanitizePokemon, tierNome, type Jogador } from '../domain/pvp-tracker';
import { penalidade, prontidao } from '../domain/boss';
import { comissao } from '../domain/market';
import { createPriceHistory, histKey, sanitizeAmostras, HIST_TTL_MS } from '../domain/market-history';
import { matches, sanitizeAlert, alertLabel } from '../domain/market-alerts';
import { createPvp } from '../electron/pvp';
import { createAgenda } from '../electron/agenda';
import { createPriceStore } from '../electron/price-history';
import type { MarketListing } from '../domain/market';
import type { MeuPokemon } from '../domain/pvp';

const BRT = (iso: string) => Date.parse(`${iso}-03:00`);
const pk = (nome: string, tipos: string[], nivel = 100): MeuPokemon => ({chave: nome, nome, nivel, tipos, potencia: 1, equipe: true, ivs: {hp: 20, atk: 20, def: 20, spAtk: 20, spDef: 20, spd: 20}});
const listing = (price: number, over: Partial<MarketListing> = {}): MarketListing => ({id: `L${price}`, name: 'Scyther', level: 60, potencia: 2, nota: 5, shiny: false, price, currency: 'orb', smart: null, ...over});

describe('agenda do jogo (horário de Brasília)', () => {
  const quarta10h = BRT('2026-12-02T10:00:00');
  it('próxima ocorrência de cada evento', () => {
    const e = Object.fromEntries(proximosEventos(quarta10h).map(x => [x.tipo, x]));
    expect(e.guerra!.em).toBe(BRT('2026-12-02T19:00:00'));
    expect(e.showdown!.em).toBe(BRT('2026-12-02T21:00:00'));
    expect(e.ladder!.em).toBe(BRT('2026-12-05T23:59:00'));
    expect(e.raid!.em).toBe(BRT('2026-12-07T20:00:00'));
    expect(e.amador!.em).toBe(BRT('2026-12-15T00:00:00'));
    expect(e.mundial!.em).toBe(BRT('2026-12-31T00:00:00'));
    expect(proximosEventos(quarta10h).map(x => x.em)).toEqual([...proximosEventos(quarta10h).map(x => x.em)].sort((a, b) => a - b));
  });
  it('depois do horário vai para o próximo dia/semana; o dia inteiro vale até acabar', () => {
    expect(proximosEventos(BRT('2026-12-02T19:30:00')).find(x => x.tipo === 'guerra')!.em).toBe(BRT('2026-12-03T19:00:00'));
    expect(proximoReset(BRT('2026-12-06T00:10:00'))).toBe(BRT('2026-12-12T23:59:00'));
    expect(proximosEventos(BRT('2026-12-15T22:00:00')).find(x => x.tipo === 'amador')!.em).toBe(BRT('2026-12-15T00:00:00'));
    expect(proximosEventos(BRT('2027-02-10T12:00:00')).find(x => x.tipo === 'mundial')!.em).toBe(BRT('2027-02-28T00:00:00'));
  });
  it('avisa 1 h antes, uma vez, só os ligados', () => {
    const t = BRT('2026-12-02T20:10:00');
    const d = avisosDevidos(t, new Set(['showdown', 'guerra']), new Set());
    expect(d.map(x => x.e.tipo)).toEqual(['showdown']);
    expect(avisosDevidos(t, new Set(['showdown']), new Set([d[0]!.key]))).toEqual([]);
    const amador = proximosEventos(BRT('2026-12-15T11:00:00')).find(x => x.tipo === 'amador')!;
    expect(avisoEm(amador)).toBe(BRT('2026-12-15T10:00:00'));
    expect(quando(proximosEventos(t).find(x => x.tipo === 'showdown')!, t)).toBe('hoje 21:00');
  });
  it('serviço: guarda escolhas e não repete aviso após reiniciar', () => {
    const dir = mkdtempSync(join(tmpdir(), 'ag-')), file = join(dir, 'agenda.json'), sent: string[] = [];
    let t = BRT('2026-12-02T20:10:00');
    const a = createAgenda({file, notify: title => sent.push(title), now: () => t});
    expect(() => a.set(['x'])).toThrow();
    a.set(['showdown']);
    a.tick(); a.tick();
    expect(sent).toEqual(['Showdown · hoje 21:00']);
    const b = createAgenda({file, notify: title => sent.push(title), now: () => t});
    b.tick();
    expect(sent).toHaveLength(1);
    expect(b.get()).toEqual(['showdown']);
    t += 7 * 86_400_000; b.tick();
    expect(sent).toHaveLength(2);
  });
});

describe('tabela de tipos', () => {
  it('direção e dupla tipagem', () => {
    expect(efetividade('WATER', ['FIRE', 'ROCK'])).toBe(4);
    expect(efetividade('ELECTRIC', ['GROUND'])).toBe(0);
    expect(efetividade('FIRE', ['WATER'])).toBe(0.5);
    expect(melhorContra(['FIRE', 'FLYING'], ['GRASS', 'DRAGON'])).toBe(2);
    expect(melhorContra([], ['GRASS'])).toBe(1);
  });
});

describe('tracker por jogador (formato real, anonimizado)', () => {
  const j = sanitizeJogador(FIX.jogador)!;
  it('sanitiza jogador, partidas e temporadas', () => {
    expect(j.nick).toBe('MeuNick');
    expect(j.guild).toBe('Minha Guild');
    expect(j.rank).toMatchObject({tierId: 'challenger', posicao: 2});
    expect(j.partidas.length).toBe(14);
    expect(j.partidas[0]!.eu.pks.length).toBeGreaterThan(0);
    expect(j.counters.length).toBeGreaterThan(0);
    expect(sanitizeJogador({jogador: {nick: ''}})).toBeNull();
    expect(sanitizeJogador({jogador: {nick: 'A'}, partidas: [{em: 'x', venci: true}, {em: '2026-12-01T00:00:00Z', venci: 'sim'}]})!.partidas).toEqual([]);
  });
  it('nick para a URL', () => {
    expect(nickOk('Ash Ketchum')).toBe(true);
    expect(nickOk('a')).toBe(false);
    expect(nickOk('x/../y')).toBe(false);
    expect(nickOk('<script>')).toBe(false);
  });
  it('avisos: queda de tier sem jogar e prêmio da semana', () => {
    const ultima = Math.max(...j.partidas.map(p => p.em));
    expect(avisosRank(j, ultima + 3_600_000)[0]!.texto).toMatch(/cai para Diamante em 23 h/);
    expect(avisosRank(j, ultima + 25 * 3_600_000)[0]!.tom).toBe('ruim');
    const sabado = BRT('2026-12-05T12:00:00');
    const jogou: Jogador = {...j, partidas: [{...j.partidas[0]!, em: sabado - 3_600_000}]};
    expect(avisosRank(jogou, sabado).some(a => a.tom === 'bom' && /prêmio da semana vale/.test(a.texto))).toBe(true);
    const naoJogou: Jogador = {...j, partidas: [{...j.partidas[0]!, em: BRT('2026-12-03T12:00:00')}]};
    expect(avisosRank(naoJogou, sabado).some(a => /Jogue pelo menos uma partida/.test(a.texto))).toBe(true);
    expect(avisosRank({...j, rank: null}, sabado)[0]!.tom).toBe('neutro');
    expect(tierNome('diamante', 'diamante III')).toBe('Diamante III');
  });
  it('resumo das partidas', () => {
    const r = resumoPartidas(j.partidas);
    expect(r.jogadas).toBe(14);
    expect(r.vitorias + (r.jogadas - r.vitorias)).toBe(14);
    expect(r.viloes.every(v => v.derrotas >= 2)).toBe(true);
    expect(r.saldo).toBe(j.partidas.reduce((s, p) => s + p.delta, 0));
  });
  it('quem responde: counters do tracker primeiro, depois vantagem de tipo', () => {
    const det = sanitizePokemon(FIX.pokemon)!;
    const ameaca = {nome: det.especie.nome, tipos: det.especie.tipos};
    const c = {...det.counters[0]!, nome: 'Blastoise', partidas: 500, winrate: 0.3};
    const r = quemResponde(ameaca, [c], [pk('Blastoise', ['WATER'], 50), pk('Geodude', ['ROCK', 'GROUND'], 300), pk('Bulbasaur', ['GRASS', 'POISON'], 400)]);
    expect(r[0]).toMatchObject({forte: true, pokemon: {nome: 'Blastoise'}});
    expect(r.map(x => x.pokemon.nome)).toContain('Geodude');
    expect(r.map(x => x.pokemon.nome)).not.toContain('Bulbasaur');
  });
  it('golpes, guilds e guerra', () => {
    const g = sanitizeGolpes(FIX.golpes)!;
    expect(g.length).toBe(12);
    const gs = sanitizeGuilds(FIX.guilds)!;
    expect(minhaGuild(gs.ranking, 'minha guild')?.posicao).toBe(3);
    const w = sanitizeGuerra(FIX.guerra)!;
    expect(minhaGuild(w.guilds, 'Minha Guild')?.pos).toBe(3);
    expect(sanitizeGuerra({...FIX.guerra, dia: '../x'})).toBeNull();
  });
  it('cobertura: buraco quando 2+ são fracos e ninguém resiste', () => {
    const golpes = [{nome: 'Rock Slide', tipo: 'ROCK', usos: 100, dano: 1}, {nome: 'Surf', tipo: 'WATER', usos: 50, dano: 1}];
    const c = cobertura([{nome: 'Charizard', tipos: ['FIRE', 'FLYING']}, {nome: 'Gyarados', tipos: ['WATER', 'FLYING']}, {nome: 'Pikachu', tipos: ['ELECTRIC']}], golpes, []);
    expect(c.tipos[0]).toMatchObject({tipo: 'ROCK', buraco: true, fracos: ['Charizard', 'Gyarados']});
    expect(c.tipos[1]!.buraco).toBe(false);
  });
});

describe('serviço do tracker: jogador', () => {
  it('404 vira "sem partidas" (null); nick inválido nem sai; cache curto', async () => {
    const calls: string[] = [];
    let t = 0;
    const svc = createPvp(async path => { calls.push(path); if (path.includes('Ninguem')) throw new Error('404'); if (path.startsWith('jogador')) return FIX.jogador; throw new Error('500'); }, () => t);
    expect(await svc.jogador('../etc')).toEqual({ok: false, error: 'Nick inválido.'});
    expect(await svc.jogador('Ninguem')).toEqual({ok: true, data: null});
    const r = await svc.jogador('Meu Nick');
    expect(r.ok && r.data?.nick).toBe('MeuNick');
    expect(calls).toContain('jogador?nick=Meu%20Nick');
    await svc.jogador('meu nick');
    expect(calls.filter(c => c.startsWith('jogador?nick=Meu')).length).toBe(1);
    t += 3 * 60_000;
    await svc.jogador('Meu Nick');
    expect(calls.filter(c => c.startsWith('jogador?nick=Meu')).length).toBe(2);
    expect((await svc.pokemon(1.5)).ok).toBe(false);
    expect((await svc.golpes('../x')).ok).toBe(false);
    expect((await svc.guild()).ok).toBe(false);
  });
});

describe('boss', () => {
  it('penalidade por quantos estão no nível', () => {
    expect([5, 4, 3, 2, 1, 0, 6].map(n => penalidade(n).mult)).toEqual([1, 3, 9, 27, 81, 243, 1]);
    expect(penalidade(2).estimada).toBe(true);
    const p = prontidao([{nome: 'A', nivel: 700}, {nome: 'B', nivel: 650}, {nome: 'C', nivel: 400}, {nome: 'D', nivel: 300}, {nome: 'E', nivel: 299}]);
    expect(p[0]).toMatchObject({regiao: 'Kanto', noNivel: 4, mult: 3, faltam: [{nome: 'E', nivel: 299}]});
    expect(p[1]).toMatchObject({regiao: 'Johto', noNivel: 2, mult: 27});
  });
});

describe('revenda e histórico de preços', () => {
  it('comissão por faixa (Gemas) e 15% (Coins)', () => {
    expect(comissao(10_000, 'orb')).toBeCloseTo(890); // guia: recebe 9.110
    expect(comissao(400, 'orb')).toBeCloseTo(52);
    expect(comissao(1000, 'gold')).toBe(150);
    expect(comissao(100, null)).toBeNull();
  });
  it('mediana só com 3+ anúncios; o mesmo anúncio conta uma vez por preço', () => {
    const h = createPriceHistory();
    expect(h.add([listing(100), listing(100), listing(200)], 0)).toBe(true);
    expect(h.add([listing(100)], 1)).toBe(false);
    expect(h.mediana(histKey(listing(1)))).toBeNull();
    h.add([listing(300), {...listing(100), id: 'L100', price: 150}], 2);
    expect(h.mediana(histKey(listing(1)))).toEqual({mediana: 175, n: 4});
    expect(h.enrich([listing(500)])[0]!.hist).toEqual({mediana: 175, n: 4});
    expect(h.enrich([listing(500, {shiny: true})])[0]!.hist).toBeUndefined();
    h.add([], HIST_TTL_MS + 10);
    expect(h.size).toBe(0);
  });
  it('arquivo validado e gravado (atômico) só quando muda', () => {
    expect(sanitizeAmostras([{k: 'x', a: 'a', p: 1, t: 1}, {k: 'scyther|2|0|orb', a: 'id:1', p: 5, t: 10}, {k: 'scyther|2|0|orb', a: 'id:2', p: -1, t: 10}], 100)).toHaveLength(1);
    const dir = mkdtempSync(join(tmpdir(), 'pr-')), file = join(dir, 'precos.json');
    writeFileSync(file, '{lixo');
    const s = createPriceStore(file, () => 1000);
    s.add([listing(100), listing(200), listing(300)]);
    s.save();
    expect(JSON.parse(readFileSync(file, 'utf8'))).toHaveLength(3);
    expect(createPriceStore(file, () => 2000).medianas(['scyther|2|0|orb', '../x', 7])).toEqual({'scyther|2|0|orb': {mediana: 200, n: 3}});
  });
  it('alerta "X% abaixo da mediana" exige o histórico', () => {
    const a = sanitizeAlert({nome: '', abaixoMediana: 20}, 'a1');
    expect(alertLabel(a)).toContain('20% abaixo da mediana');
    expect(matches(a, listing(70, {hist: {mediana: 100, n: 5}}))).toBe(true);
    expect(matches(a, listing(90, {hist: {mediana: 100, n: 5}}))).toBe(false);
    expect(matches(a, listing(10))).toBe(false);
    expect(() => sanitizeAlert({abaixoMediana: 95}, 'a2')).toThrow();
  });
});
