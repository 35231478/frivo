import { NextRequest, NextResponse } from "next/server";
import { filtroOrdens } from "@/lib/escopo/proprios";
import { exigirPermissao } from "@/lib/permissoes-server";
import { erroDeValidacao } from "@/lib/forms/erros-server";
import { vincularSchema } from "@/lib/projetos/geracao";
import { osDaObra, vincularOs } from "@/lib/projetos/os-server";
import { SEM_CACHE, tratar } from "@/lib/projetos/rotas";
import { atorDa, exigirObraEOs } from "@/lib/projetos/rotas-os";

type Params = { params: Promise<{ id: string }> };

/** GET — as OS da obra (geradas e ligadas), com a etapa, a data, quem executa, atraso e a quantidade. Projetos › Visualizar. */
export async function GET(_req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("projetos", "visualizar");
  if (guard.erro) return guard.resposta;
  const { id } = await params;
  return NextResponse.json({ os: await osDaObra(guard.session.user!.empresaId, id, filtroOrdens(guard.session.user)) }, { headers: SEM_CACHE });
}

/** POST { numero, etapaId } — liga uma OS avulsa do mesmo cliente à obra. Projetos › Editar e OS › Editar. */
export async function POST(req: NextRequest, { params }: Params) {
  const guard = await exigirObraEOs("editar", "editar");
  if (guard.erro) return guard.resposta;
  const parsed = vincularSchema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return erroDeValidacao(parsed.error, parsed.error.issues[0]?.message ?? "Dados inválidos. Confira os campos e tente de novo.");
  const { id } = await params;
  return tratar(async () => NextResponse.json(await vincularOs(id, atorDa(guard.session), parsed.data), { status: 201 }));
}
