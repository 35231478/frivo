/**
 * P-11 (g3-35): "Colar etiqueta QR" na ficha do equipamento, o lado do SERVIDOR. O técnico lê a etiqueta com o leitor
 * do app e o QR fica ligado ao equipamento que estava sem QR. Regras (a rota confere a permissão, o módulo e que a
 * atividade e o equipamento são dele):
 *  - a etiqueta livre desta empresa é ligada; a cancelada e a que já está em OUTRO equipamento recusam (nunca tira o QR
 *    de lá); equipamento que já tem outro QR recusa (a regra única: lib/qrcodes/etiqueta-lida-server);
 *  - 24/12: a que não existe volta com `perguntar`; confirmada (`criar`), nasce com o valor lido. Sem sinal, a pergunta
 *    é feita no aparelho e a gravação sobe pela fila (lib/tecnico/sync › "colarEtiquetaQr");
 *  - a mesma etiqueta lida de novo no mesmo equipamento não é erro (nada muda);
 *  - fica no histórico da OS, com quem colou.
 */
import { prisma } from "@/lib/prisma";
import { vincularEtiquetaLida } from "@/lib/qrcodes/etiqueta-lida-server";
import type { ContextoExecucao } from "@/lib/execucao/contexto";
import type { ResultadoAcao } from "@/lib/execucao/acoes";
import { DO_APP } from "@/lib/colaborador/app";

export const ACAO_QR_COLADO_CAMPO = "QR colado em campo";

export interface ResultadoQrColado { codigo: string; tokenPublico: string; jaEra: boolean }

export async function colarEtiquetaQr(
  ctx: ContextoExecucao, equipamentoId: string, valorLido: string, usuarioNome: string, criar = false,
): Promise<ResultadoAcao<ResultadoQrColado> & { perguntar?: true }> {
  const { empresaId, usuarioId } = ctx;
  const qr = await vincularEtiquetaLida(equipamentoId, valorLido, { empresaId, usuarioId, usuarioNome, origem: "individual" }, criar);
  if (!qr.ok) return qr;
  if (qr.jaEra) return { ok: true, status: 200, dados: { codigo: qr.codigo, tokenPublico: qr.tokenPublico, jaEra: true } };

  const eq = await prisma.equipamento.findFirst({ where: { id: equipamentoId, empresaId }, select: { nome: true, marca: true, modelo: true } });
  const titulo = (eq?.nome ?? "").trim() || [eq?.marca, eq?.modelo].filter((v) => (v ?? "").trim()).join(" ") || "Equipamento";
  await prisma.osHistorico.create({
    data: { ordemServicoId: ctx.atividade.ordemServico.id, usuarioId, acao: ACAO_QR_COLADO_CAMPO, detalhes: `${titulo}: etiqueta ${qr.codigo} colada em campo ${DO_APP}.` },
  });
  return { ok: true, status: 200, dados: { codigo: qr.codigo, tokenPublico: qr.tokenPublico, jaEra: false } };
}
