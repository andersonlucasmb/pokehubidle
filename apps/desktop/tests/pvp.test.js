import test from 'node:test';
import assert from 'node:assert/strict';
import { chance, lutar, preparar, sorteio } from '../src/pvp-motor.js';
import { chanceHonesta, efeitoDosTipos, simularTimes, tabuleiroDe } from '../src/pvp.js';
import { pvpDemo } from '../app/demo.js';

const pk = (o = {}) => ({ nv: 200, hp: 10_000, atk: 500, def: 500, spAtk: 500, spDef: 500, iv: 20, tipos: ['NORMAL'], alc: 1, apoio: false, passiva: null, golpes: [{ tipo: 'NORMAL', poder: 100, especial: false, recargaMs: 10_000, area: false }], ...o });
const regras = { efeito: () => 1, passivas: {} };
const linha = (y, n = 1) => Array.from({ length: n }, (_, x) => ({ x, y }));

test('a mesma semente repete a mesma luta; a sorte fica entre 0 e 1', () => {
  const prep = preparar([pk()], [pk()], regras);
  assert.deepEqual(lutar(prep, linha(0), linha(3), 7), lutar(prep, linha(0), linha(3), 7));
  const s = sorteio(1);
  for (let i = 0; i < 1000; i++) { const v = s(); assert.ok(v >= 0 && v < 1); }
});

test('times iguais dão perto de metade para cada um', () => {
  const c = chance(preparar([pk(), pk()], [pk(), pk()], regras), linha(0, 2), linha(3, 2), { lutas: 900 }).chance;
  assert.ok(Math.abs(c - 0.5) < 0.06, `deu ${c}`);
});

test('mais forte ganha, vantagem de tipo ajuda e a habilidade de começo conta', () => {
  assert.equal(chance(preparar([pk({ atk: 1500 })], [pk()], regras), linha(0), linha(3)).chance, 1);
  assert.ok(chance(preparar([pk({ tipos: ['FIRE'] })], [pk()], { ...regras, efeito: (t) => (t === 'FIRE' ? 2.5 : 1) }), linha(0), linha(3)).chance > 0.9);
  const dura = chance(preparar([pk({ passiva: 'x' })], [pk()], { ...regras, passivas: { x: { id: 'x', gatilho: 'inicio', tipo: 'STEEL', defesa: 0.35 } } }), linha(0), linha(3));
  assert.ok(dura.chance > 0.8);
});

test('luta que ninguém vence para no limite de tempo', () => {
  const r = lutar(preparar([pk({ hp: 1e12 })], [pk({ hp: 1e12 })], regras), linha(0), linha(3), 1);
  assert.deepEqual([r.venceu, r.ms], [null, 600_000]);
});

test('os pesos de tipo do PvP: 2,5 a favor, um terço e um sexto contra, zero para imune', () => {
  const v = { A: 4, B: 2, C: 1, D: 0.5, E: 0.25, F: 0 };
  const ef = efeitoDosTipos({ tipos: { efetividade: (t) => v[t] } }, { A: {} });
  assert.deepEqual(['A', 'B', 'C', 'D', 'E', 'F'].map((t) => ef(t, ['NORMAL'])), [2.5, 2.5, 1, 1 / 3, 1 / 6, 0]);
  assert.equal(efeitoDosTipos({}, null)('A', ['B']), 1, 'sem a tabela, tudo neutro');
});

test('a chance mostrada nunca é certeza', () => { assert.deepEqual([chanceHonesta(0), chanceHonesta(0.4), chanceHonesta(1)], [0.03, 0.4, 0.97]); });

test('simulador: luta, posição válida, trocas e entradas ruins', async () => {
  const rival = [{ speciesId: 291, level: 900, capricho: 'bom' }, { speciesId: 43, level: 400, capricho: 'comum' }];
  const r = await pvpDemo([1, 3], { rival, fazer: 'luta', casas: null, continuar: () => true });
  assert.ok(r.ok && r.chance >= 0.03 && r.chance <= 0.97 && r.meu.length === 2 && r.rival.length === 2);
  assert.deepEqual(r, await pvpDemo([1, 3], { rival, fazer: 'luta', casas: null, continuar: () => true }), 'mesmo pedido, mesma resposta');
  const p = await pvpDemo([1, 3], { rival, fazer: 'posicao', casas: null, continuar: () => true });
  assert.equal(new Set(p.posicao.casas).size, 2);
  assert.ok(p.posicao.casas.every((c) => c >= 0 && c < p.tabuleiro.length) && p.posicao.depois >= p.posicao.antes);
  const t = await pvpDemo([2, 5], { rival, fazer: 'trocas', casas: null, continuar: () => true });
  assert.ok(t.trocas.length && t.trocas.every((x) => x.ganho >= 0.03 && ![2, 5].includes(x.entra.id)));
  assert.equal((await pvpDemo([1, 3], { rival, fazer: 'luta', casas: [2, 2], continuar: () => true })).meu[0].casa, r.meu[0].casa, 'casas repetidas: vale a do jogo');
  assert.equal((await pvpDemo([], { rival, fazer: 'luta', continuar: () => true })).ok, false);
  assert.equal((await simularTimes({ meu: [{}], rival, especies: new Map(), mod: {} })).ok, false);
  assert.equal((await pvpDemo([1, 3], { rival, fazer: 'posicao', continuar: () => false })).posicao, null, 'interrompida');
});

test('as formações prováveis do adversário são válidas para qualquer tamanho de time', () => {
  const casas = [6, 8, 8, 4, 4].flatMap((n, fileira) => Array.from({ length: n }, (_, coluna) => ({ fileira, coluna, cx: coluna, cy: fileira }))).map((c, casa) => ({ casa, ...c }));
  const tab = tabuleiroDe({ tabuleiro: { CASAS_TABULEIRO: casas, girar: (cx, cy) => ({ cx, cy: -cy }), casasDaEquipe: (p) => p.map((_, i) => i) } });
  for (let n = 1; n <= 5; n++) for (const alc of [1, 4]) for (const f of tab.provaveis(Array.from({ length: n }, (_, i) => ({ alc: i % 2 ? alc : 1, hp: i })))) {
    assert.equal(f.length, n);
    assert.equal(new Set(f).size, n);
    assert.ok(f.every((c) => casas[c]));
  }
});
