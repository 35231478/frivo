import { PERMISSOES_GRAVAR_PRODUTOS, PERMISSOES_VER_PRODUTOS } from "@/lib/estoque/produtos-acesso";
import { NextRequest, NextResponse } from "next/server";
import { exigirAlgumaPermissao } from "@/lib/permissoes-server";
import { pode, type Permissoes } from "@/lib/permissoes";
import { usuarioVeCustoDeCompra } from "@/lib/estoque/custo-acesso";
import { variacoesSchema } from "@/lib/produtos/variacao";
import { ErroVariacao, salvarVariacoes, variacoesDoProduto } from "@/lib/produtos/variacao-server";
import { bloqueioPainelTecnico } from "@/lib/tecnico/painel";

/**
 * Frente F (item 6): as VARIAÇÕES do produto, na empresa da sessão.
 *   GET → atributos e variações (ou o principal, se o produto for uma variação). Configurações › Visualizar.
 *   PUT → { atributos, variacoes: [{ chave, valorPadrao?, gtin?, sku?, quantidade?, custo? }] }: cria, atualiza e inativa. Configurações › Gerenciar
 *         (a mesma permissão de editar o produto).
 */
type Ctx = { params: Promise<{ id: string }> };

export async function GET(_req: NextRequest, { params }: Ctx) {
  const { erro, resposta, session } = await exigirAlgumaPermissao(PERMISSOES_VER_PRODUTOS);
  if (erro) return resposta;
  // Preço de venda: fica no escritório (decisão da coordenação, 01/01/2027)
  const doApp = bloqueioPainelTecnico(session);
  if (doApp) return doApp;
  const { id } = await params;
  try {
    return NextResponse.json(await variacoesDoProduto(session.user.empresaId, id), { headers: { "Cache-Control": "private, no-store" } });
  } catch (e) {
    if (e instanceof ErroVariacao) return NextResponse.json({ erro: e.message }, { status: e.status });
    throw e;
  }
}

export async function PUT(req: NextRequest, { params }: Ctx) {
  const { erro, resposta, session } = await exigirAlgumaPermissao(PERMISSOES_GRAVAR_PRODUTOS);
  if (erro) return resposta;
  const { id } = await params;
  const p = variacoesSchema.safeParse(await req.json().catch(() => null));
  if (!p.success) return NextResponse.json({ erro: p.error.issues[0]?.message ?? "Dados inválidos. Confira os campos e tente de novo." }, { status: 400 });
  try {
    const u = session.user;
    const r = await salvarVariacoes(u.empresaId, id, p.data, {
      usuarioId: u.id, podeLancar: pode(u.permissoes as Permissoes, "estoque", "gerenciar", u.role), veCusto: usuarioVeCustoDeCompra(u),
    });
    console.info(JSON.stringify({ evento: "variacoes_produto", quando: new Date().toISOString(), empresaId: u.empresaId, usuarioId: u.id, produtoId: id, criadas: r.criadas, inativadas: r.inativadas }));
    return NextResponse.json(r);
  } catch (e) {
    if (e instanceof ErroVariacao) return NextResponse.json({ erro: e.message }, { status: e.status });
    throw e;
  }
}
