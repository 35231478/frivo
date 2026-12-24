import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { aditivoSchema } from "@/lib/contratos/aditivos";
import { editarAditivo, excluirAditivo } from "@/lib/contratos/aditivos-server";
import { errosDoZod } from "@/lib/documentos-empresa/regras";
import { arquivoDoForm, responderDocumento, textosDoForm } from "@/lib/documentos-empresa/rotas";

type Params = { params: Promise<{ id: string; aditivoId: string }> };

/** PUT (multipart) — corrige o termo e troca o arquivo, se vier. Pede Contratos › Editar. */
export async function PUT(req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("contratos", "editar");
  if (guard.erro) return guard.resposta;
  const u = guard.session.user!;
  const { id, aditivoId } = await params;
  const form = await req.formData().catch(() => null);
  if (!form) return NextResponse.json({ erro: "Dados inválidos. Confira os campos e tente de novo." }, { status: 400 });
  const parsed = aditivoSchema.safeParse(textosDoForm(form));
  if (!parsed.success) return NextResponse.json(errosDoZod(parsed.error.issues), { status: 400 });
  return responderDocumento(async () => { await editarAditivo({ empresaId: u.empresaId, usuarioId: u.id }, id, aditivoId, parsed.data, await arquivoDoForm(form)); return { ok: true }; });
}

/** DELETE — exclui o termo registrado (o contrato não muda). Pede Contratos › Editar. */
export async function DELETE(_req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("contratos", "editar");
  if (guard.erro) return guard.resposta;
  const u = guard.session.user!;
  const { id, aditivoId } = await params;
  return responderDocumento(async () => { await excluirAditivo({ empresaId: u.empresaId, usuarioId: u.id }, id, aditivoId); return { ok: true }; });
}
