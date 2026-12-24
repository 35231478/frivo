import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { pode, type Permissoes } from "@/lib/permissoes";
import { MSG_EXCLUIR_PRONTA } from "@/lib/nfse/central";
import { excluirNotaPronta } from "@/lib/nfse/excluir-pronta-server";

/**
 * DELETE /api/fiscal/notas/pronta?medicaoId=… — "Excluir nota" da linha pronta para envio (lib/nfse/excluir-pronta-server):
 * a fatura sai das notas a emitir e a conta a receber continua. Financeiro › Fiscal (como emitir) e Financeiro › Faturas
 * (a conta é liberada); empresa da sessão (outra = 404). Nada vai à prefeitura. Já enviada ou com nota = 409.
 */
export async function DELETE(req: NextRequest) {
  const guard = await exigirPermissao("financeiro", "fiscal");
  if (guard.erro) return guard.resposta;
  const user = guard.session.user!;
  if (!pode(user.permissoes as Permissoes, "financeiro", "medicoes", user.role)) return NextResponse.json({ erro: MSG_EXCLUIR_PRONTA.semMedicoes }, { status: 403 });
  const medicaoId = req.nextUrl.searchParams.get("medicaoId");
  if (!medicaoId || medicaoId.length > 40) return NextResponse.json({ erro: "Pedido inválido. Atualize a página e tente de novo." }, { status: 400 });
  const r = await excluirNotaPronta(user.empresaId, medicaoId, user.id);
  if (!r.ok) return NextResponse.json({ erro: r.erro }, { status: r.status });
  return NextResponse.json({ ok: true });
}
