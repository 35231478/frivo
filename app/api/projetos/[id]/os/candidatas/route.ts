import { NextRequest, NextResponse } from "next/server";
import { osCandidatasDaObra } from "@/lib/projetos/os-server";
import { filtroOrdens } from "@/lib/escopo/proprios";
import { SEM_CACHE, tratar } from "@/lib/projetos/rotas";
import { exigirObraEOs } from "@/lib/projetos/rotas-os";

type Params = { params: Promise<{ id: string }> };

/**
 * GET — PRJ-08: as OS que podem entrar na obra (mesmo cliente, fora de qualquer obra, não canceladas), para o seletor de
 * "Adicionar OS existente". As mesmas permissões de quem adiciona: Projetos › Editar e OS › Editar.
 */
export async function GET(_req: NextRequest, { params }: Params) {
  const guard = await exigirObraEOs("editar", "editar");
  if (guard.erro) return guard.resposta;
  const { id } = await params;
  return tratar(async () => NextResponse.json({ os: await osCandidatasDaObra(guard.session.user!.empresaId, id, filtroOrdens(guard.session.user)) }, { headers: SEM_CACHE }));
}
