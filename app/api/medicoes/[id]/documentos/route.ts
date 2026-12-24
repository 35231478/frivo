import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { respostaZip } from "@/lib/pdf/resposta";
import { zipDosDocumentosDaFatura } from "@/lib/faturamento/documentos-fatura-server";

export const maxDuration = 60;

/** GET — o zip dos documentos que vão junto da fatura do contrato público. Financeiro › Medições; só desta empresa. */
export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const guard = await exigirPermissao("financeiro", "medicoes");
  if (guard.erro) return guard.resposta;
  const arquivo = await zipDosDocumentosDaFatura(guard.session.user!, (await params).id);
  if (!arquivo) return NextResponse.json({ erro: "Nenhum documento pronto para esta fatura." }, { status: 404 });
  return respostaZip(arquivo);
}
