import { NextRequest, NextResponse } from "next/server";
import { aprovacaoLinkSchema } from "@/lib/projetos/medicao";
import { aprovarPeloLink } from "@/lib/projetos/medicao-aprovacao-server";
import { ipDaRequisicao } from "@/lib/orcamentos/ciclo";
import { tratarMedicao } from "@/lib/projetos/rotas-medicao";
import { erroDeValidacao } from "@/lib/forms/erros-server";

/** POST { nome, documento?, assinaturaUrl? } — o cliente aprova a medição pelo link (só a enviada; troca atômica). Público. */
export async function POST(req: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const parsed = aprovacaoLinkSchema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return erroDeValidacao(parsed.error, parsed.error.issues[0]?.message ?? "Dados inválidos");
  return tratarMedicao(async () => NextResponse.json(await aprovarPeloLink(token, { ...parsed.data, ip: ipDaRequisicao(req.headers) })));
}
