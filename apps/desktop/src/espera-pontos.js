// Espera por pontos: uma linha por canal, com quanto ele tem, quanto falta para o próximo bônus e em quanto tempo.
// Sem Electron. O hub só mostra: resgatar é sempre você.

const NOMES = { xp: 'XP', captura: 'Captura', shiny: 'Shiny' };
const PLATAFORMA = { twitch: 'Twitch', kick: 'Kick' };

/**
 * `lives`: as do painel ({ canal, nome?, plataforma, dono?, saldo, resgate: [{ tipo, custo, pronto, ativoAte, horas, estimado }] }).
 * Uma linha por canal e conta: o bônus que já dá para resgatar ou, se nenhum dá, o que chega primeiro.
 */
export function linhasDeEspera(lives) {
  const linhas = new Map();
  for (const l of lives ?? []) {
    const bonus = (l?.resgate ?? []).filter((r) => r.custo > 0);
    if (!l?.canal || !bonus.length) continue;
    const chave = `${l.dono ?? ''}|${l.plataforma}:${l.canal}`;
    if (linhas.has(chave)) continue;
    const saldo = Number.isFinite(l.saldo) ? l.saldo : null;
    const livres = bonus.filter((r) => !r.ativoAte);
    const prontos = livres.filter((r) => r.pronto);
    const proximo = [...(livres.length ? livres : bonus)].sort((a, b) => a.custo - b.custo)[0];
    linhas.set(chave, {
      chave, canal: l.canal, nome: l.nome ?? l.canal, plataforma: PLATAFORMA[l.plataforma] ?? l.plataforma, dono: l.dono ?? null, saldo,
      estado: saldo === null ? 'lendo' : prontos.length ? 'pronto' : livres.length ? 'esperando' : 'ativo',
      bonus: (prontos.length ? prontos : [proximo]).map((r) => NOMES[r.tipo] ?? r.tipo),
      custo: proximo.custo, falta: saldo === null ? null : Math.max(0, proximo.custo - saldo),
      pct: saldo === null ? 0 : Math.min(1, saldo / proximo.custo),
      horas: Number.isFinite(proximo.horas) ? proximo.horas : null, estimado: !!proximo.estimado, ativoAte: livres.length ? null : proximo.ativoAte ?? null,
    });
  }
  const ordem = { pronto: 0, esperando: 1, lendo: 2, ativo: 3 };
  return [...linhas.values()].sort((a, b) => ordem[a.estado] - ordem[b.estado] || (a.falta ?? 0) - (b.falta ?? 0));
}

/**
 * Na Atividade, o "bônus pronto" do mesmo canal fica numa linha só: a mais nova. `vezes` conta quantas ela juntou.
 * Os outros avisos ficam como estão, na mesma ordem.
 */
export function juntarBonus(lista) {
  const vistos = new Map();
  const saida = [];
  for (const a of lista ?? []) {
    if (a.tipo !== 'bonus') { saida.push(a); continue; }
    const chave = `${a.nick ?? ''}|${a.titulo}`;
    const antes = vistos.get(chave);
    if (antes) { antes.vezes++; continue; }
    const linha = { ...a, vezes: 1 };
    vistos.set(chave, linha);
    saida.push(linha);
  }
  return saida;
}
