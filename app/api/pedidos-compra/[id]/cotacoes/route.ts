import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { podeVerPedido, veValoresDoPedido } from "@/lib/compras/pedido";
import { carregarPedido, pedidoNoEscopo } from "@/lib/compras/pedido-server";
import { MAX_FORNECEDORES_COTACAO, podeCotarPedido } from "@/lib/compras/cotacao";
import { ErroCotacao, cotacoesDoPedido, pedirCotacoes } from "@/lib/compras/cotacao-server";
import { exigirModuloNaApi } from "@/lib/permissoes-server";
import { bloqueioPainelTecnico } from "@/lib/tecnico/painel";

type Params = { params: Promise<{ id: string }> };
const pedirSchema = z.object({ fornecedorIds: z.array(z.string().min(1).max(64)).min(1, "Escolha pelo menos um fornecedor.").max(MAX_FORNECEDORES_COTACAO) }).strict();

/**
 * Frente F, item 3: as cotações do pedido de compra.
 *   GET  → { itens, cotacoes, menorPorItem, melhor } (quem vê os valores do pedido)
 *   POST { fornecedorIds } → pede cotação a cada um (Compras › Gerenciar ou o comprador designado)
 */
export async function GET(_req: NextRequest, { params }: Params) {
  const session = await auth();
  if (!session) return NextResponse.json({ erro: "Sessão encerrada. Entre de novo." }, { status: 401 });
  const barrado = bloqueioPainelTecnico(session);
  if (barrado) return barrado;
  const u = session.user!;
  const { id } = await params;
  const pedido = await carregarPedido(id, u.empresaId);
  if (!pedido) return NextResponse.json({ erro: "Registro não encontrado. Atualize a página." }, { status: 404 });
  // O acesso pela OS ou pelo orçamento só vale com a origem no escopo de quem olha (o mesmo da tela do pedido)
  const acesso = await pedidoNoEscopo(u, pedido);
  if (!podeVerPedido(u, acesso) || !veValoresDoPedido(u, acesso)) return NextResponse.json({ erro: "Sem permissão para esta ação. Fale com o administrador." }, { status: 403 });
  const semModulo = await exigirModuloNaApi(u.empresaId, "compras");
  if (semModulo) return semModulo;
  return NextResponse.json({ ...(await cotacoesDoPedido(u.empresaId, id)), podeCotar: podeCotarPedido(u, pedido) }, { headers: { "Cache-Control": "private, no-store" } });
}

export async function POST(req: NextRequest, { params }: Params) {
  const session = await auth();
  if (!session) return NextResponse.json({ erro: "Sessão encerrada. Entre de novo." }, { status: 401 });
  const barrado = bloqueioPainelTecnico(session);
  if (barrado) return barrado;
  const u = session.user!;
  const { id } = await params;
  const pedido = await carregarPedido(id, u.empresaId);
  if (!pedido) return NextResponse.json({ erro: "Registro não encontrado. Atualize a página." }, { status: 404 });
  if (!podeCotarPedido(u, pedido)) return NextResponse.json({ erro: "Sem permissão para esta ação. Fale com o administrador." }, { status: 403 });
  const semModulo = await exigirModuloNaApi(u.empresaId, "compras");
  if (semModulo) return semModulo;
  const p = pedirSchema.safeParse(await req.json().catch(() => null));
  if (!p.success) return NextResponse.json({ erro: p.error.issues[0]?.message ?? "Dados inválidos. Confira os campos e tente de novo." }, { status: 400 });
  try {
    return NextResponse.json(await pedirCotacoes(u.empresaId, u.id, id, p.data.fornecedorIds), { status: 201 });
  } catch (e) {
    if (e instanceof ErroCotacao) return NextResponse.json({ erro: e.message }, { status: e.status });
    throw e;
  }
}
