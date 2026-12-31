import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { comRecusaDaConta } from "@/lib/financeiro/resposta-conta";
import { previaExcluirReceber } from "@/lib/financeiro/excluir-lancamento-server";

/** O lançamento (da parcela, o dela) e o que impede de excluir, para a janela. A gravação é o DELETE do lançamento */
export async function GET(_: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const guard = await exigirPermissao("financeiro", "contasReceber");
  if (guard.erro) return guard.resposta;
  const { id } = await params;
  return comRecusaDaConta(async () => NextResponse.json(await previaExcluirReceber(guard.session.user!.empresaId, id)));
}
