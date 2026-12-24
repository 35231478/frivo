import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { usuarioVeCustoDeCompra } from "@/lib/estoque/custo-acesso";
import { reajusteSchema } from "@/lib/produtos/reajuste";
import { aplicarReajuste, calcularReajuste, ErroReajuste, listarReajustes, type ResultadoReajuste } from "@/lib/produtos/reajuste-server";

/**
 * Frente F (item 4): ATUALIZAR O PREÇO DE VENDA EM LOTE (Configurações › Gerenciar, a mesma permissão de editar o
 * produto). Tudo na empresa da sessão.
 *   GET  → os últimos reajustes (com quem fez e se foi desfeito)
 *   POST → { ids, tipo, valor, arredondar?, precos?, motivo?, previa? }: com `previa` só calcula; sem, grava e devolve o id para desfazer
 */
export async function GET() {
  const { erro, resposta, session } = await exigirPermissao("configuracoes", "gerenciar");
  if (erro) return resposta;
  return NextResponse.json(await listarReajustes(session.user.empresaId), { headers: { "Cache-Control": "private, no-store" } });
}

export async function POST(req: NextRequest) {
  const { erro, resposta, session } = await exigirPermissao("configuracoes", "gerenciar");
  if (erro) return resposta;
  const u = session.user;
  const p = reajusteSchema.safeParse(await req.json().catch(() => null));
  if (!p.success) return NextResponse.json({ erro: p.error.issues[0]?.message ?? "Dados inválidos. Confira os campos e tente de novo." }, { status: 400 });
  // O custo (e a margem, que com o preço dá o custo) só para quem pode ver custo de compra
  const veCusto = usuarioVeCustoDeCompra(u);
  if (p.data.tipo === "MARGEM" && !veCusto) return NextResponse.json({ erro: "Sem permissão para ver o custo: a margem não pode ser usada. Fale com o administrador." }, { status: 403 });
  const semCusto = <T extends ResultadoReajuste>(r: T): T => {
    if (veCusto) return r;
    const tirar = <L extends { custo?: number | null }>({ custo: _c, ...l }: L) => l;
    return { ...r, mudam: r.mudam.map(tirar), ficam: r.ficam.map(tirar) } as T;
  };
  if (p.data.previa) return NextResponse.json(semCusto(await calcularReajuste(u.empresaId, p.data)));
  try {
    const r = await aplicarReajuste(u.empresaId, u.id, p.data);
    console.info(JSON.stringify({ evento: "reajuste_preco_produtos", quando: new Date().toISOString(), empresaId: u.empresaId, usuarioId: u.id, reajusteId: r.reajusteId, produtos: r.mudam.length }));
    return NextResponse.json(semCusto(r), { status: 201 });
  } catch (e) {
    if (e instanceof ErroReajuste) return NextResponse.json({ erro: e.message }, { status: e.status });
    throw e;
  }
}
