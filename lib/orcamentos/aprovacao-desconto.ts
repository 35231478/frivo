/**
 * LIMITE DE DESCONTO no orçamento (decisão de 24/12/2026) — regra pura: a tela, as rotas e os testes usam a mesma.
 *
 * O perfil de acesso pode ter um "Limite de desconto (%)" (vazio = sem limite). Conta o desconto digitado (em R$ ou %, por
 * grupo ou por pavimento) MAIS o que ficou abaixo do preço de tabela no valor unitário MAIS, na proposta recorrente, o que
 * o valor combinado tirou do total dos itens (01/01), sobre a soma dos itens a preço de tabela. Acima do limite, o orçamento salva e fica "Desconto a aprovar": não vai ao cliente e não é aprovado até quem
 * tem Orçamentos › Aprovar desconto decidir. A situação da negociação (Rascunho, Enviado…) não muda.
 */
import { ajusteDosMateriais, type CobrancaMateriais, type MaterialOrcamento } from "@/lib/orcamentos/materiais";
import { round2, totalDoUnitario } from "@/lib/orcamentos/calculo";

export type SituacaoDesconto = "AGUARDANDO" | "APROVADO" | "RECUSADO";
export const ROTULO_DESCONTO: Record<SituacaoDesconto, string> = {
  AGUARDANDO: "Desconto a aprovar", APROVADO: "Desconto aprovado", RECUSADO: "Desconto recusado",
};
export const CLASSE_DESCONTO: Record<SituacaoDesconto, string> = {
  AGUARDANDO: "bg-atencao-claro text-atencao-texto", APROVADO: "bg-ok-claro text-ok-texto", RECUSADO: "bg-atrasado-claro text-atrasado-texto",
};
export const situacaoDoDesconto = (v: unknown): SituacaoDesconto | null =>
  (v === "AGUARDANDO" || v === "APROVADO" || v === "RECUSADO" ? v : null);

export const MOTIVO_RECUSA_DESCONTO_MAX = 500;

/** Por que o orçamento não vai ao cliente nem é aprovado (null = livre). Tela, lote, rota e link usam a mesma frase */
export function travaDoDesconto(o: { descontoAprovacao?: string | null }): string | null {
  if (o.descontoAprovacao === "AGUARDANDO") return "Desconto aguardando aprovação.";
  if (o.descontoAprovacao === "RECUSADO") return "Desconto recusado. Altere os itens ou o desconto e salve de novo.";
  return null;
}
/** O mesmo, para o `where` da gravação: só passa o orçamento que não está preso no desconto */
export const ONDE_DESCONTO_LIVRE = { OR: [{ descontoAprovacao: null }, { descontoAprovacao: "APROVADO" }] };

/* ───────── a conta ───────── */

const num = (v: unknown) => { const n = Number(v ?? 0); return Number.isFinite(n) ? n : 0; };
const cent = (v: number) => Math.round(v * 100);

/** Uma linha do orçamento com o preço de tabela dela (null = item sem cadastro ou sem preço: vale o digitado) */
export interface LinhaDoDesconto {
  quantidade: unknown;
  valorUnitario: unknown;
  valorTotal: unknown;
  tabela?: number | null;
  /** Só no serviço com materiais: o total da base (unitário × quantidade) e o total digitado à mão */
  valorBase?: unknown;
  valorManual?: boolean | null;
  /** O que os materiais (e os metros a mais) somaram */
  ajusteMateriais?: unknown;
  materiais?: readonly (Pick<MaterialOrcamento, "quantidade" | "quantidadePadrao" | "valorVendaUnit" | "comportamento"> & { tabela?: number | null })[] | null;
}

/** O que os materiais inclusos somariam a preço de tabela a mais do que somaram */
function abaixoNosMateriais(l: LinhaDoDesconto, regra?: CobrancaMateriais | null): number {
  return round2((l.materiais ?? []).reduce((s, m) => {
    if (!m.tabela || m.tabela <= 0) return s;
    const somou = ajusteDosMateriais([m as MaterialOrcamento], regra);
    return s + Math.max(0, ajusteDosMateriais([{ ...m, valorVendaUnit: m.tabela } as MaterialOrcamento], regra) - somou);
  }, 0));
}

/** Quanto a linha ficou abaixo da tabela, em R$. Preço acima da tabela não compensa o de outra linha */
export function abaixoDaTabela(l: LinhaDoDesconto, regra?: CobrancaMateriais | null): number {
  const q = num(l.quantidade), total = round2(num(l.valorTotal));
  const tabela = l.tabela && l.tabela > 0 ? totalDoUnitario(q, l.tabela) : null;
  const comMateriais = l.valorBase != null && (l.materiais?.length ?? 0) > 0;
  if (!comMateriais) {
    if (tabela == null || cent(num(l.valorUnitario)) >= cent(l.tabela!)) return 0;
    return round2(Math.max(0, tabela - total));
  }
  const nosMateriais = abaixoNosMateriais(l, regra);
  // Total digitado à mão: compara com o que a tabela daria, com os materiais
  if (l.valorManual) {
    if (tabela == null) return 0;
    return round2(Math.max(0, tabela + num(l.ajusteMateriais) + nosMateriais - total));
  }
  const base = round2(num(l.valorBase));
  const unitario = q > 0 ? base / q : 0;
  const naBase = tabela == null || cent(unitario) >= cent(l.tabela!) ? 0 : Math.max(0, tabela - base);
  return round2(naBase + nosMateriais);
}

export interface ContaDoDesconto {
  /** A soma dos itens a preço de tabela (o que está acima dela conta pelo digitado) */
  bruto: number;
  /** O desconto digitado, em R$ */
  digitado: number;
  /** O que ficou abaixo da tabela nos preços unitários, em R$ */
  abaixoTabela: number;
  /** Na proposta recorrente: o que o valor combinado ficou abaixo do total dos itens, em R$ */
  combinado: number;
  /** digitado + abaixoTabela + combinado */
  total: number;
  /** total ÷ bruto, em % (4 casas) */
  percentual: number;
}

/** `valorCombinado`: o valor da cobrança da proposta recorrente (0 ou vazio = vale o total dos itens). Acima do total, não compensa */
export function contaDoDesconto(linhas: readonly LinhaDoDesconto[], descontoDigitado: unknown, regra?: CobrancaMateriais | null, valorCombinado?: unknown): ContaDoDesconto {
  const abaixoTabela = round2(linhas.reduce((s, l) => s + abaixoDaTabela(l, regra), 0));
  const itens = linhas.reduce((s, l) => s + num(l.valorTotal), 0);
  const bruto = round2(itens + abaixoTabela);
  const digitado = round2(Math.max(0, num(descontoDigitado)));
  const combinado = num(valorCombinado) > 0 ? round2(Math.max(0, itens - digitado - num(valorCombinado))) : 0;
  const total = round2(digitado + abaixoTabela + combinado);
  const percentual = bruto > 0 ? Math.min(100, Math.round((total / bruto) * 1_000_000) / 10_000) : 0;
  return { bruto, digitado, abaixoTabela, combinado, total, percentual };
}

/**
 * O desconto passa deste percentual? Compara em centavos e também em % com 2 casas, para o arredondamento de vários grupos
 * não prender quem deu exatamente o limite.
 */
export function passaDoPercentual(c: ContaDoDesconto, limite: number | null | undefined): boolean {
  if (limite == null || c.bruto <= 0) return false;
  return cent(c.total) > cent(round2((c.bruto * limite) / 100)) && round2(c.percentual) > round2(limite);
}

/**
 * O que acontece ao salvar:
 *  - MANTEM: nada de valor mudou, ou mudou sem passar do que já foi aprovado;
 *  - LIVRE: dentro do limite de quem salva;
 *  - AGUARDANDO: acima do limite.
 */
export function decisaoAoSalvar(p: {
  mudou: boolean; situacao: SituacaoDesconto | null; aprovadoPct: number | null; conta: ContaDoDesconto; limite: number | null;
}): "MANTEM" | "LIVRE" | "AGUARDANDO" {
  if (!p.mudou) return "MANTEM";
  if (p.situacao === "APROVADO" && p.aprovadoPct != null && !passaDoPercentual(p.conta, p.aprovadoPct)) return "MANTEM";
  return passaDoPercentual(p.conta, p.limite) ? "AGUARDANDO" : "LIVRE";
}

/** Por que esta pessoa não decide este desconto (null = decide) */
export function motivoNaoDecide(o: { situacao: SituacaoDesconto | null; pedidoPorId: string | null }, quem: { id: string; podeAprovar: boolean; administrador: boolean }): string | null {
  if (!quem.podeAprovar) return "Sem permissão para aprovar desconto. Fale com o administrador.";
  if (o.situacao !== "AGUARDANDO") return "Este desconto não está aguardando aprovação.";
  if (o.pedidoPorId === quem.id && !quem.administrador) return "Quem pediu o desconto não aprova o próprio pedido.";
  return null;
}

/* ───────── textos ───────── */

/** 12.5 → "12,5%"; 5 → "5%" */
export const pctBR = (v: unknown) => `${num(v).toLocaleString("pt-BR", { maximumFractionDigits: 2 })}%`;
