// Onde a janela do hub abre: no lugar e no tamanho em que você a deixou, sempre dentro de uma tela que existe agora.
// Sem Electron, para dar para testar.

const inteiro = (v) => (Number.isFinite(Number(v)) && v !== null ? Math.round(Number(v)) : null);
const PEDACO = 120; // do topo da janela, o quanto precisa estar à vista para dar para arrastar

/** Lê o que ficou gravado. null: nada que sirva. */
export function lerLugar(bruto) {
  const [x, y, width, height] = ['x', 'y', 'width', 'height'].map((k) => inteiro(bruto?.[k]));
  if ([x, y, width, height].some((v) => v === null) || width < 100 || height < 100 || width > 20_000 || height > 20_000) return null;
  return { x, y, width, height, maximizada: bruto.maximizada === true };
}

// O topo da janela aparece em alguma tela? (o monitor pode ter sido desligado)
const aVista = (l, a) => Math.min(l.x + l.width, a.x + a.width) - Math.max(l.x, a.x) >= PEDACO && l.y >= a.y - 8 && l.y < a.y + a.height - 40;

/**
 * `telas`: a área livre de cada monitor (sem a barra de tarefas), com a principal primeiro.
 * Devolve { width, height, x?, y?, maximizada }. Sem x e y, o sistema centraliza.
 */
export function lugarDaJanela(salvo, telas, { padrao = [1440, 900], minimo = [660, 660] } = {}) {
  const principal = telas[0] ?? { x: 0, y: 0, width: padrao[0], height: padrao[1] };
  const caber = (v, max, min) => Math.max(min, Math.min(v, max));
  const l = lerLugar(salvo);
  const tela = l && telas.find((a) => aVista(l, a));
  if (!tela) {
    const de = l ?? { width: padrao[0], height: padrao[1], maximizada: false };
    return { width: caber(de.width, principal.width, minimo[0]), height: caber(de.height, principal.height, minimo[1]), maximizada: de.maximizada };
  }
  const width = caber(l.width, tela.width, minimo[0]);
  const height = caber(l.height, tela.height, minimo[1]);
  // Uma janela esticada por dois monitores fica como estava; as outras não passam da borda de baixo.
  return { width, height, x: l.x, y: Math.max(tela.y, Math.min(l.y, tela.y + tela.height - height)), maximizada: l.maximizada };
}
