import { NextRequest, NextResponse } from "next/server";
import { algumForaDoEscopo, MSG_FORA_DO_ESCOPO } from "@/lib/escopo/proprios-server";
import { auth } from "@/lib/auth";
import { liberarSemPedido } from "@/lib/pedido-cliente/server";
import { ids, MSG_SEM_PERMISSAO_LIBERAR, podeLiberarSemPedido } from "@/lib/pedido-cliente/acesso";
import { barreiraPedidos } from "@/lib/pedido-cliente/guarda";

/**
 * LIBERAR SEM PEDIDO DO CLIENTE: a fatura, a NFS-e (e, no modo "para executar", o início) seguem sem o pedido.
 * Só com a permissão própria (o administrador sempre); o motivo vai para a trilha da OS/orçamento.
 */
export async function POST(req: NextRequest) {
  const session = await auth();
  if (!session) return NextResponse.json({ erro: "Acesso não autorizado. Entre de novo." }, { status: 401 });
  const barreira = barreiraPedidos(session); // SEG-18
  if (barreira) return barreira;
  if (!podeLiberarSemPedido(session)) return NextResponse.json({ erro: MSG_SEM_PERMISSAO_LIBERAR }, { status: 403 });
  const corpo = await req.json().catch(() => null);
  if (!corpo || typeof corpo !== "object") return NextResponse.json({ erro: "Dados inválidos. Revise os campos e tente de novo." }, { status: 400 });
  const osIds = ids(corpo.osIds), orcamentoIds = ids(corpo.orcamentoIds);
  // COM-1: "Ver só os próprios" — OS/orçamento de outro vendedor não existe para a pessoa
  if (await algumForaDoEscopo(session.user, osIds, orcamentoIds)) return NextResponse.json({ erro: MSG_FORA_DO_ESCOPO }, { status: 404 });
  const r = await liberarSemPedido({ empresaId: session.user.empresaId, usuarioId: session.user.id }, { osIds, orcamentoIds }, corpo.motivo);
  if (!r.ok) return NextResponse.json({ erro: r.erro }, { status: r.status });
  return NextResponse.json(r);
}
