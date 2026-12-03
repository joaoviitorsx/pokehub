import { describe, expect, it } from 'vitest';
import { cortes, EMPATE, fichaMeta, ivPvp, nivelEfetivo, planoPr, rankMeta, sanitizeLadder, sanitizeMensal, sanitizeMeta, sugerirEquipe, tiposDoMeta, wilson, type MeuPokemon } from '../domain/pvp';
import { createPvp, sanitizeColecao, COLECAO_SCRIPT, PVP_TTL_MS } from '../electron/pvp';
import { nomeChave } from '../domain/ficha-review';

// formato real de https://pokeidle.io/tracker/api/meta (2026-12-03), resumido
const linha = (id: number, nome: string, tipos: string[], partidas: number, winrate: number) => ({id, nome, looktype: 60000 + id, tipos, partidas, vitorias: Math.round(partidas * winrate), winrate, entradas: partidas, dano: 1, recebido: 1, abates: 1, mortes: 1, danoPorEntrada: 14783, recebidoPorEntrada: 9627, abatesPorEntrada: 1.55, sobrevivencia: 0.46});
const RAW_META = {temporada: '2026-11-29', faixa: 'todas', ordem: 'uso', pagina: 0, porPagina: 40, total: 944, amostra: 166293821, minimo: 1, linhas: [
  linha(6, 'Charizard', ['FIRE', 'FLYING'], 20322551, 0.5017), linha(9, 'Blastoise', ['WATER'], 13822603, 0.4979), linha(248, 'Tyranitar', ['ROCK', 'DARK'], 8992395, 0.517),
  linha(999, 'Sewaddle', ['BUG', 'GRASS'], 10, 1), linha(310, 'Mega Manectric', ['ELECTRIC'], 40108, 0.563), {id: 'x', nome: 'lixo'},
]};
const meta = sanitizeMeta(RAW_META, 'todas')!;
const pk = (nome: string, nivel: number, tipos: string[], iv = 20, equipe = true): MeuPokemon => ({chave: nome + nivel, nome, nivel, tipos, potencia: 1, equipe, ivs: {hp: iv, atk: iv, def: iv, spAtk: iv, spDef: iv, spd: iv}});

describe('tracker: sanitização', () => {
  it('meta: descarta linha inválida e tipos fora do padrão', () => {
    expect(meta.linhas).toHaveLength(5);
    expect(sanitizeMeta({linhas: [{...linha(1, 'X', ['fire', 'WATER'], 10, 2)}]}, 'ouro')!.linhas).toHaveLength(0); // winrate > 1
    expect(sanitizeMeta({linhas: [linha(1, 'X\u0000Y', ['fire', 'WATER'], 10, 0.5)]}, 'ouro')!.linhas[0]).toMatchObject({nome: 'XY', tipos: ['WATER']});
    expect(sanitizeMeta(null, 'todas')).toBeNull();
  });
  it('mensal e ladder (formato real)', () => {
    const m = sanitizeMensal({usdtPorGema: 0.009, mes: '2026-11', situacao: 'pago', premiados: 2000, gemas: 5913200, faixas: [{de: 1, ate: 100, gemas: 29573, vagas: 100}, {de: 101, ate: 500, gemas: 3696, vagas: 400}, {de: 3, ate: 1, gemas: 1}], linhas: [{posicao: 100, nick: 'A', pontos: 31672, gemas: 29573}, {posicao: 500, nick: 'B', pontos: 26129, gemas: 3696}, {posicao: 'x'}]})!;
    expect(m.faixas).toHaveLength(2);
    expect(cortes(m.linhas, [100, 500, 2000], m.faixas)).toEqual([{alvo: 100, pontos: 31672, gemas: 29573}, {alvo: 500, pontos: 26129, gemas: 3696}, {alvo: 2000, pontos: null, gemas: null}]);
    const l = sanitizeLadder({temporada: '2026-11-29', total: 19716, linhas: [{posicao: 1, nick: 'SrErva', nivel: 9066, pontos: 6850, winrate: 0.668, partidas: 1835, rotulo: 'challenger'}]})!;
    expect(l.linhas[0]).toMatchObject({posicao: 1, pontos: 6850, rotulo: 'challenger'});
  });
  it('corte com empate na posição usa o último colocado até ela; sem dados perto, null', () => {
    expect(cortes([{posicao: 98, pontos: 50}, {posicao: 98, pontos: 50}, {posicao: 101, pontos: 40}], [100])[0]!.pontos).toBe(50);
    expect(cortes([{posicao: 1, pontos: 9}], [500])[0]!.pontos).toBeNull();
  });
  it('fichaMeta não herda do protótipo ("__proto__", "constructor")', () => {
    const m = fichaMeta(sanitizeMeta({linhas: [linha(1, '__proto__', [], 10, 0.5), linha(2, 'constructor', [], 10, 0.5)]}, 'todas')!);
    expect(Object.keys(m.especies).sort()).toEqual(['constructor', 'proto']);
    expect(Object.hasOwn(m.especies, 'toString')).toBe(false);
  });
});

describe('meta: força pela taxa de vitória com amostra', () => {
  it('Wilson: amostra pequena é penalizada', () => {
    expect(wilson(1, 10)).toBeLessThan(wilson(1, 1000)); expect(wilson(0.563, 40108)).toBeCloseTo(0.558, 2);
    expect(wilson(0.5, 0)).toBe(0);
  });
  it('rankMeta corta amostra pequena e ordena pela força', () => {
    const r = rankMeta(meta, 1000);
    expect(r.map(x => x.nome)).toEqual(['Mega Manectric', 'Tyranitar', 'Charizard', 'Blastoise']);
    expect(r[0]!.usoPos).toBe(5);
  });
  it('tipos do meta somam 1 e o cartão da ficha usa nome normalizado', () => {
    const t = tiposDoMeta(meta);
    expect(t.reduce((s, x) => s + x.parte, 0)).toBeCloseTo(1);
    expect(fichaMeta(meta).especies[nomeChave('Mega Manectric')]).toEqual([5, 0.563, 40108]);
  });
});

describe('plano de PR', () => {
  it('derrota cobra 70%: empate em ~41,2%', () => {
    expect(EMPATE).toBeCloseTo(0.4118, 3);
    expect(planoPr(100, 20, 0.4).partidas).toBeNull();
    expect(planoPr(-5, 20, 0.5).partidas).toBe(0);
  });
  it('50% com 20 PR por vitória: +3 PR por partida', () => {
    const p = planoPr(300, 20, 0.5);
    expect(p.porPartida).toBeCloseTo(3);
    expect(p.partidas).toBe(100);
    expect(p.vitorias).toBe(50);
  });
});

describe('sugestão de equipe', () => {
  const ranking = rankMeta(meta, 1000);
  it('nível acima de 150 é comprimido (300 → 205)', () => {
    expect(nivelEfetivo(300)).toBeCloseTo(205);
    expect(nivelEfetivo(100)).toBe(100);
  });
  it('IVs para PvP valorizam HP', () => {
    const tanque = {...pk('A', 100, []), ivs: {hp: 32, atk: 16, def: 16, spAtk: 16, spDef: 16, spd: 16}};
    const veloz = {...pk('A', 100, []), ivs: {hp: 16, atk: 16, def: 16, spAtk: 16, spDef: 16, spd: 32}};
    expect(ivPvp(tanque)).toBeGreaterThan(ivPvp(veloz));
  });
  it('monta 5, prefere tipos variados, lista quem upar e o que conseguir', () => {
    const colecao = [pk('Charizard', 200, ['FIRE', 'FLYING'], 28), pk('Charizard', 190, ['FIRE', 'FLYING'], 27), pk('Blastoise', 160, ['WATER']), pk('Pidgey', 30, ['NORMAL', 'FLYING'], 10, false), pk('Bulbasaur', 40, ['GRASS', 'POISON']), pk('Rattata', 10, ['NORMAL'], 5), pk('Tyranitar', 90, ['ROCK', 'DARK'], 25)];
    const s = sugerirEquipe(colecao, ranking);
    expect(s.equipe).toHaveLength(5);
    expect(new Set(s.equipe.map(e => e.pokemon.chave)).size).toBe(5);
    expect(s.equipe[0]!.pokemon.nome).toBe('Charizard');
    expect(s.upar.every(e => e.pokemon.nivel < 150)).toBe(true);
    expect(s.upar.map(e => e.pokemon.nome)).toContain('Tyranitar');
    expect(s.conseguir.map(r => r.nome)).toEqual(['Mega Manectric']);
  });
  it('coleção vazia não quebra', () => {
    expect(sugerirEquipe([], ranking)).toMatchObject({equipe: [], upar: []});
  });
});

describe('serviço do tracker', () => {
  const fake = () => {
    const calls: string[] = [];
    let t = 0;
    const svc = createPvp(async path => {
      calls.push(path);
      if (path.startsWith('meta')) return {...RAW_META, linhas: path.endsWith('pagina=0') ? RAW_META.linhas : []};
      if (path === 'mensal') return {mes: '2026-11', situacao: 'pago', premiados: 2, gemas: 10, usdtPorGema: 0.009, faixas: [{de: 1, ate: 1, gemas: 5, vagas: 1}], linhas: [{posicao: 1, nick: 'Fulano', pontos: 100, gemas: 5}]};
      if (path.startsWith('ladder')) return {temporada: 's', total: 3, linhas: [{posicao: 1, nick: 'a', pontos: 10}]};
      throw new Error('404');
    }, () => t);
    return {svc, calls, tick: (ms: number) => { t += ms; }};
  };
  it('só faixas conhecidas; cache de 15 min; uma página a menos quando a lista acaba', async () => {
    const {svc, calls, tick} = fake();
    expect(await svc.meta('../x')).toEqual({ok: false, error: 'Faixa inválida.'});
    expect((await svc.meta('ouro')).ok).toBe(true);
    expect(calls).toEqual(['meta?faixa=ouro&pagina=0']); // 5 linhas < 40: não pede a próxima
    await svc.meta('ouro');
    expect(calls).toHaveLength(1);
    tick(PVP_TTL_MS + 1);
    await svc.meta('ouro');
    expect(calls).toHaveLength(2);
  });
  it('ranking acha o nick sem diferenciar maiúsculas; ficha recebe o meta em segundo plano', async () => {
    const {svc} = fake();
    const r = await svc.ranking('fulano');
    expect(r.ok && r.data.eu).toMatchObject({posicao: 1, pontos: 100});
    expect(svc.fichaMeta()).toBeNull();
    await new Promise(ok => setTimeout(ok, 0));
    expect(svc.fichaMeta()?.total).toBe(944);
  });
  it('meta sem espécie repetida entre páginas; ladder segue sem a página que falha', async () => {
    const svc = createPvp(async path => {
      if (path.startsWith('meta')) { const p = Number(path.split('=').pop()); return p > 1 ? {linhas: []} : {linhas: Array.from({length: 40}, (_, i) => linha(p === 0 ? i + 1 : i + 40, `E${p === 0 ? i + 1 : i + 40}`, [], 5000, 0.5))}; }
      if (path === 'ladder?pagina=0') return {linhas: Array.from({length: 50}, (_, i) => ({posicao: i + 1, nick: 'x', pontos: 1000 - i}))};
      if (path === 'ladder?pagina=1') return {linhas: Array.from({length: 50}, (_, i) => ({posicao: i + 51, nick: 'y', pontos: 900 - i}))};
      throw new Error('404');
    });
    const m = await svc.meta('todas');
    expect(m.ok && m.data.linhas.length).toBe(79); // E40 veio nas duas páginas
    const r = await svc.ranking('');
    expect(r.ok && r.data.ladder!.cortes.map(c => c.pontos)).toEqual([1000, 851, null, null]);
  });
  it('erro do servidor vira mensagem, sem lançar', async () => {
    const svc = createPvp(async () => { throw new Error('rede'); });
    expect((await svc.meta('todas')).ok).toBe(false);
    expect((await svc.ranking('')).ok).toBe(false);
  });
});

describe('coleção pela /hunt', () => {
  it('script válido e só leitura', () => {
    expect(() => new Function(`return ${COLECAO_SCRIPT}`)).not.toThrow();
    for (const banned of ['.click(', 'fetch(', 'carregarJogo', 'analisar']) expect(COLECAO_SCRIPT).not.toContain(banned);
  });
  it('valida IVs (1–32), tipos e duplicados', () => {
    const c = sanitizeColecao({estado: 'ok', pokemons: [{chave: '1', nome: 'A', nivel: 10, tipos: ['FIRE', 'x'], potencia: 9, equipe: true, ivs: {hp: 40, atk: 5, def: null, spAtk: 1.5, spDef: 32, spd: 1}}, {chave: '1', nome: 'B', nivel: 1}, {chave: '2', nivel: 0}]});
    expect(c).toEqual({estado: 'ok', pokemons: [{chave: '1', nome: 'A', nivel: 10, tipos: ['FIRE'], potencia: null, equipe: true, ivs: {hp: null, atk: 5, def: null, spAtk: null, spDef: 32, spd: 1}}]});
    expect(sanitizeColecao({estado: 'sem-extensao'})).toEqual({estado: 'sem-extensao'});
  });
});
