// Regras do jogo que o hub e o app fazem você confirmar (1.2). Vêm dos Termos do PokeIdle (versão de 14/12/2026)
// e dos avisos do jogo. O texto é nosso, resumido; vale sempre o que está nos Termos.
// A versão é a do nosso texto: quando ele muda, os apps mostram as regras de novo para todos confirmarem.
export const REGRAS_VERSAO = '2026-12-26';

export const REGRAS = [
  { id: 'contas', titulo: 'Até 4 contas por pessoa', texto: 'Somando o PC e o celular. Na mesma rede, no máximo 4 contas conectadas ao mesmo tempo; mais de 4 no mesmo aparelho conta como multiconta.' },
  { id: 'vinculo', titulo: 'Grupo de Vínculo', texto: 'Suas contas precisam estar declaradas no Grupo de Vínculo do jogo (com o código enviado por e-mail).' },
  { id: 'vpn', titulo: 'Sem VPN, VPS ou proxy', texto: 'O jogo proíbe. O hub avisa quando percebe uma VPN ligada, mas não troca a sua rede.' },
  { id: 'captcha', titulo: 'Verificação de humano', texto: 'Quando o jogo pede, as ações da conta param até você confirmar no jogo. O hub nunca responde por você: ele avisa e espera.' },
  { id: 'punicao', titulo: 'O risco é seu', texto: 'Os Termos permitem automação com as mesmas regras de quem joga na mão, mas quem decide é a equipe do jogo. Nenhum app de fora garante que a sua conta não será punida.' },
  { id: 'lives', titulo: 'Lives da Twitch e da Kick', texto: 'Vêm desligadas. Os termos das duas proíbem acesso automatizado: se você ligar, os pontos ou a sua conta lá podem ser punidos.' },
  { id: 'oficial', titulo: 'Projeto não oficial', texto: 'Feito por um jogador. Não tem ligação com o PokeIdle nem com o Idle Hub/Deck oficial do jogo.' },
];

/** As regras já foram confirmadas nesta versão? */
export const regrasAceitas = (aceitas) => aceitas === REGRAS_VERSAO;

// Campos do cartão da conta (conexão leve): você escolhe o que aparece. Todos ligados até você desligar.
export const CAMPOS_CARTAO = [
  ['emCampo', 'Pokémon em campo'],
  ['nivel', 'Nível'],
  ['sessao', 'Sessão (tempo e ritmo)'],
  ['custos', 'Custos por hora'],
  ['depot', 'Depot e Coleção'],
];
export function normalizarCampos(c = {}) {
  return Object.fromEntries(CAMPOS_CARTAO.map(([k]) => [k, c?.[k] !== false]));
}
