/* global $, esc, semAcento, abrirDialogo, executarAcao, abrirPrefs, dados, irParaConta */
// Ctrl K: procura uma tela, uma opção das Preferências ou uma conta pelo nome, e abre direto.
// A lista sai da própria tela (barra lateral e Preferências), então o que entrar lá aparece aqui sozinho.
(() => {
  const dialogo = $('procura');
  const campo = $('procura-texto');
  const lista = $('procura-lista');
  const MAX = 8;
  // Outros nomes que as pessoas usam para a mesma tela.
  const APELIDOS = {
    'caca:xp': 'hunt farm mapa', 'caca:shiny': 'hunt brilhante', 'conta:estoque': 'pocao pokebola revive comprar reabastecer loja',
    'conta:bolsa': 'mochila itens inventario drop', 'conta:relogios': 'timer prey boost', poder: 'calculadora iv nota duelo evoluir', pvp: 'ranqueada tabuleiro equipe batalha luta adversario', auto: 'autoball autopotion',
    'precos:meus': 'precificador valor vender quanto vale', 'precos:simular': 'taxa', mercado: 'market itens', 'mercado-auto': 'sniper snipe regra', pontos: 'twitch kick lives saldo',
    atividade: 'avisos notificacoes historico log', voto: 'votar diamante', monitor: 'memoria cpu', prefs: 'configuracoes ajustes opcoes tema', galeria: 'shinies colecao', registro: 'log',
    'financas:extrato': 'ouro gasto dinheiro', novidades: 'versao changelog', problema: 'erro bug suporte',
  };
  let indice = [];
  let achados = [];
  let marcado = 0;

  function montar() {
    const telas = [...document.querySelectorAll('#lat-lista [data-acao]')].map((b) => {
      const grupo = b.closest('.lat-itens')?.getAttribute('aria-label') ?? '';
      const nome = (b.getAttribute('aria-label') ?? b.textContent).trim();
      return { nome, onde: grupo, texto: `${nome} ${grupo} ${APELIDOS[b.dataset.acao] ?? ''}`, abrir: () => executarAcao(b.dataset.acao) };
    });
    const opcoes = [...document.querySelectorAll('#prefs-conteudo .prefs-secao')].flatMap((sec) => {
      const titulo = sec.querySelector('h3')?.textContent.trim() ?? '';
      const ir = () => irParaSecao(sec.dataset.secao);
      const nomes = [...sec.querySelectorAll('label.prefs-linha')].map((l) => [...l.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent).join(' ').replace(/\s+/g, ' ').trim()).filter((t) => t.length > 3);
      return [{ nome: titulo, onde: 'Preferências', texto: `${titulo} preferencias`, abrir: ir }, ...[...new Set(nomes)].map((n) => ({ nome: n, onde: 'Preferências', parte: titulo, texto: `${n} ${titulo}`, abrir: ir }))];
    });
    const temas = [...document.querySelectorAll('#prefs-tema .tema-op')].map((b) => ({ nome: b.textContent.trim(), onde: 'Preferências', parte: 'Aparência', texto: `tema cor ${b.textContent}`, abrir: () => irParaSecao('aparencia') }));
    const contas = (dados?.contas ?? []).map((c) => ({ nome: c.nick, onde: 'Conta', texto: `${c.nick} conta`, proprio: true, abrir: () => irParaConta(c.nick) }));
    const vistos = new Set();
    return [...contas, ...telas, ...opcoes, ...temas].map((x) => ({ ...x, busca: semAcento(x.texto), chave: semAcento(x.nome) }))
      .filter((x) => { const k = `${x.nome}|${x.onde}|${x.parte ?? ''}`; if (!x.nome || vistos.has(k)) return false; vistos.add(k); return true; });
  }
  async function irParaSecao(secao) {
    await abrirPrefs();
    document.querySelector(`#prefs-nav [data-ir="${secao}"]`)?.click();
  }

  // Todas as palavras precisam bater. Vem primeiro quem começa pelo que foi digitado, depois o nome, depois o resto.
  function filtrar(q) {
    const termos = semAcento(q).split(/\s+/).filter(Boolean);
    if (!termos.length) return indice.slice(0, MAX);
    const nota = (x) => (x.chave.startsWith(termos[0]) ? 0 : x.chave.split(/\s+/).some((p) => p.startsWith(termos[0])) ? 1 : x.chave.includes(termos[0]) ? 2 : 3);
    return indice.filter((x) => termos.every((t) => x.busca.includes(t))).map((x, i) => [nota(x), i, x]).sort((a, b) => a[0] - b[0] || a[1] - b[1]).slice(0, MAX).map((x) => x[2]);
  }
  function desenhar() {
    achados = filtrar(campo.value);
    marcado = Math.min(marcado, Math.max(0, achados.length - 1));
    lista.innerHTML = achados.map((x, i) => `<li role="option" id="procura-op-${i}" data-i="${i}" aria-selected="${i === marcado}"><b${x.proprio ? ' translate="no"' : ''}>${esc(x.nome)}</b><small><span>${esc(x.onde)}</span>${x.parte ? ` › <span>${esc(x.parte)}</span>` : ''}</small></li>`).join('');
    lista.hidden = !achados.length;
    $('procura-nada').hidden = achados.length > 0;
    if (achados.length) campo.setAttribute('aria-activedescendant', `procura-op-${marcado}`); else campo.removeAttribute('aria-activedescendant');
  }
  function escolher(i) {
    const x = achados[i];
    if (!x) return;
    dialogo.close();
    x.abrir();
  }

  window.abrirProcura = () => {
    indice = montar();
    campo.value = '';
    marcado = 0;
    desenhar();
    abrirDialogo(dialogo);
    campo.focus();
  };
  campo.addEventListener('input', () => { marcado = 0; desenhar(); });
  campo.addEventListener('keydown', (e) => {
    const passo = { ArrowDown: 1, ArrowUp: -1 }[e.key];
    if (passo && achados.length) { e.preventDefault(); marcado = (marcado + passo + achados.length) % achados.length; desenhar(); }
    if (e.key === 'Enter') { e.preventDefault(); escolher(marcado); }
  });
  lista.addEventListener('click', (e) => { const li = e.target.closest('[data-i]'); if (li) escolher(Number(li.dataset.i)); });
  $('procura-fechar').addEventListener('click', () => dialogo.close());
  dialogo.addEventListener('close', () => window.hub.sobreposicao(!!document.querySelector('dialog[open]')));
})();
