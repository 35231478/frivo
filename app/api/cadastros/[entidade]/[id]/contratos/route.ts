import { NextRequest, NextResponse } from "next/server";
import { CADASTROS } from "@/lib/cadastros/registro";
import { exigirCadastro } from "@/lib/cadastros/rotas";
import { pode, type Permissoes } from "@/lib/permissoes";
import { buscarContratosParaTabela, contratosDaTabela, gravarContratosDaTabela } from "@/lib/precos/contratos-tabela-server";

/**
 * Frente F (item 1): os contratos de uma tabela de preços (só /api/cadastros/tabelas-preco/[id]/contratos):
 *   GET            os contratos ligados                         — quem vê a tabela e os contratos
 *   GET ?q=texto   contratos ativos para adicionar               — idem
 *   PUT { contratoIds }  a lista completa                        — quem edita a tabela E os contratos
 */
type Ctx = { params: Promise<{ entidade: string; id: string }> };

export async function GET(req: NextRequest, ctx: Ctx) {
  const { entidade, id } = await ctx.params;
  if (entidade !== "tabelas-preco") return NextResponse.json({ erro: "Registro não encontrado. Atualize a página." }, { status: 404 });
  const g = await exigirCadastro(CADASTROS["tabelas-preco"], "listar");
  if ("resposta" in g) return g.resposta;
  const u = g.sessao.user;
  if (!pode(u.permissoes as Permissoes, "contratos", "visualizar", u.role)) return NextResponse.json({ erro: "Sem permissão para esta ação. Fale com o administrador." }, { status: 403 });

  const q = req.nextUrl.searchParams.get("q");
  if (q !== null) return NextResponse.json({ contratos: await buscarContratosParaTabela(u.empresaId, q) });
  const vinculados = await contratosDaTabela(u.empresaId, id);
  if (!vinculados) return NextResponse.json({ erro: "Tabela não encontrada. Atualize a página." }, { status: 404 });
  return NextResponse.json({ contratos: vinculados });
}

export async function PUT(req: NextRequest, ctx: Ctx) {
  const { entidade, id } = await ctx.params;
  if (entidade !== "tabelas-preco") return NextResponse.json({ erro: "Registro não encontrado. Atualize a página." }, { status: 404 });
  const g = await exigirCadastro(CADASTROS["tabelas-preco"], "editar");
  if ("resposta" in g) return g.resposta;
  const u = g.sessao.user;
  // Muda o contrato: pede também a permissão de editar contratos
  if (!pode(u.permissoes as Permissoes, "contratos", "editar", u.role)) return NextResponse.json({ erro: "Sem permissão para editar contratos. Fale com o administrador." }, { status: 403 });
  const corpo = await req.json().catch(() => null);
  const r = await gravarContratosDaTabela(u.empresaId, id, corpo?.contratoIds, corpo?.contratoIdsAntes);
  if (!r.ok) return NextResponse.json({ erro: r.erro }, { status: r.status });
  return NextResponse.json(r);
}
