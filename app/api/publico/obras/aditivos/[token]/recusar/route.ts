import { NextRequest, NextResponse } from "next/server";
import { recusaSchema } from "@/lib/projetos/medicao";
import { recusarAditivoPeloLink } from "@/lib/projetos/aditivo-server";
import { ipDaRequisicao } from "@/lib/orcamentos/ciclo";
import { tratarMedicao } from "@/lib/projetos/rotas-medicao";
import { erroDeValidacao } from "@/lib/forms/erros-server";
import { rotaDoLink } from "@/lib/publico/limite-do-link-server";

/** POST { nome?, motivo } — o cliente recusa o aditivo pelo link, com o motivo. Público. */
async function responder(req: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const parsed = recusaSchema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return erroDeValidacao(parsed.error, parsed.error.issues[0]?.message ?? "Dados inválidos. Confira os campos e tente de novo.");
  return tratarMedicao(async () => NextResponse.json(await recusarAditivoPeloLink(token, { ...parsed.data, ip: ipDaRequisicao(req.headers) })));
}

export const POST = rotaDoLink(responder);
