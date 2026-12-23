/**
 * Venda recorrente (22/12, como as "Configurações de recorrência" do Conta Azul) — regras PURAS, sem banco.
 * A venda recorrente do Frivo É o contrato: estes campos moram na proposta e vão para o contrato ao salvar
 * (diaFaturamento = dia da geração; diaVencimentoContrato = vencer sempre no dia). Dia 31 = último dia do mês: a rotina
 * dos contratos e o cálculo do vencimento já limitam o dia ao fim do mês (lib/faturamento/rotina-contratos.ts,
 * lib/financeiro/contrato-previsao.ts › diaDoMes).
 */
import { calcularDataFimContrato } from "@/lib/utils";
import { chaveDiaCivil } from "@/lib/fuso";

/** 31 guarda "Último dia do mês" */
export const ULTIMO_DIA = 31;

/** As opções de dia (1 a 30 e Último dia do mês) */
export const OPCOES_DIA_DO_MES: { valor: number; rotulo: string }[] = [
  ...Array.from({ length: 30 }, (_, i) => ({ valor: i + 1, rotulo: `${i + 1}º dia do mês` })),
  { valor: ULTIMO_DIA, rotulo: "Último dia do mês" },
];

export function rotuloDiaDoMes(dia: number | null | undefined): string | null {
  if (!dia) return null;
  return dia >= ULTIMO_DIA ? "Último dia do mês" : `${dia}º dia do mês`;
}

/** "Dia 5" no documento; "Último dia do mês" para o 31 */
export const rotuloDiaCurto = (dia: number | null | undefined) => (!dia ? null : dia >= ULTIMO_DIA ? "Último dia do mês" : `Dia ${dia}`);

const ultimoDiaDe = (ano: number, mes0: number) => new Date(Date.UTC(ano, mes0 + 1, 0)).getUTCDate();

/**
 * A data da primeira venda: o dia da geração no mês do início (limitado ao fim do mês). Se esse dia já passou quando o
 * contrato começa, a cobrança do primeiro mês sai no próprio dia do início — é o que a rotina dos contratos faz (ela
 * gera a competência do mês corrente assim que o dia da geração chegou).
 */
export function dataPrimeiraVenda(inicio: string | null | undefined, diaGeracao: number | null | undefined): string | null {
  if (!inicio || !diaGeracao) return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(inicio);
  if (!m) return null;
  const [ano, mes0, dia] = [Number(m[1]), Number(m[2]) - 1, Number(m[3])];
  const geracao = Math.min(diaGeracao, ultimoDiaDe(ano, mes0));
  const d = Math.max(geracao, dia);
  return `${ano}-${String(mes0 + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

/** Data de término (AAAA-MM-DD) pela vigência; null = indeterminado ou sem início */
export function dataTermino(inicio: string | null | undefined, vigenciaMeses: number | null | undefined): string | null {
  const fim = calcularDataFimContrato(inicio || null, vigenciaMeses || null);
  return fim ? chaveDiaCivil(fim) : null;
}

/** "12 meses", "2 anos", "1 ano e 6 meses" ou "Indeterminada" */
export function textoVigencia(vigenciaMeses: number | null | undefined): string {
  if (!vigenciaMeses) return "Indeterminada";
  const anos = Math.floor(vigenciaMeses / 12);
  const meses = vigenciaMeses % 12;
  const a = anos ? `${anos} ${anos === 1 ? "ano" : "anos"}` : "";
  const ms = meses ? `${meses} ${meses === 1 ? "mês" : "meses"}` : "";
  return a && ms ? `${a} e ${ms}` : a || ms;
}

/** Os campos de vencimento do contrato a partir da proposta: "vencer sempre no dia X" vira dia fixo do mês */
export function vencimentoDoContrato(p: { diaFaturamento: number | null; diaVencimentoContrato: number | null }) {
  return p.diaVencimentoContrato
    ? { diaVencimento: p.diaVencimentoContrato, tipoVencimento: "DIA_FIXO_MES" as const, diaFixoMes: p.diaVencimentoContrato }
    : { diaVencimento: p.diaFaturamento };
}

/* ───────── Término personalizado (23/12, como o "Personalizar…" do Conta Azul: após N ocorrências) ───────── */

const MESES_DA_FREQUENCIA: Record<string, number> = { MENSAL: 1, BIMESTRAL: 2, TRIMESTRAL: 3, SEMESTRAL: 6, ANUAL: 12 };
/** O contrato vai até 120 meses */
export const MAX_VIGENCIA_MESES = 120;

const mesesDe = (frequencia: string) => MESES_DA_FREQUENCIA[frequencia] ?? 1;
/** Quantas vezes a venda se repete no máximo, na frequência escolhida */
export const maxOcorrencias = (frequencia: string) => Math.floor(MAX_VIGENCIA_MESES / mesesDe(frequencia));
/** N ocorrências na frequência = a vigência do contrato em meses */
export const mesesDasOcorrencias = (n: number, frequencia: string) =>
  Math.min(maxOcorrencias(frequencia), Math.max(1, Math.trunc(n) || 1)) * mesesDe(frequencia);
/** A vigência gravada em ocorrências (18 meses a cada 2 = 9) */
export const ocorrenciasDosMeses = (meses: number, frequencia: string) => Math.max(1, Math.ceil(meses / mesesDe(frequencia)));

/* ───────── Repetir a cada: número + unidade (como no Conta Azul) ───────── */

export type UnidadeRepeticao = "MES" | "ANO";
/** O que o contrato sabe cobrar hoje: a cada 1, 2, 3 ou 6 meses, ou 1 ano (lib/financeiro/contrato-previsao) */
export const UNIDADES_REPETICAO: Record<UnidadeRepeticao, number[]> = { MES: [1, 2, 3, 6], ANO: [1] };

export function repeticaoDaFrequencia(frequencia: string): { quantidade: number; unidade: UnidadeRepeticao } {
  const meses = mesesDe(frequencia);
  return meses === 12 ? { quantidade: 1, unidade: "ANO" } : { quantidade: meses, unidade: "MES" };
}
/** Número e unidade → a periodicidade; combinação que não existe cai na mensal */
export function frequenciaDaRepeticao(quantidade: number, unidade: UnidadeRepeticao): string {
  const meses = unidade === "ANO" ? quantidade * 12 : quantidade;
  return Object.keys(MESES_DA_FREQUENCIA).find((f) => MESES_DA_FREQUENCIA[f] === meses) ?? "MENSAL";
}

/** A vigência gravada (início e fim) em meses, quando ela fecha num período inteiro; senão null (término numa data) */
export function mesesDoPeriodo(inicio: string | null | undefined, fim: string | null | undefined): number | null {
  if (!inicio || !fim) return null;
  for (let m = 1; m <= MAX_VIGENCIA_MESES; m++) if (dataTermino(inicio, m) === fim.slice(0, 10)) return m;
  return null;
}
