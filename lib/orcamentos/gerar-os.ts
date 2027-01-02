/**
 * "Gerar OS" a partir do orçamento aprovado (faturamento avulso, caminho inverso): regras puras.
 * A OS nasce com o cliente, o endereço (unidade) e os itens do orçamento; os itens entram como
 * NÃO executados (a execução marca). Um orçamento gera no máximo uma OS.
 */
import { descricaoNaOs } from "@/lib/orcamentos/descricao-na-os";

import { idsDeEquipamento } from "@/lib/orcamentos/equipamentos-do-item";
import { grupoDaLinha, linhasNaTela } from "@/lib/orcamentos/grupos";

/** Por que o orçamento não pode gerar OS (null = pode). */
export function motivoNaoGerarOs(o: { status: string; tipo: string }): string | null {
  if (o.tipo === "PROPOSTA_CONTRATO") return "Proposta de contrato não gera OS avulsa: as OS saem do contrato.";
  if (o.status !== "APROVADO") return "Disponível apenas para orçamento aprovado.";
  return null;
}

interface MaterialOrc { id?: string; produtoId?: string | null; descricao: string; unidade?: string | null; comportamento: string; quantidade: unknown; quantidadePadrao: unknown; valorVendaUnit: unknown; custoUnit?: unknown; origem: string; kitNome?: string | null; ordem?: number | null; escalaComprimento?: boolean | null; arredondaCima?: boolean | null; quantidadePorMetro?: unknown; alteradoMao?: boolean | null; quantidadePorUnidade?: unknown }
interface ItemOrcamento {
  id?: string; descricao: string; observacao?: string | null; quantidade: unknown; valorUnitario: unknown; valorTotal: unknown; ordem?: number | null;
  servicoId?: string | null; produtoId?: string | null;
  /** E3.3: a linha de serviço com materiais e a peça derivada (materialId) */
  valorBase?: unknown; ajusteMateriais?: unknown; valorManual?: boolean | null; materiais?: MaterialOrc[] | null; materialId?: string | null;
  /** Parte 3: os metros da linha */
  metrosLinha?: unknown; metrosPadrao?: unknown; valorMetroAdicional?: unknown;
  /** Grupo opcional (lib/orcamentos/grupos) */
  pavimento?: string | null; ambiente?: string | null;
  /** Equipamentos da linha (lib/orcamentos/equipamentos-do-item) */
  equipamentoIds?: string[] | null;
}

export interface ItemParaOs {
  descricao: string; quantidade: number; valorUnitario: number; valorTotal: number; orcamentoServicoId: string | null;
  tipo: "SERVICO" | "PRODUTO"; servicoId: string | null; produtoId: string | null;
  valorBase: number | null; ajusteMateriais: number; valorManual: boolean;
  /** Parte 3: os metros da linha (copiados do orçamento; nulos = sem metros) */
  metrosLinha: number | null; metrosPadrao: number | null; valorMetroAdicional: number | null;
  /** Snapshot copiado do orçamento (E3.3b): o id de origem liga a peça derivada ao material na OS */
  materiais: { origemId: string | null; produtoId: string | null; descricao: string; unidade: string; comportamento: string; quantidade: number; quantidadePadrao: number; valorVendaUnit: number; custoUnit: number | null; origem: string; kitNome: string | null; ordem: number;
    escalaComprimento: boolean; arredondaCima: boolean; quantidadePorMetro: number | null; alteradoMao: boolean; quantidadePorUnidade: number | null }[];
  /** Peça derivada: o id do material do ORÇAMENTO de onde veio */
  materialOrigemId: string | null;
  pavimento: string | null; ambiente: string | null;
  equipamentoIds: string[];
}

const n = (v: unknown) => Number(v ?? 0) || 0;

/**
 * Itens da OS: serviços e depois produtos, na ordem do orçamento, com os MESMOS valores (o serviço já ajustado pelos
 * materiais, a peça como produto). O serviço guarda de qual item do orçamento veio (`orcamentoServicoId`): é por ele
 * que o serviço do catálogo (dados fiscais) chega à nota. E3.3b: tipo, catálogo e o snapshot dos materiais vão junto.
 */
export function itensParaOs(servicos: ItemOrcamento[], produtos: ItemOrcamento[]): ItemParaOs[] {
  const ordenar = (l: ItemOrcamento[]) => [...l].sort((a, b) => (a.ordem ?? 0) - (b.ordem ?? 0));
  const linha = (i: ItemOrcamento, tipo: "SERVICO" | "PRODUTO", orcamentoServicoId: string | null): ItemParaOs => ({
    descricao: descricaoNaOs(i),
    quantidade: Number(i.quantidade),
    valorUnitario: Number(i.valorUnitario),
    valorTotal: Number(i.valorTotal),
    orcamentoServicoId,
    tipo, servicoId: tipo === "SERVICO" ? i.servicoId ?? null : null, produtoId: tipo === "PRODUTO" ? i.produtoId ?? null : null,
    valorBase: i.valorBase == null ? null : n(i.valorBase), ajusteMateriais: n(i.ajusteMateriais), valorManual: !!i.valorManual,
    metrosLinha: i.metrosLinha == null ? null : n(i.metrosLinha), metrosPadrao: i.metrosPadrao == null ? null : n(i.metrosPadrao), valorMetroAdicional: i.valorMetroAdicional == null ? null : n(i.valorMetroAdicional),
    materiais: (i.materiais ?? []).map((m, ordem) => ({
      origemId: m.id ?? null, produtoId: m.produtoId ?? null, descricao: m.descricao, unidade: m.unidade || "un", comportamento: m.comportamento,
      quantidade: n(m.quantidade), quantidadePadrao: n(m.quantidadePadrao), valorVendaUnit: n(m.valorVendaUnit), custoUnit: m.custoUnit == null ? null : n(m.custoUnit),
      origem: m.origem, kitNome: m.kitNome ?? null, ordem,
      escalaComprimento: !!m.escalaComprimento, arredondaCima: !!m.arredondaCima, quantidadePorMetro: m.quantidadePorMetro == null ? null : n(m.quantidadePorMetro), alteradoMao: !!m.alteradoMao,
      quantidadePorUnidade: m.quantidadePorUnidade == null ? null : n(m.quantidadePorUnidade),
    })),
    materialOrigemId: i.materialId ?? null,
    ...grupoDaLinha(i),
    equipamentoIds: idsDeEquipamento(i.equipamentoIds),
  });
  // Com pavimento, na ordem dos grupos (a peça, gravada por último, fica depois do serviço dela)
  return linhasNaTela(
    ordenar(servicos).map((i) => ({ ...linha(i, "SERVICO", i.id ?? null), ordem: i.ordem })), ordenar(produtos).map((i) => ({ ...linha(i, "PRODUTO", null), ordem: i.ordem })),
  ).map(({ ordem: _o, ...i }) => i);
}

/** Descrição da OS: nome do orçamento (com o código) e, se houver, o resumo da proposta. */
export function descricaoDaOs(o: { codigo: string; nome: string; descricao?: string | null }) {
  const titulo = `${o.nome.trim() || "Serviço"} (orçamento ${o.codigo})`;
  const resumo = o.descricao?.trim();
  return (resumo ? `${titulo}\n\n${resumo}` : titulo).slice(0, 4000);
}
