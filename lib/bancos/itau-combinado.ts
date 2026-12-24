/**
 * O que foi combinado na emissão do boleto do Itaú: multa, juros, desconto e a mensagem da pessoa. O PDF do Itaú é
 * montado pelo Frivo (o do Inter vem pronto do banco) e a baixa precisa saber se o que veio a menos era desconto. Fica
 * no próprio evento "Boleto emitido" do histórico, em frases que a pessoa também lê; sem coluna nova. Regra pura.
 */
import { formatarData, formatarMoeda } from "@/lib/utils";

const SEPARADOR = " | ";
const RE_DESCONTO = /^Desconto de R\$\s?([\d.]+,\d{2}) até /;
const pct = (n: number) => `${n.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}%`;
const linhas = (t: string | null | undefined) => (t ?? "").split(/\r?\n|\|/).map((l) => l.replace(/\s+/g, " ").trim()).filter(Boolean);

export interface CombinadoItau { multaPercentual?: number; jurosPercentualMes?: number; descontoValor?: number; vencimento: string; mensagem?: string }

/** O fim do detalhe do evento: " | Após o vencimento, ... | Desconto de ... | mensagem" (nada combinado = "") */
export function textoDoCombinado(o: CombinadoItau): string {
  const multa = o.multaPercentual && o.multaPercentual > 0 ? `multa de ${pct(o.multaPercentual)}` : null;
  const juros = o.jurosPercentualMes && o.jurosPercentualMes > 0 ? `juros de ${pct(o.jurosPercentualMes)} ao mês` : null;
  const partes = [
    multa || juros ? `Após o vencimento, ${[multa, juros].filter(Boolean).join(" e ")}.` : null,
    o.descontoValor && o.descontoValor > 0 ? `Desconto de ${formatarMoeda(o.descontoValor)} até ${formatarData(o.vencimento)}.` : null,
    // A mensagem é da pessoa: uma linha dela nunca vale como o desconto combinado
    ...linhas(o.mensagem).map((l) => (RE_DESCONTO.test(l) ? `Mensagem: ${l}` : l)),
  ].filter(Boolean);
  return partes.length ? SEPARADOR + partes.join(SEPARADOR) : "";
}

/** As instruções do PDF, lidas do evento da emissão (boleto sem nada combinado = []) */
export const instrucoesDoCombinado = (detalhe: string | null | undefined): string[] => linhas((detalhe ?? "").split(SEPARADOR).slice(1).join("\n"));

/** O desconto combinado na emissão, em reais (0 = nenhum) */
export function descontoDoCombinado(detalhe: string | null | undefined): number {
  for (const l of instrucoesDoCombinado(detalhe)) {
    const m = RE_DESCONTO.exec(l);
    if (m) return Number(m[1].replace(/\./g, "").replace(",", "."));
  }
  return 0;
}
