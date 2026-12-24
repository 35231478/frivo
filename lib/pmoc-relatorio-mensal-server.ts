/**
 * PMOC C4 — o relatório mensal: lê o plano (o mesmo carregamento do documento) e os atendimentos das OS do mês, e
 * devolve o PDF. Não grava nada; o PDF da mesma versão do conteúdo fica na memória do servidor (DOC-83).
 */
import { prisma } from "@/lib/prisma";
import { chaveDiaBR } from "@/lib/fuso";
import { carregarDocumento, type DocumentoCarregado, type ReferenciaDoPlano } from "@/lib/pmoc-documento-server";
import { competenciaValida, montarRelatorioMensal, type RelatorioMensal } from "@/lib/pmoc-relatorio-mensal";
import { gerarPdfRelatorioMensal, type RelatorioMensalPdf } from "@/lib/pmoc-relatorio-mensal-pdf";
import { recortarPorLocal } from "@/lib/pmoc-local";
import { textoDaAprovacao } from "@/lib/pmoc-aprovacao-mes";
import { alteracaoDepoisDaAprovacao, atendimentosDasOs, conteudoDosMeses, osDosMeses } from "@/lib/pmoc-aprovacao-server";
import { pdfPeloConteudo, versaoDoConteudo } from "@/lib/pdf-pelo-conteudo";

/** Muda quando o layout do PDF do relatório mensal muda (a versão guardada deixa de valer) */
const GERADOR_RELATORIO_MENSAL = "pmoc-relatorio-mensal-8"; // 8: o título da seção na folha do começo da tabela; 7: a data de execução, quando não é a do cronograma; 6: os locais do plano e a coluna Local; 5: a última folha com menos de um terço aperta os espaços; 4: o padrão dos documentos (docs/varredura/pdfs.md); 3: o que mudou depois da aprovação do RT (D-29)

export type ResultadoRelatorio =
  | { ok: true; pdf: RelatorioMensalPdf & { versao: string }; modelo: RelatorioMensal; carregado: DocumentoCarregado }
  | { ok: false; motivo: "PLANO" | "MES" };

/** O relatório do mês `mes` ("AAAA-MM") do plano, inteiro ou de um `local` só (a aprovação do RT é a do mês inteiro): PLANO = não existe para esta referência; MES = mês sem relatório */
export async function gerarRelatorioMensal(ref: ReferenciaDoPlano, mes: unknown, agora: Date = new Date(), origem?: string | null, local?: string | readonly string[] | null): Promise<ResultadoRelatorio> {
  const carregado = await carregarDocumento(ref, agora, origem);
  if (!carregado) return { ok: false, motivo: "PLANO" };
  const dados = local ? recortarPorLocal(carregado.dados, local) : carregado.dados;
  if (!dados) return { ok: false, motivo: "PLANO" };
  if (!competenciaValida(mes, carregado.dados.pmoc, chaveDiaBR(agora))) return { ok: false, motivo: "MES" };
  // D-28: a aprovação do RT no sistema, quando há (opcional)
  const aprovacao = await prisma.pmocAprovacaoMes.findFirst({ where: { pmocId: carregado.pmocId, mes, ativo: true }, select: { rtNome: true, rtRegistro: true, aprovadoEm: true, conteudo: true } });
  const atendimentos = await atendimentosDasOs(osDosMeses(carregado, [mes]));
  // D-29: o registro mudou depois da aprovação? O PDF diz quando e o que mudou (no de um local, só o que é dele)
  const alteracao = aprovacao ? await alteracaoDepoisDaAprovacao(aprovacao, (await conteudoDosMeses(carregado, [mes], atendimentos)).get(mes),
    dados.recorte && local ? { empresaId: carregado.empresaId, unidadeIds: typeof local === "string" ? [local] : [...local] } : null) : null;
  const modelo = montarRelatorioMensal(dados, mes, atendimentos, aprovacao ? textoDaAprovacao(aprovacao) : null, alteracao);
  // DOC-83: guardado pelo conteúdo (lib/pdf-pelo-conteudo); a versão vira o ETag da resposta
  const versao = versaoDoConteudo(GERADOR_RELATORIO_MENSAL, modelo);
  const pdf = await pdfPeloConteudo(versao, () => gerarPdfRelatorioMensal(modelo));
  return { ok: true, pdf: { ...pdf, versao }, modelo, carregado };
}
