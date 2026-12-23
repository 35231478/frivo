/**
 * Um desconto só, em R$ ou %, para a venda inteira (como no Conta Azul). O banco guarda um desconto por grupo (serviços e
 * produtos): o percentual é o mesmo nos dois; o valor é repartido na proporção dos subtotais. Regras puras.
 */
import type { TipoDesconto } from "@prisma/client";
import { repartir, round2, valorDesconto } from "@/lib/orcamentos/calculo";

export interface Desconto { valor: number; tipo: TipoDesconto }
export interface DescontoPorGrupo { descontoServicos: number; tipoDescontoServicos: TipoDesconto; descontoProdutos: number; tipoDescontoProdutos: TipoDesconto }

/** O desconto da venda nas duas colunas do banco */
export function repartirDesconto(d: Desconto, subtotalServicos: number, subtotalProdutos: number): DescontoPorGrupo {
  if (d.tipo === "PERCENTUAL") return { descontoServicos: d.valor, tipoDescontoServicos: "PERCENTUAL", descontoProdutos: d.valor, tipoDescontoProdutos: "PERCENTUAL" };
  const total = round2(subtotalServicos + subtotalProdutos);
  const [servicos, produtos] = total > 0 ? repartir(valorDesconto(total, d.valor, "VALOR"), [subtotalServicos, subtotalProdutos]) : [d.valor, 0];
  return { descontoServicos: servicos, tipoDescontoServicos: "VALOR", descontoProdutos: produtos, tipoDescontoProdutos: "VALOR" };
}

/**
 * O desconto gravado como um só, ou null quando serviços e produtos têm descontos diferentes (registro antigo): aí os dois
 * continuam como estão até a pessoa digitar um desconto novo, para abrir e salvar não mudar o total nem o ISS.
 */
export function descontoUnicoDe(g: DescontoPorGrupo, subtotalServicos: number, subtotalProdutos: number): Desconto | null {
  const s = Number(g.descontoServicos) || 0, p = Number(g.descontoProdutos) || 0;
  if (!s && !p) return { valor: 0, tipo: g.tipoDescontoServicos === "PERCENTUAL" && g.tipoDescontoProdutos === "PERCENTUAL" ? "PERCENTUAL" : "VALOR" };
  // Só um dos grupos tem itens: o desconto dele é o da venda
  if (!(subtotalProdutos > 0) && !(p > 0)) return { valor: s, tipo: g.tipoDescontoServicos };
  if (!(subtotalServicos > 0) && !(s > 0)) return { valor: p, tipo: g.tipoDescontoProdutos };
  if (g.tipoDescontoServicos !== g.tipoDescontoProdutos) return null;
  if (g.tipoDescontoServicos === "PERCENTUAL") return s === p ? { valor: s, tipo: "PERCENTUAL" } : null;
  const unico: Desconto = { valor: round2(s + p), tipo: "VALOR" };
  const r = repartirDesconto(unico, subtotalServicos, subtotalProdutos);
  return Math.abs(r.descontoServicos - s) < 0.005 && Math.abs(r.descontoProdutos - p) < 0.005 ? unico : null;
}
