import test from 'node:test';
import assert from 'node:assert/strict';
import { runInNewContext } from 'node:vm';
import { lerLugar, lugarDaJanela } from '../src/janela-lugar.js';
import { Desfazer, VOLTA_MS } from '../src/desfazer.js';
import { juntarBonus, linhasDeEspera } from '../src/espera-pontos.js';
import { PAUSA_DEPOIS_DO_CLIQUE_MS, deveFechar, ehGavetaDoBau, scriptDaGaveta } from '../src/gaveta-kick.js';
import { avaliarPokemon, vendasDoPreco } from '../src/avaliacao.js';
import { AvisosDeEventos } from '../src/avisos-eventos.js';
import { normalizarPrefs, tipoLigado } from '../src/avisos.js';
import { explicarPreco, sugestaoDeAnuncio } from '../src/precificador.js';

const TELA = { x: 0, y: 0, width: 1920, height: 1040 };
const SEGUNDA = { x: 1920, y: 0, width: 1366, height: 728 };

test('janela: reabre onde estava, com o mesmo tamanho', () => {
  assert.deepEqual(lugarDaJanela({ x: 100, y: 50, width: 1200, height: 800 }, [TELA]), { width: 1200, height: 800, x: 100, y: 50, maximizada: false });
  assert.equal(lugarDaJanela({ x: 2000, y: 10, width: 900, height: 700, maximizada: true }, [TELA, SEGUNDA]).x, 2000);
  assert.equal(lugarDaJanela({ x: 2000, y: 10, width: 900, height: 700, maximizada: true }, [TELA, SEGUNDA]).maximizada, true);
});
test('janela: monitor desligado volta para o principal, centralizada e cabendo', () => {
  const l = lugarDaJanela({ x: 2000, y: 10, width: 1300, height: 700 }, [{ x: 0, y: 0, width: 1280, height: 680 }]);
  assert.deepEqual([l.x, l.y, l.width, l.height], [undefined, undefined, 1280, 680]);
});
test('janela: primeira vez numa tela pequena não passa da tela; nada gravado ou estragado usa o padrão', () => {
  assert.deepEqual(lugarDaJanela(null, [{ x: 0, y: 0, width: 1366, height: 728 }]), { width: 1366, height: 728, maximizada: false });
  assert.deepEqual(lugarDaJanela(null, [TELA]), { width: 1440, height: 900, maximizada: false });
  for (const ruim of [null, {}, 'x', { x: 1, y: 2, width: 'a', height: 3 }, { x: null, y: 0, width: 900, height: 900 }, { x: 0, y: 0, width: 5, height: 5 }]) assert.equal(lerLugar(ruim), null);
});
test('janela: o topo nunca fica fora do alcance do mouse', () => {
  const l = lugarDaJanela({ x: 10, y: 700, width: 1000, height: 900 }, [TELA]);
  assert.equal(l.y, 140);
});

test('desfazer: traz a lista de volta junto com o que chegou depois, uma vez só e dentro do prazo', () => {
  let agora = 0;
  const d = new Desfazer({ agora: () => agora });
  assert.equal(d.guardar([{ em: 2 }, { em: 1 }]), 2);
  agora = VOLTA_MS;
  assert.deepEqual(d.voltar([{ em: 3 }], 60).map((a) => a.em), [3, 2, 1]);
  assert.equal(d.voltar([], 60), null);
  d.guardar([{ em: 1 }]);
  agora += VOLTA_MS + 1;
  assert.equal(d.voltar([], 60), null);
  d.guardar([{ em: 1 }, { em: 0 }]);
  assert.equal(d.voltar([{ em: 5 }], 2).length, 2);
});

const live = (o) => ({ canal: 'a', plataforma: 'twitch', saldo: 1000, resgate: [{ tipo: 'xp', custo: 3000, pronto: false, horas: 6, estimado: true }], ...o });
test('espera: uma linha por canal, o pronto primeiro e depois quem falta menos', () => {
  const l = linhasDeEspera([live({}), live({}), live({ canal: 'b', saldo: 2900 }), live({ canal: 'c', plataforma: 'kick', saldo: 5000, resgate: [{ tipo: 'xp', custo: 200, pronto: true, horas: 0 }, { tipo: 'captura', custo: 300, pronto: true, horas: 0 }] }), live({ canal: null }), live({ canal: 'd', resgate: [] })]);
  assert.deepEqual(l.map((x) => [x.canal, x.estado, x.falta]), [['c', 'pronto', 0], ['b', 'esperando', 100], ['a', 'esperando', 2000]]);
  assert.deepEqual(l[0].bonus, ['XP', 'Captura']);
  assert.equal(l[2].pct, 1 / 3);
});
test('espera: sem saldo está lendo; com o bônus ligado mostra até quando', () => {
  assert.equal(linhasDeEspera([live({ saldo: null })])[0].estado, 'lendo');
  const a = linhasDeEspera([live({ resgate: [{ tipo: 'xp', custo: 3000, pronto: true, ativoAte: 99 }] })])[0];
  assert.deepEqual([a.estado, a.ativoAte], ['ativo', 99]);
  assert.deepEqual(linhasDeEspera(undefined), []);
});
test('atividade: o bônus pronto repetido do mesmo canal vira uma linha; os outros avisos ficam', () => {
  const b = (em, titulo = 'Twitch a: bônus pronto') => ({ em, tipo: 'bonus', titulo });
  const r = juntarBonus([b(9), { em: 8, tipo: 'shiny', titulo: 'x' }, b(7), b(6, 'Kick b: bônus pronto'), { em: 5, tipo: 'shiny', titulo: 'x' }, b(4)]);
  assert.deepEqual(r.map((a) => [a.em, a.vezes ?? 0]), [[9, 3], [8, 0], [6, 1], [5, 0]]);
});

const BAU = 'Resgate antes de 21:00 BRT\nDIÁRIO\nPronto para resgatar\nSEMANAL';
test('gaveta da Kick: reconhece em três idiomas e nunca confunde com login ou com o painel de pontos', () => {
  for (const t of [BAU, 'Claim before 21:00\nDaily\nWeekly', 'Diario\nSemanal']) assert.equal(ehGavetaDoBau(t), true, t);
  for (const t of ['Pontos do canal\nDiário\nResgatar', 'Inscreva-se em Canal', '', null, 'Entrar']) assert.equal(ehGavetaDoBau(t), false);
  assert.equal(ehGavetaDoBau(BAU, true), false);
});
test('gaveta da Kick: respeita o seu clique e para de insistir', () => {
  const agora = 1e9;
  assert.equal(deveFechar({ texto: BAU, agora }), true);
  assert.equal(deveFechar({ texto: BAU, agora, mexeuEm: agora - 1000 }), false);
  assert.equal(deveFechar({ texto: BAU, agora, mexeuEm: agora - PAUSA_DEPOIS_DO_CLIQUE_MS - 1 }), true);
  assert.equal(deveFechar({ texto: BAU, agora, tentativas: 4 }), false);
});
test('gaveta da Kick: na página, só manda Esc para a janela de cima e nunca clica em nada', () => {
  const pagina = (textos) => {
    const eventos = [];
    const abertas = textos.map((t) => ({ innerText: t, querySelector: () => null, dispatchEvent: (e) => eventos.push([t, e.type, e.key]), click: () => eventos.push([t, 'click']) }));
    const janela = { document: { querySelectorAll: () => abertas }, addEventListener: () => {}, setInterval: () => {}, KeyboardEvent: class { constructor(type, o) { this.type = type; Object.assign(this, o); } }, Date };
    janela.window = janela;
    runInNewContext(scriptDaGaveta(), janela);
    runInNewContext(scriptDaGaveta(), janela); // de novo na mesma página: não duplica
    return eventos;
  };
  assert.deepEqual(pagina(['Pontos do canal', BAU]), [[BAU, 'keydown', 'Escape']]);
  assert.deepEqual(pagina([BAU, 'Inscreva-se']), []);
  assert.deepEqual(pagina([]), []);
});

const agora = 100 * 86_400_000;
const venda = (preco, nota, o = {}) => ({ em: agora - 86_400_000, preco, moeda: 'gold', nota, nivel: 100, potencia: 1, ...o });
test('preço explicado: conta as parecidas e quantas saíram pelo sugerido ou mais', () => {
  const amostras = [venda(1000, 6), venda(1100, 6.1), venda(1200, 6), venda(900, 5.9), venda(1050, 6), venda(5000, 9), venda(50, 6, { moeda: 'orb' })];
  const pk = { nota: 6, nivel: 100 };
  const s = sugestaoDeAnuncio(avaliarPokemon(pk, amostras, { agora }).gold, 'gold');
  const v = vendasDoPreco(pk, amostras, 'gold', { agora });
  assert.equal(v.length, 6);
  assert.equal(v.at(-1).preco, 5000);
  assert.equal(v.at(-1).parecida, false);
  const p = explicarPreco(s, v, [990, 0, 2000]);
  assert.equal(p.parecidas, 5);
  assert.equal(p.porEleOuMais, [1000, 1100, 1200, 900, 1050].filter((x) => x >= s.sugerido.preco).length);
  assert.deepEqual([p.menor, p.maior, p.maisBarato, p.temMaisBarato, p.variaMuito], [900, 1200, 990, 990 < s.sugerido.preco, false]);
});
test('preço explicado: sem sugestão não há porquê; parecidos que variam muito avisam', () => {
  assert.equal(explicarPreco(null, []), null);
  const linha = (preco) => ({ preco, liquido: preco });
  const p = explicarPreco({ rapido: linha(100), sugerido: linha(150), alto: linha(200), poucas: true }, []);
  assert.deepEqual([p.variaMuito, p.poucas, p.parecidas, p.temMaisBarato], [true, true, 0, false]);
  assert.deepEqual(vendasDoPreco({ nota: null }, null, 'gold'), []);
});

test('P5: a captura avisa; shiny P5 é um aviso só, que vale pelos dois tipos', () => {
  const a = new AvisosDeEventos();
  const captura = (pokemon) => a.aoEvento('Ana', { k: 'capturado', pokemon: { nome: 'Oddish', level: 40, looktype: 5, lookShiny: 6, ...pokemon } }, 1);
  assert.equal(captura({ potencia: 4 }), null);
  const p5 = captura({ potencia: 5 });
  assert.deepEqual([p5.tipo, p5.titulo, p5.texto, p5.imagem.pokemon], ['p5', 'Ana: P5 capturado!', 'Oddish P5, nível 40.', [5]]);
  const os2 = captura({ potencia: 5, shiny: true });
  assert.deepEqual([os2.tipo, os2.tambem, os2.titulo], ['shiny', 'p5', 'Ana: shiny P5 capturado!']);
  assert.equal(captura({ shiny: true }).tambem, undefined);
  assert.equal(tipoLigado(os2, { shiny: false, p5: true }), true);
  assert.equal(tipoLigado(os2, { shiny: false, p5: false }), false);
  assert.equal(tipoLigado(captura({ shiny: true }), { shiny: false, p5: true }), false);
});
test('P5: o aviso vem ligado, também para quem já tinha preferências gravadas', () => {
  const p = normalizarPrefs({ avisos: { ligado: true, tipos: { shiny: false }, discord: { ligado: true, tipos: { shiny: true } } } });
  assert.deepEqual([p.avisos.tipos.p5, p.avisos.tipos.shiny, p.avisos.discord.tipos.p5], [true, false, true]);
  assert.equal(normalizarPrefs({ avisos: { tipos: { p5: false } } }).avisos.tipos.p5, false);
});
