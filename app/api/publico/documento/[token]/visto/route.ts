import { type NextRequest } from "next/server";
import { corpo, lerVisto, responderLink, semCache } from "@/lib/documentos/documentos-rotas";
import { vistoNoLink } from "@/lib/documentos/documentos-server";

/** O visto numa parte do documento, pelo link. A hora gravada é a do servidor. */
export async function POST(req: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const b = await corpo(req), cpf = String(b.cpf ?? "");
  return responderLink(req, async () => semCache(await vistoNoLink(token, cpf, lerVisto(b))));
}
