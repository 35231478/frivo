import { NextResponse } from "next/server";
import { marcarSemCampo } from "@/lib/clientes/escolha-server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { temModulo } from "@/lib/modulos/servidor";
import { ErroRecebidas } from "@/lib/notas-recebidas/servidor";
import { gerarConta } from "@/lib/notas-recebidas/lancar-server";

type Params = { params: Promise<{ id: string }> };

/**
 * POST /api/fiscal/recebidas/[id]/gerar — o botão "Gerar conta a pagar" da nota "A informar": cria o fornecedor (se
 * não existir) e a conta a pagar, à vista, vencimento no dia da emissão. Financeiro › fluxo de caixa (o mesmo da Nova
 * despesa) e o módulo Financeiro; empresa da sessão (nota de outra empresa = 404).
 */
export async function POST(_req: Request, { params }: Params) {
  const guard = await exigirPermissao("financeiro", "fluxoCaixa");
  if (guard.erro) return guard.resposta;
  const empresaId = guard.session.user!.empresaId;
  if (!(await temModulo(empresaId, "financeiro"))) return NextResponse.json({ erro: "O módulo Financeiro está desligado nesta empresa." }, { status: 403 });
  const { id } = await params;
  try {
    return NextResponse.json(await gerarConta(empresaId, id, guard.session.user!.id ?? null, marcarSemCampo(guard.session.user!)), { status: 201 });
  } catch (e) {
    if (e instanceof ErroRecebidas) return NextResponse.json({ erro: e.message }, { status: e.status });
    throw e;
  }
}
