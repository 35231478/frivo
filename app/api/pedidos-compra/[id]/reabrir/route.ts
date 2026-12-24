import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { MSG_PEDIDO_MUDOU, impedimentoReabrir, podeEditarPedido, situacaoAoReabrir } from "@/lib/compras/pedido";
import { carregarPedido, pedidoTemNf, temRecebimentoValendo, registrarEventoPedido } from "@/lib/compras/pedido-server";
import { statusDoMovimento } from "@/lib/compras/movimento";
import { exigirModuloNaApi } from "@/lib/permissoes-server";

/** CE-03: reabre o pedido cancelado ou concluído sem NF por engano (quem pode editar). Volta à situação em que estava */
export async function POST(_: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session) return NextResponse.json({ erro: "Sessão encerrada. Entre de novo." }, { status: 401 });
  const { id } = await params;
  const u = session.user!;
  const pedido = await carregarPedido(id, u.empresaId);
  if (!pedido) return NextResponse.json({ erro: "Registro não encontrado. Atualize a página." }, { status: 404 });
  if (!podeEditarPedido(u, pedido)) return NextResponse.json({ erro: "Sem permissão para esta ação. Fale com o administrador." }, { status: 403 });
  const semModulo = await exigirModuloNaApi(u.empresaId, "compras");
  if (semModulo) return semModulo;
  const temNf = pedidoTemNf(pedido);
  const impedimento = impedimentoReabrir({ status: pedido.status, temNf, recebida: temRecebimentoValendo(pedido) });
  if (impedimento) return NextResponse.json({ erro: impedimento }, { status: 409 });
  // O que os fatos dizem: parte já recebida, o movimento escolhido na tela da compra ou o envio ao fornecedor
  const parte = temNf || temRecebimentoValendo(pedido);
  const status = parte ? "PARCIAL" : statusDoMovimento(pedido.movimento, situacaoAoReabrir({ temNf: false, enviado: pedido.eventos.some((e) => e.tipo.startsWith("ENVIADO")) }) as "SOLICITADO" | "COTANDO");

  const ok = await prisma.$transaction(async (tx) => {
    const { count } = await tx.pedidoCompraInterno.updateMany({ where: { id, empresaId: u.empresaId, status: pedido.status }, data: { status, statusEm: new Date() } });
    if (!count) return false;
    await registrarEventoPedido({ empresaId: u.empresaId, pedidoId: id, tipo: "REABERTO", usuarioId: u.id }, tx);
    return true;
  });
  if (!ok) return NextResponse.json({ erro: MSG_PEDIDO_MUDOU }, { status: 409 });
  return NextResponse.json({ ok: true, status });
}
