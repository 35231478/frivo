import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { prisma } from "@/lib/prisma";
import { catalogoParaItemOs } from "@/lib/os/materiais-server";
import { usuarioVeCustoDeCompra } from "@/lib/estoque/custo-acesso";
import { semCustoNosMateriais } from "@/lib/orcamentos/estoque-margem";
import { escopoBarra } from "@/lib/escopo/proprios-server";
import { conferirCatalogoDoCliente } from "@/lib/precos/catalogo-cliente-server";
import { respostaRefEmpresa } from "@/lib/ref-empresa";

type Params = { params: Promise<{ id: string }> };

/**
 * GET /api/ordens/[id]/orcamento/catalogo?servicoId=… | ?produtoId=… — o item do catálogo pronto para entrar na OS:
 * preço do cliente da OS (a tabela de preços que vale, a do contrato da OS quando houver, ou o padrão) e, no serviço com composição, os materiais já
 * materializados (kit explodido, venda e custo). Tudo da empresa da sessão.
 */
export async function GET(req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("ordens", "editar");
  if (guard.erro) return guard.resposta;
  const empresaId = guard.session.user!.empresaId;
  const { id } = await params;
  const foraDoEscopo = await escopoBarra("ordem", id); // COM-1: "Ver só os próprios" → 404
  if (foraDoEscopo) return foraDoEscopo;
  const os = await prisma.ordemServico.findFirst({ where: { id, empresaId }, select: { clienteId: true, contratoId: true } });
  if (!os) return NextResponse.json({ erro: "OS não encontrada. Atualize a página." }, { status: 404 });
  const sp = req.nextUrl.searchParams;
  // Anotações 03/12: item exclusivo da tabela de preço de outro cliente não entra na OS (lib/precos/catalogo-cliente)
  try { await conferirCatalogoDoCliente(empresaId, os.clienteId, { servicoIds: [sp.get("servicoId")], produtoIds: [sp.get("produtoId")] }); }
  catch (e) { const r = respostaRefEmpresa(e); if (r) return r; throw e; }
  const r = await catalogoParaItemOs(empresaId, os.clienteId, { servicoId: sp.get("servicoId"), produtoId: sp.get("produtoId") }, os.contratoId);
  if (!r) return NextResponse.json({ erro: "Item do catálogo não encontrado. Atualize a página." }, { status: 404 });
  // Custo na OS: sem permissão de ver custo, os materiais vêm sem `custoUnit` (o salvar busca o custo no servidor)
  if (usuarioVeCustoDeCompra(guard.session.user)) return NextResponse.json(r);
  return NextResponse.json(r.tipo === "SERVICO" ? { ...r, materiais: semCustoNosMateriais(r.materiais) } : { ...r, material: semCustoNosMateriais([r.material])[0] });
}
