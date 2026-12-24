/**
 * IMPORTAÇÕES — ligar o documento da fila a um lançamento:
 *  - `anexarALancamento`: o arquivo vai para uma conta que já existe (Encontramos e Pesquisar lançamento), sem criar outra;
 *  - `comDocumento`: o formulário inteiro de Nova despesa ou Nova receita salvo a partir de um documento
 *    (`documentoImportadoId` no corpo): a linha é pega antes, para dois cliques não criarem duas contas; com a conta
 *    criada, o arquivo vira anexo dela. Se a conta não nasceu, a linha volta para Pendentes.
 */
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { ErroFila, anexarArquivo } from "@/lib/importacoes/servidor";
import type { TipoLancamentoFila } from "@/lib/importacoes/lancamentos";

export const MSG_JA_RESOLVIDO = "Este documento já foi lançado ou descartado. Atualize a página.";

export async function anexarALancamento(empresaId: string, usuarioId: string | null, id: string, conta: { id: string; tipo: TipoLancamentoFila }): Promise<{ id: string; contaId: string; numero: string }> {
  return prisma.$transaction(async (tx) => {
    const alvo = conta.tipo === "RECEITA"
      ? await tx.contaReceber.findFirst({ where: { id: conta.id, empresaId, excluidaEm: null, status: { not: "CANCELADO" } }, select: { id: true, numero: true } })
      : await tx.contaPagar.findFirst({ where: { id: conta.id, empresaId, status: { not: "CANCELADO" } }, select: { id: true, numero: true } });
    if (!alvo) throw new ErroFila("Lançamento não encontrado. Atualize a página.", 404);
    if (!(await tx.documentoImportado.findFirst({ where: { id, empresaId }, select: { id: true } }))) throw new ErroFila("Documento não encontrado. Atualize a página.", 404);
    const pegou = await tx.documentoImportado.updateMany({
      where: { id, empresaId, situacao: "PENDENTE" },
      data: {
        situacao: "LANCADO", anexado: true, tipoLancamento: conta.tipo, resolvidoEm: new Date(), resolvidoPorId: usuarioId,
        ...(conta.tipo === "RECEITA" ? { contaReceberId: alvo.id } : { contaPagarId: alvo.id }),
      },
    });
    if (pegou.count !== 1) throw new ErroFila(MSG_JA_RESOLVIDO, 409);
    await anexarArquivo(tx, { empresaId, usuarioId, documentoId: id, conta: { id: alvo.id, tipo: conta.tipo } });
    return { id, contaId: alvo.id, numero: alvo.numero };
  }, { timeout: 20_000 });
}

/** O id da conta na resposta da criação: a 1ª parcela ou a 1ª repetição, ou a conta única */
function contaDaResposta(corpo: unknown): string | null {
  const r = corpo as { id?: unknown; contas?: { id?: unknown }[] } | null;
  const id = r?.contas?.[0]?.id ?? r?.id;
  return typeof id === "string" ? id : null;
}

export async function comDocumento(
  req: NextRequest, tipo: TipoLancamentoFila, quem: { empresaId: string; id?: string | null }, criar: () => Promise<Response>,
): Promise<Response> {
  const corpo = (await req.clone().json().catch(() => null)) as { documentoImportadoId?: unknown } | null;
  const id = typeof corpo?.documentoImportadoId === "string" ? corpo.documentoImportadoId.slice(0, 50) : "";
  if (!id) return criar();
  const { empresaId } = quem, usuarioId = quem.id ?? null;
  const pegou = await prisma.documentoImportado.updateMany({
    where: { id, empresaId, situacao: "PENDENTE" }, data: { situacao: "LANCADO", tipoLancamento: tipo, resolvidoEm: new Date(), resolvidoPorId: usuarioId },
  });
  if (!pegou.count) return NextResponse.json({ erro: MSG_JA_RESOLVIDO }, { status: 409 });
  const soltar = () => prisma.documentoImportado.updateMany({
    where: { id, empresaId, contaPagarId: null, contaReceberId: null }, data: { situacao: "PENDENTE", resolvidoEm: null, resolvidoPorId: null },
  });
  let resposta: Response;
  try { resposta = await criar(); } catch (e) { await soltar(); throw e; }
  if (!resposta.ok) { await soltar(); return resposta; }
  const contaId = contaDaResposta(await resposta.clone().json().catch(() => null));
  if (!contaId) return resposta;
  // A conta já existe: uma falha aqui não pode virar "não salvou" (a pessoa salvaria outra vez). O vínculo antes do anexo
  try {
    await prisma.documentoImportado.update({ where: { id }, data: tipo === "RECEITA" ? { contaReceberId: contaId } : { contaPagarId: contaId } });
    await prisma.$transaction((tx) => anexarArquivo(tx, { empresaId, usuarioId, documentoId: id, conta: { id: contaId, tipo } }));
  } catch (e) {
    console.error("[importacoes] anexar o documento da conta nova:", id, e instanceof Error ? e.message : e);
  }
  return resposta;
}
