import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { carregarPedido } from "@/lib/compras/pedido-server";
import { podeCotarPedido, respostaCotacaoSchema } from "@/lib/compras/cotacao";
import { ErroCotacao, descartarCotacao, digitarResposta, escolherCotacao, marcarEnviada } from "@/lib/compras/cotacao-server";
import { exigirModuloNaApi } from "@/lib/permissoes-server";
import { bloqueioPainelTecnico } from "@/lib/tecnico/painel";

type Params = { params: Promise<{ id: string; cotacaoId: string; acao: string }> };

/**
 * Frente F, item 3: as ações numa cotação (Compras › Gerenciar ou o comprador designado do pedido).
 *   POST .../resposta  { precos, prazoEntregaDias, validadeEm, frete, condicaoPagamento, observacao } → digita a resposta
 *   POST .../escolher  → o pedido fica com o fornecedor e os preços desta cotação
 *   POST .../descartar → tira o fornecedor da comparação
 *   POST .../enviada   → marca que o link foi mandado (WhatsApp ou e-mail aberto pela tela)
 */
export async function POST(req: NextRequest, { params }: Params) {
  const session = await auth();
  if (!session) return NextResponse.json({ erro: "Acesso não autorizado. Entre de novo." }, { status: 401 });
  const barrado = bloqueioPainelTecnico(session);
  if (barrado) return barrado;
  const u = session.user!;
  const { id, cotacaoId, acao } = await params;
  const pedido = await carregarPedido(id, u.empresaId);
  if (!pedido) return NextResponse.json({ erro: "Registro não encontrado. Atualize a página." }, { status: 404 });
  if (!podeCotarPedido(u, pedido)) return NextResponse.json({ erro: "Sem permissão para esta ação. Fale com o administrador." }, { status: 403 });
  const semModulo = await exigirModuloNaApi(u.empresaId, "compras");
  if (semModulo) return semModulo;
  try {
    if (acao === "resposta") {
      const p = respostaCotacaoSchema.safeParse(await req.json().catch(() => null));
      if (!p.success) return NextResponse.json({ erro: p.error.issues[0]?.message ?? "Dados inválidos. Revise os campos e tente de novo." }, { status: 400 });
      return NextResponse.json(await digitarResposta(u.empresaId, u.id, id, cotacaoId, p.data));
    }
    if (acao === "escolher") return NextResponse.json(await escolherCotacao(u.empresaId, u.id, id, cotacaoId));
    if (acao === "descartar") return NextResponse.json(await descartarCotacao(u.empresaId, u.id, id, cotacaoId));
    if (acao === "enviada") { await marcarEnviada(u.empresaId, id, cotacaoId); return NextResponse.json({ ok: true }); }
    return NextResponse.json({ erro: "Registro não encontrado. Atualize a página." }, { status: 404 });
  } catch (e) {
    if (e instanceof ErroCotacao) return NextResponse.json({ erro: e.message }, { status: e.status });
    throw e;
  }
}
