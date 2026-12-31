import { NextRequest, NextResponse } from "next/server";
import { respostaAnexo } from "@/lib/anexos-server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { pdfDoContracheque } from "@/lib/folha/contracheques-server";

/** O PDF do contracheque de um colaborador. Permissão: Financeiro › Custo de pessoal; só o da empresa da sessão */
export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const guard = await exigirPermissao("financeiro", "folha");
  if (guard.erro) return guard.resposta;
  const pdf = await pdfDoContracheque(guard.session.user.empresaId, (await params).id);
  return pdf ? respostaAnexo(pdf, true) : NextResponse.json({ erro: "Contracheque não encontrado. Atualize a página." }, { status: 404 });
}
