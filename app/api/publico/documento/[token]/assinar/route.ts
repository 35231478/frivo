import { type NextRequest } from "next/server";
import { corpo, lerAssinatura, responderLink, semCache } from "@/lib/documentos/documentos-rotas";
import { assinarNoLink } from "@/lib/documentos/documentos-server";
import { ipDaRequisicao } from "@/lib/acesso/limite";

/** A assinatura à distância, pelo link: a mesma prova da admissão. IP, navegador e hora são do servidor. */
export async function POST(req: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const b = await corpo(req), cpf = String(b.cpf ?? "");
  return responderLink(req, async () => semCache(await assinarNoLink(token, cpf, lerAssinatura(b), { ip: ipDaRequisicao(req.headers), userAgent: req.headers.get("user-agent") })));
}
