/**
 * Multa e juros (Cobrança C1): a multa e os juros padrão de cada meio (boleto e Pix) numa tela só, o aviso dos
 * limites legais e a sugestão do que cobrar no "Informar recebimento" da parcela vencida. Arquivo puro: serve à tela
 * e ao servidor.
 *
 * O boleto usa as colunas que já existem (Configuracao.boletoMultaPercentual / boletoJurosMesPercentual): a emissão
 * do banco só as LÊ, como antes (lib/financeiro/boleto-server.ts não muda). O Pix tem as suas (pix*).
 *
 * Os limites, conferidos no planalto.gov.br em 21/12/2026:
 *  - CDC (Lei 8.078/1990), art. 52, § 1º (redação da Lei 9.298/1996): "As multas de mora decorrentes do
 *    inadimplemento de obrigações no seu termo não poderão ser superiores a dois por cento do valor da prestação."
 *    Vale quando o cliente é consumidor.
 *  - Código Civil, art. 406 (redação da Lei 14.905/2024): juros sem taxa combinada seguem a taxa legal (a Selic menos
 *    a atualização monetária, §1º). O 1% ao mês é o costume do mercado e o que o Frivo sugere; a taxa que o contrato
 *    pode ter é pergunta ao contador (está no PR).
 */
import { round2 as centavos } from "@/lib/arredondar";
import { ENCARGO_MAXIMO, type Encargos } from "@/lib/financeiro/boleto-encargos";
import { passouDoPrazo, SEM_FERIADOS, type FeriadosDaEmpresa } from "@/lib/financeiro/dia-util-cobranca";

export const MEIOS_COBRANCA = ["BOLETO", "PIX"] as const;
export type MeioCobranca = (typeof MEIOS_COBRANCA)[number];
export type EncargosPorMeio = Record<MeioCobranca, Encargos>;

export const ROTULO_MEIO_COBRANCA: Record<MeioCobranca, string> = { BOLETO: "Boleto", PIX: "Pix" };

/** Multa de mora máxima ao consumidor (CDC, art. 52, § 1º), em % da parcela */
export const LIMITE_MULTA_CONSUMIDOR = 2;
/** Juros ao mês acima dos quais o Frivo avisa (o costume; a taxa do contrato é com o contador) */
export const LIMITE_JUROS_AVISO = 1;

export const ENCARGOS_POR_MEIO_FABRICA: EncargosPorMeio = {
  BOLETO: { multaPercentual: 2, jurosPercentualMes: 1 },
  PIX: { multaPercentual: 2, jurosPercentualMes: 1 },
};

/** Os textos da tela (fora do JSX: a régua de despoluição pede textos longos em constantes) */
export const MSG_COBRANCAS = {
  titulo: "Multa e juros",
  descricao: "Multa e juros padrão de cada meio de pagamento",
  dica: "O que a empresa cobra de quem paga depois do vencimento. O boleto leva estes valores ao banco na emissão; no Pix, o Frivo sugere a multa e os juros no recebimento informado com atraso.",
  limites: "Limites legais: multa de até 2% da parcela quando o cliente é consumidor (Código de Defesa do Consumidor, art. 52, § 1º). Juros: até 1% ao mês é o usual; sem taxa no contrato, vale a taxa legal do Código Civil (art. 406, Lei 14.905/2024). Na dúvida, confirme com o contador.",
  vazio: "Preencha a multa e os juros de cada meio. Para não cobrar, use 0.",
  salvo: "Multa e juros salvos.",
  bancoInter: "A multa e os juros que o boleto leva ficam em Configurações › Cobrança, junto com os do Pix.",
} as const;

const pct = (n: number) => n.toLocaleString("pt-BR", { maximumFractionDigits: 2 });

/** Os avisos de um meio: o que passa dos limites (a tela avisa e deixa salvar; o teto de digitação é ENCARGO_MAXIMO) */
export function avisosLegais(e: Encargos): string[] {
  const avisos: string[] = [];
  if (e.multaPercentual > LIMITE_MULTA_CONSUMIDOR) {
    avisos.push(`Multa de ${pct(e.multaPercentual)}%: acima de 2% não vale para cliente consumidor (CDC, art. 52, § 1º).`);
  }
  if (e.jurosPercentualMes > LIMITE_JUROS_AVISO) {
    avisos.push(`Juros de ${pct(e.jurosPercentualMes)}% ao mês: acima de 1% ao mês, confira com o contador se o contrato prevê essa taxa.`);
  }
  return avisos;
}

/** O texto digitado ("2", "2,5", "0") vira número; vazio ou inválido é null */
export function lerPercentual(t: string): number | null {
  const s = t.trim().replace(",", ".");
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

/** Por que não dá para salvar (null = dá): todos preenchidos e de 0 a ENCARGO_MAXIMO */
export function motivoNaoSalvarEncargos(textos: Record<MeioCobranca, { multa: string; juros: string }>): string | null {
  for (const m of MEIOS_COBRANCA) {
    const multa = lerPercentual(textos[m].multa);
    const juros = lerPercentual(textos[m].juros);
    if (multa === null || juros === null) return MSG_COBRANCAS.vazio;
    if (multa < 0 || juros < 0 || multa > ENCARGO_MAXIMO || juros > ENCARGO_MAXIMO) {
      return `${ROTULO_MEIO_COBRANCA[m]}: multa e juros vão de 0 a ${ENCARGO_MAXIMO}%.`;
    }
  }
  return null;
}

/** O meio da forma de pagamento da conta (só boleto e Pix têm multa e juros padrão) */
export function meioDaForma(forma: string | null | undefined): MeioCobranca | null {
  return forma === "BOLETO" || forma === "PIX" ? forma : null;
}

/** Dias entre duas chaves "AAAA-MM-DD" (b − a) */
function diasEntre(a: string, b: string): number {
  const d = (k: string) => Date.UTC(Number(k.slice(0, 4)), Number(k.slice(5, 7)) - 1, Number(k.slice(8, 10)));
  return Math.round((d(b) - d(a)) / 86_400_000);
}


export interface SugestaoEncargos { meio: MeioCobranca; dias: number; multa: number; juros: number }

/**
 * A multa e os juros do padrão da empresa para um recebimento atrasado: a multa sobre o valor recebido e os juros
 * pro rata dia (a taxa ao mês / 30 × dias de atraso), como o banco calcula no boleto. Null quando não há atraso, o
 * meio não tem padrão (dinheiro, cartão…), o padrão é zero ou o boleto que venceu em dia sem banco foi pago no dia útil seguinte.
 */
export function sugestaoEncargos(o: {
  valor: number; vencimento: string | null; dataRecebimento: string; forma: string | null; padrao: EncargosPorMeio | null;
  /** Os feriados que a empresa cadastrou: o boleto que vence num deles não tem multa nem juros até o dia útil seguinte */
  feriados?: FeriadosDaEmpresa;
}): SugestaoEncargos | null {
  const meio = meioDaForma(o.forma);
  if (!meio || !o.padrao || !o.vencimento || !(o.valor > 0)) return null;
  const dias = diasEntre(o.vencimento.slice(0, 10), o.dataRecebimento.slice(0, 10));
  if (dias <= 0 || !passouDoPrazo(o.vencimento.slice(0, 10), o.dataRecebimento.slice(0, 10), meio === "BOLETO", o.feriados ?? SEM_FERIADOS)) return null;
  const e = o.padrao[meio];
  const multa = centavos((o.valor * e.multaPercentual) / 100);
  const juros = centavos((o.valor * e.jurosPercentualMes) / 100 / 30 * dias);
  if (multa <= 0 && juros <= 0) return null;
  return { meio, dias, multa, juros };
}
