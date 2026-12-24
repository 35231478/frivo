import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { ErroPmoc, respostaErroPmoc } from "@/lib/pmoc-server";
import { trocaSchema } from "@/lib/pmoc-troca-rt";
import { dadosDaTroca, responsaveisDoPlano, trocarRt } from "@/lib/pmoc-troca-rt-server";

const semGuardar = { headers: { "Cache-Control": "private, no-store" } };

/**
 * A troca do responsável técnico. GET: os planos (ou só o de ?plano=), com o RT de cada um e as ARTs do cliente;
 * GET ?responsaveis=<plano>: quem respondeu pelo plano em cada período. POST: troca o RT e a ART dos planos marcados.
 */
export async function GET(req: NextRequest) {
  const responsaveis = req.nextUrl.searchParams.get("responsaveis");
  const guard = await exigirPermissao("pmoc", responsaveis ? "visualizar" : "editar");
  if (guard.erro) return guard.resposta;
  const empresaId = guard.session.user!.empresaId;
  try {
    return NextResponse.json(responsaveis ? { responsaveis: await responsaveisDoPlano(empresaId, responsaveis) } : await dadosDaTroca(empresaId, req.nextUrl.searchParams.get("plano")), semGuardar);
  } catch (e) {
    if (e instanceof ErroPmoc) return respostaErroPmoc(e);
    throw e;
  }
}

export async function POST(req: NextRequest) {
  const guard = await exigirPermissao("pmoc", "editar");
  if (guard.erro) return guard.resposta;
  const v = trocaSchema.safeParse(await req.json().catch(() => ({})));
  if (!v.success) return NextResponse.json({ erro: v.error.issues[0].message }, { status: 400 });
  try {
    return NextResponse.json({ resultados: await trocarRt(guard.session.user!.empresaId, guard.session.user!.id, v.data) });
  } catch (e) {
    if (e instanceof ErroPmoc) return respostaErroPmoc(e);
    throw e;
  }
}
