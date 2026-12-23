import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { erroDeValidacao } from "@/lib/forms/erros-server";
import { situacaoSchema } from "@/lib/projetos/regras";
import { mudarSituacao } from "@/lib/projetos/servidor";
import { quemDa, tratar } from "@/lib/projetos/rotas";

/** POST { situacao, motivo } — muda a situação da obra (pausar e cancelar pedem o motivo). Pede Projetos › Editar. */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const guard = await exigirPermissao("projetos", "editar");
  if (guard.erro) return guard.resposta;
  const parsed = situacaoSchema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return erroDeValidacao(parsed.error, parsed.error.issues[0]?.message ?? "Dados inválidos. Confira os campos e tente de novo.");
  const { id } = await params;
  return tratar(async () => {
    await mudarSituacao(guard.session.user!.empresaId, id, parsed.data.situacao, parsed.data.motivo?.trim() || null, quemDa(guard.session));
    return NextResponse.json({ ok: true });
  });
}
