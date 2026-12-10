/**
 * P-11 (g3-35): "Colar etiqueta QR" na ficha do equipamento, o lado do SERVIDOR. O técnico lê a etiqueta com o leitor
 * do app e o QR fica ligado ao equipamento que estava sem QR. Regras (a rota confere a permissão, o módulo e que a
 * atividade e o equipamento são dele):
 *  - a etiqueta é lida como no resto do app (URL …/qr/<token>, o token ou o código) e tem de ser DESTA empresa;
 *  - quem liga é o serviço do escritório (lib/qrcodes/regras › vincularQrcode): cancelada recusa; equipamento que já
 *    tem outro QR recusa; e, pelo app, a etiqueta de OUTRO equipamento recusa (`soAvulsa`: nunca tira o QR de lá);
 *  - a mesma etiqueta lida de novo no mesmo equipamento não é erro (nada muda);
 *  - fica no histórico da OS, com quem colou.
 */
import { prisma } from "@/lib/prisma";
import { statusHttp } from "@/lib/acoes-massa/regras";
import { vincularQrcode } from "@/lib/qrcodes/regras";
import { lerValorQr, MSG_QR_NAO_RECONHECIDO } from "@/lib/tecnico/qr-campo";
import type { ContextoExecucao } from "@/lib/execucao/contexto";
import type { ResultadoAcao } from "@/lib/execucao/acoes";
import { DO_APP } from "@/lib/colaborador/app";

export const ACAO_QR_COLADO_CAMPO = "QR colado em campo";

export interface ResultadoQrColado { codigo: string; tokenPublico: string; jaEra: boolean }

export async function colarEtiquetaQr(ctx: ContextoExecucao, equipamentoId: string, valorLido: string, usuarioNome: string): Promise<ResultadoAcao<ResultadoQrColado>> {
  const { empresaId, usuarioId } = ctx;
  const { token, codigo } = lerValorQr(valorLido);
  if (!token) return { ok: false, status: 400, erro: MSG_QR_NAO_RECONHECIDO };
  const qr = await prisma.qrcode.findFirst({
    where: { empresaId, OR: [{ tokenPublico: token }, { codigo }] },
    select: { id: true, codigo: true, tokenPublico: true, equipamentoId: true },
  });
  if (!qr) return { ok: false, status: 404, erro: MSG_QR_NAO_RECONHECIDO };
  if (qr.equipamentoId === equipamentoId) return { ok: true, status: 200, dados: { codigo: qr.codigo, tokenPublico: qr.tokenPublico, jaEra: true } };

  const r = await vincularQrcode(qr.id, equipamentoId, { empresaId, usuarioId, usuarioNome, origem: "individual" }, { soAvulsa: true });
  if (!r.ok) return { ok: false, status: statusHttp(r), erro: r.motivo };

  const eq = await prisma.equipamento.findFirst({ where: { id: equipamentoId, empresaId }, select: { nome: true, marca: true, modelo: true } });
  const titulo = (eq?.nome ?? "").trim() || [eq?.marca, eq?.modelo].filter((v) => (v ?? "").trim()).join(" ") || "Equipamento";
  await prisma.osHistorico.create({
    data: { ordemServicoId: ctx.atividade.ordemServico.id, usuarioId, acao: ACAO_QR_COLADO_CAMPO, detalhes: `${titulo}: etiqueta ${qr.codigo} colada em campo ${DO_APP}.` },
  });
  return { ok: true, status: 200, dados: { codigo: qr.codigo, tokenPublico: qr.tokenPublico, jaEra: false } };
}
