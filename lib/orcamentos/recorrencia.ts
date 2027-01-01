/**
 * Venda recorrente (22/12, como as "Configurações de recorrência" do Conta Azul) — regras PURAS, sem banco.
 * A venda recorrente do Frivo É o contrato: estes campos moram na proposta e vão para o contrato ao salvar
 * (diaFaturamento = dia da geração; diaVencimentoContrato = vencer sempre no dia). Dia 31 = último dia do mês: a rotina
 * dos contratos e o cálculo do vencimento já limitam o dia ao fim do mês (lib/faturamento/rotina-contratos.ts,
 * lib/financeiro/contrato-previsao.ts › diaDoMes).
 */
import { calcularDataFimContrato } from "@/lib/utils";
import { chaveDiaCivil } from "@/lib/fuso";
import { PASSO_COBRANCA_MAX } from "@/lib/financeiro/contrato-previsao";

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

/**
 * Os campos de vencimento do contrato a partir da proposta: "vencer sempre no dia X" vira dia fixo do mês. Em branco, "No dia
 * da geração", como a tela diz: zero dias depois. Sem gravar o zero, o contrato que gera no dia 1 vencia 30 dias depois.
 */
export function vencimentoDoContrato(p: { diaFaturamento: number | null; diaVencimentoContrato: number | null }) {
  return p.diaVencimentoContrato
    ? { diaVencimento: p.diaVencimentoContrato, tipoVencimento: "DIA_FIXO_MES" as const, diaFixoMes: p.diaVencimentoContrato }
    : { diaVencimento: p.diaFaturamento, ...(p.diaFaturamento && { tipoVencimento: "DIAS_APOS_FATURAMENTO" as const, diasAposVencimento: 0 }) };
}

/**
 * O vencimento da 1ª cobrança quando o dia da geração já passou no início do contrato: a data da primeira venda que a
 * proposta mostra. Sem ela, o contrato que começa em 15/01 e gera no dia 1 vencia em 01/01, antes de começar. Com "vencer
 * sempre no dia", ou com o dia da geração ainda por vir, vale a regra do vencimento (null).
 */
export function primeiroVencimentoDoContrato(p: { inicio: Date; diaFaturamento: number | null; diaVencimentoContrato: number | null }): Date | null {
  if (p.diaVencimentoContrato || !p.diaFaturamento) return null;
  const inicio = chaveDiaCivil(p.inicio);
  const primeira = dataPrimeiraVenda(inicio, p.diaFaturamento);
  return primeira && Number(primeira.slice(8)) > p.diaFaturamento ? new Date(`${primeira}T00:00:00.000Z`) : null;
}

/* ───────── Término personalizado (23/12, como o "Personalizar…" do Conta Azul: após N ocorrências) ───────── */

/** O contrato vai até 120 meses */
export const MAX_VIGENCIA_MESES = 120;

/** Quantas vezes a venda se repete no máximo, de `passo` em `passo` meses */
export const maxOcorrencias = (passo: number) => Math.floor(MAX_VIGENCIA_MESES / passo);
/** N ocorrências de `passo` em `passo` meses = a vigência do contrato em meses */
export const mesesDasOcorrencias = (n: number, passo: number) => Math.min(maxOcorrencias(passo), Math.max(1, Math.trunc(n) || 1)) * passo;
/** A vigência gravada em ocorrências (18 meses a cada 2 = 9) */
export const ocorrenciasDosMeses = (meses: number, passo: number) => Math.max(1, Math.ceil(meses / passo));

/* ───────── Repetir a cada: número + unidade (como no Conta Azul) ───────── */

export type UnidadeRepeticao = "MES" | "ANO";
/** Até 60 meses ou 5 anos, como na Nova receita */
export const MAX_REPETICAO: Record<UnidadeRepeticao, number> = { MES: PASSO_COBRANCA_MAX, ANO: PASSO_COBRANCA_MAX / 12 };

/** Os meses como a pessoa diz: 4 = 4 meses, 12 = 1 ano, 18 = 18 meses, 24 = 2 anos */
export const repeticaoDoIntervalo = (passo: number): { quantidade: number; unidade: UnidadeRepeticao } =>
  (passo % 12 === 0 ? { quantidade: passo / 12, unidade: "ANO" } : { quantidade: passo, unidade: "MES" });
/** Número e unidade → os meses; null = fora do limite */
export function intervaloDaRepeticao(quantidade: number, unidade: UnidadeRepeticao): number | null {
  if (!Number.isInteger(quantidade) || quantidade < 1 || quantidade > MAX_REPETICAO[unidade]) return null;
  return unidade === "ANO" ? quantidade * 12 : quantidade;
}

/** A vigência gravada (início e fim) em meses, quando ela fecha num período inteiro; senão null (término numa data) */
export function mesesDoPeriodo(inicio: string | null | undefined, fim: string | null | undefined): number | null {
  if (!inicio || !fim) return null;
  for (let m = 1; m <= MAX_VIGENCIA_MESES; m++) if (dataTermino(inicio, m) === fim.slice(0, 10)) return m;
  return null;
}
