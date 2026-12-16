import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { concluirSchema, dataSchema } from "@/lib/licitacoes/datas";
import { errosDoZod } from "@/lib/licitacoes/regras";
import { concluirData, editarData, excluirData } from "@/lib/licitacoes/datas-servidor";
import { responderLicitacao } from "@/lib/licitacoes/rotas";

type Params = { params: Promise<{ id: string; dataId: string }> };

/** PUT (JSON) — altera a data. Pede Licitações › Editar; só desta empresa e deste cartão. */
export async function PUT(req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("licitacao", "editar");
  if (guard.erro) return guard.resposta;
  const { id, dataId } = await params;
  const parsed = dataSchema.safeParse((await req.json().catch(() => null)) ?? {});
  if (!parsed.success) return NextResponse.json(errosDoZod(parsed.error.issues), { status: 400 });
  return responderLicitacao(async () => { await editarData(guard.session.user!.empresaId, id, dataId, parsed.data); return { ok: true }; });
}

/** PATCH (JSON) — `{concluida: true | false}`: marca como concluída ou desfaz. Pede Licitações › Editar. */
export async function PATCH(req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("licitacao", "editar");
  if (guard.erro) return guard.resposta;
  const { id, dataId } = await params;
  const parsed = concluirSchema.safeParse((await req.json().catch(() => null)) ?? {});
  if (!parsed.success) return NextResponse.json(errosDoZod(parsed.error.issues), { status: 400 });
  return responderLicitacao(async () => { await concluirData(guard.session.user!.empresaId, id, dataId, parsed.data.concluida); return { ok: true }; });
}

/** DELETE — exclui a data. Pede Licitações › Editar (a data é parte do cartão). */
export async function DELETE(_req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("licitacao", "editar");
  if (guard.erro) return guard.resposta;
  const { id, dataId } = await params;
  return responderLicitacao(async () => { await excluirData(guard.session.user!.empresaId, id, dataId); return { ok: true }; });
}
