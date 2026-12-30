import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { errosDoZod, itemArtSchema } from "@/lib/arts/art";
import { editarItem, tirarItem } from "@/lib/arts/art-server";
import { arquivoDoForm, moverDeDoForm, responderArt, textosDoForm } from "@/lib/arts/rotas";

type Params = { params: Promise<{ id: string; itemId: string }> };

/** PUT (multipart) — altera o item (e troca o PDF dele, na múltipla). Clientes › Editar; só desta empresa. */
export async function PUT(req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("clientes", "editar");
  if (guard.erro) return guard.resposta;
  const { id, itemId } = await params;
  const form = await req.formData().catch(() => null);
  if (!form) return NextResponse.json({ erro: "Dados inválidos. Confira os campos e tente de novo." }, { status: 400 });
  const parsed = itemArtSchema.safeParse(textosDoForm(form));
  if (!parsed.success) return NextResponse.json(errosDoZod(parsed.error.issues), { status: 400 });
  return responderArt(async () => { await editarItem(guard.session.user!.empresaId, id, itemId, parsed.data, await arquivoDoForm(form), moverDeDoForm(form)); return { ok: true }; });
}

/** DELETE — tira o item da ART (fica no histórico como encerrado). Clientes › Editar. */
export async function DELETE(_req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("clientes", "editar");
  if (guard.erro) return guard.resposta;
  const { id, itemId } = await params;
  return responderArt(async () => { await tirarItem(guard.session.user!.empresaId, id, itemId); return { ok: true }; });
}
