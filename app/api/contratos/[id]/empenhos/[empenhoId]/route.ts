import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { empenhoSchema } from "@/lib/contratos/empenhos";
import { editarEmpenho, excluirEmpenho } from "@/lib/contratos/empenhos-server";
import { errosDoZod } from "@/lib/documentos-empresa/regras";
import { arquivoDoForm, responderDocumento, textosDoForm } from "@/lib/documentos-empresa/rotas";

type Params = { params: Promise<{ id: string; empenhoId: string }> };

/** PUT (multipart) — corrige o empenho, informa a anulação e troca o arquivo, se vier. Pede Contratos › Editar. */
export async function PUT(req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("contratos", "editar");
  if (guard.erro) return guard.resposta;
  const u = guard.session.user!;
  const { id, empenhoId } = await params;
  const form = await req.formData().catch(() => null);
  if (!form) return NextResponse.json({ erro: "Dados inválidos. Confira os campos e tente de novo." }, { status: 400 });
  const parsed = empenhoSchema.safeParse(textosDoForm(form));
  if (!parsed.success) return NextResponse.json(errosDoZod(parsed.error.issues), { status: 400 });
  return responderDocumento(async () => { await editarEmpenho({ empresaId: u.empresaId, usuarioId: u.id }, id, empenhoId, parsed.data, await arquivoDoForm(form)); return { ok: true }; });
}

/** DELETE — exclui o empenho que nenhuma fatura usou. Pede Contratos › Editar. */
export async function DELETE(_req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("contratos", "editar");
  if (guard.erro) return guard.resposta;
  const u = guard.session.user!;
  const { id, empenhoId } = await params;
  return responderDocumento(async () => { await excluirEmpenho({ empresaId: u.empresaId, usuarioId: u.id }, id, empenhoId); return { ok: true }; });
}
