import { NextRequest, NextResponse } from "next/server";
import { erroDeValidacao } from "@/lib/forms/erros-server";
import { cancelarFuturasSchema } from "@/lib/projetos/geracao";
import { cancelarFuturas, contarFuturas } from "@/lib/projetos/os-server";
import { tratar } from "@/lib/projetos/rotas";
import { atorDa, exigirObraEOs } from "@/lib/projetos/rotas-os";

/**
 * POST { motivo, etapaId, confirmar } — o impacto (confirmar false) e o cancelamento em lote das OS futuras não iniciadas
 * da obra (ou da etapa), com o motivo em cada OS e na trilha. Projetos › Editar e OS › Excluir (a mesma de cancelar uma OS).
 */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const guard = await exigirObraEOs("editar", "excluir");
  if (guard.erro) return guard.resposta;
  const corpo = await req.json().catch(() => ({}));
  // Só o impacto não precisa do motivo ainda
  const parsed = cancelarFuturasSchema.safeParse(corpo?.confirmar ? corpo : { motivo: "---", ...corpo });
  if (!parsed.success) return erroDeValidacao(parsed.error, parsed.error.issues[0]?.message ?? "Dados inválidos. Confira os campos e tente de novo.");
  const { id } = await params;
  return tratar(async () => NextResponse.json(await cancelarFuturas(id, atorDa(guard.session), parsed.data)));
}

/**
 * D-22: GET — quantas OS futuras não iniciadas a obra tem (a caixa "Cancelar as N OS futuras não iniciadas" ao entregar
 * ou cancelar a obra). Pede o mesmo do cancelamento: Projetos › Editar e OS › Excluir.
 */
export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const guard = await exigirObraEOs("editar", "excluir");
  if (guard.erro) return guard.resposta;
  const { id } = await params;
  return NextResponse.json({ n: await contarFuturas(guard.session.user!.empresaId, id) });
}
