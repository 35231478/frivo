/**
 * Importar receitas e despesas com mês fechado: a conferência da planilha avisa antes de gravar, como a Nova receita e a
 * Nova despesa. A linha com competência no mês fechado entra, com o aviso; a já paga ou recebida com data dentro dele é
 * erro, e a planilha não entra enquanto houver erro.
 */
import { chaveDiaCivil } from "@/lib/fuso";
import { msgBaixaEmMesFechado, msgLinhaEmMesFechado } from "@/lib/financeiro/mes-fechado";
import { mesesFechados } from "@/lib/financeiro/mes-fechado-server";
import { resumoDasLinhas, type Analise } from "@/lib/importacao/motor";

const mesDe = (v: unknown) => (v ? chaveDiaCivil(v as string).slice(0, 7) : "");

/** A análise com os avisos e os meses fechados das linhas que entram ("AAAA-MM") */
export async function avisarMesFechado(empresaId: string, analise: Analise): Promise<{ analise: Analise; mesesFechados: string[] }> {
  const fechados = await mesesFechados(empresaId);
  if (!fechados.size) return { analise, mesesFechados: [] };
  const meses = new Set<string>();
  const linhas = analise.linhas.map((l) => {
    if (l.status !== "criar" || !l.dados) return l;
    const d = l.dados;
    const baixa = mesDe(d.dataPagamento ?? d.dataRecebimento);
    if (fechados.has(baixa)) return { ...l, status: "erro" as const, erros: [msgBaixaEmMesFechado(baixa)], dados: undefined, avisos: undefined };
    const mes = mesDe(d.competencia ?? d.vencimento);
    if (!fechados.has(mes)) return l;
    meses.add(mes);
    return { ...l, avisos: [msgLinhaEmMesFechado(mes), ...(l.avisos ?? [])] };
  });
  return { analise: { ...analise, linhas, resumo: resumoDasLinhas(linhas) }, mesesFechados: [...meses].sort() };
}
