import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { erroDeValidacao } from "@/lib/forms/erros-server";
import { renovacaoSchema } from "@/lib/contratos/renovacao";
import { ErroRenovacao, renovarContrato } from "@/lib/contratos/renovacao-server";

/**
 * Proposta 5.4: RENOVAR o contrato da empresa da sessão (nunca automático; só a pessoa, com "Contratos › Editar").
 * Body: { fimNovo, fimEsperado, reajuste?: { ano, valorEsperado } }. O fim novo vem depois do atual; o fim que a pessoa
 * viu precisa ser o de agora (senão 409). A regra está em lib/contratos/renovacao-server.
 */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const guard = await exigirPermissao("contratos", "editar");
  if (guard.erro) return guard.resposta;
  const { id } = await params;
  const parsed = renovacaoSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return erroDeValidacao(parsed.error, parsed.error.issues[0]?.message ?? "Dados inválidos. Confira os campos e tente de novo.");
  try {
    const r = await renovarContrato(guard.session.user!.empresaId, id, parsed.data, guard.session.user!.id);
    return NextResponse.json({ ok: true, ...r });
  } catch (e) {
    if (e instanceof ErroRenovacao) return NextResponse.json({ erro: e.message }, { status: e.status });
    throw e;
  }
}
