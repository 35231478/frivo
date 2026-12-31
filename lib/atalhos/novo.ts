import { HREF_NOVO, type ItemNovo } from "@/lib/dashboard/visao-geral";
import type { Acao } from "@/lib/permissoes";
import { podePerfilFornecedor } from "@/lib/clientes/perfis";

/**
 * Atalhos de teclado do menu Novo (paridade com o Conta Azul), em qualquer tela do painel: Alt + a letra do que criar,
 * como no "Novo registro" do Conta Azul (mesmas letras onde o item existe lá: Alt+R receita, Alt+D despesa, Alt+O
 * orçamento, Alt+V venda, Alt+L cliente, Alt+B contrato, Alt+F fornecedor, Alt+X produto, Alt+Q serviço, Alt+P compra de produto, Alt+T transferência; só do Frivo:
 * a OS é Alt+S, o equipamento Alt+E e o colaborador Alt+C). No Mac é Option + a letra: vale a TECLA física (e.code), porque
 * Option+letra digita outro caractere (Option+R = ®). Ctrl+Alt (o AltGr do Windows) é de digitar: passa direto.
 * Também vale N e depois a letra (dois toques), para quem tem o Alt preso pelo navegador ou pelo sistema.
 * Não valem com o foco num campo de texto (lá a tecla é texto) nem com uma janela aberta. Cada pessoa só tem o atalho do
 * que pode criar (as mesmas exigências do botão Novo e das telas). "?" mostra a lista. Regras puras; a escuta do teclado
 * é components/layout/atalhos-teclado.
 */
export const TECLA_NOVO = "n";
/** Quanto tempo o N espera pela segunda tecla */
export const ESPERA_ATALHO_MS = 1500;

export const ATALHOS_NOVO: { item: ItemNovo; tecla: string; rotulo: string }[] = [
  { item: "os", tecla: "s", rotulo: "Ordem de serviço" },
  { item: "orcamento", tecla: "o", rotulo: "Orçamento" },
  { item: "venda", tecla: "v", rotulo: "Venda" },
  { item: "cliente", tecla: "l", rotulo: "Cliente" },
  { item: "equipamento", tecla: "e", rotulo: "Equipamento" },
  { item: "contrato", tecla: "b", rotulo: "Contrato" },
  { item: "colaborador", tecla: "c", rotulo: "Colaborador" },
  { item: "fornecedor", tecla: "f", rotulo: "Fornecedor" },
  { item: "produto", tecla: "x", rotulo: "Produto" },
  { item: "servico", tecla: "q", rotulo: "Serviço" },
  { item: "compra", tecla: "p", rotulo: "Compra de produto" },
  { item: "receber", tecla: "r", rotulo: "Receita" },
  { item: "pagar", tecla: "d", rotulo: "Despesa" },
];

/** A transferência entre contas (Alt+T, como no Conta Azul): abre a gaveta do botão Novo, e não uma tela */
export const TECLA_TRANSFERENCIA = "t";
export const podeTransferir = (p: (modulo: string, acao?: Acao) => boolean, temModulo: (m: string) => boolean) => temModulo("financeiro") && p("financeiro", "fluxoCaixa");

/** "Alt+S": como o atalho aparece no menu e na lista (como no Conta Azul) */
export const textoAtalho = (item: ItemNovo) => {
  const a = ATALHOS_NOVO.find((x) => x.item === item);
  return a ? `Alt+${a.tecla.toUpperCase()}` : "";
};
/** "N S": o mesmo atalho em dois toques */
export const textoAtalhoDoisToques = (item: ItemNovo) => {
  const a = ATALHOS_NOVO.find((x) => x.item === item);
  return a ? `${TECLA_NOVO.toUpperCase()} ${a.tecla.toUpperCase()}` : "";
};

/**
 * O que a pessoa pode criar, com as mesmas regras do Novo dos painéis: OS com Ordens › criar; orçamento com o módulo e
 * Orçamentos › criar; fornecedor, produto e serviço como nos cadastros deles; compra com Compras › gerenciar; receita e despesa com Contas a receber / Fluxo de caixa (o `pode` da tela já responde "não" ao
 * perfil somente leitura).
 */
export function itensNovoPermitidos(p: (modulo: string, acao?: Acao) => boolean, temModulo: (m: string) => boolean): ItemNovo[] {
  const ok: Record<ItemNovo, boolean> = {
    os: p("ordens", "criar"),
    orcamento: temModulo("orcamentos") && p("orcamentos", "criar"),
    // A venda avulsa já nasce aprovada: pede também Orçamentos › aprovar, como a Nova venda da lista
    venda: temModulo("orcamentos") && p("orcamentos", "criar") && p("orcamentos", "aprovar"),
    cliente: p("clientes", "criar"),
    equipamento: temModulo("equipamentos") && p("equipamentos", "criar"),
    colaborador: p("equipes", "gerenciar"),
    fornecedor: podePerfilFornecedor((m, a) => p(m, a)),
    contrato: temModulo("contratos") && p("contratos", "criar"),
    produto: p("configuracoes", "gerenciar"),
    servico: p("configuracoes", "gerenciar"),
    compra: temModulo("compras") && p("compras", "gerenciar"),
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

/**
 * A letra de um Alt + letra pela tecla física (no Mac, Option+R digita ®), ou "" quando não é Alt + letra (com Ctrl,
 * ⌘ ou AltGr é do navegador ou de digitar). Serve ao Nova ▾ do extrato (Alt+R, Alt+D, Alt+T).
 */
export function letraComAlt(e: TeclaAtalho): string {
  if (!e.altKey || e.ctrlKey || e.metaKey) return "";
  return /^Key([A-Z])$/.exec(e.code ?? "")?.[1]?.toLowerCase() ?? (e.key.length === 1 ? e.key.toLowerCase() : "");
}

/**
 * A tecla é da tela, não do atalho? Com o foco num campo de texto (a letra é texto) ou com uma janela aberta (a tecla é
 * dela); a tecla presa (repeat) ou já tratada também não abre nada. A mesma regra do atalho geral e do Nova ▾ do
 * extrato (prova de 22/12: o Alt+R digitado na busca do extrato abria a Nova receita).
 */
export function teclaDaTela(e: { defaultPrevented?: boolean; repeat?: boolean }, doc: Pick<Document, "activeElement" | "querySelector">): boolean {
  return !!e.defaultPrevented || !!e.repeat || focoEmCampoDeTexto(doc.activeElement as HTMLElement | null) || !!doc.querySelector('[aria-modal="true"]');
}

export interface TeclaAtalho { key: string; code?: string; ctrlKey?: boolean; metaKey?: boolean; altKey?: boolean }

export type ResultadoAtalho = { esperando: number | null; acao: { tipo: "novo"; item: ItemNovo; href: string } | { tipo: "ajuda" } | null };

/**
 * Um toque de tecla: `esperando` é a hora do N ainda sem a segunda tecla (ou null). Devolve o novo estado e, quando
 * fecha um atalho, a ação. Alt + letra (só Alt, pela tecla física) abre direto; o resto com Ctrl, ⌘ ou Alt é do
 * navegador ou de digitar (AltGr = Ctrl+Alt): passa direto.
 */
export function lerTecla(e: TeclaAtalho, esperando: number | null, agora: number, permitidos: ItemNovo[]): ResultadoAtalho {
  if (e.altKey && !e.ctrlKey && !e.metaKey) {
    const letra = /^Key([A-Z])$/.exec(e.code ?? "")?.[1]?.toLowerCase() ?? (e.key.length === 1 ? e.key.toLowerCase() : "");
    const a = ATALHOS_NOVO.find((x) => x.tecla === letra && permitidos.includes(x.item));
    return { esperando: null, acao: a ? { tipo: "novo", item: a.item, href: HREF_NOVO[a.item] } : null };
  }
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
