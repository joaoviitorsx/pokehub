import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { avaliarFicha, FICHA_DRAIN, FICHA_PROBE, fichaProbe, fichaScript, metaSig, nomeChave, type FichaDados, type Stats } from '../domain/ficha-review';
import { PreferencesStore } from '../electron/preferences-store';

const todos = (v: number | null): Stats => ({hp:v, atk:v, def:v, spAtk:v, spDef:v, spd:v});
const BLASTOISE: Stats = {hp:79, atk:83, def:100, spAtk:85, spDef:105, spd:78}; // valores reais da ficha (2026-11-24)
const ESPECIAL: Stats = {hp:60, atk:60, def:60, spAtk:120, spDef:80, spd:100};
const FISICO: Stats = {hp:80, atk:130, def:80, spAtk:60, spDef:70, spd:90};
const ficha = (over: Partial<FichaDados>): FichaDados => ({nota:5, quality:1.2, potencia:1, ivs:todos(16), base:BLASTOISE, ...over});

describe('avaliarFicha: perfil pelos stats-base', () => {
  it('físico, especial e misto (diferença de 15%)', () => {
    expect(avaliarFicha(ficha({base:FISICO})).perfil).toBe('fisico');
    expect(avaliarFicha(ficha({base:ESPECIAL})).perfil).toBe('especial');
    expect(avaliarFicha(ficha({base:BLASTOISE})).perfil).toBe('misto');
    expect(avaliarFicha(ficha({base:todos(null)})).perfil).toBe('misto');
  });
  it('destaca o ataque que pesa e o SPD', () => {
    expect(avaliarFicha(ficha({base:ESPECIAL})).ivs.filter(i => i.chave).map(i => i.k)).toEqual(['spAtk', 'spd']);
    expect(avaliarFicha(ficha({base:FISICO})).ivs.filter(i => i.chave).map(i => i.k)).toEqual(['atk', 'spd']);
  });
});

describe('avaliarFicha: o caso da nota que engana', () => {
  it('nota alta com SP.ATK ruim num atacante especial: avisa e não dá "ótimo"', () => {
    const a = avaliarFicha({nota:8.2, quality:1.3, potencia:3, ivs:{hp:28, atk:30, def:29, spAtk:5, spDef:27, spd:25}, base:ESPECIAL});
    expect(a.titulo).toBe('Nota alta, mas fraco no ataque');
    expect(a.faixa).not.toBe('otimo');
    expect(a.motivos[0]).toMatchObject({tom:'ruim'});
    expect(a.motivos[0]!.texto).toContain('SP.ATK 5/32');
    expect(a.motivos.some(m => m.texto.includes('ATK alto quase não ajuda'))).toBe(true);
  });
  it('mesmos IVs, perfil oposto: o físico com ATK 30 é bem melhor para caçar', () => {
    const ivs = {hp:28, atk:30, def:29, spAtk:5, spDef:27, spd:25};
    expect(avaliarFicha({nota:8.2, quality:1.3, potencia:3, ivs, base:FISICO}).score).toBeGreaterThan(avaliarFicha({nota:8.2, quality:1.3, potencia:3, ivs, base:ESPECIAL}).score + 15);
  });
});

describe('avaliarFicha: pontuação', () => {
  it('Blastoise real (IV 27 em tudo, qualidade 1,600, P2 = +5%) = 75, ótimo', () => {
    const a = avaliarFicha({nota:3.698, quality:1.6, potencia:2, ivs:todos(27), base:BLASTOISE});
    expect(a).toMatchObject({score:75, faixa:'otimo', perfil:'misto'});
    expect(a.motivos).toHaveLength(3);
  });
  it('limites: tudo no máximo = 100, tudo no mínimo = 0', () => {
    expect(avaliarFicha({nota:10, quality:1.8, potencia:5, ivs:todos(32), base:FISICO}).score).toBe(100);
    expect(avaliarFicha({nota:0, quality:0.8, potencia:1, ivs:todos(1), base:FISICO}).score).toBe(0);
  });
  it('SPD pesa mais em espécie rápida', () => {
    const lento = {...FISICO, spd:40}, rapido = {...FISICO, spd:130};
    const ivs = {...todos(16), spd:32};
    expect(avaliarFicha(ficha({ivs, base:rapido})).score).toBeGreaterThan(avaliarFicha(ficha({ivs, base:lento})).score);
  });
  it('dados faltando não quebram e no máximo 3 motivos', () => {
    const a = avaliarFicha({nota:null, quality:null, potencia:null, ivs:{...todos(null), atk:4, spd:3, hp:2}, base:FISICO});
    expect(a.score).toBeGreaterThanOrEqual(0);
    expect(a.motivos.length).toBeLessThanOrEqual(3);
    expect(a.motivos.every(m => m.tom === 'ruim')).toBe(true);
  });
});

describe('script da ficha', () => {
  it('é JavaScript válido (ligado, desligado e a sonda)', () => {
    for (const code of [fichaScript(true), fichaScript(false), FICHA_PROBE]) expect(() => new Function(`return ${code}`)).not.toThrow();
  });
  it('não clica (refino gasta pedras), não faz rede, não lê campos nem storage', () => {
    const code = fichaScript(true);
    for (const banned of ['.click(', 'fetch(', 'XMLHttpRequest', 'WebSocket', 'localStorage', 'document.cookie', 'innerHTML', 'fi-refino-bt']) expect(code).not.toContain(banned);
    expect(code).not.toMatch(/\.value(?![a-zA-Z])/); // campo de formulário (Object.values é outra coisa)
  });
  it('a avaliação embutida é a mesma função testada aqui', () => {
    expect(fichaScript(true)).toContain(avaliarFicha.toString());
  });
});

describe('preferência da análise', () => {
  it('ligada por padrão; só booleano', () => {
    const dir = mkdtempSync(join(tmpdir(), 'pokehub-ficha-'));
    const prefs = new PreferencesStore(join(dir, 'app.sqlite'));
    try {
      expect(prefs.getFichaReview()).toBe(true);
      expect(prefs.setFichaReview(false)).toBe(false);
      expect(prefs.getFichaReview()).toBe(false);
      expect(() => prefs.setFichaReview(1)).toThrow();
    } finally { prefs.close(); rmSync(dir, {recursive:true, force:true}); }
  });
});

describe('conselho de refino', () => {
  it('ataque que ele usa primeiro, depois HP; SPD nunca entra', () => {
    expect(avaliarFicha(ficha({base:FISICO})).refino.ordem.slice(0, 2)).toEqual(['atk', 'hp']);
    expect(avaliarFicha(ficha({base:ESPECIAL})).refino.ordem.slice(0, 2)).toEqual(['spAtk', 'hp']);
    const misto = avaliarFicha(ficha({base:BLASTOISE})).refino;
    expect(misto.ordem.slice(0, 3)).toEqual(['spAtk', 'atk', 'hp']); // SP.ATK base 85 > ATK 83
    expect(misto.texto).toContain('golpes mistos');
    for (const base of [FISICO, ESPECIAL, BLASTOISE]) expect(avaliarFicha(ficha({base})).refino.ordem).not.toContain('spd');
  });
  it('avisa refino gasto no ataque que ele não usa', () => {
    const a = avaliarFicha(ficha({base:FISICO, refino:{...todos(0), spAtk:4}}));
    expect(a.refino.aviso).toContain('SP.ATK já tem +4');
    expect(avaliarFicha(ficha({base:FISICO, refino:{...todos(0), atk:4}})).refino.aviso).toBeNull();
  });
});

describe('cartão v3: detalhes, ação e PvP', () => {
  const LARVITAR: Stats = {hp:50, atk:64, def:50, spAtk:45, spDef:50, spd:41};
  const caso = avaliarFicha({nota:4, quality:1.187, potencia:1, ivs:{hp:15, atk:1, def:30, spAtk:21, spDef:20, spd:17}, base:LARVITAR}); // IVs da captura do usuário
  it('ATK 1 no atacante físico: explica que é o pior IV e manda substituir', () => {
    expect(caso.perfil).toBe('fisico');
    expect(caso.motivos[0]!.texto).toContain('ATK 1/32 (o pior IV possível)');
    expect(caso.acao.titulo).toMatch(/Substitua|Quebra-galho/);
    expect(caso.acao.texto).toContain('ATK 25+');
  });
  it('soma de IVs e percentil exato da soma de 6 sorteios de 1 a 32', () => {
    expect(caso.ivTotal).toBe(104);
    expect(avaliarFicha(ficha({ivs:todos(1)})).percentil).toBe(1); // nunca 0% nem 100%
    expect(avaliarFicha(ficha({ivs:todos(32)})).percentil).toBe(99);
    const meio = avaliarFicha(ficha({ivs:{hp:16, atk:16, def:17, spAtk:17, spDef:16, spd:17}})); // 99 = média
    expect(meio.percentil).toBeGreaterThanOrEqual(45); expect(meio.percentil).toBeLessThanOrEqual(55);
    expect(avaliarFicha(ficha({ivs:{...todos(16), hp:null}})).percentil).toBeNull();
  });
  it('fatores somam a nota e os máximos somam 100', () => {
    for (const a of [caso, avaliarFicha(ficha({})), avaliarFicha(ficha({base:ESPECIAL, potencia:5}))]) {
      expect(a.fatores.reduce((s, f) => s + f.max, 0)).toBeGreaterThanOrEqual(99);
      expect(Math.abs(a.fatores.reduce((s, f) => s + f.pontos, 0) - a.score)).toBeLessThanOrEqual(3);
      expect(Math.abs(a.pvp.fatores.reduce((s, f) => s + f.pontos, 0) - a.pvp.score)).toBeLessThanOrEqual(3);
    }
  });
  it('potência com os bônus reais (P4 +25%, P5 +100%)', () => {
    expect(avaliarFicha(ficha({potencia:4})).motivos.some(m => m.texto.includes('P4: +25%'))).toBe(true);
    expect(avaliarFicha(ficha({potencia:5})).score).toBeGreaterThan(avaliarFicha(ficha({potencia:4})).score);
  });
  it('PvP: HP pesa mais, alcance pelos stats-base e dados do meta', () => {
    const tanque = avaliarFicha(ficha({ivs:{...todos(10), hp:32, def:32, spDef:32}})), fragil = avaliarFicha(ficha({ivs:{...todos(10), atk:32, spAtk:32, spd:32}}));
    expect(tanque.pvp.score - fragil.pvp.score).toBeGreaterThan(tanque.score - fragil.score);
    expect(avaliarFicha(ficha({base:ESPECIAL})).pvp.alcance).toBe('4 casas'); // 120 − max(60, 60) = 60
    expect(avaliarFicha(ficha({base:FISICO})).pvp.alcance).toBe('corpo a corpo');
    const m = avaliarFicha(ficha({}), {posicao:2, total:944, winrate:0.53, partidas:1e6});
    expect(m.pvp.motivos.some(x => x.tom === 'bom' && x.texto.includes('2º mais usado de 944'))).toBe(true);
  });
  it('script: escuta o clique do usuário no RMT sem clicar; sonda depende do meta', () => {
    const meta = {total:944, especies:{[nomeChave('Charizard')]:[1, 0.5, 2e7] as [number, number, number]}};
    const code = fichaScript(true, meta);
    expect(() => new Function(`return ${code}`)).not.toThrow();
    expect(() => new Function(`return ${FICHA_DRAIN}`)).not.toThrow();
    expect(code).toContain("addEventListener('pointerdown'");
    expect(code).not.toContain('.click(');
    expect(code).not.toContain('preventDefault');
    expect(fichaProbe(metaSig(meta))).not.toBe(FICHA_PROBE);
    expect(nomeChave('Mega Ação-Teste')).toBe('mega acao teste');
  });
});
