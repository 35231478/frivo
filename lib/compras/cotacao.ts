/**
 * Frente F, item 3: COTAÇÃO DE COMPRA (as regras puras; o servidor em lib/compras/cotacao-server).
 *
 * O pedido de compra pede cotação a vários fornecedores (uma cotação por fornecedor, com um preço por item). Cada
 * fornecedor responde pelo link sem login (/cotacao/<token>), ou o comprador digita a resposta. A tela compara os
 * preços (o menor de cada item e o menor total) e o comprador escolhe uma: o pedido fica com aquele fornecedor e os
 * preços dele, e as outras cotações ficam descartadas.
 */
import { round2 as r2 } from "@/lib/arredondar";
import { saudacao } from "@/lib/mensagens/saudacao";
import { z } from "zod";
import { pode, type Permissoes } from "@/lib/permissoes";

export type SituacaoCotacao = "AGUARDANDO" | "RESPONDIDA" | "ESCOLHIDA" | "DESCARTADA";
export const LABEL_SITUACAO_COTACAO: Record<SituacaoCotacao, string> = {
  AGUARDANDO: "Aguardando resposta",
  RESPONDIDA: "Respondida",
  ESCOLHIDA: "Escolhida",
  DESCARTADA: "Descartada",
};

export const MAX_FORNECEDORES_COTACAO = 10;

/** Número com vírgula ou ponto ("12,50", "1.234,5", 12.5); vazio = null */
const numeroOuVazio = z.preprocess((v) => {
  if (v === "" || v === null || v === undefined) return null;
  if (typeof v === "number") return v;
  const t = String(v).trim();
  if (!t) return null;
  return Number(t.includes(",") ? t.replace(/\./g, "").replace(",", ".") : t);
}, z.number({ invalid_type_error: "Valor inválido. Confira o campo." }).finite("Valor inválido. Confira o campo.").min(0, "O valor não pode ser negativo. Informe zero ou mais.").max(10_000_000, "Valor muito alto.").nullable());

const dataOuVazio = z.preprocess((v) => (v === "" || v === undefined ? null : v), z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Data inválida. Confira o dia, o mês e o ano.").nullable());

/** A resposta (pelo link do fornecedor ou digitada pelo comprador) */
export const respostaCotacaoSchema = z.object({
  precos: z.array(z.object({
    pedidoItemId: z.string().min(1).max(64),
    valorUnitario: numeroOuVazio,
    disponivel: z.boolean().default(true),
    observacao: z.string().trim().max(300).nullable().optional(),
  })).min(1).max(500),
  prazoEntregaDias: z.preprocess((v) => (v === "" || v === undefined || v === null ? null : Number(v)), z.number().int("Prazo em dias inteiros.").min(0).max(365, "Prazo muito longo.").nullable()),
  validadeEm: dataOuVazio,
  frete: numeroOuVazio,
  condicaoPagamento: z.string().trim().max(200).nullable().optional(),
  observacao: z.string().trim().max(1000).nullable().optional(),
  /** Só no link público: quem respondeu pelo fornecedor */
  respondente: z.string().trim().max(120).nullable().optional(),
});
export type RespostaCotacao = z.infer<typeof respostaCotacaoSchema>;

/** Uma resposta só vale com pelo menos um preço (ou um item marcado sem estoque) */
export function erroDaResposta(r: Pick<RespostaCotacao, "precos">): string | null {
  const algum = r.precos.some((p) => !p.disponivel || p.valorUnitario != null);
  return algum ? null : "Informe o preço de pelo menos um item.";
}

export interface ItemCotado { id: string; descricao: string; quantidade: number; unidade: string }
export interface PrecoCotado { pedidoItemId: string; valorUnitario: number | null; disponivel: boolean }
export interface CotacaoComparavel { id: string; situacao: SituacaoCotacao; frete: number | null; precos: PrecoCotado[] }


/** O total de uma cotação: soma de preço × quantidade dos itens com preço, mais o frete; e quantos itens ela cobre */
export function totalDaCotacao(itens: readonly ItemCotado[], c: Pick<CotacaoComparavel, "frete" | "precos">) {
  let total = 0; let cobertos = 0;
  for (const i of itens) {
    const p = c.precos.find((x) => x.pedidoItemId === i.id);
    if (p && p.disponivel && p.valorUnitario != null) { total += r2(p.valorUnitario * i.quantidade); cobertos++; }
  }
  return { total: r2(total + (c.frete ?? 0)), cobertos, completa: cobertos === itens.length };
}

/**
 * A comparação: para cada item, a(s) cotação(ões) com o menor preço; e a cotação de menor total entre as que cobrem
 * todos os itens (sem nenhuma completa, a de menor total entre as que cobrem mais itens). Só entram as respondidas
 * (e a escolhida).
 */
export function compararCotacoes(itens: readonly ItemCotado[], cotacoes: readonly CotacaoComparavel[]) {
  const validas = cotacoes.filter((c) => c.situacao === "RESPONDIDA" || c.situacao === "ESCOLHIDA");
  const menorPorItem = new Map<string, string[]>();
  for (const i of itens) {
    let menor = Infinity; let ids: string[] = [];
    for (const c of validas) {
      const p = c.precos.find((x) => x.pedidoItemId === i.id);
      if (!p || !p.disponivel || p.valorUnitario == null) continue;
      if (p.valorUnitario < menor - 1e-9) { menor = p.valorUnitario; ids = [c.id]; } else if (Math.abs(p.valorUnitario - menor) < 1e-9) ids.push(c.id);
    }
    menorPorItem.set(i.id, ids);
  }
  const totais = validas.map((c) => ({ id: c.id, ...totalDaCotacao(itens, c) }));
  const maxCobertos = Math.max(0, ...totais.map((t) => t.cobertos));
  const candidatas = totais.filter((t) => t.cobertos === maxCobertos && t.cobertos > 0);
  const melhor = candidatas.sort((a, b) => a.total - b.total)[0]?.id ?? null;
  return { menorPorItem, totais: new Map(totais.map((t) => [t.id, t])), melhor };
}

/** A cotação pode ser respondida (link ou digitada)? Só aguardando ou já respondida, e com o pedido em aberto */
export const cotacaoAberta = (situacao: string, pedidoEncerrado: boolean) =>
  !pedidoEncerrado && (situacao === "AGUARDANDO" || situacao === "RESPONDIDA");

/** Dá para escolher a respondida, e também a que ficou de fora na escolha anterior (o fornecedor escolhido desistiu) */
export const podeEscolherCotacao = (c: { situacao: string; respondidaEm: unknown }) =>
  c.situacao === "RESPONDIDA" || (c.situacao === "DESCARTADA" && !!c.respondidaEm);

/** A mensagem para o fornecedor (WhatsApp ou e-mail), com o link da resposta */
export function mensagemCotacao(p: { numero: string; empresa: string; link: string; prazo?: string | null; contato?: string | null }): string {
  return [
    `${saudacao(p.contato)} ${p.empresa} pede cotação do pedido ${p.numero}.`,
    p.prazo ? `Prazo: ${p.prazo}.` : null,
    `Responda pelo link: ${p.link}`,
  ].filter(Boolean).join(" ");
}

/** Pedir, digitar, escolher e descartar cotação: Compras › Gerenciar ou o comprador designado do pedido */
export function podeCotarPedido(user: { id: string; role?: string; permissoes?: unknown }, pedido: { compradorId: string | null }): boolean {
  return pode(user.permissoes as Permissoes, "compras", "gerenciar", user.role) || pedido.compradorId === user.id;
}
