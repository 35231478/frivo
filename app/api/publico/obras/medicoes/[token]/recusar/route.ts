import { NextRequest, NextResponse } from "next/server";
import { recusaSchema } from "@/lib/projetos/medicao";
import { recusarPeloLink } from "@/lib/projetos/medicao-aprovacao-server";
import { ipDaRequisicao } from "@/lib/orcamentos/ciclo";
import { tratarMedicao } from "@/lib/projetos/rotas-medicao";
import { erroDeValidacao } from "@/lib/forms/erros-server";

/** POST { nome?, motivo } — o cliente recusa a medição pelo link: volta a rascunho com o motivo. Público. */
export async function POST(req: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const parsed = recusaSchema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return erroDeValidacao(parsed.error, parsed.error.issues[0]?.message ?? "Dados inválidos");
  return tratarMedicao(async () => NextResponse.json(await recusarPeloLink(token, { ...parsed.data, ip: ipDaRequisicao(req.headers) })));
}
