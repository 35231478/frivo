import { NextRequest } from "next/server";
import { ErroAssinatura, simularAviso } from "@/lib/assinatura/servidor";
import { guardaDaAssinatura, responderAssinatura } from "@/lib/assinatura/rotas";

/**
 * SÓ NA SIMULAÇÃO (sem a chave do Asaas, fora de produção): paga ou vence uma fatura da empresa da sessão, pelo mesmo
 * tratamento do aviso do Asaas. Com o Asaas de verdade ou em produção, 404.
 */
export async function POST(req: NextRequest) {
  const g = await guardaDaAssinatura();
  if (g.erro) return g.erro;
  const corpo = (await req.json().catch(() => ({}))) as { cobranca?: unknown; resultado?: unknown; recusarNota?: unknown };
  return responderAssinatura(async () => {
    if (typeof corpo.cobranca !== "string" || (corpo.resultado !== "PAGA" && corpo.resultado !== "VENCIDA")) throw new ErroAssinatura("Pedido inválido. Atualize a página e tente de novo.", 400);
    return simularAviso(g.session.user.empresaId, corpo.cobranca, corpo.resultado, new Date(), corpo.recusarNota === true);
  });
}
