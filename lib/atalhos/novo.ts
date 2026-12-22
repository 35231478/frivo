import { HREF_NOVO, type ItemNovo } from "@/lib/dashboard/visao-geral";
import type { Acao } from "@/lib/permissoes";

/**
 * Atalhos de teclado do menu Novo (paridade com o Conta Azul), em qualquer tela do painel: N e depois a letra do que
 * criar. Dois toques, e não Ctrl/Alt + letra, porque essas combinações já são do navegador e do sistema (Ctrl+N abre
 * janela, Alt+letra abre menu no Windows). Não valem com o foco num campo de texto (lá a letra é texto) nem com uma
 * janela aberta. Cada pessoa só tem o atalho do que pode criar (as mesmas exigências do botão Novo e das telas).
 * "?" mostra a lista. Regras puras; a escuta do teclado é components/layout/atalhos-teclado.
 */
export const TECLA_NOVO = "n";
/** Quanto tempo o N espera pela segunda tecla */
export const ESPERA_ATALHO_MS = 1500;

export const ATALHOS_NOVO: { item: ItemNovo; tecla: string; rotulo: string }[] = [
  { item: "os", tecla: "s", rotulo: "Ordem de serviço" },
  { item: "orcamento", tecla: "o", rotulo: "Orçamento" },
  { item: "receber", tecla: "r", rotulo: "Conta a receber" },
  { item: "pagar", tecla: "p", rotulo: "Conta a pagar" },
];

/** "N S": como o atalho aparece no menu e na lista */
export const textoAtalho = (item: ItemNovo) => {
  const a = ATALHOS_NOVO.find((x) => x.item === item);
  return a ? `${TECLA_NOVO.toUpperCase()} ${a.tecla.toUpperCase()}` : "";
};

/**
 * O que a pessoa pode criar, com as mesmas regras do Novo dos painéis: OS com Ordens › criar; orçamento com o módulo e
 * Orçamentos › criar; receita e despesa com Contas a receber / Fluxo de caixa (o `pode` da tela já responde "não" ao
 * perfil somente leitura).
 */
export function itensNovoPermitidos(p: (modulo: string, acao?: Acao) => boolean, temModulo: (m: string) => boolean): ItemNovo[] {
  const ok: Record<ItemNovo, boolean> = {
    os: p("ordens", "criar"),
    orcamento: temModulo("orcamentos") && p("orcamentos", "criar"),
    receber: p("financeiro", "contasReceber"),
    pagar: p("financeiro", "fluxoCaixa"),
  };
  return ATALHOS_NOVO.map((a) => a.item).filter((i) => ok[i]);
}

/** O foco está onde a letra é texto (campo, área de texto, lista de opções, conteúdo editável)? */
export function focoEmCampoDeTexto(el: { tagName?: string; type?: string; isContentEditable?: boolean } | null | undefined): boolean {
  if (!el?.tagName) return false;
  if (el.isContentEditable) return true;
  const tag = el.tagName.toUpperCase();
  if (tag === "TEXTAREA" || tag === "SELECT") return true;
  if (tag !== "INPUT") return false;
  return !["checkbox", "radio", "button", "submit", "reset", "range", "color", "file"].includes((el.type ?? "text").toLowerCase());
}

export interface TeclaAtalho { key: string; ctrlKey?: boolean; metaKey?: boolean; altKey?: boolean }

export type ResultadoAtalho = { esperando: number | null; acao: { tipo: "novo"; item: ItemNovo; href: string } | { tipo: "ajuda" } | null };

/**
 * Um toque de tecla: `esperando` é a hora do N ainda sem a segunda tecla (ou null). Devolve o novo estado e, quando
 * fecha um atalho, a ação. Qualquer combinação com Ctrl, ⌘ ou Alt é do navegador: passa direto.
 */
export function lerTecla(e: TeclaAtalho, esperando: number | null, agora: number, permitidos: ItemNovo[]): ResultadoAtalho {
  if (e.ctrlKey || e.metaKey || e.altKey) return { esperando: null, acao: null };
  const k = e.key.toLowerCase();
  const valendo = esperando !== null && agora - esperando <= ESPERA_ATALHO_MS;
  if (valendo) {
    const a = ATALHOS_NOVO.find((x) => x.tecla === k && permitidos.includes(x.item));
    if (a) return { esperando: null, acao: { tipo: "novo", item: a.item, href: HREF_NOVO[a.item] } };
    if (k === TECLA_NOVO) return { esperando: agora, acao: null };
    return { esperando: null, acao: null };
  }
  if (k === TECLA_NOVO && permitidos.length) return { esperando: agora, acao: null };
  if (e.key === "?") return { esperando: null, acao: { tipo: "ajuda" } };
  return { esperando: null, acao: null };
}
