// Conferência dos módulos de fórmulas baixados do pokeidle.io antes de rodar.
//
// Isto é só o alarme; quem segura de verdade é o cercado (cercado.js), onde os módulos rodam isolados. Ele barra o que nenhum módulo de fórmula do jogo precisa e que um arquivo trocado
// no servidor usaria primeiro: módulos do Node/Electron, endereços de fora e a ponte nativa do celular.

export const SITE_DO_JOGO = 'https://pokeidle.io';

const ESPECIFICADOR = /(?:\bfrom\s*|\bimport\s*(?:\(\s*)?)(['"`])([^'"`\n]+)\1/g;
const DO_NODE = /^(?:node:|data:|blob:|file:|https?:)|^(?:assert|buffer|child_process|cluster|crypto|dgram|dns|electron|fs|http|http2|https|inspector|module|net|os|path|process|repl|stream|timers|tls|tty|url|util|v8|vm|worker_threads|ws|zlib)(?:\/|$)/;
const PROIBIDOS = /\b(?:child_process|worker_threads|getBuiltinModule|createRequire|mainModule|_linkedBinding|ipcRenderer|ipcMain|androidBridge|messageHandlers)\b|\bCapacitor\s*\??\.|\bprocess\s*\.\s*(?:binding|dlopen|kill|exit)\b/;
// Comentários de linha inteira ficam fora da conferência (um texto explicando não é código).
// Linha a linha, em tempo proporcional ao tamanho: um arquivo feito para travar a conferência não trava.
function semComentarios(t) {
  const saida = [];
  let dentro = false;
  for (const linha of t.split(/\r\n|[\n\r\u2028\u2029]/)) {
    let resto = linha;
    if (!dentro) {
      const limpa = linha.trimStart();
      if (limpa.startsWith('//')) continue;
      if (!limpa.startsWith('/*')) { saida.push(linha); continue; }
      dentro = true;
      resto = limpa.slice(2);
    }
    const fim = resto.indexOf('*/');
    if (fim < 0) continue;
    dentro = false;
    saida.push(resto.slice(fim + 2));
  }
  return saida.join('\n');
}
// Os módulos do jogo têm dezenas de KB; um muito maior que isso não é um deles.
export const TAMANHO_MAX = 2 * 1024 * 1024;

/** Motivo para não rodar o módulo, ou null. */
export function motivoParaRecusar(texto) {
  if (String(texto ?? '').length > TAMANHO_MAX) return 'arquivo grande demais';
  const t = semComentarios(String(texto ?? ''));
  for (const m of t.matchAll(ESPECIFICADOR)) if (DO_NODE.test(m[2])) return `importa "${m[2].slice(0, 40)}"`;
  const p = PROIBIDOS.exec(t);
  return p ? `usa "${p[0].slice(0, 40)}"` : null;
}

/** Lança se o módulo não deve rodar. */
export function conferirModulo(texto, caminho) {
  const motivo = motivoParaRecusar(texto);
  if (motivo) throw Object.assign(new Error(`${caminho}: recusado por segurança (${motivo})`), { recusado: true });
}

/** A resposta veio mesmo do site do jogo (sem redirecionar para fora)? Sem `url` (testes), passa. */
export const veioDoJogo = (resposta) => {
  if (!resposta?.url) return true;
  try { return new URL(resposta.url).origin === SITE_DO_JOGO; } catch { return false; }
};
