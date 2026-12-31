import { type NextRequest } from "next/server";
import { corpo, guardaDeDocumentos, lerVisto, responderDocumento } from "@/lib/documentos/documentos-rotas";
import { leituraNoRh, vistoNoRh } from "@/lib/documentos/documentos-server";

type Params = { params: Promise<{ id: string }> };

/** O documento por partes, para a assinatura reforçada no aparelho do RH. */
export async function GET(_req: NextRequest, { params }: Params) {
  const { ator, resposta } = await guardaDeDocumentos();
  if (!ator) return resposta;
  const { id } = await params;
  return responderDocumento(() => leituraNoRh(id, ator.empresaId, ator.podeDisciplinar));
}

/** O visto numa parte. A hora gravada é a do servidor. */
export async function POST(req: NextRequest, { params }: Params) {
  const { ator, resposta } = await guardaDeDocumentos();
  if (!ator) return resposta;
  const { id } = await params;
  const b = await corpo(req);
  return responderDocumento(() => vistoNoRh(id, ator.empresaId, ator.podeDisciplinar, lerVisto(b)));
}
