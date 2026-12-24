/**
 * Os itens do orçamento aprovado no contrato que nasce dele: os serviços e os produtos com a quantidade e o valor de lá,
 * e o desconto como desconto do contrato. O total líquido é sempre o do orçamento. Puro (servidor e testes).
 */
import { round2 } from "@/lib/orcamentos/calculo";
import { MAX_ITENS_CONTRATO, subtotalDoItem, totaisDoContrato, type ItemContrato } from "@/lib/contratos/itens";

type Linha = { descricao: string; quantidade: unknown; valorUnitario: unknown; valorTotal: unknown };
export interface OrcamentoComItens {
  codigo: string;
  totalGeral: unknown;
  servicos: readonly (Linha & { servicoId: string | null })[];
  produtos: readonly Linha[];
  despesas?: readonly Linha[];
}
export interface ItensDoOrcamento { itens: ItemContrato[]; desconto: number | null }

/** O valor da linha é o total dela: material do serviço e valor digitado não saem de quantidade × unitário */
function itemDaLinha(l: Linha, servicoId: string | null): ItemContrato {
  const total = round2(Number(l.valorTotal) || 0);
  const quantidade = Number(l.quantidade) || 1;
  for (const valorUnitario of [Number(l.valorUnitario) || 0, round2(total / quantidade)]) {
    const it = { servicoId, descricao: l.descricao, quantidade, valorUnitario };
    if (subtotalDoItem(it) === total) return it;
  }
  return { servicoId, descricao: quantidade === 1 ? l.descricao : `${l.descricao} (${quantidade.toLocaleString("pt-BR")})`, quantidade: 1, valorUnitario: total };
}

export function itensDoOrcamentoNoContrato(o: OrcamentoComItens): ItensDoOrcamento {
  const total = round2(Number(o.totalGeral) || 0);
  if (total <= 0) return { itens: [], desconto: null };
  const itens = [
    ...o.servicos.map((s) => itemDaLinha(s, s.servicoId)),
    ...[...o.produtos, ...(o.despesas ?? [])].map((p) => itemDaLinha(p, null)),
  ];
  const soma = totaisDoContrato(itens, { tipo: null, valor: null }).itens;
  // Falta valor (imposto somado no total) ou são itens demais: uma linha só, com o total, como sempre foi
  if (!itens.length || itens.length > MAX_ITENS_CONTRATO || soma < total) {
    return { itens: [{ servicoId: null, descricao: `Orçamento ${o.codigo}`, quantidade: 1, valorUnitario: total }], desconto: null };
  }
  return { itens, desconto: round2(soma - total) || null };
}

/**
 * Os itens da proposta de contrato no contrato que nasce dela, só quando eles somam exatamente o valor da cobrança
 * combinado (senão o valor mensal foi outro, e os itens não explicam a cobrança). null = item único, como antes.
 */
export function itensDaPropostaNoContrato(o: OrcamentoComItens & { valorMensal: unknown }): ItemContrato[] | null {
  const { itens, desconto } = itensDoOrcamentoNoContrato(o);
  return itens.length && !desconto && round2(Number(o.valorMensal) || 0) === round2(Number(o.totalGeral) || 0) ? itens : null;
}

/** O nome e a descrição do orçamento, sem repetir o nome quando a descrição já começa com ele */
export function descricaoDoOrcamento(nome: string | null | undefined, descricao: string | null | undefined): string {
  const [n, d] = [nome?.trim() ?? "", descricao?.trim() ?? ""];
  return !d || !n ? n || d : d.toLocaleLowerCase("pt-BR").startsWith(n.toLocaleLowerCase("pt-BR")) ? d : `${n}\n\n${d}`;
}
