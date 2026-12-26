// Simulador de times do PvP ranqueado: monta os lutadores com as fórmulas do jogo, põe cada um numa casa do tabuleiro e
// roda a luta muitas vezes (pvp-motor.js). Só leitura: nada aqui manda comando para o jogo. Sem Electron, para testar.
import { chance, preparar } from './pvp-motor.js';
import { fichaLimpa, golpesDaEspecie, temAsFormulas } from './simulador.js';

export const MAX_TIME = 5;
// O adversário só mostra espécie e nível: o resto é suposto por um destes padrões, dito na tela.
export const CAPRICHOS = Object.freeze({
  comum: { iv: 16, quality: 1.2, potencia: 1 },
  bom: { iv: 24, quality: 1.4, potencia: 3 },
  otimo: { iv: 30, quality: 1.6, potencia: 5 },
});
// O que vem do jogo e vai para a tela como número é mesmo um número.
const inteiro = (v) => (Number.isFinite(Number(v)) ? Math.trunc(Number(v)) : 0);
const pausa = () => new Promise((ok) => setImmediate(ok));

export const temOTabuleiro = (mod) => temAsFormulas(mod) && Array.isArray(mod?.tabuleiro?.CASAS_TABULEIRO)
  && ['girar', 'alcanceDaEspecie', 'casasDaEquipe'].every((f) => typeof mod.tabuleiro[f] === 'function');

// No PvP a vantagem de tipo tem pesos próprios: 2,5 a favor; um terço e um sexto contra.
const pesoNoPvp = (e) => (!Number.isFinite(e) ? 1 : e <= 0 ? 0 : e > 1 ? 2.5 : e === 1 ? 1 : e > 0.3 ? 1 / 3 : 1 / 6);
export function efeitoDosTipos(mod, tabela) {
  const feitos = new Map();
  return (tipo, tipos) => {
    if (!tabela || !tipo) return 1;
    const k = `${tipo}>${tipos.join(',')}`;
    if (!feitos.has(k)) feitos.set(k, pesoNoPvp(Number(mod.tipos.efetividade(tipo, tipos[0], tipos[1] ?? null, tabela))));
    return feitos.get(k);
  };
}

/** Um pokémon pronto para a luta. `bruto`: como o jogo manda (ou { speciesId, level, capricho } do adversário). */
export function lutador(bruto, especies, mod) {
  const c = CAPRICHOS[bruto?.capricho];
  const pk = fichaLimpa(c ? { speciesId: bruto.speciesId, level: bruto.level, quality: c.quality, potencia: c.potencia, ivs: Object.fromEntries(['hp', 'atk', 'def', 'spAtk', 'spDef', 'speed'].map((k) => [k, c.iv])), tmElemental: bruto.zmove ? especies.get(Number(bruto.speciesId))?.type1 : null } : bruto);
  const esp = especies.get(pk.speciesId);
  if (!esp) return null;
  if (c && bruto.zmove) pk.tmFisico = (esp.baseAtk ?? 0) >= (esp.baseSpAtk ?? 0);
  const g = mod.ginasios;
  const nv = g.nivelNoGinasio(pk.level);
  const s = g.statsNoNivel(pk, esp, nv);
  if (!s) return null;
  const golpes = golpesDaEspecie(pk, esp, mod).filter((a) => a.nivel <= nv && a.poder > 0)
    .map((a) => ({ nome: a.nome, tipo: a.tipo, poder: a.poder, especial: a.categoria === 'especial', recargaMs: a.recargaS * 1000, area: false }));
  const z = pk.tmElemental && typeof mod.zmove?.golpeTmElemental === 'function' ? mod.zmove.golpeTmElemental(pk.tmElemental, pk.tmFisico, { pvp: true, inicial: pk.zmoveInicial }) : null;
  if (z) golpes.push({ nome: z.name, tipo: z.type, poder: Number(z.power) || 0, especial: z.category === 'SPECIAL', recargaMs: Number(z.cooldownMs) || 60_000, area: false });
  let passiva = null;
  try { const h = mod.passivas?.passivaDaEspecie?.(esp); passiva = (typeof h === 'string' ? h : h?.id) ?? null; } catch { /* habilidade fora da conta */ }
  return {
    id: bruto.id ?? null, speciesId: pk.speciesId, nome: String(bruto.nome ?? esp.name).slice(0, 40), nivel: pk.level, shiny: pk.shiny, potencia: pk.potencia, looktype: Number(esp.looktype) || null,
    nv, hp: g.hpDeCombateGinasio(s.hp) * (Number(mod.tabuleiro.VIDA_TABULEIRO) || 1.5),
    atk: s.atk, def: s.def, spAtk: s.spAtk, spDef: s.spDef, iv: pk.ivs.speed,
    tipos: [esp.type1, esp.type2].filter(Boolean), alc: Math.max(1, inteiro(mod.tabuleiro.alcanceDaEspecie(esp))), apoio: false, passiva, golpes,
  };
}

/** As casas do tabuleiro, as formações prováveis de um time e a tradução para o mapa. */
export function tabuleiroDe(mod) {
  const T = mod.tabuleiro;
  const casas = T.CASAS_TABULEIRO.slice(0, 100).map((c, i) => ({ casa: i, fileira: inteiro(c.fileira), coluna: inteiro(c.coluna), x: inteiro(c.cx), y: inteiro(c.cy) }));
  const doOutroLado = casas.map((c) => { const p = T.girar(c.x, c.y); return { x: p.cx, y: p.cy }; });
  const padrao = (time) => T.casasDaEquipe(time.map(() => null), time.map((p) => p.alc));
  const fileira = (n) => casas.filter((c) => c.fileira === n);
  // O adversário escolhe a posição, e ela não aparece antes da luta: a do jogo e três jeitos comuns de arrumar.
  const provaveis = (time) => {
    const ordem = time.map((_, i) => i).sort((a, b) => time[a].alc - time[b].alc || time[b].hp - time[a].hp);
    const arrumar = (frente, fundo, passo) => {
      const usadas = new Set();
      const saida = [];
      ordem.forEach((i) => {
        const f = fileira(time[i].alc > 1 ? fundo : frente);
        const meio = Math.floor(f.length / 2);
        for (let n = 0; n < f.length * 2; n++) {
          const c = f[(meio + (n % 2 ? -1 : 1) * Math.ceil(n / 2) * passo + f.length * 4) % f.length];
          if (!usadas.has(c.casa)) { usadas.add(c.casa); saida[i] = c.casa; return; }
        }
        const livre = casas.find((c) => !usadas.has(c.casa)); usadas.add(livre.casa); saida[i] = livre.casa;
      });
      return saida;
    };
    const linhas = Math.max(...casas.map((c) => c.fileira));
    return [padrao(time), arrumar(0, Math.min(2, linhas), 1), arrumar(1, Math.min(3, linhas), 2), arrumar(0, linhas, 1)];
  };
  return {
    casas, padrao, provaveis,
    meu: (lista) => lista.map((c) => ({ x: casas[c].x, y: casas[c].y })),
    dele: (lista) => lista.map((c) => doOutroLado[c]),
  };
}

const valida = (lista, n, total) => Array.isArray(lista) && lista.length === n && new Set(lista).size === n && lista.every((c) => Number.isInteger(c) && c >= 0 && c < total);

// Mostrar 0% ou 100% seria uma certeza que uma simulação não tem.
export const chanceHonesta = (c) => Math.min(0.97, Math.max(0.03, c));

// As lutas se dividem entre as formações prováveis do adversário.
async function medir(prep, tab, casas, formacoes, { lutas, semente }) {
  const porFormacao = Math.max(3, Math.round(lutas / formacoes.length));
  let c = 0; let s = 0;
  const partes = [];
  for (const [i, f] of formacoes.entries()) {
    const r = chance(prep, tab.meu(casas), tab.dele(f), { lutas: porFormacao, semente: semente + i * 101 });
    c += r.chance; s += r.segundos; partes.push(r);
    await pausa(); // o hub continua respondendo entre uma leva e outra
  }
  const n = formacoes.length;
  const media = (k, q) => partes.reduce((t, p) => t + p.lutadores[q][k], 0) / n;
  return { chance: c / n, segundos: s / n, lutas: porFormacao * n, lutadores: partes[0].lutadores.map((_, q) => ({ dano: media('dano', q), dePe: media('dePe', q) })) };
}

/**
 * A resposta da tela. `meu`: pokémon da conta, brutos; `rival`: [{ speciesId, level, capricho, zmove }] ou brutos; `casas`: a
 * posição escolhida (ou null: a do jogo). `fazer`: 'luta' | 'posicao' | 'trocas'. `reservas`: brutos para as trocas.
 */
export async function simularTimes({ meu, rival, casas = null, fazer = 'luta', reservas = [], especies, mod, tabelaTipos = null, semente = 20261226, continuar = () => true }) {
  if (!temOTabuleiro(mod)) return { ok: false, erro: 'O tabuleiro do PvP não carregou do jogo. Tente de novo em alguns minutos.' };
  const pronto = (l) => (Array.isArray(l) ? l : []).slice(0, MAX_TIME).map((p) => lutador(p, especies, mod)).filter(Boolean);
  const A = pronto(meu); const B = pronto(rival);
  if (!A.length || !B.length) return { ok: false, erro: 'Escolha pelo menos um pokémon de cada lado.' };
  const tab = tabuleiroDe(mod);
  const regras = { efeito: efeitoDosTipos(mod, tabelaTipos), passivas: mod.passivas?.PASSIVAS ?? {} };
  const formacoes = tab.provaveis(B);
  const atual = valida(casas, A.length, tab.casas.length) ? casas : tab.padrao(A);
  const prep = preparar(A, B, regras);
  const luta = await medir(prep, tab, atual, formacoes, { lutas: 240, semente });
  const resumo = (p) => ({ id: p.id, nome: p.nome, speciesId: p.speciesId, nivel: p.nivel, shiny: p.shiny, potencia: p.potencia, alcance: p.alc, tipos: p.tipos, looktypes: [p.looktype].filter(Boolean) });
  const saida = {
    ok: true, comTipos: !!tabelaTipos && Object.keys(tabelaTipos).length > 0, tabuleiro: tab.casas,
    meu: A.map((p, i) => ({ ...resumo(p), casa: atual[i], ...luta.lutadores[i] })),
    rival: B.map((p, i) => ({ ...resumo(p), casa: formacoes[0][i], ...luta.lutadores[A.length + i] })),
    chance: chanceHonesta(luta.chance), segundos: luta.segundos, lutas: luta.lutas, casasPadrao: tab.padrao(A),
  };
  if (fazer === 'posicao') saida.posicao = await melhorPosicao({ prep, tab, atual, formacoes, semente, continuar });
  if (fazer === 'trocas') saida.trocas = await melhoresTrocas({ A, B, atual, formacoes, tab, regras, reservas: reservas.map((p) => lutador(p, especies, mod)).filter((p) => p && !A.some((x) => x.id === p.id)), antes: luta.chance, semente, continuar });
  return saida;
}

// Procura a posição por tentativa: muda ou troca uma casa por vez e fica com o que melhora. No fim, a nova e a de hoje são
// medidas de novo com outra sorte: sem isso, a "melhor" seria só a que teve mais sorte na busca.
async function melhorPosicao({ prep, tab, atual, formacoes, semente, continuar }) {
  const rodar = (c, lutas, s) => medir(prep, tab, c, formacoes, { lutas, semente: s });
  if (!continuar()) return null;
  let melhor = [...atual];
  let nota = (await rodar(melhor, 24, semente + 1)).chance;
  for (const inicio of formacoes) if (inicio.length === melhor.length) { const n = (await rodar(inicio, 24, semente + 1)).chance; if (n > nota) { nota = n; melhor = [...inicio]; } }
  let x = semente >>> 0;
  const sorte = (n) => { x = (Math.imul(x, 1664525) + 1013904223) >>> 0; return Math.floor((x / 4294967296) * n); };
  for (let k = 0; k < 110 && nota < 0.999; k++) {
    if (!continuar()) return null;
    const nova = [...melhor];
    const i = sorte(nova.length); const c = sorte(tab.casas.length); const j = nova.indexOf(c);
    if (j === i) continue;
    if (j >= 0) nova[j] = nova[i];
    nova[i] = c;
    const n = (await rodar(nova, 24, semente + 1)).chance;
    if (n > nota) { nota = n; melhor = nova; }
  }
  const [a, b] = [await rodar(atual, 360, semente + 9), await rodar(melhor, 360, semente + 9)];
  const vale = b.chance - a.chance >= 0.03 && b.chance >= 0.06;
  return { casas: vale ? melhor : [...atual], mudou: vale, antes: chanceHonesta(a.chance), depois: chanceHonesta(vale ? b.chance : a.chance) };
}

async function melhoresTrocas({ A, B, atual, formacoes, tab, regras, reservas, antes, semente, continuar }) {
  const forca = (p) => Math.max(p.atk, p.spAtk) * p.hp * (p.def + p.spDef);
  const testes = [];
  for (const p of reservas.sort((x, y) => forca(y) - forca(x)).slice(0, 12)) {
    for (let i = 0; i < A.length; i++) {
      if (!continuar()) return null;
      const time = A.map((q, k) => (k === i ? p : q));
      testes.push({ time, i, p, nota: (await medir(preparar(time, B, regras), tab, atual, formacoes, { lutas: 16, semente: semente + 2 })).chance });
    }
  }
  const saida = [];
  for (const t of testes.sort((a, b) => b.nota - a.nota).slice(0, 5)) {
    const c = (await medir(preparar(t.time, B, regras), tab, atual, formacoes, { lutas: 240, semente })).chance;
    if (c - antes >= 0.03) saida.push({ sai: { id: A[t.i].id, nome: A[t.i].nome }, entra: { id: t.p.id, nome: t.p.nome, nivel: t.p.nivel, shiny: t.p.shiny, potencia: t.p.potencia }, chance: chanceHonesta(c), ganho: c - antes });
  }
  return saida.sort((a, b) => b.ganho - a.ganho).slice(0, 3);
}
