import { type NextRequest } from "next/server";
import { corpo, guardaDeDocumentos, responderDocumento } from "@/lib/documentos/documentos-rotas";
import { criarLote } from "@/lib/documentos/documentos-server";
import { lerPedidoDeLote } from "@/lib/documentos/lote";

/** Gera o documento para os colaboradores escolhidos, cada um com o seu link. Nenhum e-mail sai daqui. */
export async function POST(req: NextRequest) {
  const { ator, resposta } = await guardaDeDocumentos();
  if (!ator) return resposta;
  const b = await corpo(req);
  return responderDocumento(() => criarLote(ator, { ...lerPedidoDeLote(b), chave: String(b.chave ?? "") }), 201);
}
