import { NextRequest } from "next/server";
import { pedirAceite } from "@/lib/os/aceite-server";
import { guardaDoAceite, responderAceite } from "@/lib/os/aceite-rotas";
import { escopoBarra } from "@/lib/escopo/proprios-server";

/**
 * "Enviar ao cliente": UM clique manda o link de confirmação — o e-mail sai pelo envio da empresa e
 * a resposta traz o WhatsApp com a mensagem pronta. A confirmação fica pendente no portal do cliente.
 * Exige "OS › Editar" ou "OS › Concluir" (N12: quem colhe o aceite; o técnico do app dispara nas OS dele) e a OS concluída.
 */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const foraDoEscopo = await escopoBarra("ordem", id); // COM-1: "Ver só os próprios" → 404
  if (foraDoEscopo) return foraDoEscopo;
  const { ator, resposta } = await guardaDoAceite(id, "colher");
  if (!ator) return resposta;
  return responderAceite(() => pedirAceite(ator, id, new URL(req.url).origin));
}
