import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { MSG_MOTIVO_SEM_NF, STATUS_ENCERRADOS, impedimentoConcluirSemNf, motivoSemNfValido, podeEditarPedido } from "@/lib/compras/pedido";
import { carregarPedido, pedidoNoEscopo, pedidoTemNf, registrarEventoPedido } from "@/lib/compras/pedido-server";
import { bloqueioPainelTecnico } from "@/lib/tecnico/painel";
import { exigirModuloNaApi } from "@/lib/permissoes-server";

const corpoSchema = z.object({ motivo: z.string().optional().nullable() }).nullable();

/**
 * Decisão D20 (auditoria 05/12, E15): concluir o pedido sem NF (compra de balcão, NF que nunca chega).
 * Quem pode editar/cancelar o pedido; só em aberto e sem NF vinculada; o motivo é obrigatório e vai para o
 * histórico (evento CONCLUIDO_SEM_NF) com quem concluiu. Não mexe em estoque nem em contas a pagar.
 */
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
  const impedimento = impedimentoConcluirSemNf({ status: pedido.status, temNf: pedidoTemNf(pedido) });
  if (impedimento) return NextResponse.json({ erro: impedimento }, { status: 409 });
  const corpo = corpoSchema.safeParse(await req.json().catch(() => null));
  const motivo = (corpo.success ? corpo.data?.motivo ?? "" : "").trim();
  if (!motivoSemNfValido(motivo)) return NextResponse.json({ erro: MSG_MOTIVO_SEM_NF }, { status: 400 });

  // Sob a transação, confere de novo: uma NF pode ter sido vinculada (ou o pedido cancelado) nesse meio tempo
  const ok = await prisma.$transaction(async (tx) => {
    const [vinculos, notas] = await Promise.all([
      tx.pedidoCompraVinculo.count({ where: { pedidoId: id } }),
      tx.notaCompra.count({ where: { pedidoCompraId: id } }),
    ]);
    if (vinculos || notas) return false;
    const r = await tx.pedidoCompraInterno.updateMany({
      where: { id, empresaId: u.empresaId, status: { notIn: [...STATUS_ENCERRADOS] } },
      data: { status: "CONCLUIDO", statusEm: new Date() },
    });
    if (r.count !== 1) return false;
    await registrarEventoPedido({ empresaId: u.empresaId, pedidoId: id, tipo: "CONCLUIDO_SEM_NF", detalhe: motivo, usuarioId: u.id }, tx);
    return true;
  });
  if (!ok) return NextResponse.json({ erro: "O pedido mudou enquanto isso. Recarregue a página." }, { status: 409 });
  return NextResponse.json({ ok: true, status: "CONCLUIDO" });
}
