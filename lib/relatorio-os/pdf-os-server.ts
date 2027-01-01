/**
 * RELATÓRIO ÚNICO, passo (e): o PDF do relatório da OS, um só (servidor). Plano aprovado pelo Edione em 21/12, linha 4:
 * "o PDF do servidor passa a ser o da OS, um só".
 *
 * Cada atividade CONCLUÍDA da OS é uma seção do PDF, na ordem das seções da página e com o mesmo número delas
 * ("Atividade 2 de 3"); cada uma é montada como o PDF da atividade era (a mesma montagem, lib/relatorio-atividade-pdf-
 * server), então o que a empresa liga na configuração vale igual na tela, no link, no portal e no PDF. O aceite do
 * cliente (um por OS) e a verificação saem uma vez, no fim; o código é o do link do relatório da OS (a página mostra o
 * mesmo no rodapé) e o QR abre o relatório da OS.
 *
 * Guardado em relatorio_os_pdfs (uma linha por relatório), com a versão do conteúdo: outra atividade concluiu, uma
 * foto, o aceite, e o PDF é gerado de novo.
 */
import { createHash } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { carregarAtividade } from "@/lib/relatorio-server";
import { geralDaOsNoPdf, gerarRelatorioOsPdf, nomeArquivoRelatorio, type DadosRelatorioAtividadePdf, type FechoRelatorioOs } from "@/lib/relatorio-atividade-pdf";
import { montagemDaAtividade, versaoDoPdf, VERSAO_GERADOR, type GeracaoPdf } from "@/lib/relatorio-atividade-pdf-server";
import { codigoVerificacao } from "@/lib/relatorio-atividade-link";
import { osCancelada } from "@/lib/publico/cancelado";
import { relatorioVencidoNoLink } from "@/lib/publico/validade-server";
import { relatorioPorToken } from "@/lib/relatorio-os/dados";
import { aguardaRt } from "@/lib/relatorio-os/revisao-rt-server";
import { mostraSecao, type SecaoRelatorioId } from "@/lib/relatorio-os/config";

/** A versão do PDF da OS: muda com o gerador; e "os-2", quando a montagem das seções muda */
export const VERSAO_GERADOR_OS = `${VERSAO_GERADOR}+os-2`;

export type PedidoPdfDaOs =
  | { tipo: "nao-encontrado" }
  | { tipo: "cancelado" }
  | { tipo: "vencido" }
  /** O modelo exige responsável técnico, e ele ainda não assinou */
  | { tipo: "em-revisao" }
  /** Nenhuma atividade concluída ainda (o relatório da OS nasce na primeira; não deveria acontecer) */
  | { tipo: "vazio" }
  | { tipo: "ok"; empresaId: string; relatorioId: string; geracao: GeracaoPdf; nomeArquivo: string };

/** O endereço do PDF do relatório da OS (o mesmo token do link) */
export const linkPdfDoRelatorioOs = (token: string) => `/relatorio/os/${encodeURIComponent(token)}/pdf`;

/**
 * O pedido do PDF do relatório da OS pelo token do link. Só o relatório da OS (escopo GERAL): o da medição completa e
 * o antigo da atividade não têm este PDF. `urlBase`: a base pública do endereço que vira o QR.
 */
export async function pedidoDoPdfDaOs(token: string, urlBase: string | null, agora: Date = new Date()): Promise<PedidoPdfDaOs> {
  if (!token) return { tipo: "nao-encontrado" };
  const rel = await prisma.relatorioOs.findUnique({
    where: { tokenPublico: token },
    select: { id: true, empresaId: true, escopo: true, ordemServicoId: true, ordemServico: { select: { numero: true, status: true } } },
  });
  if (!rel || rel.escopo !== "GERAL") return { tipo: "nao-encontrado" };
  // SEG-12: OS cancelada, nem o PDF sai; o link vencido, a mesma resposta da página
  if (osCancelada(rel.ordemServico.status)) return { tipo: "cancelado" };
  if (await relatorioVencidoNoLink(token)) return { tipo: "vencido" };
  if (await aguardaRt(rel.ordemServicoId, rel.empresaId)) return { tipo: "em-revisao" };

  // As atividades na ordem das seções da página (criação); só as concluídas viram parte do PDF, com o número delas
  const todas = await prisma.atividadeOs.findMany({
    where: { ordemServicoId: rel.ordemServicoId, empresaId: rel.empresaId },
    orderBy: { criadoEm: "asc" },
    select: { id: true, status: true, tokenRelatorio: true },
  });
  const concluidas = todas.map((a, i) => ({ ...a, numero: i + 1 })).filter((a) => a.status === "CONCLUIDA");
  const montagens = (await Promise.all(concluidas.map(async (a) => {
    const dados = await carregarAtividade(a.id, a.tokenRelatorio, { fotos: "referencia" });
    if (!dados) return null;
    return { atividade: a, telaSalva: dados.telaSalva, montagem: await montagemDaAtividade(dados, agora, urlBase) };
  }))).filter((m): m is NonNullable<typeof m> => !!m);
  if (!montagens.length) return { tipo: "vazio" };

  // O que a montagem da atividade não traz: os previstos, os valores, o resumo, a descrição, os não atendidos e as observações da OS e o
  // formulário de cada atividade. Os mesmos da página do link, com a mesma configuração
  const daOs = await relatorioPorToken(token, { fotos: "referencia" });
  const os = daOs?.dados, ve = (s: SecaoRelatorioId) => !!daOs && mostraSecao(daOs.config, s);
  const comFormulario = (x: DadosRelatorioAtividadePdf, atividadeId: string, secoes = os?.secoes): DadosRelatorioAtividadePdf => {
    const geral = ve("checklistGeral") ? secoes?.find((s) => s.atividadeId === atividadeId)?.geral : null;
    return geral ? { ...x, geral: null, formulario: geral.checklist, fotosServico: ve("fotos") ? [...x.fotosServico, ...geral.fotos] : x.fotosServico } : x;
  };

  const revisaoRt = os?.assinaturas.revisao ?? null;
  // O aceite é um por OS (a montagem de cada atividade traz o mesmo): sai uma vez, no fim. Cada parte vai sem o
  // aceite e sem a verificação dela
  const semFecho = (x: DadosRelatorioAtividadePdf): DadosRelatorioAtividadePdf => ({ ...x, aceite: null, verificacao: null, ...(revisaoRt && { revisaoRt }) });
  const fecho: FechoRelatorioOs = {
    numero: rel.ordemServico.numero,
    aceite: montagens[0].montagem.semFotos.aceite,
    verificacao: { codigo: codigoVerificacao(token), url: urlBase ? `${urlBase.replace(/\/$/, "")}/relatorio/os/${encodeURIComponent(token)}` : null },
    geral: os ? geralDaOsNoPdf(os, montagens[0].montagem.semFotos.secoes, montagens[0].telaSalva) : null,
    secoes: { numeros: montagens.map((m) => m.atividade.numero), total: todas.length },
    resumoOs: ve("resultado") ? os?.resumoOs ?? null : null,
    descricao: os?.solicitacao ?? null,
    naoAtendidos: ve("naoAtendidos") ? (os?.naoAtendidos ?? []).map((e) => [e.titulo, e.local].filter(Boolean).join(", ")) : [],
    observacoes: ve("observacoes") ? os?.observacoes ?? [] : [],
  };
  const hash = createHash("sha256").update(VERSAO_GERADOR_OS);
  for (const m of montagens) hash.update(versaoDoPdf(comFormulario(semFecho(m.montagem.semFotos), m.atividade.id), m.montagem.capas));
  const { verificacao: _url, ...fechoNaVersao } = fecho; // o endereço muda com a base (local, prévia); o código não
  hash.update(JSON.stringify({ ...fechoNaVersao, codigo: fecho.verificacao?.codigo }));

  const geracao: GeracaoPdf = {
    versao: hash.digest("hex"),
    gerar: async (op) => {
      // Só aqui as fotos são lidas: cada atividade de novo, com a carga completa
      // A foto que é resposta do formulário da atividade vem da carga da OS (só quando existe: ela lê todas as fotos)
      const comFotos = os?.secoes.some((s) => s.geral.fotos.length) ? (await relatorioPorToken(token))?.dados.secoes : os?.secoes;
      const partes = await Promise.all(montagens.map(async ({ atividade: a, montagem }) => {
        const completa = await carregarAtividade(a.id, a.tokenRelatorio);
        if (!completa) throw new Error("A atividade deixou de existir durante o pedido.");
        return comFormulario(semFecho(montagem.montar(completa)), a.id, comFotos);
      }));
      return (await gerarRelatorioOsPdf(partes, fecho, op)).bytes;
    },
  };
  return { tipo: "ok", empresaId: rel.empresaId, relatorioId: rel.id, geracao, nomeArquivo: nomeArquivoRelatorio(rel.ordemServico.numero, rel.ordemServico.numero) };
}
