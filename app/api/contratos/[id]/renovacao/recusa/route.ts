import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { erroDeValidacao } from "@/lib/forms/erros-server";
import { recusaRenovacaoSchema } from "@/lib/contratos/renovacao";
import { ErroRenovacao, registrarRecusaDaRenovacao } from "@/lib/contratos/renovacao-server";

/**
 * O cliente recusou a renovação: guarda no Histórico do contrato, com o motivo. Contratos › Editar.
 * Body: { motivo, fimEsperado }. A situação, as cobranças e as OS não mudam. A regra está em lib/contratos/renovacao-server.
 */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const guard = await exigirPermissao("contratos", "editar");
  if (guard.erro) return guard.resposta;
  const { id } = await params;
  const parsed = recusaRenovacaoSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return erroDeValidacao(parsed.error, parsed.error.issues[0]?.message ?? "Dados inválidos. Confira os campos e tente de novo.");
  try {
    const r = await registrarRecusaDaRenovacao(guard.session.user!.empresaId, id, parsed.data, guard.session.user!.id);
    return NextResponse.json({ ok: true, ...r });
  } catch (e) {
    if (e instanceof ErroRenovacao) return NextResponse.json({ erro: e.message }, { status: e.status });
    throw e;
  }
}
