import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { aditivoSchema } from "@/lib/contratos/aditivos";
import { criarAditivo } from "@/lib/contratos/aditivos-server";
import { errosDoZod } from "@/lib/documentos-empresa/regras";
import { arquivoDoForm, responderDocumento, textosDoForm } from "@/lib/documentos-empresa/rotas";

/** POST (multipart) — registra o termo aditivo ou a apostila do contrato público (e, opcional, o arquivo). Pede Contratos › Editar. */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const guard = await exigirPermissao("contratos", "editar");
  if (guard.erro) return guard.resposta;
  const u = guard.session.user!;
  const { id } = await params;
  const form = await req.formData().catch(() => null);
  if (!form) return NextResponse.json({ erro: "Dados inválidos. Confira os campos e tente de novo." }, { status: 400 });
  const parsed = aditivoSchema.safeParse(textosDoForm(form));
  if (!parsed.success) return NextResponse.json(errosDoZod(parsed.error.issues), { status: 400 });
  return responderDocumento(async () => criarAditivo({ empresaId: u.empresaId, usuarioId: u.id }, id, parsed.data, await arquivoDoForm(form)), 201);
}
