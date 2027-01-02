import { NextRequest, NextResponse } from "next/server";
import { assinaturaTermoSchema } from "@/lib/projetos/entrega";
import { assinarTermoPeloLink } from "@/lib/projetos/entrega-server";
import { ipDaRequisicao } from "@/lib/orcamentos/ciclo";
import { tratar } from "@/lib/projetos/rotas";
import { erroDeValidacao } from "@/lib/forms/erros-server";
import { rotaDoLink } from "@/lib/publico/limite-do-link-server";

/** POST { nome, documento?, assinaturaUrl } — o cliente assina o termo de entrega pelo link (só o pendente; troca atômica). Público. */
async function responder(req: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const parsed = assinaturaTermoSchema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return erroDeValidacao(parsed.error, parsed.error.issues[0]?.message ?? "Dados inválidos. Confira os campos e tente de novo.");
  return tratar(async () => NextResponse.json(await assinarTermoPeloLink(token, { ...parsed.data, ip: ipDaRequisicao(req.headers) })));
}

export const POST = rotaDoLink(responder);
