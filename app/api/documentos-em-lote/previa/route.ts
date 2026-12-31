import { type NextRequest } from "next/server";
import { corpo, guardaDeDocumentos, responderDocumento } from "@/lib/documentos/documentos-rotas";
import { montarLote } from "@/lib/documentos/documentos-server";
import { lerPedidoDeLote } from "@/lib/documentos/lote";

/** A conferência antes de enviar: quem recebe, quem fica de fora e o texto do primeiro. Não grava nada. */
export async function POST(req: NextRequest) {
  const { ator, resposta } = await guardaDeDocumentos();
  if (!ator) return resposta;
  const pedido = lerPedidoDeLote(await corpo(req));
  return responderDocumento(async () => {
    const { prontos, fora } = await montarLote(ator.empresaId, pedido);
    return { prontos: prontos.map((p) => ({ id: p.colaborador.id, nome: p.colaborador.nome, temEmail: !!p.colaborador.email?.trim() })), fora, exemplo: prontos[0] ? { nome: prontos[0].colaborador.nome, texto: prontos[0].texto } : null };
  });
}
