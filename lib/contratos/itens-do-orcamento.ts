/**
 * Os itens do orçamento aprovado no contrato que nasce dele: os serviços e os produtos com a quantidade e o valor de lá,
 * e o desconto como desconto do contrato. O total líquido é sempre o do orçamento. Puro (servidor e testes).
 */
import { round2, versaoCliente, type TipoDesconto } from "@/lib/orcamentos/calculo";
import { cortarTexto } from "@/lib/orcamentos/nome";
import { MAX_DESCRICAO_SERVICOS, MAX_NOME_CONTRATO } from "@/lib/validations";
import { MAX_ITENS_CONTRATO, subtotalDoItem, totaisDoContrato, type ItemContrato } from "@/lib/contratos/itens";

type Linha = { descricao: string; quantidade: unknown; valorUnitario: unknown; valorTotal: unknown };
export interface OrcamentoComItens {
  codigo: string;
  totalGeral: unknown;
  servicos: readonly (Linha & { servicoId: string | null })[];
  produtos: readonly Linha[];
  despesas?: readonly Linha[];
  /** Com o ISS somado no total, a linha leva o preço que o cliente viu, com o imposto dentro (calculo › versaoCliente) */
  issAliquota?: unknown;
  descontoServicos?: unknown;
  tipoDescontoServicos?: TipoDesconto | null;
  descontoProdutos?: unknown;
  tipoDescontoProdutos?: TipoDesconto | null;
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

/** As linhas com o ISS dentro do preço, como no documento aprovado; null quando a conta não chega no total gravado */
function comImpostoNoPreco(o: OrcamentoComItens, total: number): OrcamentoComItens | null {
  if (!(Number(o.issAliquota) > 0) || !o.servicos.length) return null;
  const v = versaoCliente({
    servicos: [...o.servicos], produtos: [...o.produtos], despesas: [...(o.despesas ?? [])], issAliquota: o.issAliquota,
    descontoServicos: o.descontoServicos, tipoDescontoServicos: o.tipoDescontoServicos ?? "VALOR",
    descontoProdutos: o.descontoProdutos, tipoDescontoProdutos: o.tipoDescontoProdutos ?? "VALOR",
  });
  return v.totalGeral === total ? { ...o, issAliquota: 0, servicos: o.servicos.map((s, i) => ({ ...s, ...v.servicos[i] })) } : null;
}

export function itensDoOrcamentoNoContrato(o: OrcamentoComItens): ItensDoOrcamento {
  const total = round2(Number(o.totalGeral) || 0);
  if (total <= 0) return { itens: [], desconto: null };
  const comImposto = comImpostoNoPreco(o, total);
  if (comImposto) return itensDoOrcamentoNoContrato(comImposto);
  const itens = [
    ...o.servicos.map((s) => itemDaLinha(s, s.servicoId)),
    ...[...o.produtos, ...(o.despesas ?? [])].map((p) => itemDaLinha(p, null)),
  ];
  const soma = totaisDoContrato(itens, { tipo: null, valor: null }).itens;
  // Falta valor (imposto que não coube nas linhas) ou são itens demais: uma linha só, com o total, como sempre foi
  if (!itens.length || itens.length > MAX_ITENS_CONTRATO || soma < total) {
    return { itens: [{ servicoId: null, descricao: `Orçamento ${o.codigo}`, quantidade: 1, valorUnitario: total }], desconto: null };
  }
  return { itens, desconto: round2(soma - total) || null };
}

/**
 * Os itens e o desconto da proposta no contrato que nasce dela, só quando o total deles é o valor da cobrança combinado
 * (senão o valor mensal foi outro, e os itens não explicam a cobrança). null = item único, como antes.
 */
export function itensDaPropostaNoContrato(o: OrcamentoComItens & { valorMensal: unknown }): ItensDoOrcamento | null {
  if (round2(Number(o.valorMensal) || 0) !== round2(Number(o.totalGeral) || 0) || !(o.servicos.length + o.produtos.length + (o.despesas?.length ?? 0))) return null;
  const r = itensDoOrcamentoNoContrato(o);
  return r.itens.length ? r : null;
}

/**
 * O que o cliente aprovou na proposta, no lugar certo do contrato: o nome, a descrição dos serviços (a da ART, do plano e
 * das OS) e as observações internas. A descrição maior que o campo fica inteira nas observações, como era.
 */
export function textosDaPropostaNoContrato(o: { nome?: string | null; descricao?: string | null; observacao?: string | null }) {
  const [descricao, observacao] = [o.descricao?.trim() ?? "", o.observacao?.trim() ?? ""];
  const cabe = descricao.length <= MAX_DESCRICAO_SERVICOS;
  return {
    nome: o.nome?.trim() ? cortarTexto(o.nome.trim(), MAX_NOME_CONTRATO) : null,
    descricaoServicos: (cabe && descricao) || null,
    observacoes: [cabe ? "" : descricao, observacao].filter(Boolean).join("\n\n") || null,
  };
}

/** O nome e a descrição do orçamento, sem repetir o nome quando a descrição já começa com ele */
export function descricaoDoOrcamento(nome: string | null | undefined, descricao: string | null | undefined): string {
  const [n, d] = [nome?.trim() ?? "", descricao?.trim() ?? ""];
  return !d || !n ? n || d : d.toLocaleLowerCase("pt-BR").startsWith(n.toLocaleLowerCase("pt-BR")) ? d : `${n}\n\n${d}`;
}
