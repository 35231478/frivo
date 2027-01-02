import { NextRequest, NextResponse } from "next/server";
import { assinaturaTermoSchema } from "@/lib/projetos/entrega";
import { aprovarAditivoPeloLink } from "@/lib/projetos/aditivo-server";
import { ipDaRequisicao } from "@/lib/orcamentos/ciclo";
import { tratarMedicao } from "@/lib/projetos/rotas-medicao";
import { erroDeValidacao } from "@/lib/forms/erros-server";
import { rotaDoLink } from "@/lib/publico/limite-do-link-server";

/** POST { nome, documento?, assinaturaUrl } — o cliente aprova o aditivo pelo link, com a assinatura (só o enviado; troca atômica). Público. */
async function responder(req: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const parsed = assinaturaTermoSchema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return erroDeValidacao(parsed.error, parsed.error.issues[0]?.message ?? "Dados inválidos. Confira os campos e tente de novo.");
  return tratarMedicao(async () => NextResponse.json(await aprovarAditivoPeloLink(token, { ...parsed.data, ip: ipDaRequisicao(req.headers) })));
}

export const POST = rotaDoLink(responder);
