import { prisma } from "@/lib/prisma";
import { falha, ok, type ContextoItem, type ResultadoItem } from "@/lib/acoes-massa/regras";
import { MSG_QR_CANCELADO } from "@/lib/qrcode-server";
import { nomeEquipamentoQr } from "@/lib/qrcode-rotulos";
import { fecharAvisoDeQrInativo } from "@/lib/equipamento/etiqueta-inativo-server";

/**
 * Regras da etiqueta QR POR REGISTRO — as MESMAS para a ação em massa (/api/acoes-massa, entidade "qrcodes") e para
 * as rotas de uma etiqueta só (PATCH /api/qrcodes/[id]). Não conferem permissão (quem chama confere) e toda busca é
 * presa ao empresaId do contexto: id de outra empresa = "não encontrado".
 *
 *  - Inativar (reversível): exige motivo; grava quem/quando/por quê. O vínculo com o equipamento fica.
 *  - Reativar: volta a valer e limpa a inativação. Cancelada NÃO volta.
 *  - Cancelar (IRREVERSÍVEL, etiqueta perdida/danificada): exige motivo; inativa, SOLTA o equipamento (ele pode
 *    receber etiqueta nova) e guarda de qual equipamento era. Cancelar de novo = "já estava cancelada".
 *  - Vincular/desvincular: cancelada recusa.
 *
 * As gravações usam `updateMany` com a condição do estado lido (ex.: canceladoEm null): dois pedidos ao mesmo tempo
 * não "descancelam" nem cancelam duas vezes.
 */

const NAO_ENCONTRADO = falha("nao_encontrado", "Registro não encontrado. Atualize a página.");
export const MSG_MOTIVO_OBRIGATORIO = "Informe o motivo.";
const motivoDe = (ctx: ContextoItem) => (ctx.motivo ?? "").trim().slice(0, 500);

export async function inativarQrcode(id: string, ctx: ContextoItem): Promise<ResultadoItem> {
  const q = await prisma.qrcode.findFirst({ where: { id, empresaId: ctx.empresaId }, select: { ativo: true, canceladoEm: true, equipamentoId: true } });
  if (!q) return NAO_ENCONTRADO;
  if (q.canceladoEm) return ok("Já estava cancelada (nada muda)");
  if (!q.ativo) return ok("Já estava inativa");
  const motivo = motivoDe(ctx);
  if (!motivo) return falha("invalido", MSG_MOTIVO_OBRIGATORIO);
  const { count } = await prisma.qrcode.updateMany({
    where: { id, empresaId: ctx.empresaId, ativo: true, canceladoEm: null },
    data: { ativo: false, inativadoEm: new Date(), inativadoPorId: ctx.usuarioId, inativadoPorNome: ctx.usuarioNome, inativacaoMotivo: motivo },
  });
  if (!count) return ok("Já estava inativa");
  await fecharAvisoDeQrInativo(ctx.empresaId, q.equipamentoId, ctx.usuarioId);
  return ok();
}

export async function reativarQrcode(id: string, ctx: ContextoItem): Promise<ResultadoItem> {
  const q = await prisma.qrcode.findFirst({ where: { id, empresaId: ctx.empresaId }, select: { codigo: true, ativo: true, canceladoEm: true } });
  if (!q) return NAO_ENCONTRADO;
  if (q.canceladoEm) return falha("bloqueado", `${MSG_QR_CANCELADO(q.codigo)} Cancelamento não se desfaz.`);
  if (q.ativo) return ok("Já estava ativa");
  await prisma.qrcode.updateMany({
    where: { id, empresaId: ctx.empresaId, canceladoEm: null },
    data: { ativo: true, inativadoEm: null, inativadoPorId: null, inativadoPorNome: null, inativacaoMotivo: null },
  });
  return ok();
}

export async function cancelarQrcode(id: string, ctx: ContextoItem): Promise<ResultadoItem> {
  const q = await prisma.qrcode.findFirst({
    where: { id, empresaId: ctx.empresaId },
    select: { canceladoEm: true, equipamentoId: true, equipamento: { select: { nome: true, marca: true, modelo: true } } },
  });
  if (!q) return NAO_ENCONTRADO;
  if (q.canceladoEm) return ok("Já estava cancelada");
  const motivo = motivoDe(ctx);
  if (!motivo) return falha("invalido", MSG_MOTIVO_OBRIGATORIO);
  const nomeEquip = q.equipamento ? nomeEquipamentoQr(q.equipamento) : null;
  const { count } = await prisma.qrcode.updateMany({
    where: { id, empresaId: ctx.empresaId, canceladoEm: null },
    data: {
      ativo: false, equipamentoId: null,
      canceladoEm: new Date(), canceladoPorId: ctx.usuarioId, canceladoPorNome: ctx.usuarioNome, cancelamentoMotivo: motivo,
      canceladoEquipamentoId: q.equipamentoId, canceladoEquipamentoNome: nomeEquip,
    },
  });
  if (!count) return ok("Já estava cancelada");
  await fecharAvisoDeQrInativo(ctx.empresaId, q.equipamentoId, ctx.usuarioId);
  return ok(nomeEquip ? `${nomeEquip} ficou sem etiqueta` : undefined);
}

/** A etiqueta já é de outro equipamento (o mesmo texto da rota do escritório que vincula um QR existente) */
export const MSG_QR_JA_VINCULADO = "Este QR Code já está vinculado.";
export const MSG_EQUIPAMENTO_COM_QR = "Este equipamento já possui um QR Code vinculado.";

/**
 * Vincula a etiqueta ao equipamento (ou solta, com `equipamentoId` null). Equipamento de outra empresa = inválido;
 * equipamento que já tem outra etiqueta = recusa. Cancelada nunca é vinculada (nem "desvinculada": não tem vínculo).
 * `soAvulsa` (P-11, o app do técnico): só pega a etiqueta que não é de outro equipamento — nunca tira o QR de um
 * equipamento para pôr em outro (a gravação também é condicional: duas leituras ao mesmo tempo, uma ganha).
 */
export async function vincularQrcode(id: string, equipamentoId: string | null, ctx: ContextoItem, opts: { soAvulsa?: boolean } = {}): Promise<ResultadoItem> {
  const q = await prisma.qrcode.findFirst({ where: { id, empresaId: ctx.empresaId }, select: { codigo: true, canceladoEm: true, equipamentoId: true } });
  if (!q) return NAO_ENCONTRADO;
  if (q.canceladoEm) return falha("bloqueado", MSG_QR_CANCELADO(q.codigo));
  const soAvulsa = !!opts.soAvulsa && !!equipamentoId;
  if (soAvulsa && q.equipamentoId && q.equipamentoId !== equipamentoId) return falha("invalido", MSG_QR_JA_VINCULADO);
  if (equipamentoId) {
    const equip = await prisma.equipamento.findFirst({ where: { id: equipamentoId, empresaId: ctx.empresaId }, select: { qrcode: { select: { id: true } } } });
    if (!equip) return falha("invalido", "Equipamento inválido. Escolha outro.");
    if (equip.qrcode && equip.qrcode.id !== id) return falha("invalido", MSG_EQUIPAMENTO_COM_QR);
  }
  const { count } = await prisma.qrcode.updateMany({
    where: { id, empresaId: ctx.empresaId, canceladoEm: null, ...(soAvulsa && { OR: [{ equipamentoId: null }, { equipamentoId }] }) },
    data: { equipamentoId },
  });
  if (soAvulsa && !count) return falha("invalido", MSG_QR_JA_VINCULADO);
  // 31/12: a etiqueta saiu do cadastro inativo: o aviso do técnico perdeu o motivo
  if (q.equipamentoId !== equipamentoId) await fecharAvisoDeQrInativo(ctx.empresaId, q.equipamentoId, ctx.usuarioId);
  return ok();
}
