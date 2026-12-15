import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { exigirPermissao } from "@/lib/permissoes-server";
import { criarRascunhosDoContrato, ErroRascunhoDoContrato } from "@/lib/pmoc-do-contrato-server";

/**
 * Cria os planos de manutenção do contrato em RASCUNHO, já preenchidos: um por local coberto que ainda não tem plano
 * ligado a este contrato (lib/pmoc-do-contrato-server). Body: { contratoId }. Pede PMOC › Criar (o módulo PMOC cobre
 * /api/pmocs). Contrato de outra empresa: 404. Repetir não duplica: o local que já tem plano volta em `jaTinham`.
 */
export async function POST(req: NextRequest) {
  const guard = await exigirPermissao("pmoc", "criar");
  if (guard.erro) return guard.resposta;
  const parsed = z.object({ contratoId: z.string().min(1) }).safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return NextResponse.json({ erro: "Informe o contrato." }, { status: 400 });
  try {
    const r = await criarRascunhosDoContrato(guard.session.user!.empresaId, parsed.data.contratoId, { usuarioId: guard.session.user!.id });
    return NextResponse.json(r, { status: r.criados.length ? 201 : 200 });
  } catch (e) {
    if (e instanceof ErroRascunhoDoContrato) return NextResponse.json({ erro: e.message }, { status: e.status });
    throw e;
  }
}
