import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getPortalSession } from "@/lib/auth-portal";
import { MSG_TROCA_PENDENTE_PORTAL } from "@/lib/portal/senha-provisoria";
import { exigirPortalNaApi } from "@/lib/portal/modulos-server";
import { MSG_SEM_PERMISSAO_PEDIDO_PORTAL, podePedidoNoPortal } from "@/lib/pedido-cliente/lembretes";
import { retirarPedidoDoPortal } from "@/lib/portal/voltas-server";

type Params = { params: Promise<{ id: string }> };

/** DELETE /api/portal/pedidos-compra/[id] — o cliente retira o pedido ainda em conferência (o registro fica, como "Retirado"). */
export async function DELETE(_: Request, { params }: Params) {
  const sessao = await getPortalSession({ comTroca: true });
  if (!sessao?.user) return NextResponse.json({ erro: "Sessão encerrada. Entre de novo." }, { status: 401 });
  if (sessao.user.trocarSenha) return NextResponse.json({ erro: MSG_TROCA_PENDENTE_PORTAL }, { status: 403 });
  const semModulo = await exigirPortalNaApi(sessao.user.empresaId);
  if (semModulo) return semModulo;
  const { id: contatoId, empresaId, clienteId } = sessao.user;
  const cliente = await prisma.cliente.findFirst({ where: { id: clienteId, empresaId }, select: { comprasEmail: true } });
  if (!cliente || !podePedidoNoPortal(sessao.user, cliente.comprasEmail)) return NextResponse.json({ erro: MSG_SEM_PERMISSAO_PEDIDO_PORTAL }, { status: 403 });
  const r = await retirarPedidoDoPortal({ id: contatoId, nome: sessao.user.name?.trim() || sessao.user.clienteNome || "Cliente", empresaId, clienteId }, (await params).id);
  if (!r.ok) return NextResponse.json({ erro: r.erro }, { status: r.status });
  return NextResponse.json({ ok: true });
}
