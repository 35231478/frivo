import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { empenhoSchema } from "@/lib/contratos/empenhos";
import { criarEmpenho } from "@/lib/contratos/empenhos-server";
import { errosDoZod } from "@/lib/documentos-empresa/regras";
import { arquivoDoForm, responderDocumento, textosDoForm } from "@/lib/documentos-empresa/rotas";

/** POST (multipart) — cadastra o empenho do contrato público (e, opcional, o arquivo). Pede Contratos › Editar. */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const guard = await exigirPermissao("contratos", "editar");
  if (guard.erro) return guard.resposta;
  const u = guard.session.user!;
  const { id } = await params;
  const form = await req.formData().catch(() => null);
  if (!form) return NextResponse.json({ erro: "Dados inválidos. Confira os campos e tente de novo." }, { status: 400 });
  const parsed = empenhoSchema.safeParse(textosDoForm(form));
  if (!parsed.success) return NextResponse.json(errosDoZod(parsed.error.issues), { status: 400 });
  return responderDocumento(async () => criarEmpenho({ empresaId: u.empresaId, usuarioId: u.id }, id, parsed.data, await arquivoDoForm(form)), 201);
}
