import { NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { excluirLancamento } from "@/lib/folha/lancamentos-server";
import { autorDa, tratar } from "@/lib/folha/lancamentos-rotas";

type Params = { params: Promise<{ id: string }> };

/**
 * Excluir o lançamento — só com a folha do mês aberta. A folha é razão (docs/padronizacao-leva8c.md): nada se apaga;
 * a linha fica marcada com quem excluiu e quando e sai da conta do mês. Por isso é um POST, não um DELETE.
 */
export async function POST(_req: Request, { params }: Params) {
  const guard = await exigirPermissao("financeiro", "folha");
  if (guard.erro) return guard.resposta;
  const user = guard.session.user!;
  const { id } = await params;
  return tratar(async () => NextResponse.json(await excluirLancamento(user.empresaId, id, autorDa(user))));
}
