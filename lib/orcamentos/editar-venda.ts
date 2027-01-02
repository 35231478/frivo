/**
 * Editar a venda já aprovada (Conta Azul, linhas 331 e 332): vale enquanto não saiu nota e nada foi recebido. As regras
 * puras; o servidor lê os fatos e aplica as mesmas (lib/orcamentos/editar-venda-server).
 */
import { idsDeEquipamento } from "@/lib/orcamentos/equipamentos-do-item";

export interface FatosDaVenda {
  status: string;
  tipo: string;
  /** Números das notas vivas (NFS-e e NF-e; "sem número" quando a prefeitura ainda não respondeu) */
  notas: string[];
  /** Cobranças com recebimento, boleto emitido, perda ou renegociação */
  cobrancas: string[];
  /** Faturas que não são só desta venda (em partes, medição de contrato, com itens de outra origem) */
  faturaTravada: string | null;
  /** O cliente aprovou pelo link, com assinatura: itens e valores são os que ele assinou */
  assinadaNoLink: boolean;
  /** A OS viva desta venda e por que os itens dela não podem ser refeitos (null = podem) */
  os: { numero: string; travaItens: string | null } | null;
}

/** Por que a venda não se edita (null = pode). O que não depende do que muda */
export function motivoNaoEditarVenda(f: FatosDaVenda): string | null {
  if (f.tipo !== "COMUM") return "Proposta de contrato: edite o contrato.";
  if (f.status !== "APROVADO") return "Só o rascunho ou a venda aprovada se edita.";
  if (f.notas.length) return `Nota fiscal emitida (${f.notas.join(", ")}): cancele a nota antes de editar.`;
  if (f.cobrancas.length) return `Recebimento ou boleto emitido em ${f.cobrancas.join(", ")}: resolva no Contas a Receber antes de editar.`;
  return f.faturaTravada;
}

/** Por que ESTA mudança não vale: itens, valor, cliente ou local que já têm assinatura ou OS por trás (null = vale) */
export function motivoNaoMudar(f: FatosDaVenda, m: { itens: boolean; valor: boolean; cliente: boolean }): string | null {
  if (f.assinadaNoLink && (m.itens || m.valor || m.cliente)) return "O cliente aprovou pelo link: cliente, itens e valores não mudam. Use Clonar para uma venda nova.";
  if (f.os && m.cliente) return `A OS ${f.os.numero} já foi gerada: o cliente e o local não mudam.`;
  if (f.os?.travaItens && m.itens) return f.os.travaItens;
  return null;
}

type Linha = Record<string, unknown>;
const n = (v: unknown) => (v == null ? null : Math.round(Number(v) * 1000) / 1000);
const t = (v: unknown) => (typeof v === "string" ? v.trim() : v) || null;

/** O retrato das linhas para saber se os itens mudaram de verdade (os ids, a ordem de gravação e o custo não contam) */
export function retratoDosItens(d: { servicos: Linha[]; produtos: Linha[] }): string {
  return JSON.stringify([
    d.servicos.map((s) => [t(s.servicoId), t(s.descricao), n(s.quantidade), n(s.valorTotal), t(s.observacao), t(s.pavimento), t(s.ambiente), idsDeEquipamento(s.equipamentoIds), !!s.valorManual, n(s.metrosLinha),
      ((s.materiais ?? []) as Linha[]).map((m) => [t(m.produtoId), t(m.descricao), n(m.quantidade), n(m.valorVendaUnit), m.comportamento])]),
    d.produtos.map((p) => [t(p.produtoId), t(p.descricao), n(p.quantidade), n(p.valorTotal), t(p.observacao), t(p.pavimento), t(p.ambiente), idsDeEquipamento(p.equipamentoIds)]),
  ]);
}
