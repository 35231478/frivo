import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { errosDoZod, itemArtSchema } from "@/lib/arts/art";
import { incluirItem } from "@/lib/arts/art-server";
import { arquivoDoForm, moverDeDoForm, responderArt, textosDoForm } from "@/lib/arts/rotas";

type Params = { params: Promise<{ id: string }> };

/** POST (multipart) — inclui um local/contrato na ART (na múltipla, com contratante, vigência e PDF próprios). Contrato que já está em outra ART: 409 com ela, até vir `moverDe`. Clientes › Editar. */
export async function POST(req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("clientes", "editar");
  if (guard.erro) return guard.resposta;
  const { id } = await params;
  const form = await req.formData().catch(() => null);
  if (!form) return NextResponse.json({ erro: "Dados inválidos. Confira os campos e tente de novo." }, { status: 400 });
  const parsed = itemArtSchema.safeParse(textosDoForm(form));
  if (!parsed.success) return NextResponse.json(errosDoZod(parsed.error.issues), { status: 400 });
  return responderArt(async () => incluirItem(guard.session.user!.empresaId, id, parsed.data, await arquivoDoForm(form), moverDeDoForm(form)), 201);
}
