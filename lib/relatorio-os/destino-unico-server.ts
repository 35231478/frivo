/**
 * Relatório único, passo (c) (decisão do Edione de 21/12: uma OS = um relatório): os links antigos abrem o relatório
 * da OS. Quem tem na mão o link da atividade (/relatorio/atividade/<id>?t=, e o /r/<código> que leva até ele) ou o
 * de um relatório antigo da atividade (/relatorio/<token>, escopo ATIVIDADE) cai no /relatorio/os/<token>, na seção
 * daquela atividade. Nada se apaga: os registros antigos ficam; só o endereço passa a levar ao documento único.
 *
 * A medição completa (escopo MEDICAO_COMPLETA) não muda: é o documento do financeiro.
 */
import { prisma } from "@/lib/prisma";
import { gerarRelatoriosDaOs } from "@/lib/relatorio-server";
import { ancoraDaAtividade } from "@/lib/relatorio-os/ancora";
import { temModulo } from "@/lib/modulos/servidor";
import { tokenRelatorioNoFormato } from "@/lib/relatorio-atividade-link";
import { atividadeDoRelatorioCancelada, osCancelada } from "@/lib/publico/cancelado";
import { atividadeVencidaNoLink } from "@/lib/publico/validade-server";

/** /relatorio/os/<token>[/imprimir][#atividade-<id>] */
export function linkDoRelatorioUnico(token: string, op: { atividadeId?: string | null; imprimir?: boolean; pdf?: boolean } = {}) {
  // Relatório único (e): o PDF é o da OS inteira (sem âncora: o arquivo não abre numa seção)
  if (op.pdf) return `/relatorio/os/${encodeURIComponent(token)}/pdf`;
  const ancora = op.atividadeId ? `#${ancoraDaAtividade(op.atividadeId)}` : "";
  return `/relatorio/os/${encodeURIComponent(token)}${op.imprimir ? "/imprimir" : ""}${ancora}`;
}

const tokenDoGeral = (osId: string, empresaId: string) =>
  prisma.relatorioOs.findFirst({ where: { ordemServicoId: osId, empresaId, escopo: "GERAL" }, orderBy: { criadoEm: "desc" }, select: { tokenPublico: true } });

/**
 * O token do relatório da OS. A OS antiga, com atividade concluída antes do relatório único, ainda pode não ter o
 * dela: abre agora (o mesmo gerarRelatoriosDaOs da conclusão, idempotente e sob a trava da OS). null = a OS ainda
 * não tem nada concluído (o relatório não nasceu) ou falhou ao abrir: quem chamou fica na página antiga.
 */
export async function tokenDoRelatorioDaOs(osId: string, empresaId: string): Promise<string | null> {
  const ja = await tokenDoGeral(osId, empresaId);
  if (ja) return ja.tokenPublico;
  const aberto = await gerarRelatoriosDaOs(osId, empresaId).then(() => true, (e) => { console.error("Falha ao abrir o relatório da OS", e); return false; });
  return aberto ? (await tokenDoGeral(osId, empresaId))?.tokenPublico ?? null : null;
}

/**
 * O link antigo do relatório (/relatorio/<token>) vai para o relatório da OS? Devolve o destino, ou null quando fica
 * onde está: token que não existe (a página dá a 404), medição completa (o financeiro), OS cancelada (o "cancelado"
 * de sempre) ou a OS sem relatório ainda.
 * O relatório GERAL aberto pelo endereço antigo vai para o endereço dele (/relatorio/os/<o mesmo token>).
 */
export async function destinoDoRelatorioAntigo(token: string, op: { imprimir?: boolean } = {}): Promise<string | null> {
  const r = await prisma.relatorioOs.findUnique({
    where: { tokenPublico: token },
    select: { escopo: true, atividadeId: true, ordemServicoId: true, empresaId: true, ordemServico: { select: { status: true } } },
  });
  if (!r || r.escopo === "MEDICAO_COMPLETA" || osCancelada(r.ordemServico.status)) return null;
  const geral = r.escopo === "GERAL" ? token : await tokenDoRelatorioDaOs(r.ordemServicoId, r.empresaId);
  return geral ? linkDoRelatorioUnico(geral, { atividadeId: r.escopo === "ATIVIDADE" ? r.atividadeId : null, imprimir: op.imprimir }) : null;
}

/**
 * Relatório único (c): o destino do link da atividade no relatório da OS. Procura SÓ pelo token (como carregarAtividade:
 * token errado e id trocado dão null, e a página segue para a mesma 404). Fica na página antiga a atividade ou a OS
 * cancelada ("cancelado"), o link vencido (SEG-12) e a OS que ainda não tem o relatório (nada concluído).
 */
export async function destinoDoLinkDaAtividade(id: string, t: unknown, op: { pdf?: boolean } = {}): Promise<string | null> {
  if (!tokenRelatorioNoFormato(t)) return null;
  const a = await prisma.atividadeOs.findUnique({
    where: { tokenRelatorio: t },
    select: { id: true, empresaId: true, status: true, criadoEm: true, concluidaEm: true, ordemServicoId: true, ordemServico: { select: { clienteId: true, status: true } } },
  });
  if (!a || a.id !== id || atividadeDoRelatorioCancelada(a.ordemServico.status, a.status) || (await atividadeVencidaNoLink(a))) return null;
  const token = await tokenDoRelatorioDaOs(a.ordemServicoId, a.empresaId);
  return token ? linkDoRelatorioUnico(token, { atividadeId: a.id, pdf: op.pdf }) : null;
}

/**
 * R4: a entrada para o portal do cliente, que o link da atividade tinha embaixo do relatório e o da OS passa a ter (é
 * para ele que o link leva agora). Só com o módulo ligado e o portal liberado a este cliente; null = sem a entrada.
 */
export async function entradaDoPortalNoLink(osId: string, empresaId: string): Promise<string | null> {
  const os = await prisma.ordemServico.findFirst({ where: { id: osId, empresaId }, select: { cliente: { select: { portalAtivo: true } } } });
  return os?.cliente.portalAtivo && (await temModulo(empresaId, "portal")) ? "/portal" : null;
}
