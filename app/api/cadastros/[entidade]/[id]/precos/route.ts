import { NextRequest, NextResponse } from "next/server";
import { PERMISSOES_VER_PRODUTOS } from "@/lib/estoque/produtos-acesso";
import { exigirAlgumaPermissao } from "@/lib/permissoes-server";
import { historicoDePreco } from "@/lib/auditoria/historico-server";

/**
 * GET: o histórico de preço do produto ou serviço, para quem abre a ficha dele (Configurações › Visualizar; no produto,
 * também Estoque › Cadastrar produtos). Listar o cadastro não basta: é aberto a todo usuário, por causa dos seletores.
 * De outra empresa = 404.
 */
export async function GET(_req: NextRequest, ctx: { params: Promise<{ entidade: string; id: string }> }) {
  const { entidade, id } = await ctx.params;
  const g = await exigirAlgumaPermissao(entidade === "produtos" ? PERMISSOES_VER_PRODUTOS : [["configuracoes", "visualizar"]]);
  if (g.erro) return g.resposta;
  if (entidade !== "produtos" && entidade !== "servicos") return NextResponse.json({ erro: "Registro não encontrado. Atualize a página." }, { status: 404 });
  const linhas = await historicoDePreco(g.session.user!.empresaId, entidade, id);
  return linhas ? NextResponse.json({ linhas }) : NextResponse.json({ erro: "Registro não encontrado. Atualize a página." }, { status: 404 });
}
