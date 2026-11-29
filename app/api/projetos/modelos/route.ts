import { NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { listarModelos } from "@/lib/projetos/servidor";
import { SEM_CACHE } from "@/lib/projetos/rotas";

/** GET — os modelos de etapas da empresa (nome, etapas com o peso, duração). Pede Projetos › Editar (quem aplica). */
export async function GET() {
  const guard = await exigirPermissao("projetos", "editar");
  if (guard.erro) return guard.resposta;
  return NextResponse.json({ modelos: await listarModelos(guard.session.user!.empresaId) }, { headers: SEM_CACHE });
}
