/** O aviso da etiqueta de cadastro inativo, o lado do SERVIDOR (o puro: lib/equipamento/etiqueta-inativo). Sempre da empresa. */
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { temModulo } from "@/lib/modulos/servidor";
import { MSG_MODULO_DESLIGADO } from "@/lib/modulos/catalogo";
import { DO_APP } from "@/lib/colaborador/app";
import { nomeOuFabricante } from "@/lib/equipamento-descricao";
import { WHERE_QR_VALIDO } from "@/lib/qrcode-server";
import { lerValorQr } from "@/lib/tecnico/qr-campo";
import type { ResultadoAcao } from "@/lib/execucao/acoes";
import { ACAO_QR_INATIVO, CAMPO_QR_INATIVO, ORIGEM_QR_INATIVO } from "@/lib/equipamento/etiqueta-inativo";

type Cliente = Prisma.TransactionClient | typeof prisma;

/**
 * App (fila): a etiqueta lida é de um equipamento inativo. Não muda nada no cadastro. Reenvio, leitura repetida e duas
 * pessoas ao mesmo tempo não duplicam; se a etiqueta já saiu dali (ou o cadastro foi reativado), não há o que avisar.
 */
export async function avisarEtiquetaInativa(p: { empresaId: string; usuarioId: string; valor: string; ordemServicoId: string | null }): Promise<ResultadoAcao<{ avisado: boolean }>> {
  const { empresaId, usuarioId, ordemServicoId } = p;
  for (const m of ["equipamentos", "qrcodes"] as const) {
    if (!(await temModulo(empresaId, m))) return { ok: false, status: 403, erro: MSG_MODULO_DESLIGADO(m) };
  }
  const feito = (avisado: boolean) => ({ ok: true as const, status: 200, dados: { avisado } });
  const { token, codigo } = lerValorQr(p.valor);
  const qr = await prisma.qrcode.findFirst({
    where: { empresaId, ...WHERE_QR_VALIDO, OR: [{ tokenPublico: token }, { codigo }], equipamento: { empresaId, ativo: false } },
    select: { codigo: true, equipamentoId: true, equipamento: { select: { nome: true, tipo: true, marca: true, modelo: true, capacidade: true, tipoEquipamento: { select: { nome: true } } } } },
  });
  if (!qr?.equipamentoId || !qr.equipamento) return feito(false);
  const equipamentoId = qr.equipamentoId, nome = nomeOuFabricante(qr.equipamento);
  return feito(await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM equipamentos WHERE id = ${equipamentoId} AND empresa_id = ${empresaId} FOR UPDATE`;
    if (await tx.equipamentoAlteracaoCampo.count({ where: { empresaId, equipamentoId, origem: ORIGEM_QR_INATIVO, situacao: "PENDENTE" } })) return false;
    await tx.equipamentoAlteracaoCampo.create({
      // aplicada: false = nada mudou no cadastro (o Histórico do cadastro só mostra o que valeu)
      data: { empresaId, equipamentoId, campo: CAMPO_QR_INATIVO, valorAntes: null, valorDepois: qr.codigo, origem: ORIGEM_QR_INATIVO, aplicada: false, situacao: "PENDENTE", porId: usuarioId, ordemServicoId },
    });
    if (ordemServicoId) await tx.osHistorico.create({ data: { ordemServicoId, usuarioId, acao: ACAO_QR_INATIVO, detalhes: `${nome}: etiqueta ${qr.codigo} ${DO_APP}.` } });
    return true;
  }));
}

/** O cadastro foi reativado, ou a etiqueta saiu dele: o aviso perdeu o motivo e sai da lista a conferir */
export async function fecharAvisoDeQrInativo(empresaId: string, equipamentoId: string | null | undefined, usuarioId: string | null, db: Cliente = prisma): Promise<void> {
  if (!equipamentoId) return;
  const aberto = { empresaId, equipamentoId, origem: ORIGEM_QR_INATIVO, situacao: "PENDENTE" };
  if (!(await db.equipamentoAlteracaoCampo.count({ where: aberto }))) return;
  if (await db.equipamento.count({ where: { id: equipamentoId, empresaId, ativo: false, qrcode: { is: WHERE_QR_VALIDO } } })) return;
  await db.equipamentoAlteracaoCampo.updateMany({ where: aberto, data: { situacao: "MANTIDA", decididoPorId: usuarioId, decididoEm: new Date() } });
}
