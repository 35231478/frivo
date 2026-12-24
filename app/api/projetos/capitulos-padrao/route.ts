import { NextRequest, NextResponse } from "next/server";
import { erroDeValidacao } from "@/lib/forms/erros-server";
import { capitulosPadraoSchema } from "@/lib/projetos/custo";
import { capitulosPadrao, salvarCapitulosPadrao } from "@/lib/projetos/custo-server";
import { SEM_CACHE } from "@/lib/projetos/rotas";
import { exigirCusto } from "@/lib/projetos/rotas-planilha";

/** GET — os capítulos padrão da planilha de custo da empresa (os do sistema, se ela não gravou). */
export async function GET() {
  const guard = await exigirCusto("visualizar");
  if (guard.erro) return guard.resposta;
  return NextResponse.json(await capitulosPadrao(guard.session.user!.empresaId), { headers: SEM_CACHE });
}

/** PUT { capitulos } — grava os capítulos padrão da empresa; as obras que já começaram não mudam. */
export async function PUT(req: NextRequest) {
  const guard = await exigirCusto("editar");
  if (guard.erro) return guard.resposta;
  const parsed = capitulosPadraoSchema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return erroDeValidacao(parsed.error, parsed.error.issues[0]?.message ?? "Dados inválidos. Confira os campos e tente de novo.");
  return NextResponse.json(await salvarCapitulosPadrao(guard.session.user!.empresaId, parsed.data.capitulos));
}
