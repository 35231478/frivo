import { PERMISSOES_VER_PRODUTOS } from "@/lib/estoque/produtos-acesso";
import { NextRequest, NextResponse } from "next/server";
import { exigirAlgumaPermissao } from "@/lib/permissoes-server";
import { usuarioVeCustoDeCompra } from "@/lib/estoque/custo-acesso";
import { quantidadesDoProduto } from "@/lib/estoque/quantidades-produto";

/**
 * As quantidades do produto no cadastro, como no Conta Azul: disponível, reservada e total. Só leitura: o saldo muda
 * pela tela Estoque. O custo médio só vai para quem vê custo de compra (lib/estoque/custo-acesso).
 */
export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { erro, resposta, session } = await exigirAlgumaPermissao(PERMISSOES_VER_PRODUTOS);
  if (erro) return resposta;
  const q = await quantidadesDoProduto(session.user.empresaId, (await params).id, usuarioVeCustoDeCompra(session.user));
  if (!q) return NextResponse.json({ erro: "Produto não encontrado. Atualize a página." }, { status: 404 });
  return NextResponse.json(q, { headers: { "Cache-Control": "private, no-store" } });
}
