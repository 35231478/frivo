/**
 * O dia útil da cobrança (puro: régua, recebimento, portal, página do boleto e testes). Como no Conta Azul:
 *  - o lembrete automático sai só em dia útil;
 *  - o boleto que vence em fim de semana ou feriado pode ser pago no dia útil seguinte sem multa nem juros. O Pix não: vale
 *    o vencimento.
 * Dia útil: de segunda a sexta, menos os feriados nacionais, os dois dias de Carnaval e o Corpus Christi (os bancos não
 * abrem) e os que a empresa cadastrou em Configurações › Feriados (o municipal e o estadual).
 */
import { ehFeriado, feriadosNacionais, nomeDoFeriado, type FeriadosDaEmpresa } from "@/lib/dias-uteis";

export type { FeriadosDaEmpresa };
export const SEM_FERIADOS: FeriadosDaEmpresa = { datas: new Set(), todoAno: new Set() };

const SEMANA = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"] as const;
const diaDaSemana = (dia: string) => new Date(`${dia}T00:00:00Z`).getUTCDay();
export const somarDias = (dia: string, n: number) => new Date(Date.parse(`${dia}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
export const diasEntre = (de: string, ate: string) => Math.round((Date.parse(`${ate}T00:00:00Z`) - Date.parse(`${de}T00:00:00Z`)) / 86_400_000);
const diaMes = (dia: string) => `${dia.slice(8, 10)}/${dia.slice(5, 7)}`;

/** Carnaval (segunda e terça) e Corpus Christi, contados da Sexta-feira Santa: o banco não abre */
function semBanco(dia: string): boolean {
  const sexta = [...feriadosNacionais(Number(dia.slice(0, 4)))].find((d) => nomeDoFeriado(d) === "Sexta-feira Santa")!;
  return [-46, -45, 62].some((n) => dia === somarDias(sexta, n));
}

export function ehDiaUtilDaCobranca(dia: string, f: FeriadosDaEmpresa): boolean {
  const s = diaDaSemana(dia);
  return s !== 0 && s !== 6 && !semBanco(dia) && !ehFeriado(dia, f);
}

/** Uma sequência de feriados cadastrados não passa disso: a busca sempre termina */
const BUSCA = 30;
function andar(dia: string, passo: 1 | -1, f: FeriadosDaEmpresa): string {
  let d = dia;
  for (let i = 0; i < BUSCA && !ehDiaUtilDaCobranca(d, f); i++) d = somarDias(d, passo);
  return d;
}
/** O próprio dia, se útil, ou o dia útil seguinte */
export const diaUtilSeguinte = (dia: string, f: FeriadosDaEmpresa) => andar(dia, 1, f);
/** O próprio dia, se útil, ou o dia útil anterior */
export const diaUtilAnterior = (dia: string, f: FeriadosDaEmpresa) => andar(dia, -1, f);

/** Só o boleto tem o prazo do dia útil seguinte. Fora dele, o último dia sem juros é o do vencimento */
export const ultimoDiaSemJuros = (vencimento: string, boleto: boolean, f: FeriadosDaEmpresa) => (boleto ? diaUtilSeguinte(vencimento, f) : vencimento);

/** "sem juros até segunda, 12/04" (ou "até hoje"), do vencimento sem banco até o último dia; null fora disso */
export function textoSemJuros(vencimento: string | null | undefined, hoje: string, boleto: boolean, f: FeriadosDaEmpresa): string | null {
  if (!vencimento) return null;
  const ate = ultimoDiaSemJuros(vencimento, boleto, f);
  if (ate === vencimento || hoje > ate) return null;
  return `sem juros até ${ate === hoje ? "hoje" : `${SEMANA[diaDaSemana(ate)]}, ${diaMes(ate)}`}`;
}

/** A conta tem o prazo do boleto? A que tem boleto no banco ou é cobrada por boleto */
export const cobradaPorBoleto = (c: { formaPagamento?: string | null; boletoStatus?: string | null }) => c.boletoStatus === "EMITIDO" || c.formaPagamento === "BOLETO";

/** Passou do último dia para pagar sem multa nem juros */
export const passouDoPrazo = (vencimento: string, hoje: string, boleto: boolean, f: FeriadosDaEmpresa) => hoje > ultimoDiaSemJuros(vencimento, boleto, f);

/** Os feriados como saem da API (JSON não leva Set) */
export interface FeriadosJson { datas: string[]; todoAno: string[] }
export const feriadosParaJson = (f: FeriadosDaEmpresa): FeriadosJson => ({ datas: [...f.datas], todoAno: [...f.todoAno] });
export const lerFeriados = (f: FeriadosJson | null | undefined): FeriadosDaEmpresa => ({ datas: new Set(f?.datas ?? []), todoAno: new Set(f?.todoAno ?? []) });
