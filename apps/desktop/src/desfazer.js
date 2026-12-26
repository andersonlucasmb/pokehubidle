// Limpar com volta: guarda o que saiu por alguns segundos. Sem Electron e sem disco: fechou o hub, não volta mais.
export const VOLTA_MS = 10_000;

export class Desfazer {
  constructor({ ms = VOLTA_MS, agora = () => Date.now() } = {}) { this.ms = ms; this.agora = agora; this.guardado = null; }

  guardar(lista) { this.guardado = lista.length ? { lista, ate: this.agora() + this.ms } : null; return lista.length; }

  /** A lista de volta, junto com o que chegou depois (mais novo primeiro). null: passou da hora ou já voltou. */
  voltar(atual, max) {
    const g = this.guardado;
    this.guardado = null;
    if (!g || this.agora() > g.ate) return null;
    return [...atual, ...g.lista].sort((a, b) => b.em - a.em).slice(0, max);
  }
}
