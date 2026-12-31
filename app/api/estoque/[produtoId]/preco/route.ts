import { NextRequest, NextResponse } from "next/server";
import { PERMISSOES_GRAVAR_PRODUTOS } from "@/lib/estoque/produtos-acesso";
import { exigirAlgumaPermissao } from "@/lib/permissoes-server";
import { prisma } from "@/lib/prisma";
import { custosMedios } from "@/lib/estoque/custo";
import { pode, type Permissoes } from "@/lib/permissoes";
import { podeVerCustoDeCompra } from "@/lib/estoque/custo-acesso";
import { arred2, margemSobreVenda, markupSobreCusto, precoPorMargem, precoVendaSchema } from "@/lib/estoque/preco";
import { registrarPrecos } from "@/lib/auditoria/trilha-server";
import { mudou } from "@/lib/auditoria/trilha";

type Params = { params: Promise<{ produtoId: string }> };

/**
 * PUT /api/estoque/:produtoId/preco — define o preço de venda do produto:
 *   { modo: "margem", margem, custoBase } → preço = custoBase ÷ (1 − margem%), guarda a margem alvo;
 *   { modo: "preco", preco }              → preço fixo (a margem alvo fica vazia).
 * `custoBase` é o custo que a pessoa está vendo (o último, ou o da nota que está conciliando).
 * Mesma permissão do cadastro de produtos (onde o preço já era editado): Configurações › Gerenciar ou
 * Estoque › Cadastrar produtos.
 * Produto de outra empresa = 404. Só muda quando alguém pede: nada aqui roda sozinho.
 */
export async function PUT(req: NextRequest, { params }: Params) {
  const guard = await exigirAlgumaPermissao(PERMISSOES_GRAVAR_PRODUTOS);
  if (guard.erro) return guard.resposta;
  const empresaId = guard.session.user!.empresaId;
  const { produtoId } = await params;
  const parsed = precoVendaSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ erro: parsed.error.issues[0]?.message ?? "Dados inválidos. Confira os campos e tente de novo." }, { status: 400 });

  const produto = await prisma.produto.findFirst({ where: { id: produtoId, empresaId }, select: { id: true, nome: true, valorPadrao: true } });
  if (!produto) return NextResponse.json({ erro: "Produto não encontrado. Atualize a página." }, { status: 404 });

  const d = parsed.data;
  const preco = d.modo === "margem" ? precoPorMargem(d.custoBase, d.margem) : arred2(d.preco);
  if (preco == null || !(preco > 0)) return NextResponse.json({ erro: "Não foi possível calcular o preço com essa margem. Informe outra margem." }, { status: 400 });
  const margemVenda = d.modo === "margem" ? arred2(d.margem) : null;
  await prisma.produto.update({ where: { id: produtoId, empresaId }, data: { valorPadrao: preco, margemVenda } });
  const m = mudou("Valor de venda", produto.valorPadrao, preco, "moeda");
  if (m) await registrarPrecos({ empresaId, usuarioId: guard.session.user!.id, acao: "Alterou o preço", itens: [{ itemId: produtoId, mudancas: [m, "Pelo estoque"] }] });

  // Custo, margem e markup voltam só para quem pode ver custo de compra (lib/estoque/custo-acesso); a tela usa só o preço
  const u = guard.session.user!;
  if (!podeVerCustoDeCompra((m, a) => pode(u.permissoes as Permissoes, m, a, u.role))) return NextResponse.json({ preco, margemVenda });
  const custo = d.modo === "margem" ? d.custoBase : (await custosMedios(empresaId, [produtoId])).get(produtoId) ?? null;
  return NextResponse.json({ preco, margemVenda, custo, margem: margemSobreVenda(preco, custo), markup: markupSobreCusto(preco, custo) });
}
