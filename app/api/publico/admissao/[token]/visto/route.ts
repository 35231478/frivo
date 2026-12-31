import { NextRequest } from "next/server";
import { darVistoNoContrato } from "@/lib/admissao/admissao-server";
import { corpo, responderPublico } from "@/lib/admissao/admissao-rotas";
import { lerVisto } from "@/lib/documentos/documentos-rotas";

/** O visto numa cláusula ou anexo do contrato (assinatura reforçada). A hora gravada é a do servidor. */
export async function POST(req: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const b = await corpo(req);
  return responderPublico(req, () => darVistoNoContrato(token, lerVisto(b)));
}
