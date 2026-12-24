/**
 * Desconto por N meses (24/12): a pessoa diz quanto, a partir de que mês e por quantos meses, e o Frivo liga e desliga
 * sozinho. Regras puras. O desconto entra só nas cobranças ainda PREVISTAS desses meses, cada uma com o valor dela (o
 * mesmo "só desta parcela" do D2): o valor do contrato não muda, a cobrança do mês seguinte já está no valor cheio e a
 * que virou fatura, boleto ou recebimento fica como está. Nada precisa ser desfeito depois.
 */
import { z } from "zod";
import { round2, valorDesconto } from "@/lib/orcamentos/calculo";
import { formatarMoeda } from "@/lib/utils";

export const DESCONTO_MESES_MAX = 60;

const competencia = { ano: z.number().int().min(2000).max(2200), mes: z.number().int().min(1).max(12), meses: z.number().int().min(1, "Informe por quantos meses.").max(DESCONTO_MESES_MAX, `O desconto vai até ${DESCONTO_MESES_MAX} meses.`) };
/** O que a tela manda: dar o desconto ou voltar ao valor cheio nas previstas desses meses */
export const descontoMesesSchema = z.discriminatedUnion("acao", [
  z.object({ acao: z.literal("APLICAR"), ...competencia, tipo: z.enum(["VALOR", "PERCENTUAL"]), valor: z.number().positive("Informe o desconto.") }).strict(),
  z.object({ acao: z.literal("TIRAR"), ...competencia }).strict(),
]);
export type EntradaDescontoMeses = z.infer<typeof descontoMesesSchema>;

/** Uma cobrança prevista do contrato, com o valor de agora e o cheio (o do contrato naquele mês) */
export interface PrevistaDoContrato { id: string; ano: number; mes: number; vencimento: string | null; valor: number; cheio: number }
export interface LinhaDesconto extends PrevistaDoContrato { novo: number }

const indice = (c: { ano: number; mes: number }) => c.ano * 12 + c.mes;

/**
 * O que muda em cada cobrança dos N meses. `erro`: por que não dá para aplicar. `limite`: contrato sem data de término, o último
 * mês com cobrança prevista (prometer além dele deixaria o desconto pela metade).
 */
export function planoDoDesconto(previstas: readonly PrevistaDoContrato[], e: EntradaDescontoMeses, limite?: { ano: number; mes: number } | null): { linhas: LinhaDesconto[]; erro: null } | { linhas: []; erro: string } {
  const de = indice(e), ate = de + e.meses;
  const noPeriodo = previstas.filter((p) => indice(p) >= de && indice(p) < ate);
  if (!noPeriodo.length) return { linhas: [], erro: "Nenhuma cobrança prevista nesses meses." };
  if (e.acao === "TIRAR") {
    const linhas = noPeriodo.map((p) => ({ ...p, novo: p.cheio })).filter((p) => p.novo !== p.valor);
    return linhas.length ? { linhas, erro: null } : { linhas: [], erro: "Essas cobranças já estão no valor cheio." };
  }
  if (limite && ate > indice(limite) + 1) return { linhas: [], erro: `As cobranças previstas vão até ${mesAno(limite)}: o desconto vai no máximo até lá.` };
  if (e.tipo === "PERCENTUAL" && e.valor >= 100) return { linhas: [], erro: "O desconto precisa ser menor que 100%." };
  const linhas = noPeriodo.map((p) => ({ ...p, novo: round2(p.cheio - valorDesconto(p.cheio, e.valor, e.tipo)) }));
  if (linhas.some((l) => l.novo <= 0)) return { linhas: [], erro: "O desconto precisa ser menor que o valor da cobrança." };
  return { linhas, erro: null };
}

/** "10%" ou "R$ 100,00" */
export const textoDoDesconto = (tipo: "VALOR" | "PERCENTUAL", valor: number) => (tipo === "PERCENTUAL" ? `${valor.toLocaleString("pt-BR", { maximumFractionDigits: 2 })}%` : formatarMoeda(valor));

/** "01/2027" */
export const mesAno = (c: { ano: number; mes: number }) => `${String(c.mes).padStart(2, "0")}/${c.ano}`;
/** "de 01/2027 a 03/2027" ou "em 01/2027", pelas cobranças que mudam */
export function periodoDoDesconto(linhas: readonly { ano: number; mes: number }[]): string {
  const [a, b] = [linhas[0], linhas[linhas.length - 1]];
  return indice(a) === indice(b) ? `em ${mesAno(a)}` : `de ${mesAno(a)} a ${mesAno(b)}`;
}
/** Quando o valor cheio volta: na primeira cobrança prevista depois do desconto (nenhuma = só diz que volta) */
export function textoDaVolta(previstas: readonly { ano: number; mes: number }[], e: { ano: number; mes: number; meses: number }): string {
  const volta = previstas.find((p) => indice(p) >= indice(e) + e.meses);
  return volta ? `Em ${mesAno(volta)}, volta sozinho ao valor cheio.` : "Depois desses meses, volta sozinho ao valor cheio.";
}

const valores = (linhas: readonly LinhaDesconto[]) => {
  const iguais = linhas.every((l) => l.cheio === linhas[0].cheio && l.novo === linhas[0].novo);
  return iguais ? ` (${formatarMoeda(linhas[0].cheio)} → ${formatarMoeda(linhas[0].novo)})` : "";
};

export const PREFIXO_DESCONTO_MESES = "Desconto por meses";
/** A linha do Histórico do contrato */
export function motivoDoDesconto(e: EntradaDescontoMeses, linhas: readonly LinhaDesconto[], previstas: readonly PrevistaDoContrato[]): string {
  const n = linhas.length === 1 ? "1 cobrança" : `${linhas.length} cobranças`;
  if (e.acao === "TIRAR") return `${PREFIXO_DESCONTO_MESES}: retirado ${periodoDoDesconto(linhas)}. ${n} de volta ao valor cheio.`;
  return `${PREFIXO_DESCONTO_MESES}: ${textoDoDesconto(e.tipo, e.valor)} ${periodoDoDesconto(linhas)}, ${n}${valores(linhas)}. ${textoDaVolta(previstas, e)}`;
}
