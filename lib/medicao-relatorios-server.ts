import { prisma } from "@/lib/prisma";
import { carregarRelatorioComFotosPeloLink } from "@/lib/relatorio-server";
import { dadosRelatorioMensalContrato, type RelatorioMensalContrato } from "@/lib/relatorio-mensal-contrato";

export type RelatorioDaMedicao = NonNullable<Awaited<ReturnType<typeof carregarRelatorioComFotosPeloLink>>>;

export interface RelatoriosDaMedicao {
  /** O relatório consolidado vinculado à medição ("Gerar medição completa") */
  consolidado: RelatorioDaMedicao | null;
  /** D1: a medição mensal de contrato, com o resumo das OS do período e a próxima manutenção */
  mensal: RelatorioMensalContrato | null;
  /** D1: os relatórios completos do mês (os da medição mensal de contrato) */
  relatoriosDoMes: RelatorioDaMedicao[];
}

/**
 * O que vem depois da medição, na página do link E na impressão (DOC-42: o PDF é o que o cliente vê na tela):
 * o relatório consolidado, o resumo mensal do contrato e os relatórios do mês.
 *  - DOC-40: cada relatório vem com os blocos dos equipamentos (checklist e fotos), como o link do relatório;
 *  - DOC-44: as fotos vêm POR REFERÊNCIA, pela rota de foto do link de cada relatório (nada dentro do HTML; na
 *    impressão, no tamanho de impressão), e as consultas correm em paralelo.
 * Só relatórios da empresa da medição.
 */
export async function relatoriosDaMedicao(medicao: { id: string; empresaId: string; contratoId: string | null }, impressao = false): Promise<RelatoriosDaMedicao> {
  const [vinculado, mensal] = await Promise.all([
    prisma.relatorioOs.findFirst({ where: { medicaoId: medicao.id, empresaId: medicao.empresaId, escopo: "MEDICAO_COMPLETA" }, select: { tokenPublico: true } }),
    medicao.contratoId ? dadosRelatorioMensalContrato(medicao.id) : null,
  ]);
  const [consolidado, ...doMes] = await Promise.all([
    vinculado ? carregarRelatorioComFotosPeloLink(vinculado.tokenPublico, impressao) : null,
    ...(mensal?.relatoriosDoMes ?? []).map((t) => carregarRelatorioComFotosPeloLink(t, impressao)),
  ]);
  return { consolidado, mensal, relatoriosDoMes: doMes.filter((r): r is RelatorioDaMedicao => !!r) };
}
