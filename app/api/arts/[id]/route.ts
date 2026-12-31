import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { artSchema, errosDoZod } from "@/lib/arts/art";
import { encerrarArt, ErroArt, editarArt, excluirArt, manterSemUso, obterArt, reabrirArt } from "@/lib/arts/art-server";
import { arquivoDoForm, responderArt, textosDoForm } from "@/lib/arts/rotas";

type Params = { params: Promise<{ id: string }> };

/** GET — a ART com os itens, o histórico de envios e onde é usada. Pede Clientes › Visualizar; só desta empresa. */
export async function GET(_req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("clientes", "visualizar");
  if (guard.erro) return guard.resposta;
  const { id } = await params;
  return responderArt(async () => {
    const a = await obterArt(guard.session.user!.empresaId, id);
    if (!a) throw new ErroArt("ART não encontrada. Atualize a página.", 404);
    return a;
  });
}

/** PUT (multipart) — altera a ART (e troca o arquivo, se vier). `acao=encerrar` só encerra; `acao=reabrir` desfaz; `acao=manter` não avisa mais que ela está sem uso. Pede Clientes › Editar. */
export async function PUT(req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("clientes", "editar");
  if (guard.erro) return guard.resposta;
  const empresaId = guard.session.user!.empresaId;
  const { id } = await params;
  const form = await req.formData().catch(() => null);
  if (!form) return NextResponse.json({ erro: "Dados inválidos. Confira os campos e tente de novo." }, { status: 400 });
  if (form.get("acao") === "encerrar") return responderArt(async () => { await encerrarArt(empresaId, id); return { ok: true }; });
  if (form.get("acao") === "reabrir") return responderArt(async () => { await reabrirArt(empresaId, id); return { ok: true }; });
  if (form.get("acao") === "manter") return responderArt(async () => { await manterSemUso(empresaId, id); return { ok: true }; });
  const parsed = artSchema.safeParse(textosDoForm(form));
  if (!parsed.success) return NextResponse.json(errosDoZod(parsed.error.issues), { status: 400 });
  return responderArt(async () => { await editarArt(empresaId, id, parsed.data, await arquivoDoForm(form)); return { ok: true }; });
}

/** DELETE — exclui só a ART que ninguém usa (a usada, encerra-se). Pede Clientes › Excluir. */
export async function DELETE(_req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("clientes", "excluir");
  if (guard.erro) return guard.resposta;
  const { id } = await params;
  return responderArt(async () => { await excluirArt(guard.session.user!.empresaId, id, guard.session.user!.id); return { ok: true }; });
}
