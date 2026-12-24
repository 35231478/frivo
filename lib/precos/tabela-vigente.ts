/**
 * Frente F (item 1): QUAL TABELA DE PREÇO VALE e QUAL É O PREÇO. Regra pura (sem banco), usada pelo servidor
 * (lib/precos/tabela-vigente-server) e pelo editor da tabela.
 *
 * A tabela vale quando está ativa, publicada (não é rascunho) e dentro da vigência (datas inclusivas, opcionais).
 * Fora disso o cliente fica com o catálogo, como uma tabela inativa sempre ficou.
 *
 * O preço de um item numa tabela que vale:
 *  1. a linha do item na tabela (valor fixo ou desconto, como sempre);
 *  2. sem linha: a REGRA AUTOMÁTICA, se a tabela tiver uma e ela valer para o tipo do item: o preço do catálogo mais
 *     o percentual (−20 = 20% de desconto), arredondado em centavos;
 *  3. sem linha e sem regra: nada (vale o preço do catálogo, fora da tabela);
 *  4. desconto ou regra num item sem preço no catálogo: nada (a pessoa digita o preço).
 */
import { round2 as centavos } from "@/lib/arredondar";
import { calcularValorFinalTabela } from "@/lib/tabela-preco-helpers";

import { ARREDONDAMENTOS, arredondarPreco, type Arredondamento } from "@/lib/produtos/reajuste";

export type AplicaEm = "TODOS" | "SERVICOS" | "PRODUTOS";
export type TipoItem = "SERVICO" | "PRODUTO";

export interface TabelaParaVigencia {
  ativo: boolean;
  rascunho?: boolean | null;
  vigenciaInicio?: Date | string | null;
  vigenciaFim?: Date | string | null;
}

export type MotivoNaoVale = "INATIVA" | "RASCUNHO" | "ANTES_DA_VIGENCIA" | "VIGENCIA_ENCERRADA";

/** A data (AAAA-MM-DD) de um valor de data, sem fuso: as datas da vigência são dias, não horários */
export function diaIso(v: Date | string | null | undefined): string | null {
  if (v == null || v === "") return null;
  if (typeof v === "string") return /^\d{4}-\d{2}-\d{2}/.test(v) ? v.slice(0, 10) : null;
  if (Number.isNaN(v.getTime())) return null;
  return v.toISOString().slice(0, 10);
}

/** O dia de hoje em Brasília (a vigência vira à meia-noite daqui, não do UTC) */
export function hojeBrasilia(agora: Date = new Date()): string {
  return new Date(agora.getTime() - 3 * 3600_000).toISOString().slice(0, 10);
}

/** Por que a tabela não vale no dia (null = vale) */
export function motivoNaoVale(t: TabelaParaVigencia, dia: string): MotivoNaoVale | null {
  if (!t.ativo) return "INATIVA";
  if (t.rascunho) return "RASCUNHO";
  const ini = diaIso(t.vigenciaInicio);
  const fim = diaIso(t.vigenciaFim);
  if (ini && dia < ini) return "ANTES_DA_VIGENCIA";
  if (fim && dia > fim) return "VIGENCIA_ENCERRADA";
  return null;
}

export const tabelaVale = (t: TabelaParaVigencia, dia: string) => motivoNaoVale(t, dia) === null;

const dataBR = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;

/** O aviso de quem está ligado a uma tabela que não vale (orçamento, OS, medição) */
export function avisoTabelaNaoVale(nome: string, motivo: MotivoNaoVale, t: TabelaParaVigencia): string {
  const ini = diaIso(t.vigenciaInicio);
  const fim = diaIso(t.vigenciaFim);
  const motivoTxt = {
    INATIVA: "está inativa",
    RASCUNHO: "está em rascunho",
    ANTES_DA_VIGENCIA: ini ? `só vale a partir de ${dataBR(ini)}` : "ainda não está vigente",
    VIGENCIA_ENCERRADA: fim ? `valeu até ${dataBR(fim)}` : "não está mais vigente",
  }[motivo];
  return `A tabela “${nome}” ${motivoTxt}: valem os preços padrão do catálogo.`;
}

/** A situação da tabela na lista (rótulo curto) */
export function situacaoDaTabela(t: TabelaParaVigencia, dia: string): { rotulo: string; tom: "ok" | "atencao" | "neutro" } {
  const m = motivoNaoVale(t, dia);
  const fim = diaIso(t.vigenciaFim);
  if (m === "INATIVA") return { rotulo: "Inativa", tom: "neutro" };
  if (m === "RASCUNHO") return { rotulo: "Rascunho", tom: "atencao" };
  if (m === "ANTES_DA_VIGENCIA") return { rotulo: `A partir de ${dataBR(diaIso(t.vigenciaInicio)!)}`, tom: "atencao" };
  if (m === "VIGENCIA_ENCERRADA") return { rotulo: `Encerrada em ${dataBR(fim!)}`, tom: "neutro" };
  return { rotulo: fim ? `Vigente até ${dataBR(fim)}` : "Vigente", tom: "ok" };
}

/** A regra vale para este tipo de item? */
export function regraValePara(aplicaEm: string | null | undefined, tipo: TipoItem): boolean {
  if (!aplicaEm || aplicaEm === "TODOS") return true;
  return aplicaEm === (tipo === "SERVICO" ? "SERVICOS" : "PRODUTOS");
}


/**
 * O preço pela regra: catálogo + percentual, ou catálogo + reais, nunca negativo. Item sem preço no catálogo continua
 * sem preço: somar reais a zero inventaria um valor de venda. O arredondamento é sempre para cima, no final escolhido.
 */
export function precoPelaRegra(valorCatalogo: number, percentual: number, valor: number | null = null, arredondar: Arredondamento = "NENHUM"): number {
  if (valor != null) return valorCatalogo > 0 ? arredondarPreco(Math.max(0, centavos(valorCatalogo + valor)), arredondar) : 0;
  return arredondarPreco(Math.max(0, centavos(valorCatalogo * (1 + percentual / 100))), arredondar);
}

/** `valor` preenchido = regra em reais (o percentual fica 0) */
export interface RegraTabela { percentual: number; valor?: number | null; aplicaEm: AplicaEm; arredondar?: Arredondamento }

/** A regra da tabela (null = sem regra) a partir das colunas gravadas */
export function regraDaTabela(t: { regraPercentual?: unknown; regraValor?: unknown; regraAplicaEm?: string | null; regraArredondamento?: string | null }): RegraTabela | null {
  const arredondar = arredondamentoDaRegra(t.regraArredondamento);
  const final = arredondar !== "NENHUM" ? { arredondar } : {};
  const v = t.regraValor == null || t.regraValor === "" ? 0 : Number(t.regraValor);
  if (Number.isFinite(v) && v !== 0) return { percentual: 0, valor: v, aplicaEm: aplicaDaRegra(t.regraAplicaEm), ...final };
  if (t.regraPercentual == null || t.regraPercentual === "") return null;
  const p = Number(t.regraPercentual);
  if (!Number.isFinite(p) || p === 0) return null;
  return { percentual: p, aplicaEm: aplicaDaRegra(t.regraAplicaEm), ...final };
}
const aplicaDaRegra = (a: string | null | undefined): AplicaEm => (a === "SERVICOS" || a === "PRODUTOS" ? a : "TODOS");
export const arredondamentoDaRegra = (a: unknown): Arredondamento => (ARREDONDAMENTOS as readonly unknown[]).includes(a) ? a as Arredondamento : "NENHUM";
const reais = (n: number) => `R$ ${Math.abs(n).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/** "20% de desconto em serviços e produtos" / "10% acima em produtos" */
export function textoDaRegra(r: RegraTabela): string {
  const n = Math.abs(r.percentual).toLocaleString("pt-BR", { maximumFractionDigits: 2 });
  const onde = { TODOS: "serviços e produtos", SERVICOS: "serviços", PRODUTOS: "produtos" }[r.aplicaEm];
  if (r.valor != null) return r.valor < 0 ? `${reais(r.valor)} de desconto em ${onde}` : `${reais(r.valor)} a mais em ${onde}`;
  return r.percentual < 0 ? `${n}% de desconto em ${onde}` : `${n}% acima em ${onde}`;
}

export interface PrecoNaTabela {
  valorFinal: number;
  tipoPreco: "VALOR_FIXO" | "DESCONTO_PERCENTUAL" | "REGRA";
  descontoPercent: number | null;
}

/**
 * O preço de um item numa tabela que vale: a linha dele, ou a regra automática, ou null (o catálogo).
 * `linha`: a linha gravada do item nesta tabela (se houver). Por DESCONTO %, o preço segue o catálogo de hoje, como o
 * editor da tabela mostra (caçada PC5-1): o `valorFinal` gravado é o do dia em que a tabela foi salva.
 */
export function precoNaTabela(
  item: { tipo: TipoItem; valorCatalogo: number },
  linha: { valorFinal: unknown; tipoPreco: string; descontoPercent?: unknown } | null | undefined,
  regra: RegraTabela | null,
): PrecoNaTabela | null {
  // Desconto e regra são contas sobre o preço do catálogo: sem ele, R$ 0,00 saía travado no orçamento e na OS
  if (linha?.tipoPreco === "DESCONTO_PERCENTUAL" && !(item.valorCatalogo > 0)) return null;
  if (linha) {
    return {
      valorFinal: linha.tipoPreco === "DESCONTO_PERCENTUAL"
        ? calcularValorFinalTabela("DESCONTO_PERCENTUAL", null, linha.descontoPercent == null ? null : Number(linha.descontoPercent), item.valorCatalogo)
        : Number(linha.valorFinal),
      tipoPreco: linha.tipoPreco === "DESCONTO_PERCENTUAL" ? "DESCONTO_PERCENTUAL" : "VALOR_FIXO",
      descontoPercent: linha.descontoPercent == null ? null : Number(linha.descontoPercent),
    };
  }
  if (regra && item.valorCatalogo > 0 && regraValePara(regra.aplicaEm, item.tipo)) {
    return { valorFinal: precoPelaRegra(item.valorCatalogo, regra.percentual, regra.valor ?? null, regra.arredondar), tipoPreco: "REGRA", descontoPercent: regra.percentual < 0 ? -regra.percentual : null };
  }
  return null;
}

/** Vigência válida? (fim antes do início é erro) */
export function erroVigencia(inicio: string | null | undefined, fim: string | null | undefined): string | null {
  const i = diaIso(inicio ?? null);
  const f = diaIso(fim ?? null);
  if (i && f && f < i) return "O fim da vigência precisa ser no mesmo dia ou depois do início.";
  return null;
}

/**
 * A situação curta da lista (coluna Situação e filtro): uma palavra, sem data (a data de término tem coluna própria).
 * Mesma regra de `motivoNaoVale`.
 */
export type SituacaoTabela = "VIGENTE" | "AGENDADA" | "RASCUNHO" | "VENCIDA" | "INATIVA";
export const LABEL_SITUACAO_TABELA: Record<SituacaoTabela, string> = {
  VIGENTE: "Ativa", AGENDADA: "Agendada", RASCUNHO: "Rascunho", VENCIDA: "Vencida", INATIVA: "Inativa",
};
export function situacaoCurtaDaTabela(t: TabelaParaVigencia, dia: string): SituacaoTabela {
  const m = motivoNaoVale(t, dia);
  return m === "INATIVA" ? "INATIVA" : m === "RASCUNHO" ? "RASCUNHO" : m === "ANTES_DA_VIGENCIA" ? "AGENDADA" : m === "VIGENCIA_ENCERRADA" ? "VENCIDA" : "VIGENTE";
}

/** O filtro Tipo: o que a tabela traz, em linhas próprias ou pela regra */
export const OPCOES_TIPO_TABELA = [
  { valor: "produtos", rotulo: "Com produtos" }, { valor: "servicos", rotulo: "Com serviços" }, { valor: "ambos", rotulo: "Com produtos e serviços" },
] as const;
export function whereTipoTabela(valor: string): Record<string, unknown> {
  const comRegra = { OR: [{ regraPercentual: { not: null } }, { regraValor: { not: null } }] };
  const com = (linha: string, aplica: string) => ({ OR: [
    { itens: { some: { [linha]: { not: null } } } }, { AND: [comRegra, { OR: [{ regraAplicaEm: null }, { regraAplicaEm: { in: ["TODOS", aplica] } }] }] },
  ] });
  const produtos = com("produtoId", "PRODUTOS"), servicos = com("servicoId", "SERVICOS");
  return valor === "produtos" ? produtos : valor === "servicos" ? servicos : valor === "ambos" ? { AND: [produtos, servicos] } : {};
}

/** O where (Prisma) de cada situação de uma tabela ativa, no dia de hoje em Brasília */
export function whereSituacaoTabela(valor: string, dia: string = hojeBrasilia()): Record<string, unknown> {
  const hoje = new Date(`${dia}T00:00:00.000Z`);
  switch (valor) {
    case "rascunhos": return { rascunho: true };
    case "agendadas": return { rascunho: false, vigenciaInicio: { gt: hoje } };
    case "vencidas": return { rascunho: false, vigenciaFim: { lt: hoje } };
    case "vigentes": return {
      rascunho: false,
      AND: [{ OR: [{ vigenciaInicio: null }, { vigenciaInicio: { lte: hoje } }] }, { OR: [{ vigenciaFim: null }, { vigenciaFim: { gte: hoje } }] }],
    };
    default: return {};
  }
}

/** O método de ajuste na lista: "Manual" (só os preços por item) ou a regra ("−20% em serviços e produtos") */
export function metodoDeAjuste(r: RegraTabela | null): string {
  if (!r) return "Manual";
  const n = Math.abs(r.percentual).toLocaleString("pt-BR", { maximumFractionDigits: 2 });
  const onde = { TODOS: "serviços e produtos", SERVICOS: "serviços", PRODUTOS: "produtos" }[r.aplicaEm];
  if (r.valor != null) return `${r.valor < 0 ? "−" : "+"}${reais(r.valor)} em ${onde}`;
  return `${r.percentual < 0 ? "−" : "+"}${n}% em ${onde}`;
}
