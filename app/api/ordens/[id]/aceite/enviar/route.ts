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
  // COM-1: "Ver só os próprios" → 404. SEG-17: o app do colaborador manda o link do aceite por aqui
  const foraDoEscopo = await escopoBarra("ordem", id, { appDoColaborador: true });
  if (foraDoEscopo) return foraDoEscopo;
  const { ator, resposta } = await guardaDoAceite(id, "colher");
  if (!ator) return resposta;
  // ?canal=email|whatsapp: a janela Compartilhar manda por um só (parte 6); sem ele, os dois
  const url = new URL(req.url);
  const canal = url.searchParams.get("canal");
  const so = canal === "email" || canal === "whatsapp" ? canal : undefined;
  return responderAceite(() => pedirAceite(ator, id, url.origin, new Date(), so));
}
