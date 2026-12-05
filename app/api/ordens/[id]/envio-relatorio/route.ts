import { NextRequest } from "next/server";
import { enviosDaOs } from "@/lib/relatorio-envio/server";
import { guardaDoEnvio, responderEnvio } from "@/lib/relatorio-envio/rotas";

/** O registro dos envios do relatório de cada atividade da OS e o link curto de copiar (OS › Visualizar). */
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { ator, resposta } = await guardaDoEnvio(id, "visualizar");
  if (!ator) return resposta;
  return responderEnvio(() => enviosDaOs(ator.empresaId, id, new URL(req.url).origin));
}
