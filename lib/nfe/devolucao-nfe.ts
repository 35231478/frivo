/**
 * NF-e de devolução de venda: o que é PURO. A mercadoria volta para a empresa com uma nota de ENTRADA dela mesma
 * (finalidade 4), que cita a nota devolvida e repete os itens dela, com o CFOP de entrada correspondente.
 *
 * O CFOP de entrada a tela PEDE, item a item: a empresa não tem onde configurá-lo e o sistema não inventa. A tabela
 * abaixo só diz qual é o usual para o CFOP da venda. Só homologação nesta fase.
 */
import { ratearPor } from "@/lib/nfe/nota-nfe";
import { totalDaConta } from "@/lib/arredondar";
import { ehAvulsa } from "@/lib/nfe/avulsa-nfe";

export const NATUREZA_DEVOLUCAO = "Devolução de venda";
export const ORIGEM_DEVOLUCAO = "DEVOLUCAO";

/** Do CFOP da venda ao da devolução de venda, dentro (1xxx), fora (2xxx) e exterior (3xxx) */
const CFOP_DEVOLUCAO: Record<string, string> = {
  // produção do estabelecimento
  ...Object.fromEntries(["5101", "5103", "5105", "5109", "5111", "5113", "5116", "5118", "5122"].map((c) => [c, "1201"])),
  ...Object.fromEntries(["6101", "6103", "6105", "6107", "6109", "6111", "6113", "6116", "6118", "6122"].map((c) => [c, "2201"])),
  // mercadoria comprada para revenda
  ...Object.fromEntries(["5102", "5104", "5106", "5110", "5112", "5114", "5115", "5117", "5119", "5120", "5123"].map((c) => [c, "1202"])),
  ...Object.fromEntries(["6102", "6104", "6106", "6108", "6110", "6112", "6114", "6115", "6117", "6119", "6120", "6123"].map((c) => [c, "2202"])),
  // com substituição tributária
  "5401": "1410", "5402": "1410", "6401": "2410", "6402": "2410",
  "5403": "1411", "5405": "1411", "6403": "2411", "6404": "2411",
  // ativo imobilizado e exterior
  "5551": "1553", "6551": "2553", "7101": "3201", "7102": "3202",
};
/** O CFOP de entrada usual para o da venda (só para mostrar ao lado do campo); null = não há um usual */
export const cfopUsual = (cfop: string): string | null => CFOP_DEVOLUCAO[cfop] ?? null;

/** O CFOP informado serve? Entrada (1, 2 ou 3), no mesmo destino da venda (5 → 1, 6 → 2, 7 → 3). null = serve */
export function erroDoCfop(cfopVenda: string, cfop: string | null | undefined): string | null {
  const c = (cfop ?? "").trim();
  if (!c) return "informe o CFOP de entrada.";
  const comeco = { "5": "1", "6": "2", "7": "3" }[cfopVenda[0]];
  if (!/^[123]\d{3}$/.test(c) || (comeco && c[0] !== comeco)) return `o CFOP de entrada tem 4 números e começa com ${comeco ?? "1, 2 ou 3"}.`;
  return null;
}

/** PIS e COFINS: a situação de saída (01 a 49) vira a de entrada (98, outras operações de entrada); 99 segue 99 */
export const cstDaDevolucao = (cst: string) => (/^(0[1-9]|[1-4]\d)$/.test(cst) ? "98" : cst);

export interface NotaDevolvivel {
  status: string; finalidade: number; entrada: boolean; chave: string | null; cancelamentoStatus: string | null;
  /** De onde a nota saiu; a avulsa não é venda */
  origem?: string | null;
}
type Pode = { ok: true } | { ok: false; motivo: string };

/** A nota aceita devolução agora? */
export function podeDevolverNfe(n: NotaDevolvivel): Pode {
  if (ehAvulsa(n.origem)) return { ok: false, motivo: "Só a nota de venda tem devolução de venda." };
  if (n.status !== "CONCLUIDO") return { ok: false, motivo: "Só a nota emitida pode ser devolvida." };
  if (n.entrada || n.finalidade === 4) return { ok: false, motivo: "Esta nota já é uma devolução." };
  if (n.cancelamentoStatus === "PENDENTE") return { ok: false, motivo: "A nota tem um cancelamento em andamento." };
  if (!/^\d{44}$/.test(n.chave ?? "")) return { ok: false, motivo: "A nota está sem a chave de acesso. Atualize a situação." };
  return { ok: true };
}

/** O item da nota original, pela posição nela (`ordem`): é por ela que a devolução encontra o item que devolve */
export interface ItemOriginal { ordem: number; descricao: string; cfop: string; quantidade: number; valorUnitario: number; valorTotal: number; valorFrete: number; valorDesconto: number }
export interface ItemDevolvivel { ordem: number; descricao: string; quantidade: number; devolvida: number; disponivel: number; valorUnitario: number; cfopVenda: string; cfopUsual: string | null }

const q4 = (v: number) => Math.round(v * 10_000) / 10_000;

/** O que ainda dá para devolver de cada item, descontado o das devoluções em transmissão ou emitidas */
export function itensDevolviveis(itens: readonly ItemOriginal[], devolvidos: readonly { ordem: number; quantidade: number }[]): ItemDevolvivel[] {
  return itens.map((i) => {
    const devolvida = q4(devolvidos.filter((d) => d.ordem === i.ordem).reduce((s, d) => s + d.quantidade, 0));
    return {
      ordem: i.ordem, descricao: i.descricao, quantidade: i.quantidade, devolvida, disponivel: q4(Math.max(i.quantidade - devolvida, 0)),
      valorUnitario: i.valorUnitario, cfopVenda: i.cfop, cfopUsual: cfopUsual(i.cfop),
    };
  });
}

export interface PedidoDevolucao { ordem: number; quantidade: number; cfop?: string | null }

/** O que está errado no pedido, quantidades e CFOP (null = pode emitir) */
export function erroDoPedido(itens: readonly ItemDevolvivel[], pedido: readonly PedidoDevolucao[]): string | null {
  const comQtd = pedido.filter((p) => p.quantidade !== 0);
  if (!comQtd.length) return "Informe a quantidade devolvida.";
  if (new Set(comQtd.map((p) => p.ordem)).size !== comQtd.length) return "Item repetido na devolução.";
  for (const p of comQtd) {
    const i = itens.find((x) => x.ordem === p.ordem);
    if (!i) return "Um dos itens não é desta nota. Abra a devolução de novo.";
    if (!Number.isFinite(p.quantidade) || p.quantidade < 0) return `${i.descricao}: informe uma quantidade válida.`;
    if (q4(p.quantidade) > i.disponivel) return `${i.descricao}: dá para devolver até ${i.disponivel.toLocaleString("pt-BR", { maximumFractionDigits: 4 })}.`;
    const cfop = erroDoCfop(i.cfopVenda, p.cfop);
    if (cfop) return `${i.descricao}: ${cfop}`;
  }
  return null;
}

/**
 * Frete e desconto da parte devolvida, na proporção do valor do item. A última devolução de um item leva o que sobrou
 * dele, para a soma das devoluções fechar com a nota original.
 */
export function valoresDevolvidos(i: ItemOriginal, quantidade: number, jaDevolvido: { quantidade: number; valorTotal: number; valorFrete: number; valorDesconto: number }) {
  const r2 = (v: number) => Math.round(v * 100) / 100;
  if (q4(jaDevolvido.quantidade + quantidade) >= i.quantidade) {
    return {
      valorTotal: r2(i.valorTotal - jaDevolvido.valorTotal), valorFrete: r2(Math.max(i.valorFrete - jaDevolvido.valorFrete, 0)),
      valorDesconto: r2(Math.max(i.valorDesconto - jaDevolvido.valorDesconto, 0)),
    };
  }
  const parte = (v: number) => ratearPor([quantidade * 100, (i.quantidade - quantidade) * 100], v)[0];
  return { valorTotal: totalDaConta(quantidade, i.valorUnitario), valorFrete: parte(i.valorFrete), valorDesconto: parte(i.valorDesconto) };
}
