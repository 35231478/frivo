import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { erroDeValidacao } from "@/lib/forms/erros-server";
import { feriadosParaRepetir, repetirEtapa } from "@/lib/projetos/repetir-etapa-server";
import { repetirEtapaSchema } from "@/lib/projetos/repetir-etapa";
import { quemDa, SEM_CACHE, tratar } from "@/lib/projetos/rotas";

type Params = { params: Promise<{ id: string; etapaId: string }> };

/** GET — os feriados da empresa, para a prévia das datas. Pede Projetos › Editar. */
export async function GET() {
  const guard = await exigirPermissao("projetos", "editar");
  if (guard.erro) return guard.resposta;
  return NextResponse.json(await feriadosParaRepetir(guard.session.user!.empresaId), { headers: SEM_CACHE });
}

/** POST { copias: [{ nome, dataInicio, dataFim }] } — repete a etapa (D-54), logo depois dela. Pede Projetos › Editar. */
export async function POST(req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("projetos", "editar");
  if (guard.erro) return guard.resposta;
  const parsed = repetirEtapaSchema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return erroDeValidacao(parsed.error, parsed.error.issues[0]?.message ?? "Dados inválidos. Confira os campos e tente de novo.");
  const { id, etapaId } = await params;
  return tratar(async () => NextResponse.json(await repetirEtapa(guard.session.user!.empresaId, id, etapaId, parsed.data.copias, quemDa(guard.session)), { status: 201 }));
}
