import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { podeVincularNf } from "@/lib/compras/pedido";
import { exigirModuloNaApi } from "@/lib/permissoes-server";
import { devolucaoFornecedorSchema, mensagemRecebimento } from "@/lib/compras/recebimento";
import { ErroRecebimento, devolverAoFornecedor } from "@/lib/compras/recebimento-server";

/**
 * Lacunas de Compras e Estoque: DEVOLVER ao fornecedor o que chegou num recebimento sem NF. Sai do estoque pelo custo
 * da compra e abate o valor nas parcelas em aberto. Compras › gerenciar; motivo obrigatório.
 */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string; recebimentoId: string }> }) {
  const session = await auth();
  if (!session) return NextResponse.json({ erro: "Acesso não autorizado. Entre de novo." }, { status: 401 });
  const u = session.user!;
  if (!podeVincularNf(u)) return NextResponse.json({ erro: "Devolver ao fornecedor precisa da permissão de gerenciar compras." }, { status: 403 });
  const semModulo = await exigirModuloNaApi(u.empresaId, "compras");
  if (semModulo) return semModulo;
  const { id, recebimentoId } = await params;
  const corpo = devolucaoFornecedorSchema.safeParse(await req.json().catch(() => null));
  if (!corpo.success) return NextResponse.json({ erro: mensagemRecebimento(corpo.error) }, { status: 400 });
  try {
    return NextResponse.json(await devolverAoFornecedor({ empresaId: u.empresaId, usuarioId: u.id, pedidoId: id, recebimentoId, corpo: corpo.data }));
  } catch (e) {
    if (e instanceof ErroRecebimento) return NextResponse.json({ erro: e.message }, { status: e.status });
    throw e;
  }
}
