import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { errosDoZod, itemArtSchema } from "@/lib/arts/art";
import { editarItem, manterSemUso, reabrirItem, tirarItem } from "@/lib/arts/art-server";
import { arquivoDoForm, moverDeDoForm, responderArt, textosDoForm } from "@/lib/arts/rotas";

type Params = { params: Promise<{ id: string; itemId: string }> };

/** PUT (multipart) — altera o item (e troca o PDF dele, na múltipla). `acao=reabrir` desfaz o encerramento; `acao=manter` não avisa mais que ele está sem uso. Clientes › Editar; só desta empresa. */
export async function PUT(req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("clientes", "editar");
  if (guard.erro) return guard.resposta;
  const { id, itemId } = await params;
  const form = await req.formData().catch(() => null);
  if (!form) return NextResponse.json({ erro: "Dados inválidos. Confira os campos e tente de novo." }, { status: 400 });
  const empresaId = guard.session.user!.empresaId;
  if (form.get("acao") === "reabrir") return responderArt(async () => { await reabrirItem(empresaId, id, itemId); return { ok: true }; });
  if (form.get("acao") === "manter") return responderArt(async () => { await manterSemUso(empresaId, id, itemId); return { ok: true }; });
  const parsed = itemArtSchema.safeParse(textosDoForm(form));
  if (!parsed.success) return NextResponse.json(errosDoZod(parsed.error.issues), { status: 400 });
  return responderArt(async () => { await editarItem(empresaId, id, itemId, parsed.data, await arquivoDoForm(form), moverDeDoForm(form)); return { ok: true }; });
}

/** DELETE — tira o item da ART (fica no histórico como encerrado). Clientes › Editar. */
export async function DELETE(_req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("clientes", "editar");
  if (guard.erro) return guard.resposta;
  const { id, itemId } = await params;
  return responderArt(async () => { await tirarItem(guard.session.user!.empresaId, id, itemId); return { ok: true }; });
}
