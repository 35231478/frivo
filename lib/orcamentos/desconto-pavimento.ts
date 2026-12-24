/**
 * Desconto por pavimento (regra pura, a mesma na tela, no servidor, no link e no PDF):
 *  - cada pavimento tem o desconto dele, em R$ ou %, sobre a soma dos itens dele (serviços e produtos, antes do ISS);
 *  - o desconto da venda vale sobre o que sobra depois dos descontos dos pavimentos;
 *  - a soma vai para as duas colunas de sempre (desconto dos serviços e dos produtos, em R$), que são o que a fatura, a
 *    nota e a comissão leem: nada muda para elas. Aqui fica guardado só como o desconto foi composto.
 */
import type { TipoDesconto } from "@prisma/client";
import { repartir, round2, totalDoItem, valorDesconto, type ItemCalculo, type PartesDosServicos } from "@/lib/orcamentos/calculo";
import { repartirDesconto, type Desconto, type DescontoPorGrupo } from "@/lib/orcamentos/desconto-unico";
import { grupoDaLinha, mesmoNome, type DoGrupo } from "@/lib/orcamentos/grupos";

export interface DescontoDoPavimento extends Desconto { pavimento: string }
export interface DescontosPorPavimento { pavimentos: DescontoDoPavimento[]; geral: Desconto }

const lerDesconto = (v: unknown): Desconto => {
  const d = (v ?? {}) as { valor?: unknown; tipo?: unknown }, valor = Number(d.valor);
  return { valor: Number.isFinite(valor) && valor > 0 ? round2(valor) : 0, tipo: (d.tipo === "PERCENTUAL" ? "PERCENTUAL" : "VALOR") as TipoDesconto };
};

/** O que está gravado (ou veio no corpo); null = o orçamento não tem desconto por pavimento */
export function lerDescontosPorPavimento(v: unknown): DescontosPorPavimento | null {
  const d = v as { pavimentos?: unknown; geral?: unknown } | null;
  if (!d || typeof d !== "object" || !Array.isArray(d.pavimentos)) return null;
  const pavimentos: DescontoDoPavimento[] = [];
  for (const p of d.pavimentos) {
    const { pavimento } = grupoDaLinha({ pavimento: (p as { pavimento?: string } | null)?.pavimento });
    const desconto = lerDesconto(p);
    if (pavimento && desconto.valor > 0 && !pavimentos.some((x) => mesmoNome(x.pavimento, pavimento))) pavimentos.push({ pavimento, ...desconto });
  }
  return pavimentos.length ? { pavimentos, geral: lerDesconto(d.geral) } : null;
}

export type LinhaComGrupo = ItemCalculo & DoGrupo;
/** O desconto de um pavimento em R$, e quanto dele é de serviço e de produto */
export interface ParteDoDesconto { pavimento: string; valor: number; servicos: number; produtos: number }
export interface DescontoRepartido {
  /** Só os que têm itens: o pavimento que saiu da lista não desconta nada */
  gravar: DescontosPorPavimento | null;
  partes: ParteDoDesconto[];
  /** O desconto da venda, sobre o que sobra */
  geral: { servicos: number; produtos: number };
  colunas: DescontoPorGrupo;
}

const soma = (itens: readonly ItemCalculo[]) => round2(itens.reduce((s, it) => s + totalDoItem(it), 0));

export function repartirPorPavimento(d: DescontosPorPavimento, servicos: readonly LinhaComGrupo[], produtos: readonly LinhaComGrupo[]): DescontoRepartido {
  const gravados: DescontoDoPavimento[] = [], partes: ParteDoDesconto[] = [];
  for (const p of d.pavimentos) {
    const doPavimento = (l: LinhaComGrupo) => mesmoNome(grupoDaLinha(l).pavimento, p.pavimento);
    const linhas = [servicos.filter(doPavimento), produtos.filter(doPavimento)];
    if (!(p.valor > 0) || !linhas.some((l) => l.length)) continue;
    gravados.push(p);
    const [s, pr] = linhas.map(soma);
    const valor = valorDesconto(round2(s + pr), p.valor, p.tipo);
    const [ds, dp] = valor > 0 ? repartir(valor, [s, pr]) : [0, 0];
    partes.push({ pavimento: p.pavimento, valor, servicos: ds, produtos: dp });
  }
  const dosPavimentos = { servicos: round2(partes.reduce((s, p) => s + p.servicos, 0)), produtos: round2(partes.reduce((s, p) => s + p.produtos, 0)) };
  const sobra = { servicos: round2(soma(servicos) - dosPavimentos.servicos), produtos: round2(soma(produtos) - dosPavimentos.produtos) };
  const g = repartirDesconto(d.geral, sobra.servicos, sobra.produtos);
  const geral = { servicos: valorDesconto(sobra.servicos, g.descontoServicos, g.tipoDescontoServicos), produtos: valorDesconto(sobra.produtos, g.descontoProdutos, g.tipoDescontoProdutos) };
  return {
    gravar: gravados.length ? { pavimentos: gravados, geral: d.geral } : null, partes, geral,
    // Sem nenhum pavimento com desconto, o da venda continua como foi digitado (R$ ou %)
    colunas: gravados.length
      ? { descontoServicos: round2(dosPavimentos.servicos + geral.servicos), tipoDescontoServicos: "VALOR", descontoProdutos: round2(dosPavimentos.produtos + geral.produtos), tipoDescontoProdutos: "VALOR" }
      : g,
  };
}

/** O desconto de cada pavimento como o documento mostra, e o da venda à parte */
export interface DescontosNoDocumento { porPavimento: { pavimento: string; valor: number }[]; geral: number }
/** O desconto por pavimento gravado, já repartido; null = o orçamento não tem */
export function descontosGravados(v: unknown, servicos: readonly LinhaComGrupo[], produtos: readonly LinhaComGrupo[]): DescontoRepartido | null {
  const d = lerDescontosPorPavimento(v), r = d && repartirPorPavimento(d, servicos, produtos);
  return r?.gravar ? r : null;
}

/** O desconto dos serviços aberto como foi digitado, para o documento do cliente (calculo › versaoCliente) */
export function partesDosServicos(r: DescontoRepartido, servicos: readonly LinhaComGrupo[], produtos: readonly LinhaComGrupo[]): PartesDosServicos {
  const g = r.gravar!, doPavimento = (l: LinhaComGrupo, pavimento: string) => mesmoNome(grupoDaLinha(l).pavimento, pavimento);
  return {
    pavimentos: r.partes.map((p, i) => ({
      valor: p.servicos, tipo: g.pavimentos[i].tipo, percentual: g.pavimentos[i].valor,
      linhas: servicos.flatMap((l, k) => (doPavimento(l, p.pavimento) ? [k] : [])),
      produtos: { subtotal: soma(produtos.filter((l) => doPavimento(l, p.pavimento))), desconto: p.produtos },
    })),
    geral: { valor: r.geral.servicos, tipo: g.geral.tipo, percentual: g.geral.valor },
  };
}

/**
 * O que o documento mostra: `servicos` são as partes do desconto dos serviços, na ordem dos pavimentos e com o da venda por
 * último (o documento do cliente embute o ISS); sem elas, as próprias partes. Os produtos não têm imposto embutido.
 */
export function descontosNoDocumento(r: DescontoRepartido, servicos: readonly number[] = [...r.partes.map((p) => p.servicos), r.geral.servicos]): DescontosNoDocumento {
  return { porPavimento: r.partes.map((x, i) => ({ pavimento: x.pavimento, valor: round2(servicos[i] + x.produtos) })), geral: round2(servicos[r.partes.length] + r.geral.produtos) };
}
