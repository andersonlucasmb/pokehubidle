/* global $, esc, inteiro, tabela, trocarHTML, dados, contaAtual, icPkFluido, icShiny, seloP5, ltDoNome, abrirDialogo */
// Simulador de times do PvP ranqueado: o seu time, o adversário, a chance, a melhor posição e as trocas que mais ajudam.
// Quem faz a conta é o processo principal (src/pvp.js). Nada aqui muda o seu time no jogo.
(() => {
  const dialogo = $('pvp');
  const MAX = 5;
  const CAPRICHO = [['comum', 'Comum'], ['bom', 'Bom'], ['otimo', 'Ótimo']];
  let lista = null; // { nick, pokemons, especies }
  let meu = []; // ids
  let rival = []; // { speciesId, level, capricho, zmove }
  let casas = null; // posição escolhida; null: a do jogo
  let escolhido = null; // o pokémon marcado no tabuleiro
  let aba = 'times';
  let luta = null; // a última resposta
  let extra = { posicao: null, trocas: null }; // buscas já feitas para estes times
  let fazendo = null;
  let pedido = 0;
  let espera = null;

  const por = (html) => { const el = $('pvp-parte'); trocarHTML(el, html); if (el.paginador && !el.paginador.barra.isConnected) el.append(el.paginador.barra); };
  const pct = (v) => (v <= 0.03 ? 'até 3%' : v >= 0.97 ? '97% ou mais' : `${inteiro(v * 100)}%`);
  const retrato = (p) => icPkFluido([...(p.looktypes ?? []), ltDoNome(p.nome)]);

  async function abrir() {
    abrirDialogo(dialogo);
    const contas = dados?.contas ?? [];
    $('pvp-conta').innerHTML = contas.map((c) => `<option value="${esc(c.nick)}" translate="no">${esc(c.nick)}</option>`).join('');
    $('pvp-conta').value = lista?.nick ?? contaAtual ?? contas[0]?.nick ?? '';
    $('pvp-conta-campo').hidden = contas.length < 2;
    await carregar();
  }
  async function carregar() {
    trocarHTML($('pvp-placar'), '');
    por('<div class="caca-estado">Carregando seus pokémon e o catálogo do jogo…</div>');
    const r = await window.hub.poderLista($('pvp-conta').value || null);
    if (!r?.ok) { por(`<div class="caca-estado">${esc(r?.erro ?? 'Não deu para carregar agora.')}</div>`); return; }
    const outra = lista?.nick !== r.nick;
    lista = r;
    if (outra || !meu.length) {
      meu = r.pokemons.filter((p) => p.papel).concat(r.pokemons.filter((p) => !p.papel)).slice(0, MAX).map((p) => p.id);
      casas = null;
    } else meu = meu.filter((id) => r.pokemons.some((p) => String(p.id) === String(id)));
    // Um adversário de partida: parecido com o seu time, para você trocar.
    if (!rival.length) rival = meu.map((id) => r.pokemons.find((p) => String(p.id) === String(id))).map((p) => ({ speciesId: r.especies.find((e) => e.nome === p.nome)?.id ?? r.especies[0]?.id, level: p.nivel, capricho: 'bom', zmove: false }));
    calcular();
  }
  const mudou = () => { extra = { posicao: null, trocas: null }; clearTimeout(espera); espera = setTimeout(calcular, 120); };

  async function calcular(fazer = 'luta') {
    clearTimeout(espera);
    const n = ++pedido;
    fazendo = fazer;
    desenhar();
    const r = await window.hub.pvpSimular({ nick: lista?.nick, meu, rival, casas, fazer });
    if (n !== pedido || !dialogo.open) return;
    fazendo = null;
    luta = r;
    if (r?.ok && fazer === 'posicao') extra.posicao = r.posicao;
    if (r?.ok && fazer === 'trocas') extra.trocas = r.trocas ?? [];
    desenhar();
  }

  // ---------- as partes ----------
  function placar() {
    if (!luta?.ok) { trocarHTML($('pvp-placar'), luta?.erro ? `<p class="caca-nota fica">${esc(luta.erro)}</p>` : '<p class="caca-nota fica">Simulando as lutas…</p>'); return; }
    const c = luta.chance;
    trocarHTML($('pvp-placar'), `<div class="caca-resumo"><div><span class="rotulo">Sua chance</span><b class="${c >= 0.55 ? 'pd-sobe' : c <= 0.45 ? 'pd-desce' : ''}">${pct(c)}</b><span class="rotulo">em ${inteiro(luta.lutas)} lutas simuladas</span></div>
      <div><span class="rotulo">Duração média</span><b>${inteiro(luta.segundos)} s</b></div>
      <div><span class="rotulo">Quem mais bate em você</span><b translate="no">${esc([...luta.rival].sort((a, b) => b.dano - a.dano)[0].nome)}</b></div></div>
      ${luta.comTipos ? '' : '<p class="caca-nota fica">Sem a tabela de tipos do jogo nesta conexão: a vantagem de tipo ficou de fora.</p>'}`);
  }
  const resultado = (p, total) => (p ? `<span class="pv-num" title="Parte do dano do time">${total > 0 ? inteiro((p.dano / total) * 100) : 0}% do dano</span><span class="pv-num" title="Em quantas lutas termina de pé">de pé em ${inteiro(p.dePe * 100)}%</span>` : '');
  const PARTES = {
    times() {
      const usados = new Set(meu.map(String));
      const soma = (l) => (l ?? []).reduce((t, p) => t + p.dano, 0);
      const opcoes = (atual) => lista.pokemons.filter((p) => String(p.id) === String(atual) || !usados.has(String(p.id))).map((p) => `<option value="${esc(p.id)}"${String(p.id) === String(atual) ? ' selected' : ''} translate="no">${esc(p.nome)} nv ${inteiro(p.nivel)}${p.shiny ? ' ✨' : ''}</option>`).join('');
      const linhasMeu = meu.map((id, i) => `<li class="pv-linha"><select data-pv-meu="${i}" aria-label="Seu ${i + 1}º pokémon">${opcoes(id)}</select><button type="button" class="botao-pequeno" data-pv-tirar="meu:${i}" aria-label="Tirar o ${i + 1}º do seu time">Tirar</button><div class="pv-res">${resultado(luta?.meu?.[i], soma(luta?.meu))}</div></li>`);
      const linhasRival = rival.map((r, i) => `<li class="pv-linha"><input type="text" list="pv-especies" data-pv-campo="${i}:especie" value="${esc(lista.especies.find((e) => e.id === r.speciesId)?.nome ?? '')}" aria-label="Espécie do ${i + 1}º do adversário" autocomplete="off" translate="no">
        <input type="text" inputmode="numeric" class="pv-nivel" data-pv-campo="${i}:level" value="${inteiro(r.level)}" aria-label="Nível do ${i + 1}º do adversário" autocomplete="off">
        <select data-pv-campo="${i}:capricho" aria-label="Qualidade do ${i + 1}º do adversário">${CAPRICHO.map(([k, n]) => `<option value="${k}"${r.capricho === k ? ' selected' : ''}>${n}</option>`).join('')}</select>
        <label class="pv-z" title="Ele tem Z-Move do tipo dele"><input type="checkbox" data-pv-campo="${i}:zmove"${r.zmove ? ' checked' : ''}> Z</label>
        <button type="button" class="botao-pequeno" data-pv-tirar="rival:${i}" aria-label="Tirar o ${i + 1}º do adversário">Tirar</button><div class="pv-res">${resultado(luta?.rival?.[i], soma(luta?.rival))}</div></li>`);
      return `<div class="pv-times"><section><h3 class="conta-sub">Seu time</h3><ul class="pv-lista">${linhasMeu.join('')}</ul>${meu.length < MAX && lista.pokemons.length > meu.length ? '<button type="button" class="botao-pequeno" data-pv-mais="meu">+ Pokémon</button>' : ''}</section>
        <section><h3 class="conta-sub">Adversário</h3><ul class="pv-lista">${linhasRival.join('')}</ul>${rival.length < MAX ? '<button type="button" class="botao-pequeno" data-pv-mais="rival">+ Pokémon</button>' : ''}</section></div>
        <datalist id="pv-especies">${lista.especies.map((e) => `<option value="${esc(e.nome)}">`).join('')}</datalist>
        <p class="caca-nota">Copie do jogo a espécie e o nível de cada um do adversário. IV e qualidade dele não aparecem: Comum, Bom e Ótimo são a sua estimativa.</p>`;
    },
    posicao() {
      if (!luta?.ok) return '<div class="caca-estado">Escolha os times primeiro.</div>';
      const linhas = [...new Set(luta.tabuleiro.map((c) => c.fileira))];
      const naCasa = (l, casa) => l.findIndex((p) => p.casa === casa);
      const cel = (c, dele) => {
        const i = naCasa(dele ? luta.rival : luta.meu, c.casa);
        const p = i >= 0 ? (dele ? luta.rival : luta.meu)[i] : null;
        if (dele) return `<span class="pv-casa pv-dele"${p ? ` title="${esc(p.nome)} (posição provável)"` : ''}>${p ? retrato(p) : ''}</span>`;
        return `<button type="button" class="pv-casa${p ? ' pv-tem' : ''}" data-pv-casa="${c.casa}" aria-pressed="${escolhido != null && i === escolhido}" aria-label="Fileira ${c.fileira + 1}, casa ${c.coluna + 1}${p ? `: ${esc(p.nome)}, alcance ${p.alcance}` : ', vazia'}">${p ? `${retrato(p)}<i>${p.alcance}</i>` : ''}</button>`;
      };
      const fila = (f, dele) => { const l = luta.tabuleiro.filter((c) => c.fileira === f); return `<div class="pv-fila">${(dele ? [...l].reverse() : l).map((c) => cel(c, dele)).join('')}</div>`; };
      const r = extra.posicao;
      return `<div class="pv-mesa"><div class="pv-tabuleiro" role="group" aria-label="Tabuleiro"><span class="rotulo">Adversário (posição provável)</span>${[...linhas].reverse().map((f) => fila(f, true)).join('')}<span class="pv-meio" aria-hidden="true"></span>${linhas.map((f) => fila(f, false)).join('')}<span class="rotulo">Seu time</span></div>
        <div class="pv-lado"><p>Clique num pokémon seu e depois na casa nova. O número é o alcance dele, em casas.</p>
          <div class="prefs-acoes"><button type="button" class="botao botao-claro" id="pv-achar"${fazendo ? ' disabled' : ''}>${fazendo === 'posicao' ? 'Procurando…' : 'Achar a melhor posição'}</button><button type="button" class="botao" id="pv-padrao"${casas ? '' : ' disabled'}>Voltar à do jogo</button></div>
          ${r ? (r.mudou ? `<p><b>Achei uma melhor:</b> de ${pct(r.antes)} para <b class="pd-sobe">${pct(r.depois)}</b>. Ela já está no tabuleiro; para valer, arrume igual no jogo.</p>` : '<p>Nenhuma posição testada melhora pelo menos 3 pontos. Contra este time, o que muda a luta são as trocas.</p>') : ''}
          <p class="caca-nota">O adversário também escolhe a posição dele. A conta usa quatro jeitos prováveis de ele arrumar o time.</p></div></div>`;
    },
    trocas() {
      if (!luta?.ok) return '<div class="caca-estado">Escolha os times primeiro.</div>';
      const t = extra.trocas;
      const linhas = (t ?? []).map((x, i) => `<tr><td>Sai <b translate="no">${esc(x.sai.nome)}</b></td><td>Entra <b translate="no">${esc(x.entra.nome)}</b> nv ${inteiro(x.entra.nivel)}${x.entra.shiny ? ` ${icShiny()}` : ''}${seloP5(x.entra)}</td><td class="n">${pct(x.chance)}</td><td class="n"><button type="button" class="botao-pequeno" data-pv-trocar="${i}">Simular</button></td></tr>`);
      return `<p>Testa os seus pokémon de fora no lugar de cada um do time, contra este adversário.</p>
        <div class="prefs-acoes"><button type="button" class="botao botao-claro" id="pv-trocas"${fazendo ? ' disabled' : ''}>${fazendo === 'trocas' ? 'Testando…' : 'Procurar trocas'}</button></div>
        ${t ? (linhas.length ? tabela(['Sai', 'Entra', { t: 'Chance', n: true }, ''], linhas, '') : '<div class="caca-estado">Nenhuma troca melhora pelo menos 3 pontos.</div>') : ''}`;
    },
    como() {
      return `<ul class="prefs-regras">
        <li>As fórmulas de status, dano, nível, recarga e alcance, e as casas do tabuleiro, são as que o jogo publica.</li>
        <li>O jogo não publica em quem cada um bate primeiro. A conta divide as lutas entre três jeitos possíveis.</li>
        <li>Conferida com 32 partidas ranqueadas de verdade, acertou o vencedor em 25. Os ajustes saíram dessas mesmas partidas: em outras, espere acertar um pouco menos.</li>
        <li>As habilidades de espécie que agem durante a luta (queimar, congelar, cavar) entram de forma aproximada. As auras que um aliado passa para o outro ficam de fora.</li>
        <li>Bônus de guild, de ginásio e de evento também ficam de fora.</li></ul>
        <p class="caca-nota">É uma estimativa para comparar times e posições, não uma previsão do resultado. Nada aqui muda o seu time no jogo nem fala com ele.</p>`;
    },
  };
  function desenhar() {
    for (const b of $('pvp-abas').querySelectorAll('[data-pv-aba]')) { const sim = b.dataset.pvAba === aba; b.setAttribute('aria-selected', String(sim)); b.tabIndex = sim ? 0 : -1; }
    placar();
    if (!lista) return;
    // Quem está digitando não perde o lugar quando a conta chega.
    const foco = document.activeElement?.dataset?.pvCampo ?? null;
    const cursor = foco && document.activeElement.selectionStart != null ? document.activeElement.selectionStart : null;
    const texto = foco && document.activeElement.type === 'text' ? document.activeElement.value : null;
    por(PARTES[aba]());
    const el = foco ? $('pvp-parte').querySelector(`[data-pv-campo="${foco}"]`) : null;
    if (el) { if (texto !== null) el.value = texto; el.focus(); if (cursor !== null) try { el.setSelectionRange(cursor, cursor); } catch { /* campo sem cursor */ } }
  }

  // ---------- cliques e teclas ----------
  const parte = $('pvp-parte');
  parte.addEventListener('change', (e) => {
    if (e.target.dataset.pvMeu != null) { meu[Number(e.target.dataset.pvMeu)] = lista.pokemons.find((p) => String(p.id) === e.target.value)?.id ?? meu[0]; mudou(); }
    if (e.target.dataset.pvCampo) lerCampo(e.target, true);
  });
  parte.addEventListener('input', (e) => { if (e.target.dataset.pvCampo && e.target.type === 'text') lerCampo(e.target, false); });
  function lerCampo(el, fim) {
    const [i, campo] = el.dataset.pvCampo.split(':');
    const r = rival[Number(i)];
    if (!r) return;
    let v = null;
    if (campo === 'especie') v = lista.especies.find((x) => x.nome.toLowerCase() === el.value.trim().toLowerCase())?.id ?? null;
    else if (campo === 'level') { const n = window.lerInteiroDigitado(el.value.trim()); v = n >= 1 ? Math.min(20_000, n) : null; } else v = campo === 'zmove' ? el.checked : el.value;
    if (v == null) { if (fim) el.setAttribute('aria-invalid', 'true'); return; } // não deu para ler: fica o último valor bom
    el.removeAttribute('aria-invalid');
    const chave = campo === 'especie' ? 'speciesId' : campo;
    if (r[chave] === v) return;
    r[chave] = v;
    mudou();
  }
  parte.addEventListener('click', (e) => {
    const tirar = e.target.closest('[data-pv-tirar]');
    if (tirar) { const [de, i] = tirar.dataset.pvTirar.split(':'); const l = de === 'meu' ? meu : rival; if (l.length > 1) { l.splice(Number(i), 1); if (de === 'meu') casas = null; mudou(); } }
    const mais = e.target.closest('[data-pv-mais]');
    if (mais?.dataset.pvMais === 'meu') { const p = lista.pokemons.find((x) => !meu.some((id) => String(id) === String(x.id))); if (p) { meu.push(p.id); casas = null; mudou(); } }
    if (mais?.dataset.pvMais === 'rival') { rival.push({ ...rival.at(-1) }); mudou(); }
    const casa = e.target.closest('[data-pv-casa]');
    if (casa) moverPara(Number(casa.dataset.pvCasa));
    if (e.target.closest('#pv-achar')) calcular('posicao').then(() => { if (extra.posicao?.mudou) { const r = extra.posicao; casas = r.casas; calcular().then(() => { extra.posicao = r; desenhar(); }); } });
    if (e.target.closest('#pv-padrao')) { casas = null; extra.posicao = null; calcular(); }
    if (e.target.closest('#pv-trocas')) calcular('trocas');
    const troca = e.target.closest('[data-pv-trocar]');
    if (troca) { const x = extra.trocas[Number(troca.dataset.pvTrocar)]; meu = meu.map((id) => (String(id) === String(x.sai.id) ? x.entra.id : id)); aba = 'times'; mudou(); }
  });
  function moverPara(c) {
    const i = luta.meu.findIndex((p) => p.casa === c);
    if (escolhido == null) { if (i >= 0) { escolhido = i; desenhar(); } return; }
    const novas = luta.meu.map((p) => p.casa);
    if (i >= 0) novas[i] = novas[escolhido]; // casa ocupada: os dois trocam de lugar
    novas[escolhido] = c;
    escolhido = null;
    casas = novas;
    extra.posicao = null;
    calcular();
  }
  $('pvp-abas').addEventListener('click', (e) => { const b = e.target.closest('[data-pv-aba]'); if (b) { aba = b.dataset.pvAba; escolhido = null; desenhar(); } });
  $('pvp-conta').addEventListener('change', () => { meu = []; carregar(); });
  $('pvp-fechar').addEventListener('click', () => dialogo.close());
  dialogo.addEventListener('close', () => { pedido++; window.hub.sobreposicao(!!document.querySelector('dialog[open]')); });

  window.paginar(parte, { dentro: true });
  window.abrirSimuladorPvp = abrir;
})();
