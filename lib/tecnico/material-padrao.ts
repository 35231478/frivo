/**
 * MATERIAL PADRÃO POR EQUIPAMENTO (leva campo 05/12, item 16) — regras PURAS (servidor, aparelho e testes).
 *
 * O escritório cadastra, no serviço do catálogo, o material que cada equipamento atendido costuma consumir (produto do
 * cadastro + quantidade POR EQUIPAMENTO), com faixa de capacidade opcional (ex.: 9.000 a 12.000 BTU/h). Ao tocar em
 * "Concluir atividade" SEM material lançado, o app mostra a lista pronta: material padrão × equipamentos concluídos
 * da OS. O técnico confirma com um toque (vira o lançamento de material de sempre, que baixa o estoque) ou ajusta. Se
 * concluir sem lançar, o servidor deixa no histórico da OS "Material sugerido, a conferir", SEM baixar estoque. O app
 * nunca lança nada calado.
 */
import { arred, formatarQtd } from "@/lib/estoque/regras";

/** Uma linha do cadastro, como o app recebe (sem preço e sem custo) */
export interface RegraMaterialPadrao {
  servicoId: string;
  produtoId: string; nome: string; unidade: string;
  /** Por equipamento, na unidade do produto */
  quantidade: number;
  /** Faixa de capacidade em BTU/h (inclusiva); null = sem limite daquele lado */
  capacidadeMin: number | null; capacidadeMax: number | null;
  /**
   * A17: "OS" = quantidade fixa uma vez por OS; "EQUIPAMENTO" (ou ausente) = por equipamento. A lista pronta por
   * equipamento (sugestaoDeMaterial) usa só as por equipamento: a por OS entra no previsto da OS (O que levar,
   * conferência dos materiais), não na lista do Concluir (uma OS com várias atividades contaria uma vez por atividade).
   */
  por?: "OS" | "EQUIPAMENTO";
  /**
   * A17: de onde veio. Ausente = o material padrão POR EQUIPAMENTO do serviço (servico_materiais_equipamento);
   * "COMPOSICAO" = a composição do serviço (servico_materiais, kit aberto), por unidade do serviço = por equipamento
   * atendido — só para o serviço SEM material por equipamento cadastrado (os dois juntos contariam em dobro)
   */
  origem?: "COMPOSICAO";
}

/** Um material previsto sem equipamento (a atividade não tem equipamento): composição × quantidade da linha da OS */
export interface PrevistoSemEquipamento { produtoId: string; nome: string; unidade: string; quantidade: number }

/** O que o retrato da atividade leva: as regras dos serviços da OS e a capacidade (BTU/h) de cada equipamento */
export interface MaterialPadraoRetrato {
  regras: RegraMaterialPadrao[];
  /** equipamentoId → BTU/h (null = capacidade não informada ou ilegível) */
  capacidades: Record<string, number | null>;
  /** A17: a atividade sem equipamento nenhum usa este previsto (ausente = nada) */
  semEquipamento?: PrevistoSemEquipamento[];
}

/** Uma linha da lista pronta: um produto num equipamento */
export interface LinhaSugerida {
  chave: string;
  equipamentoId: string; equipamento: string;
  produtoId: string; nome: string; unidade: string;
  quantidade: number;
}

export const ACAO_MATERIAL_SUGERIDO = "Material sugerido, a conferir";
export const AJUDA_MATERIAL_EQUIPAMENTO = "O que este serviço costuma consumir em campo, de qualquer produto do cadastro. Por OS: quantidade fixa, uma vez por OS. Por equipamento: quantidade para cada equipamento atendido, com faixa de capacidade opcional (sem faixa, vale para qualquer equipamento). Entra no previsto do \"O que levar\", na conferência dos materiais e na lista pronta do app ao concluir.";
export const MAX_LINHAS_MATERIAL_EQUIPAMENTO = 200;

/** A capacidade cabe na faixa? Sem faixa: sempre. Com faixa e sem capacidade conhecida: não (não dá para saber) */
export function cabeNaFaixa(capacidade: number | null | undefined, min: number | null, max: number | null): boolean {
  if (min == null && max == null) return true;
  if (capacidade == null) return false;
  return (min == null || capacidade >= min) && (max == null || capacidade <= max);
}

/**
 * A lista pronta: para cada equipamento concluído, cada regra que cabe na capacidade dele. O mesmo produto no mesmo
 * equipamento (dois serviços da OS) soma numa linha. Ordem: a dos equipamentos e, dentro dele, a do cadastro.
 */
export function sugestaoDeMaterial(mp: MaterialPadraoRetrato | null | undefined, concluidos: readonly { id: string; titulo: string }[]): LinhaSugerida[] {
  if (!mp?.regras.length || !concluidos.length) return [];
  const saida: LinhaSugerida[] = [];
  for (const e of concluidos) {
    const cap = mp.capacidades[e.id] ?? null;
    for (const r of mp.regras) {
      if (r.por === "OS" || !(r.quantidade > 0) || !cabeNaFaixa(cap, r.capacidadeMin, r.capacidadeMax)) continue;
      const chave = `${e.id}|${r.produtoId}`;
      const ja = saida.find((l) => l.chave === chave);
      if (ja) ja.quantidade = arred(ja.quantidade + r.quantidade);
      else saida.push({ chave, equipamentoId: e.id, equipamento: e.titulo, produtoId: r.produtoId, nome: r.nome, unidade: r.unidade, quantidade: arred(r.quantidade) });
    }
  }
  return saida;
}

/** O app mostra a lista ao concluir? Só sem nenhum material lançado na atividade (por ninguém) e com sugestão */
export const sugerirAoConcluir = (materiaisLancados: number, linhas: readonly LinhaSugerida[]) => materiaisLancados === 0 && linhas.length > 0;

/** "Split Sala 1: 0,5 kg Gás R410A; 1 un Fita PVC" — uma linha por equipamento (o histórico da OS e a confirmação) */
export function textoDaSugestao(linhas: readonly (Pick<LinhaSugerida, "nome" | "unidade" | "quantidade"> & { equipamentoId: string | null; equipamento: string | null })[]): string[] {
  const porEquip = new Map<string, { nome: string; itens: string[] }>();
  for (const l of linhas) {
    // A17: sem equipamento (a atividade não tem nenhum), o previsto vale para a atividade
    const chave = l.equipamentoId ?? "";
    const g = porEquip.get(chave) ?? { nome: l.equipamento ?? "Geral da atividade", itens: [] };
    g.itens.push(`${formatarQtd(l.quantidade)} ${l.unidade} ${l.nome}`);
    porEquip.set(chave, g);
  }
  return [...porEquip.values()].map((g) => `${g.nome}: ${g.itens.join("; ")}`);
}

/** O detalhe do histórico "Material sugerido, a conferir" */
export const detalheMaterialSugerido = (titulo: string, linhas: Parameters<typeof textoDaSugestao>[0]) =>
  `"${titulo}": concluída sem material lançado. Material padrão dos equipamentos concluídos (o estoque não baixou): ${textoDaSugestao(linhas).join(" | ")}`;

/** A faixa como o escritório lê ("9.000 a 12.000 BTU/h", "a partir de 18.000 BTU/h", "qualquer capacidade") */
export function textoDaFaixa(min: number | null, max: number | null): string {
  const f = (n: number) => `${n.toLocaleString("pt-BR")} BTU/h`;
  if (min != null && max != null) return `${min.toLocaleString("pt-BR")} a ${f(max)}`;
  if (min != null) return `a partir de ${f(min)}`;
  if (max != null) return `até ${f(max)}`;
  return "qualquer capacidade";
}

/** A faixa do cadastro: mínimo não pode passar do máximo */
export const faixaValida = (min: number | null, max: number | null) => min == null || max == null || min <= max;
export const MSG_FAIXA_INVALIDA = "A capacidade mínima não pode passar da máxima.";
