import { NextRequest, NextResponse } from "next/server";
import { CADASTROS } from "@/lib/cadastros/registro";
import { exigirCadastro } from "@/lib/cadastros/rotas";
import { pode, type Permissoes } from "@/lib/permissoes";
import { buscarClientesParaTabela, clientesDaTabela, gravarClientesDaTabela } from "@/lib/precos/clientes-tabela-server";

/**
 * Os clientes de uma tabela de preços (só /api/cadastros/tabelas-preco/[id]/clientes; lib/precos/clientes-tabela-server):
 *   GET            os clientes ligados                                      — quem vê a tabela e os clientes
 *   GET ?q=texto   clientes ativos para adicionar (com a tabela de hoje)    — idem
 *   PUT { clienteIds }  a lista completa: entra quem está, sai quem não está — quem edita a tabela E os clientes
 */
type Ctx = { params: Promise<{ entidade: string; id: string }> };

export async function GET(req: NextRequest, ctx: Ctx) {
  const { entidade, id } = await ctx.params;
  if (entidade !== "tabelas-preco") return NextResponse.json({ erro: "Registro não encontrado. Atualize a página." }, { status: 404 });
  const g = await exigirCadastro(CADASTROS["tabelas-preco"], "listar");
  if ("resposta" in g) return g.resposta;
  const u = g.sessao.user;
  if (!pode(u.permissoes as Permissoes, "clientes", "visualizar", u.role)) return NextResponse.json({ erro: "Sem permissão para esta ação. Fale com o administrador." }, { status: 403 });

  const q = req.nextUrl.searchParams.get("q");
  if (q !== null) return NextResponse.json({ clientes: await buscarClientesParaTabela(u.empresaId, q) });
  const vinculados = await clientesDaTabela(u.empresaId, id);
  if (!vinculados) return NextResponse.json({ erro: "Tabela não encontrada. Atualize a página." }, { status: 404 });
  return NextResponse.json({ clientes: vinculados });
}

export async function PUT(req: NextRequest, ctx: Ctx) {
  const { entidade, id } = await ctx.params;
  if (entidade !== "tabelas-preco") return NextResponse.json({ erro: "Registro não encontrado. Atualize a página." }, { status: 404 });
  const g = await exigirCadastro(CADASTROS["tabelas-preco"], "editar");
  if ("resposta" in g) return g.resposta;
  const u = g.sessao.user;
  // Muda o cadastro do cliente: pede também a permissão de editar clientes
  if (!pode(u.permissoes as Permissoes, "clientes", "editar", u.role)) return NextResponse.json({ erro: "Sem permissão para editar clientes. Fale com o administrador." }, { status: 403 });
  const corpo = await req.json().catch(() => null);
  const r = await gravarClientesDaTabela(u.empresaId, id, corpo?.clienteIds, corpo?.clienteIdsAntes);
  if (!r.ok) return NextResponse.json({ erro: r.erro }, { status: r.status });
  return NextResponse.json(r);
}
