/**
 * O MENU LATERAL (desktop): aberto ou fechado, lembrado POR USUÁRIO — a regra pura (a tela só aplica).
 *
 *  - O clique no botão FIXA: "aberto" ou "fechado". Fica lembrado (por usuário, no navegador).
 *  - Sem escolha feita: largo (≥ 1280 px) abre; estreito (notebook) começa recolhido para dar espaço à página.
 *  - Passar o mouse expande TEMPORARIAMENTE (por cima da página, sem empurrar nada) só quando o menu está recolhido
 *    sem que a pessoa tenha fechado de propósito. Quem clicou para fechar não vê o menu abrir sozinho.
 */
export type PreferenciaMenu = "aberto" | "fechado" | null;

export const LARGURA_MENU_AUTOMATICO = 1280;

export const chaveMenuLateral = (usuarioId: string) => `frivo:menu-lateral:${usuarioId}`;
/** A chave antiga (de antes de ser por usuário): "1" = recolhido; vale enquanto a pessoa não escolher de novo */
export const CHAVE_MENU_ANTIGA = "frivo:sidebar-recolhido";

export function lerPreferenciaMenu(valor: string | null, antiga: string | null = null): PreferenciaMenu {
  if (valor === "aberto" || valor === "fechado") return valor;
  if (antiga === "1") return "fechado";
  if (antiga === "0") return "aberto";
  return null;
}

export interface EstadoMenu {
  /** Ocupa a largura estreita (só ícones) na página */
  recolhido: boolean;
  /** Recolhido, mas aberto por cima pelo mouse (temporário) */
  expandidoPorHover: boolean;
}

export function estadoMenu(p: { preferencia: PreferenciaMenu; largura: number; hover: boolean }): EstadoMenu {
  if (p.preferencia === "aberto") return { recolhido: false, expandidoPorHover: false };
  if (p.preferencia === "fechado") return { recolhido: true, expandidoPorHover: false };
  const recolhido = p.largura < LARGURA_MENU_AUTOMATICO;
  return { recolhido, expandidoPorHover: recolhido && p.hover };
}

/**
 * O clique no botão: recolhido (inclusive aberto só pelo mouse) → fixa ABERTO; aberto → fixa FECHADO (e o mouse
 * deixa de abrir). Regra do portal do cliente (components/portal/portal-shell).
 */
export const preferenciaDoClique = (estado: EstadoMenu): Exclude<PreferenciaMenu, null> => (estado.recolhido ? "aberto" : "fechado");

/**
 * O MENU DO PAINEL (anotação do Edione, 07/12): abre sozinho quando o mouse passa e fecha quando sai; o botão FIXA
 * aberto, e clicar de novo solta (volta a abrir só com o mouse). Vale em qualquer largura de tela. A escolha fica
 * lembrada por usuário, na mesma chave de antes: quem tinha fixado aberto continua fixo; o resto começa solto.
 */
export type FixacaoMenu = "fixo" | "solto";

/** A escolha guardada no navegador; null = a pessoa nunca escolheu (vale o padrão, FIXACAO_PADRAO) */
export function lerFixacaoMenu(valor: string | null, antiga: string | null = null): FixacaoMenu | null {
  if (valor === "fixo" || valor === "aberto") return "fixo";
  if (valor === "solto" || valor === "fechado") return "solto";
  if (antiga === "0") return "fixo";
  if (antiga === "1") return "solto";
  return null;
}

/** O padrão de quem nunca escolheu: abre com o mouse */
export const FIXACAO_PADRAO: FixacaoMenu = "solto";

/**
 * A mesma escolha num cookie, só para o SERVIDOR já desenhar o menu certo (sem abrir e fechar ao carregar a página).
 * Vale só para o usuário que a gravou (o mesmo navegador pode ter outra pessoa logada depois).
 */
export const COOKIE_MENU_LATERAL = "frivo-menu-lateral";
export const valorCookieMenu = (usuarioId: string, fixacao: FixacaoMenu) => `${usuarioId}:${fixacao}`;
export function fixacaoDoCookie(valor: string | null | undefined, usuarioId: string): FixacaoMenu {
  const [id, f] = (valor ?? "").split(":");
  return id === usuarioId && (f === "fixo" || f === "solto") ? f : FIXACAO_PADRAO;
}

/** Fixo: sempre largo. Solto: só ícones, e largo por cima da página enquanto o mouse (ou o teclado) está nele */
export function estadoMenuDoPainel(p: { fixacao: FixacaoMenu; hover: boolean }): EstadoMenu {
  if (p.fixacao === "fixo") return { recolhido: false, expandidoPorHover: false };
  return { recolhido: true, expandidoPorHover: p.hover };
}

export const fixacaoDoClique = (atual: FixacaoMenu): FixacaoMenu => (atual === "fixo" ? "solto" : "fixo");

/** Esperas do mouse (ms): abrir depois de um instante (passar por cima a caminho da página não abre) e fechar sem piscar */
export const ESPERA_ABRIR_MENU = 120;
export const ESPERA_FECHAR_MENU = 250;

/** Tela larga sem mouse (o tablet deitado): o menu não abre sozinho, abre e fecha pelo toque */
export const TELA_SEM_MOUSE = "(hover: none) and (pointer: coarse)";
