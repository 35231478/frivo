import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { erroDeValidacao } from "@/lib/forms/erros-server";
import { etapaSchema, reordenarSchema } from "@/lib/projetos/regras";
import { criarEtapa, reordenarEtapas } from "@/lib/projetos/servidor";
import { quemDa, tratar } from "@/lib/projetos/rotas";

type Params = { params: Promise<{ id: string }> };

/** POST — cria a etapa no fim da obra. Pede Projetos › Editar. */
export async function POST(req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("projetos", "editar");
  if (guard.erro) return guard.resposta;
  const parsed = etapaSchema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return erroDeValidacao(parsed.error, parsed.error.issues[0]?.message ?? "Dados inválidos. Confira os campos e tente de novo.");
  const { id } = await params;
  return tratar(async () => NextResponse.json(await criarEtapa(guard.session.user!.empresaId, id, parsed.data, quemDa(guard.session)), { status: 201 }));
}

/** PUT { ordem: [ids] } — a nova ordem das etapas (todas, nenhuma a mais). Pede Projetos › Editar. */
export async function PUT(req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("projetos", "editar");
  if (guard.erro) return guard.resposta;
  const parsed = reordenarSchema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return erroDeValidacao(parsed.error);
  const { id } = await params;
  return tratar(async () => NextResponse.json(await reordenarEtapas(guard.session.user!.empresaId, id, parsed.data.ordem, quemDa(guard.session))));
}
