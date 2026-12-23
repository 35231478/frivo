import { NextResponse } from "next/server";
import { marcarSemCampo } from "@/lib/clientes/escolha-server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { ErroRecebidas } from "@/lib/notas-recebidas/servidor";
import { gerarCompra } from "@/lib/notas-recebidas/compra-server";

type Params = { params: Promise<{ id: string }> };

/**
 * POST /api/fiscal/recebidas/[id]/compra — o "Gerar compra" da NF-e recebida: vira nota de compra pelo mesmo
 * importador do XML manual (Estoque › Notas de compra), onde a pessoa confere os itens e lança. Já importada à mão =
 * só liga. Estoque › gerenciar (o mesmo do Importar NF de compra; exigirPermissao já pede o módulo Estoque);
 * empresa da sessão (nota de outra empresa = 404).
 */
export async function POST(_req: Request, { params }: Params) {
  const guard = await exigirPermissao("estoque", "gerenciar");
  if (guard.erro) return guard.resposta;
  const u = guard.session.user!;
  const { id } = await params;
  try {
    return NextResponse.json(await gerarCompra(u.empresaId, id, u.id ?? null, marcarSemCampo(u)), { status: 201 });
  } catch (e) {
    if (e instanceof ErroRecebidas) return NextResponse.json({ erro: e.message }, { status: e.status });
    throw e;
  }
}
