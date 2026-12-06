/**
 * A17 (segunda rodada, item 1): MATERIAIS NO ESCRITÓRIO — regras PURAS (servidor, tela e testes).
 *
 *  - Material do serviço (Cadastro do serviço › Materiais): cada linha é "Por OS" (quantidade fixa, uma vez por OS) ou
 *    "Por equipamento" (quantidade × cada equipamento atendido, com faixa de capacidade opcional). A prévia mostra a
 *    conta com um exemplo ("Para 10 equipamentos de 30.000 BTU/h: 5 L").
 *  - "Materiais ao concluir" do tipo de OS: Obrigatório, Opcional ou Não usa (o passo Materiais do Concluir no app).
 *  - Fila "Conferir materiais": os destaques de cada OS ("Não usei material" num tipo que usa, lançado fora do previsto
 *    além da tolerância da empresa, estoque negativo).
 * Nada aqui é da Termofrio: tolerância, ligar/desligar e o modo de cada tipo são configuração da empresa.
 */
import { arred, formatarQtd } from "@/lib/estoque/regras";
import { cabeNaFaixa } from "@/lib/tecnico/material-padrao";

/* ───────── Por OS / Por equipamento ───────── */

export type PorMaterial = "OS" | "EQUIPAMENTO";
export const POR_MATERIAL: readonly PorMaterial[] = ["EQUIPAMENTO", "OS"];
export const ROTULO_POR: Record<PorMaterial, string> = { EQUIPAMENTO: "Por equipamento", OS: "Por OS" };
/** O valor gravado → o modo; vazio ou desconhecido = por equipamento (as linhas de antes do A17) */
export const porDaLinha = (v: unknown): PorMaterial => (v === "OS" ? "OS" : "EQUIPAMENTO");

/** Quantos equipamentos o exemplo da prévia usa */
export const AMOSTRA_PREVIA = 10;

/** A capacidade do exemplo: dentro da faixa (o máximo, ou o mínimo quando só há mínimo); sem faixa, nenhuma */
export function capacidadeDoExemplo(min: number | null, max: number | null): number | null {
  return max ?? min ?? null;
}

const btuh = (n: number) => `${n.toLocaleString("pt-BR")} BTU/h`;

/**
 * A prévia de uma linha: "Para 10 equipamentos de 30.000 BTU/h: 5 L" (por equipamento) ou "Por OS: 2 un, com qualquer
 * número de equipamentos". Quantidade inválida ou zero: null (a linha mostra o erro, não a conta).
 */
export function previaMaterial(l: { por: PorMaterial; quantidade: number; unidade: string; capacidadeMin: number | null; capacidadeMax: number | null }): string | null {
  if (!Number.isFinite(l.quantidade) || l.quantidade <= 0) return null;
  const un = l.unidade || "un";
  if (l.por === "OS") return `Por OS: ${formatarQtd(arred(l.quantidade))} ${un}, com qualquer número de equipamentos`;
  const cap = capacidadeDoExemplo(l.capacidadeMin, l.capacidadeMax);
  return `Para ${AMOSTRA_PREVIA} equipamentos${cap != null ? ` de ${btuh(cap)}` : ""}: ${formatarQtd(arred(l.quantidade * AMOSTRA_PREVIA))} ${un}`;
}

/* ───────── Materiais ao concluir (tipo de OS) ───────── */

export type MateriaisAoConcluir = "OBRIGATORIO" | "OPCIONAL" | "NAO_USA";
export const MATERIAIS_AO_CONCLUIR: readonly MateriaisAoConcluir[] = ["OBRIGATORIO", "OPCIONAL", "NAO_USA"];
export const ROTULO_MATERIAIS_AO_CONCLUIR: Record<MateriaisAoConcluir, string> = { OBRIGATORIO: "Obrigatório", OPCIONAL: "Opcional", NAO_USA: "Não usa" };
/** O padrão de fábrica (vazio no banco): Opcional, o de sempre */
export const MATERIAIS_AO_CONCLUIR_PADRAO: MateriaisAoConcluir = "OPCIONAL";
export const materiaisAoConcluirDe = (v: unknown): MateriaisAoConcluir =>
  (MATERIAIS_AO_CONCLUIR as readonly string[]).includes(v as string) ? (v as MateriaisAoConcluir) : MATERIAIS_AO_CONCLUIR_PADRAO;
/** O tipo usa material? (Obrigatório ou Opcional) */
export const tipoUsaMaterial = (v: unknown) => materiaisAoConcluirDe(v) !== "NAO_USA";

/* ───────── Previsto da OS (material do serviço × equipamentos) ───────── */

export interface RegraPrevista {
  produtoId: string; nome: string; unidade: string;
  por: PorMaterial; quantidade: number;
  capacidadeMin: number | null; capacidadeMax: number | null;
}
export interface ItemPrevisto { produtoId: string; nome: string; unidade: string; quantidade: number }

/**
 * O previsto de uma OS pelo material dos serviços: "Por OS" entra uma vez; "Por equipamento", uma vez por equipamento
 * cuja capacidade cabe na faixa. Somado por produto, na ordem do cadastro.
 */
export function previstoDaOs(regras: readonly RegraPrevista[], capacidades: readonly (number | null)[]): ItemPrevisto[] {
  const porProduto = new Map<string, ItemPrevisto>();
  const somar = (r: RegraPrevista, q: number) => {
    if (!(q > 0)) return;
    const ja = porProduto.get(r.produtoId);
    if (ja) ja.quantidade = arred(ja.quantidade + q);
    else porProduto.set(r.produtoId, { produtoId: r.produtoId, nome: r.nome, unidade: r.unidade, quantidade: arred(q) });
  };
  for (const r of regras) {
    if (!(r.quantidade > 0)) continue;
    if (r.por === "OS") somar(r, r.quantidade);
    else somar(r, r.quantidade * capacidades.filter((c) => cabeNaFaixa(c, r.capacidadeMin, r.capacidadeMax)).length);
  }
  return [...porProduto.values()];
}

/* ───────── Fila "Conferir materiais": destaques ───────── */

export type TipoDestaque = "SEM_MATERIAL" | "FORA_DO_PREVISTO" | "ESTOQUE_NEGATIVO";
export interface Destaque { tipo: TipoDestaque; texto: string }
export const ROTULO_DESTAQUE: Record<TipoDestaque, string> = {
  SEM_MATERIAL: "Não usei material",
  FORA_DO_PREVISTO: "Fora do previsto",
  ESTOQUE_NEGATIVO: "Estoque negativo",
};
export const TOLERANCIA_PADRAO_PCT = 50;

export interface EntradaDestaques {
  /** O tipo de OS usa material (Obrigatório ou Opcional) */
  tipoUsa: boolean;
  /** O lançado em campo, somado por produto (sem os estornados) */
  lancados: readonly { produtoId: string | null; nome: string; unidade: string; quantidade: number }[];
  /** O previsto da OS (material do serviço × equipamentos) */
  previstos: readonly ItemPrevisto[];
  /** Produto → saldo atual (só os que controlam estoque) */
  saldos: ReadonlyMap<string, number>;
  /** A tolerância da empresa, em % */
  toleranciaPct: number;
}

/** Diferença relativa ao previsto, em % (previsto zero: sem base, null) */
export const desvioPct = (lancado: number, previsto: number) => (previsto > 0 ? Math.abs(lancado - previsto) / previsto * 100 : null);

/**
 * Os destaques de uma OS na fila. A ordem é a do risco: estoque negativo, fora do previsto, sem material.
 *  - "Não usei material": nada lançado num tipo que usa material;
 *  - "Fora do previsto": um produto previsto lançado longe do previsto além da tolerância (para mais ou para menos);
 *  - "Estoque negativo": um produto lançado que ficou com saldo abaixo de zero.
 */
export function destaquesDaOs(e: EntradaDestaques): Destaque[] {
  const saida: Destaque[] = [];
  const lancadoPorProduto = new Map<string, number>();
  for (const l of e.lancados) if (l.produtoId) lancadoPorProduto.set(l.produtoId, arred((lancadoPorProduto.get(l.produtoId) ?? 0) + l.quantidade));

  const negativos = [...new Map(e.lancados.filter((l) => l.produtoId && (e.saldos.get(l.produtoId) ?? 0) < 0).map((l) => [l.produtoId!, l])).values()];
  for (const l of negativos) saida.push({ tipo: "ESTOQUE_NEGATIVO", texto: `${l.nome}: saldo ${formatarQtd(e.saldos.get(l.produtoId!)!)} ${l.unidade}` });

  for (const p of e.previstos) {
    const lancado = lancadoPorProduto.get(p.produtoId) ?? 0;
    if (!e.lancados.length) break;
    const d = desvioPct(lancado, p.quantidade);
    if (d != null && d > e.toleranciaPct) {
      saida.push({ tipo: "FORA_DO_PREVISTO", texto: `${p.nome}: lançado ${formatarQtd(lancado)} ${p.unidade}, previsto ${formatarQtd(p.quantidade)} ${p.unidade}` });
    }
  }

  if (e.tipoUsa && !e.lancados.length) saida.push({ tipo: "SEM_MATERIAL", texto: "Concluída sem material lançado" });
  return saida;
}

/** Tolerância válida (1 a 1000 %); fora disso, o padrão */
export const toleranciaValida = (n: unknown) => (typeof n === "number" && Number.isInteger(n) && n >= 1 && n <= 1000 ? n : TOLERANCIA_PADRAO_PCT);
