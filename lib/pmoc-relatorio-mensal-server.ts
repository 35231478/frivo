/**
 * PMOC C4 — o relatório mensal: lê o plano (o mesmo carregamento do documento) e os atendimentos das OS do mês, e
 * devolve o PDF. Não grava nada; o PDF da mesma versão do conteúdo fica na memória do servidor (DOC-83).
 */
import { prisma } from "@/lib/prisma";
import { chaveDiaBR } from "@/lib/fuso";
import { carregarDocumento, type DocumentoCarregado, type ReferenciaDoPlano } from "@/lib/pmoc-documento-server";
import { competenciaValida, montarRelatorioMensal, type AtendimentoDoMes, type RelatorioMensal } from "@/lib/pmoc-relatorio-mensal";
import { gerarPdfRelatorioMensal, type RelatorioMensalPdf } from "@/lib/pmoc-relatorio-mensal-pdf";
import { textoDaAprovacao } from "@/lib/pmoc-aprovacao-mes";
import { pdfPeloConteudo, versaoDoConteudo } from "@/lib/pdf-pelo-conteudo";

/** Quando o técnico atendeu cada equipamento nas OS do mês (a atividade cancelada não conta) */
async function atendimentosDasOs(osIds: string[]): Promise<AtendimentoDoMes[]> {
  if (!osIds.length) return [];
  const linhas = await prisma.atividadeEquipamento.findMany({
    where: { atividade: { ordemServicoId: { in: osIds }, status: { not: "CANCELADA" } } },
    orderBy: { criadoEm: "asc" },
    select: { equipamentoId: true, feito: true, feitoEm: true, observacao: true, atividade: { select: { ordemServicoId: true, tecnico: { select: { nome: true } } } } },
  });
  // OS em visitas: o mesmo equipamento pode estar em mais de uma atividade — vale a que foi feita (a mais recente)
  const porChave = new Map<string, AtendimentoDoMes>();
  for (const l of linhas) {
    const k = `${l.atividade.ordemServicoId}|${l.equipamentoId}`;
    const atual = porChave.get(k);
    const este: AtendimentoDoMes = {
      osId: l.atividade.ordemServicoId, equipamentoId: l.equipamentoId,
      feitoEm: l.feito && l.feitoEm ? l.feitoEm.toISOString() : null, tecnico: l.feito ? l.atividade.tecnico?.nome ?? null : null, observacao: l.observacao,
    };
    if (!atual || (este.feitoEm && (!atual.feitoEm || este.feitoEm > atual.feitoEm))) porChave.set(k, { ...este, observacao: este.observacao ?? atual?.observacao ?? null });
    else if (!atual.observacao && este.observacao) atual.observacao = este.observacao;
  }
  return [...porChave.values()];
}

/** Muda quando o layout do PDF do relatório mensal muda (a versão guardada deixa de valer) */
const GERADOR_RELATORIO_MENSAL = "pmoc-relatorio-mensal-2"; // 2: as assinaturas e a aprovação do RT (fiscalização)

export type ResultadoRelatorio =
  | { ok: true; pdf: RelatorioMensalPdf & { versao: string }; modelo: RelatorioMensal; carregado: DocumentoCarregado }
  | { ok: false; motivo: "PLANO" | "MES" };

/** O relatório do mês `mes` ("AAAA-MM") do plano: PLANO = não existe para esta referência; MES = mês sem relatório */
export async function gerarRelatorioMensal(ref: ReferenciaDoPlano, mes: unknown, agora: Date = new Date(), origem?: string | null): Promise<ResultadoRelatorio> {
  const carregado = await carregarDocumento(ref, agora, origem);
  if (!carregado) return { ok: false, motivo: "PLANO" };
  if (!competenciaValida(mes, carregado.dados.pmoc, chaveDiaBR(agora))) return { ok: false, motivo: "MES" };
  const osIds = [...new Set(carregado.dados.estado.execucoes.filter((x) => x.periodo === mes && x.os).map((x) => x.os!.id))];
  // D-28: a aprovação do RT no sistema, quando há (opcional)
  const aprovacao = await prisma.pmocAprovacaoMes.findFirst({ where: { pmocId: carregado.pmocId, mes, ativo: true }, select: { rtNome: true, rtRegistro: true, aprovadoEm: true } });
  const modelo = montarRelatorioMensal(carregado.dados, mes, await atendimentosDasOs(osIds), aprovacao ? textoDaAprovacao(aprovacao) : null);
  // DOC-83: guardado pelo conteúdo (lib/pdf-pelo-conteudo); a versão vira o ETag da resposta
  const versao = versaoDoConteudo(GERADOR_RELATORIO_MENSAL, modelo);
  const pdf = await pdfPeloConteudo(versao, () => gerarPdfRelatorioMensal(modelo));
  return { ok: true, pdf: { ...pdf, versao }, modelo, carregado };
}
