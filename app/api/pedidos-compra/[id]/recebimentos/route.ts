import { NextRequest, NextResponse } from "next/server";
import { REPETIDA } from "@/lib/ao-mesmo-tempo/repetida";
import { auth } from "@/lib/auth";
import { podeVincularNf } from "@/lib/compras/pedido";
import { exigirModuloNaApi } from "@/lib/permissoes-server";
import { mensagemRecebimento, recebimentoSchema } from "@/lib/compras/recebimento";
import { ErroRecebimento, receberPedido } from "@/lib/compras/recebimento-server";
import { ErroEstoque } from "@/lib/estoque/servidor";

/**
 * Lacunas de Compras e Estoque: RECEBER o pedido sem NF (total ou parte), com frete, seguro, impostos, outras despesas,
 * desconto e parcelas. Dá entrada no estoque pelo custo com o rateio e gera as contas a pagar. Compras › gerenciar.
 */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session) return NextResponse.json({ erro: "Sessão encerrada. Entre de novo." }, { status: 401 });
  const u = session.user!;
  if (!podeVincularNf(u)) return NextResponse.json({ erro: "Receber a compra precisa da permissão de gerenciar compras." }, { status: 403 });
  const semModulo = await exigirModuloNaApi(u.empresaId, "compras");
  if (semModulo) return semModulo;
  const { id } = await params;
  const { confirmarRepetida, ...dados } = (await req.json().catch(() => null)) ?? {};
  const corpo = recebimentoSchema.safeParse(dados);
  if (!corpo.success) return NextResponse.json({ erro: mensagemRecebimento(corpo.error) }, { status: 400 });
  try {
    return NextResponse.json(await receberPedido({ empresaId: u.empresaId, usuarioId: u.id, pedidoId: id, corpo: corpo.data, confirmarRepetida: confirmarRepetida === true }));
  } catch (e) {
    if (e instanceof ErroRecebimento) return NextResponse.json({ erro: e.message, ...(e.repetida && REPETIDA) }, { status: e.status });
    if (e instanceof ErroEstoque) return NextResponse.json({ erro: e.message }, { status: 400 });
    throw e;
  }
}
