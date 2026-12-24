import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { documentoSchema, errosDoZod } from "@/lib/documentos-empresa/regras";
import { editarDocumento, excluirDocumento } from "@/lib/documentos-empresa/servidor";
import { arquivoDoForm, responderDocumento, textosDoForm } from "@/lib/documentos-empresa/rotas";

type Params = { params: Promise<{ id: string }> };

/** PUT (multipart) — altera o documento (e troca o arquivo, se vier). Pede Documentos da empresa › Editar; só desta empresa. */
export async function PUT(req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("documentosEmpresa", "editar");
  if (guard.erro) return guard.resposta;
  const empresaId = guard.session.user!.empresaId;
  const { id } = await params;
  const form = await req.formData().catch(() => null);
  if (!form) return NextResponse.json({ erro: "Dados inválidos. Confira os campos e tente de novo." }, { status: 400 });
  const parsed = documentoSchema.safeParse(textosDoForm(form));
  if (!parsed.success) return NextResponse.json(errosDoZod(parsed.error.issues), { status: 400 });
  return responderDocumento(async () => { await editarDocumento(empresaId, id, parsed.data, await arquivoDoForm(form)); return { ok: true }; });
}

/** DELETE — exclui de vez (o anterior que ele renovou volta a ser o atual). Pede Documentos da empresa › Excluir. */
export async function DELETE(_req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("documentosEmpresa", "excluir");
  if (guard.erro) return guard.resposta;
  const { id } = await params;
  return responderDocumento(async () => { await excluirDocumento(guard.session.user!.empresaId, id, guard.session.user!.id); return { ok: true }; });
}
