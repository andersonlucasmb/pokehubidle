// Luta por equipes do PvP ranqueado, passo a passo, para o simulador de times. Cálculo escrito para o PokeHubIdle: as
// fórmulas de dano, nível, recarga, alcance e casas são as públicas do jogo; o que o jogo não publica (em quem cada um bate,
// a recarga no começo) está em AJUSTES e HIPOTESES, escolhido por repetir melhor partidas ranqueadas de verdade.
// Função pura: não lê a conta, não fala com o jogo e, com a mesma semente, dá sempre a mesma resposta.

export const PASSO_MS = 250;
export const LIMITE_MS = 10 * 60_000;
const ANDAR_MS = 500;
const GOLPE_BASICO_PODER = 30;
const STAB = 1.5;

export const AJUSTES = Object.freeze({
  alvo: 'perto', // 'perto' | 'fraco' | 'dano'
  fixo: false, // segue no mesmo alvo até ele cair ou sair do alcance
  recargaInicial: 0, // 0: os golpes começam prontos; 1: começam recarregando
  raioArea: 1, // casas em volta do alvo que um golpe de área também acerta
  cicloMs: 15_000, // de quanto em quanto tempo uma habilidade "de ciclo" age
});

// Em quem cada um bate: o jogo não diz, e as partidas conferidas não decidem entre estas três. As lutas se dividem entre
// elas, para o simulador não mostrar uma certeza que não tem.
export const HIPOTESES = Object.freeze([{ alvo: 'perto', fixo: false }, { alvo: 'fraco', fixo: false }, { alvo: 'dano', fixo: true }].map(Object.freeze));

/** Sorte com semente (mulberry32): a mesma semente repete a mesma luta. */
export function sorteio(semente) {
  let s = semente >>> 0;
  return () => {
    s = (s + 0x6D2B79F5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const distancia = (a, b) => Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y));

// Dano médio de um golpe (sem a sorte e sem as habilidades), por alvo: é o que não muda durante a luta.
function danoFixo(de, para, golpe, efeito) {
  const ataque = golpe.especial ? de.spAtk : de.atk;
  const defesa = Math.max(1, golpe.especial ? para.spDef : para.def);
  const mult = efeito(golpe.tipo, para.tipos);
  if (!mult) return 0;
  return (((2 * de.nv) / 5 + 2) * golpe.poder * ataque / defesa / 50 + 2) * (de.tipos.includes(golpe.tipo) ? STAB : 1) * mult;
}

/**
 * Prepara os dois times uma vez, para rodar muitas lutas. Cada lutador: { nv, hp, atk, def, spAtk, spDef, iv, tipos, alc,
 * apoio, desconto, passiva, golpes: [{ tipo, poder, especial, recargaMs, area }] }. `efeito(tipo, tiposDoAlvo)`: multiplicador.
 */
export function preparar(timeA, timeB, { efeito, passivas = {} }) {
  const lados = [timeA, timeB].map((time, lado) => time.map((p) => ({
    ...p, lado,
    ritmoMs: p.iv >= 15 ? 750 : 1000,
    basicoMs: p.iv >= 27 ? 1750 : 2000,
    recargas: p.golpes.map((g) => g.recargaMs * (p.desconto ?? 1)),
    regra: passivas[p.passiva] ?? null,
  })));
  const todos = [...lados[0], ...lados[1]];
  for (const de of todos) {
    de.contra = todos.map((para) => {
      if (para.lado === de.lado) return null;
      const basico = danoFixo(de, para, { tipo: de.tipos[0], poder: GOLPE_BASICO_PODER, especial: false }, efeito);
      return { basico, golpes: de.golpes.map((g) => danoFixo(de, para, g, efeito)) };
    });
  }
  return { lados, todos };
}

// Reforços que valem a luta toda: os da própria habilidade e os de um aliado (quando a espécie recebe).
function reforcos(todos) {
  const r = todos.map(() => ({ dano: 1, recebe: 1, recarga: 1, devolve: 0 }));
  todos.forEach((quem, i) => {
    const h = quem.regra;
    if (h?.gatilho !== 'inicio') return;
    todos.forEach((outro, j) => {
      const aliado = outro.lado === quem.lado;
      if (h.id === 'intimidate') { if (!aliado) r[j].dano = Math.min(r[j].dano, 1 + h.dano); return; }
      if (!aliado || (j !== i && !(outro.apoio && outro.tipos.includes(h.tipo)))) return;
      if (h.id === 'swarm') {
        const insetos = todos.filter((x) => x.lado === quem.lado && x.tipos.includes('BUG')).length;
        r[j].dano = Math.max(r[j].dano, 1 + Math.min(h.teto, h.dano + h.porInseto * Math.max(0, insetos - 1)));
      } else if (h.dano) r[j].dano = Math.max(r[j].dano, 1 + h.dano);
      if (h.recarga) r[j].recarga = Math.min(r[j].recarga, 1 + h.recarga);
      if (h.defesa) r[j].recebe = Math.min(r[j].recebe, 1 / (1 + h.defesa));
      if (h.devolve) r[j].devolve = Math.max(r[j].devolve, h.devolve);
    });
  });
  return r;
}

/**
 * Uma luta. `casasA`/`casasB`: a posição { x, y } de cada um, já no mesmo mapa. Devolve { venceu: 0 | 1 | null, ms, vivos,
 * lutadores: [{ dano que causou, dePe no fim }] na ordem do time A e depois do B }.
 * Ninguém vence dentro do limite: null.
 */
export function lutar(prep, casasA, casasB, semente, ajustes = AJUSTES) {
  const { todos } = prep;
  const sorte = sorteio(semente);
  const base = reforcos(todos);
  const pos = [...casasA, ...casasB];
  const xs = pos.map((p) => p.x); const ys = pos.map((p) => p.y);
  const area = { x0: Math.min(...xs) - 2, x1: Math.max(...xs) + 2, y0: Math.min(...ys) - 2, y1: Math.max(...ys) + 2 };
  const v = todos.map((p, i) => ({
    i, p, x: pos[i].x, y: pos[i].y, hp: p.hp, alvo: -1, dano: 0,
    livreEm: 0, basicoEm: 0, andaEm: 0,
    prontoEm: p.recargas.map((c) => c * base[i].recarga * ajustes.recargaInicial),
    cicloEm: p.regra?.gatilho === 'ciclo' ? ajustes.cicloMs : Infinity,
    curou: false, foraAte: 0, presoAte: 0, lentoAte: 0, efeitos: [], recebe: base[i].recebe, recebeAte: 0, recebeMais: 1,
  }));
  const vivosDe = (lado) => v.filter((a) => a.hp > 0 && a.p.lado === lado);

  const ferir = (alvo, valor, de = null) => {
    if (!(valor > 0) || alvo.hp <= 0) return;
    if (de) de.dano += Math.min(valor, Math.max(0, alvo.hp));
    alvo.hp -= valor;
    if (de && base[alvo.i].devolve && distancia(alvo, de) <= 1) de.hp -= valor * base[alvo.i].devolve;
  };
  const escolher = (a, inimigos) => {
    if (ajustes.fixo && a.alvo >= 0 && v[a.alvo].hp > 0 && distancia(a, v[a.alvo]) <= a.p.alc) return v[a.alvo];
    let melhor = null; let nota = Infinity;
    for (const b of inimigos) {
      const d = distancia(a, b);
      const longe = Math.max(0, d - a.p.alc);
      let n = longe * 1e6;
      if (ajustes.alvo === 'fraco') n += b.hp / b.p.hp * 1000 + d / 100;
      else if (ajustes.alvo === 'dano') n -= a.p.contra[b.i].golpes.reduce((m, x) => Math.max(m, x), a.p.contra[b.i].basico) / 1000;
      else n = d * 1000 + b.hp / b.p.hp;
      if (n < nota) { nota = n; melhor = b; }
    }
    a.alvo = melhor?.i ?? -1;
    return melhor;
  };
  // Um passo na direção do alvo, por busca em largura: ninguém atravessa ninguém.
  const andar = (a, b) => {
    const larg = area.x1 - area.x0 + 1;
    const n = (x, y) => (y - area.y0) * larg + (x - area.x0);
    const veio = new Map([[n(a.x, a.y), null]]);
    for (const o of v) if (o !== a && o.hp > 0) veio.set(n(o.x, o.y), null);
    let fila = [{ x: a.x, y: a.y, primeiro: null }];
    while (fila.length) {
      const seguinte = [];
      for (const c of fila) {
        if (c.primeiro && distancia(c, b) <= a.p.alc) { a.x = c.primeiro.x; a.y = c.primeiro.y; return true; }
        for (const [dx, dy] of VIZINHAS) {
          const x = c.x + dx; const y = c.y + dy;
          if (x < area.x0 || x > area.x1 || y < area.y0 || y > area.y1 || veio.has(n(x, y))) continue;
          veio.set(n(x, y), c);
          seguinte.push({ x, y, primeiro: c.primeiro ?? { x, y } });
        }
      }
      fila = seguinte;
    }
    return false;
  };

  let t = 0;
  for (; t <= LIMITE_MS; t += PASSO_MS) {
    for (const a of v) {
      if (a.hp <= 0) continue;
      for (const e of a.efeitos) if (t < e.ate && t % 1000 === 0) { ferir(a, a.p.hp * e.porSeg); if (e.cura?.hp > 0) e.cura.hp = Math.min(e.cura.p.hp, e.cura.hp + a.p.hp * e.porSeg); }
    }
    for (const a of v) if (a.hp > 0 && t >= a.cicloEm) { usarHabilidade(a, t); a.cicloEm += ajustes.cicloMs; }
    for (const a of v) {
      const h = a.p.regra;
      if (h?.gatilho !== 'cura' || a.hp <= 0 || a.curou) continue;
      const ferido = vivosDe(a.p.lado).sort((x, y) => x.hp / x.p.hp - y.hp / y.p.hp)[0];
      if (ferido && ferido.hp / ferido.p.hp <= h.gatilhoHp) { ferido.hp = Math.min(ferido.p.hp, ferido.hp + ferido.p.hp * h.cura); a.curou = true; }
    }
    const inimigosDe = [vivosDe(1), vivosDe(0)];
    if (!inimigosDe[0].length || !inimigosDe[1].length) break;
    // Quem age primeiro muda a cada passo, para nenhum lado ter vantagem pela ordem da lista.
    const comeco = Math.floor(sorte() * v.length);
    for (let k = 0; k < v.length; k++) {
      const a = v[(comeco + k) % v.length];
      if (a.hp <= 0 || t < a.presoAte || t < a.foraAte) continue;
      const inimigos = inimigosDe[a.p.lado].filter((b) => b.hp > 0 && t >= b.foraAte);
      if (!inimigos.length) continue;
      const b = escolher(a, inimigos);
      if (distancia(a, b) > a.p.alc) {
        if (t >= a.andaEm && andar(a, b)) a.andaEm = t + ANDAR_MS;
        continue;
      }
      if (t < a.livreEm) continue;
      atacar(a, b, inimigos, t);
    }
  }
  const vivos = [vivosDe(0).length, vivosDe(1).length];
  const venceu = vivos[0] && !vivos[1] ? 0 : vivos[1] && !vivos[0] ? 1 : null;
  return { venceu, ms: Math.min(t, LIMITE_MS), vivos, lutadores: v.map((a) => ({ dano: a.dano, dePe: a.hp > 0 })) };

  function atacar(a, b, inimigos, agora) {
    const lento = agora < a.lentoAte ? a.lento : null;
    if (lento && sorte() < lento.falha) { a.livreEm = agora + a.p.ritmoMs; return; }
    const fixo = a.p.contra[b.i];
    let qual = -1;
    for (let g = 0; g < fixo.golpes.length; g++) if (agora >= a.prontoEm[g] && (qual < 0 || fixo.golpes[g] > fixo.golpes[qual])) qual = g;
    if (qual < 0 && agora < a.basicoEm) return;
    const h = a.p.regra;
    let extra = base[a.i].dano;
    if (h?.id === 'assurance') extra *= 1 + h.dano + h.faltando * (1 - Math.max(0, a.hp) / a.p.hp);
    const bater = (alvo, dano) => ferir(alvo, dano * extra * (0.85 + sorte() * 0.15) * alvo.recebe * (agora < alvo.recebeAte ? alvo.recebeMais : 1), a);
    if (qual >= 0) {
      bater(b, fixo.golpes[qual]);
      if (a.p.golpes[qual].area) for (const o of inimigos) if (o !== b && o.hp > 0 && distancia(o, b) <= ajustes.raioArea) bater(o, a.p.contra[o.i].golpes[qual]);
      a.prontoEm[qual] = agora + a.p.recargas[qual] * base[a.i].recarga * (lento ? 1 + lento.recarga : 1);
      a.livreEm = agora + a.p.ritmoMs;
    } else {
      bater(b, fixo.basico);
      a.basicoEm = agora + a.p.basicoMs;
    }
  }

  // As habilidades "de ciclo": agem no alvo do momento. O jogo publica a força e a duração; o intervalo é estimado.
  function usarHabilidade(a, agora) {
    const h = a.p.regra;
    const b = v[a.alvo];
    if (h.id === 'dig') { a.foraAte = agora + 2000; return; }
    if (!b || b.hp <= 0) return;
    if (h.porSeg) b.efeitos.push({ porSeg: h.porSeg, ate: agora + h.durMs, cura: h.curaMax ? a : null });
    if (h.id === 'freeze' || h.id === 'fear') b.presoAte = agora + h.durMs;
    if (h.id === 'confusion') b.presoAte = agora + 1500;
    if (h.id === 'paralyze') { b.lentoAte = agora + h.durMs; b.lento = h; }
    if (h.danoRecebido) { b.recebeAte = agora + h.durMs; b.recebeMais = 1 + h.danoRecebido; }
    if (h.id === 'rock_smash') { b.recebeAte = agora + h.durMs; b.recebeMais = 1 / (1 + h.defesa); }
    if (h.id === 'whirlwind' || h.id === 'charm') ferir(b, b.p.hp * h.dano, a);
  }
}
const VIZINHAS = [[0, -1], [0, 1], [-1, 0], [1, 0], [-1, -1], [1, -1], [-1, 1], [1, 1]];

/** Muitas lutas iguais, mudando só a sorte: { chance do time A (0 a 1), duração média, quantas, e a média de cada lutador }. Empate vale meio. */
export function chance(prep, casasA, casasB, { lutas = 60, semente = 1, hipoteses = HIPOTESES } = {}) {
  let pontos = 0; let ms = 0;
  const soma = prep.todos.map(() => ({ dano: 0, dePe: 0 }));
  for (let k = 0; k < lutas; k++) {
    const r = lutar(prep, casasA, casasB, semente + k * 7919, { ...AJUSTES, ...hipoteses[k % hipoteses.length] });
    pontos += r.venceu === 0 ? 1 : r.venceu === 1 ? 0 : 0.5;
    ms += r.ms;
    r.lutadores.forEach((l, i) => { soma[i].dano += l.dano / lutas; soma[i].dePe += l.dePe / lutas; });
  }
  return { chance: pontos / lutas, segundos: ms / lutas / 1000, lutas, lutadores: soma };
}
