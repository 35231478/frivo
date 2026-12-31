import { type NextRequest } from "next/server";
import { corpo, guardaDeDocumentos, responderDocumento } from "@/lib/documentos/documentos-rotas";
import { enviarEmailsDoLote, faltamComEmail } from "@/lib/documentos/lote-server";

type Params = { params: Promise<{ id: string }> };

/** Manda o link por e-mail a alguns dos que faltam assinar; a tela repete até o fim. */
export async function POST(req: NextRequest, { params }: Params) {
  const { ator, resposta } = await guardaDeDocumentos();
  if (!ator) return resposta;
  const { id } = await params, b = await corpo(req);
  const ids = (Array.isArray(b.ids) ? b.ids : []).filter((x: unknown): x is string => typeof x === "string");
  return responderDocumento(async () => ({ envios: await enviarEmailsDoLote(id, ator, ids, new URL(req.url).origin) }));
}

/** Quem falta assinar e tem e-mail no cadastro */
export async function GET(_req: NextRequest, { params }: Params) {
  const { ator, resposta } = await guardaDeDocumentos();
  if (!ator) return resposta;
  const { id } = await params;
  return responderDocumento(async () => ({ ids: await faltamComEmail(id, ator.empresaId) }));
}
