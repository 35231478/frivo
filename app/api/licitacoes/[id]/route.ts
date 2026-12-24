import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { encerrarSchema, errosDoZod, licitacaoSchema, moverSchema } from "@/lib/licitacoes/regras";
import { editarLicitacao, encerrarLicitacao, excluirLicitacao, moverLicitacao, reabrirLicitacao } from "@/lib/licitacoes/servidor";
import { editalDoForm, responderLicitacao, textosDoForm } from "@/lib/licitacoes/rotas";

type Params = { params: Promise<{ id: string }> };

/** PUT (multipart) — altera o cartão (troca ou tira o PDF: `removerArquivo=1`). Pede Licitações › Editar; só desta empresa. */
export async function PUT(req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("licitacao", "editar");
  if (guard.erro) return guard.resposta;
  const empresaId = guard.session.user!.empresaId;
  const { id } = await params;
  const form = await req.formData().catch(() => null);
  if (!form) return NextResponse.json({ erro: "Dados inválidos. Confira os campos e tente de novo." }, { status: 400 });
  const parsed = licitacaoSchema.safeParse(textosDoForm(form));
  if (!parsed.success) return NextResponse.json(errosDoZod(parsed.error.issues), { status: 400 });
  return responderLicitacao(async () => {
    await editarLicitacao(empresaId, id, parsed.data, await editalDoForm(form), form.get("removerArquivo") === "1");
    return { ok: true };
  });
}

/**
 * PATCH (JSON) — a etapa: `{acao: "mover", etapa}`, `{acao: "encerrar", resultado, …}` ou `{acao: "reabrir", etapa}`.
 * Pede Licitações › Editar; só desta empresa.
 */
export async function PATCH(req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("licitacao", "editar");
  if (guard.erro) return guard.resposta;
  const empresaId = guard.session.user!.empresaId;
  const { id } = await params;
  const body = await req.json().catch(() => null);
  if (!body || typeof body !== "object") return NextResponse.json({ erro: "Dados inválidos. Confira os campos e tente de novo." }, { status: 400 });
  if (body.acao === "encerrar") {
    const parsed = encerrarSchema.safeParse(body);
    if (!parsed.success) return NextResponse.json(errosDoZod(parsed.error.issues), { status: 400 });
    return responderLicitacao(async () => { await encerrarLicitacao(empresaId, id, parsed.data); return { ok: true }; });
  }
  if (body.acao === "mover" || body.acao === "reabrir") {
    const parsed = moverSchema.safeParse(body);
    if (!parsed.success) return NextResponse.json(errosDoZod(parsed.error.issues), { status: 400 });
    const fazer = body.acao === "mover" ? moverLicitacao : reabrirLicitacao;
    return responderLicitacao(async () => { await fazer(empresaId, id, parsed.data.etapa); return { ok: true }; });
  }
  return NextResponse.json({ erro: "Ação inválida. Atualize a página e tente de novo." }, { status: 400 });
}

/** DELETE — exclui o cartão de vez. Pede Licitações › Excluir; só desta empresa. */
export async function DELETE(_req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("licitacao", "excluir");
  if (guard.erro) return guard.resposta;
  const { id } = await params;
  return responderLicitacao(async () => { await excluirLicitacao(guard.session.user!.empresaId, id, guard.session.user!.id); return { ok: true }; });
}
