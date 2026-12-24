import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { aplicarProntosSchema } from "@/lib/checklist/prontos-em-todos";
import { aplicarProntos, dadosDaPrevia } from "@/lib/checklist/prontos-em-todos-server";

/** Aplicar listas prontas: o que a prévia mostra (os tipos de OS, os tipos de equipamento e os modelos que já existem). */
export async function GET() {
  const guard = await exigirPermissao("configuracoes", "gerenciar");
  if (guard.erro) return guard.resposta;
  return NextResponse.json(await dadosDaPrevia(guard.session.user!.empresaId));
}

/** Cria os modelos nos tipos de equipamento marcados. O que a empresa já montou fica como está. */
export async function POST(req: NextRequest) {
  const guard = await exigirPermissao("configuracoes", "gerenciar");
  if (guard.erro) return guard.resposta;
  const parsed = aplicarProntosSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ erro: parsed.error.issues[0]?.message ?? "Dados inválidos. Confira os campos e tente de novo." }, { status: 400 });
  const r = await aplicarProntos({ empresaId: guard.session.user!.empresaId, usuarioId: guard.session.user!.id, ...parsed.data });
  if ("erro" in r) return NextResponse.json(r, { status: 409 });
  return NextResponse.json(r, { status: r.criados ? 201 : 200 });
}
