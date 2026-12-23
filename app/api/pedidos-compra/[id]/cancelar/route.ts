import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { LABEL_STATUS_PEDIDO, MSG_PEDIDO_MUDOU, pedidoEncerrado, podeEditarPedido, type StatusPedido } from "@/lib/compras/pedido";
import { carregarPedido, pedidoNoEscopo, registrarEventoPedido } from "@/lib/compras/pedido-server";
import { bloqueioPainelTecnico } from "@/lib/tecnico/painel";
import { exigirModuloNaApi } from "@/lib/permissoes-server";

const corpoSchema = z.object({ motivo: z.string().trim().max(500).optional().nullable() }).nullable();

/** Cancelar o pedido (quem pode editar), com o motivo opcional no histórico. Concluído/cancelado: não. */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session) return NextResponse.json({ erro: "Acesso não autorizado. Entre de novo." }, { status: 401 });
  const barrado = bloqueioPainelTecnico(session);
  if (barrado) return barrado;
  const { id } = await params;
  const u = session.user!;
  const pedido = await carregarPedido(id, u.empresaId);
  if (!pedido) return NextResponse.json({ erro: "Registro não encontrado. Atualize a página." }, { status: 404 });
  if (!podeEditarPedido(u, await pedidoNoEscopo(u, pedido))) return NextResponse.json({ erro: "Sem permissão para esta ação. Fale com o administrador." }, { status: 403 });
  const semModulo = await exigirModuloNaApi(u.empresaId, "compras");
  if (semModulo) return semModulo;
  if (pedidoEncerrado(pedido.status)) {
    return NextResponse.json({ erro: `Pedido já ${LABEL_STATUS_PEDIDO[pedido.status as StatusPedido].toLowerCase()}.` }, { status: 409 });
  }
  const corpo = corpoSchema.safeParse(await req.json().catch(() => null));
  const motivo = corpo.success ? corpo.data?.motivo || null : null;

  const cancelou = await prisma.$transaction(async (tx) => {
    // Só passa se ainda está na situação que a tela mostrava (a NF pode ter concluído o pedido no meio)
    const { count } = await tx.pedidoCompraInterno.updateMany({ where: { id, status: pedido.status }, data: { status: "CANCELADO", statusEm: new Date() } });
    if (!count) return false;
    await registrarEventoPedido({ empresaId: u.empresaId, pedidoId: id, tipo: "CANCELADO", detalhe: motivo, usuarioId: u.id }, tx);
    return true;
  });
  if (!cancelou) return NextResponse.json({ erro: MSG_PEDIDO_MUDOU }, { status: 409 });
  return NextResponse.json({ ok: true, status: "CANCELADO" });
}
