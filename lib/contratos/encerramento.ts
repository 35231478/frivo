/**
 * D5 (Edione, 23/12): ao Encerrar, o Frivo CALCULA e SUGERE (nada é cobrado sozinho):
 *  - o proporcional dos dias usados no mês: só na cobrança deste mês que fica (a que ainda é previsão);
 *  - a multa de rescisão, só se o contrato tiver multa cadastrada: % sobre o que faltava da vigência (as cobranças que
 *    o Encerrar cancela) ou o valor fixo.
 * Os valores são editáveis, a conta aparece no (i), e só viram cobrança quando a pessoa confirma.
 * O servidor: lib/contratos/encerramento-server.ts.
 */
import { round2 as r2 } from "@/lib/arredondar";
import { formatarMoeda } from "@/lib/utils";

export type TipoMulta = "PERCENTUAL" | "VALOR";

/** A cobrança deste mês que fica, com o proporcional sugerido */
export interface SugestaoProporcional {
  contaId: string;
  refAno: number;
  refMes: number;
  /** O valor da cobrança como está */
  valor: number;
  /** Os dias usados: do 1º ao dia do encerramento (com ele) */
  dias: number;
  diasNoMes: number;
  proporcional: number;
  conta: string;
}

export interface SugestaoMulta {
  tipo: TipoMulta;
  /** O percentual ou o valor cadastrado */
  taxa: number;
  /** PERCENTUAL: o que faltava da vigência (as cobranças que saem); VALOR: 0 */
  base: number;
  /** Quantas cobranças saem (a base da multa percentual) */
  cobrancas: number;
  valor: number;
  conta: string;
  /** O vencimento sugerido (AAAA-MM-DD) */
  vencimento: string;
}

export interface SugestaoEncerramento {
  proporcional: SugestaoProporcional | null;
  multa: SugestaoMulta | null;
}

/** Os dias do mês (mes 1-12) */
export const diasNoMes = (ano: number, mes: number) => new Date(Date.UTC(ano, mes, 0)).getUTCDate();

/** O proporcional dos dias usados: valor × dias ÷ dias do mês, em centavos */
export function proporcionalDosDias(valor: number, dias: number, diasDoMes: number): number {
  if (diasDoMes <= 0) return valor;
  return r2((valor * Math.min(Math.max(dias, 0), diasDoMes)) / diasDoMes);
}

/** A multa cadastrada vale? (tipo e valor maior que zero) */
export function multaCadastrada(tipo: string | null | undefined, taxa: number | null | undefined): { tipo: TipoMulta; taxa: number } | null {
  if ((tipo !== "PERCENTUAL" && tipo !== "VALOR") || taxa == null || !(Number(taxa) > 0)) return null;
  return { tipo, taxa: Number(taxa) };
}

/** A multa: % sobre o que faltava da vigência, ou o valor fixo */
export function valorDaMulta(tipo: TipoMulta, taxa: number, base: number): number {
  return tipo === "PERCENTUAL" ? r2((base * taxa) / 100) : r2(taxa);
}

const pct = (v: number) => `${String(v).replace(".", ",")}%`;
const mesAno = (ano: number, mes: number) => `${String(mes).padStart(2, "0")}/${ano}`;

/** A conta do (i) do proporcional: "R$ 1.320,00 × 14 de 29 dias de 02/2028 = R$ 637,24" */
export function contaDoProporcional(s: Pick<SugestaoProporcional, "valor" | "dias" | "diasNoMes" | "refAno" | "refMes" | "proporcional">): string {
  return `${formatarMoeda(s.valor)} × ${s.dias} de ${s.diasNoMes} dias de ${mesAno(s.refAno, s.refMes)} = ${formatarMoeda(s.proporcional)}`;
}

/** A conta do (i) da multa */
export function contaDaMulta(s: Pick<SugestaoMulta, "tipo" | "taxa" | "base" | "cobrancas" | "valor">): string {
  if (s.tipo === "VALOR") return `Valor fixo da multa de rescisão do contrato: ${formatarMoeda(s.valor)}`;
  const qtd = s.cobrancas === 1 ? "1 cobrança que sai" : `${s.cobrancas} cobranças que saem`;
  return `${pct(s.taxa)} de ${formatarMoeda(s.base)} (${qtd}) = ${formatarMoeda(s.valor)}`;
}

/** O valor que a pessoa confirmou: número com até 2 casas, maior que zero; senão null (nada é lançado) */
export function valorConfirmado(v: unknown): number | null {
  const n = typeof v === "string" ? Number(v.replace(",", ".")) : typeof v === "number" ? v : NaN;
  if (!Number.isFinite(n) || n <= 0 || n > 99999999) return null;
  return r2(n);
}

/** A linha do Histórico: o que a pessoa confirmou cobrar ao encerrar. null = não cobrou nada */
export function textoCobradoAoEncerrar(o: { proporcional: number | null; multa: { valor: number; numero: string } | null }): string | null {
  const partes = [
    o.proporcional != null ? `proporcional do mês ${formatarMoeda(o.proporcional)}` : null,
    o.multa ? `multa de rescisão ${formatarMoeda(o.multa.valor)} (${o.multa.numero})` : null,
  ].filter(Boolean);
  return partes.length ? `Cobrado ao encerrar: ${partes.join(" e ")}` : null;
}
