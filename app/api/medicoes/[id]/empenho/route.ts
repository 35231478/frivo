import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { empenhoDaFaturaSchema } from "@/lib/contratos/empenhos";
import { gravarEmpenhoDaFatura } from "@/lib/contratos/empenhos-server";
import { errosDoZod } from "@/lib/documentos-empresa/regras";
import { responderDocumento } from "@/lib/documentos-empresa/rotas";

/** PUT — o empenho de onde a fatura sai e o motivo da glosa. Pede Financeiro › Faturas; só o que vier no corpo muda. */
export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const guard = await exigirPermissao("financeiro", "medicoes");
  if (guard.erro) return guard.resposta;
  const u = guard.session.user!;
  const { id } = await params;
  const parsed = empenhoDaFaturaSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json(errosDoZod(parsed.error.issues), { status: 400 });
  return responderDocumento(async () => { await gravarEmpenhoDaFatura({ empresaId: u.empresaId, usuarioId: u.id }, id, parsed.data); return { ok: true }; });
}
