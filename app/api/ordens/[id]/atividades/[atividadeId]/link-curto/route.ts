import { NextRequest } from "next/server";
import { linkDeCopiar } from "@/lib/relatorio-envio/server";
import { guardaDoEnvio, responderEnvio } from "@/lib/relatorio-envio/rotas";

/**
 * "Copiar link": o link curto (/r/<código>) do relatório da atividade, o que está ativo ou um novo. É o mesmo
 * relatório que o link comprido já abre para quem vê a OS: basta OS › Visualizar.
 */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string; atividadeId: string }> }) {
  const { id, atividadeId } = await params;
  const { ator, resposta } = await guardaDoEnvio(id, "visualizar");
  if (!ator) return resposta;
  return responderEnvio(() => linkDeCopiar(ator, id, atividadeId, new URL(req.url).origin));
}
