// Com o prêmio do dia pronto, a Kick abre sozinha uma gaveta por cima da live ou do chat em janela estreita, e o que está
// atrás dela para de responder. O hub fecha essa gaveta com Esc, como você faria. Ele não pega o prêmio: isso é com você.
// Sem Electron: aqui fica a decisão, e o texto que roda na página da Kick.

export const PAUSA_DEPOIS_DO_CLIQUE_MS = 120_000; // você clicou há pouco? Pode ter aberto de propósito: não fecha
const OLHAR_MS = 5_000;
const TENTATIVAS = 4;

/** É a gaveta do prêmio diário? `texto`: o que está escrito nela. `temCampo`: login, senha, código ou busca. */
export function ehGavetaDoBau(texto, temCampo = false) {
  if (temCampo) return false;
  const t = String(texto ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  if (/pontos do canal|channel points|puntos del canal/.test(t)) return false; // o painel de pontos fica
  const diario = /\b(diari[oa]|daily)\b/.test(t);
  const semanal = /\b(semanal|weekly)\b/.test(t);
  const premio = /(resgat|reinicia|claim|resets?\b|reclama)/.test(t);
  return diario && (semanal || premio);
}

/** O que fazer agora com a janela de cima. `mexeuEm`: quando a pessoa clicou ou digitou na página (0 = nunca). */
export function deveFechar({ texto, temCampo, mexeuEm = 0, agora, tentativas = 0 }) {
  if (tentativas >= TENTATIVAS || !ehGavetaDoBau(texto, temCampo)) return false;
  return !mexeuEm || agora - mexeuEm > PAUSA_DEPOIS_DO_CLIQUE_MS;
}

/** O que roda na página da Kick: olha de 5 em 5 s e, só com a gaveta do prêmio por cima, aperta Esc. */
export function scriptDaGaveta() {
  return `(() => {
    if (window.__hubGaveta) return true;
    window.__hubGaveta = true;
    const PAUSA_DEPOIS_DO_CLIQUE_MS = ${PAUSA_DEPOIS_DO_CLIQUE_MS}, TENTATIVAS = ${TENTATIVAS};
    const ehGavetaDoBau = ${ehGavetaDoBau.toString()};
    const deveFechar = ${deveFechar.toString()};
    let mexeuEm = 0, tentativas = 0;
    for (const t of ['pointerdown', 'keydown']) addEventListener(t, (e) => { if (e.isTrusted) mexeuEm = Date.now(); }, true);
    const olhar = () => {
      const abertas = [...document.querySelectorAll('[role="dialog"], dialog[open]')];
      const cima = abertas[abertas.length - 1];
      if (!cima) { tentativas = 0; return; }
      const temCampo = !!cima.querySelector('input, textarea, select, [contenteditable="true"]');
      if (!deveFechar({ texto: cima.innerText, temCampo, mexeuEm, agora: Date.now(), tentativas })) return;
      tentativas++;
      cima.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true, cancelable: true }));
    };
    setInterval(olhar, ${OLHAR_MS});
    olhar();
    return true;
  })()`;
}
