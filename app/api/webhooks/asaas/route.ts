import { NextRequest, NextResponse } from "next/server";
import { CABECALHO_TOKEN_ASAAS, gatewayAsaas, tokenDoAvisoConfere } from "@/lib/assinatura/asaas";
import { lerAviso } from "@/lib/assinatura/regras";
import { processarAviso } from "@/lib/assinatura/servidor";

/**
 * Avisos (webhook) do Asaas para a assinatura do Frivo. Liberado no middleware (/api/webhooks).
 *
 *  - Autenticidade: o Asaas manda, no cabeçalho asaas-access-token, o token escolhido ao cadastrar o webhook; ele tem de
 *    bater com ASAAS_WEBHOOK_TOKEN (comparação em tempo constante). Sem o token configurado, todo aviso é recusado (401).
 *  - Aviso repetido: o id do evento é único (avisos_asaas); o repetido responde 200 sem aplicar de novo.
 *  - O corpo é um aviso, não a prova: com a chave configurada, a cobrança (ou a assinatura, no aviso de removida) é
 *    relida no Asaas antes de mudar a fatura ou cancelar. A nota fiscal (INVOICE_*) também.
 *  - Falha no meio (banco ou Asaas fora): 500, para o Asaas reenviar; o reenvio refaz o que faltou.
 */
export async function POST(req: NextRequest) {
  if (!tokenDoAvisoConfere(req.headers.get(CABECALHO_TOKEN_ASAAS))) {
    return NextResponse.json({ erro: "Não autorizado" }, { status: 401 });
  }
  const aviso = lerAviso(await req.json().catch(() => null));
  // Corpo que não é aviso do Asaas: 200 para não travar a fila de avisos com algo que nunca vai dar certo
  if (!aviso) return NextResponse.json({ ok: true, resultado: "ignorado" });
  try {
    const gw = gatewayAsaas();
    const real = gw?.modo === "real" ? gw : null;
    const r = await processarAviso(aviso, real ? (id) => real.cobranca(id) : undefined, real ? (id) => real.assinatura(id) : undefined, real ? (id) => real.nota(id) : undefined);
    return NextResponse.json({ ok: true, resultado: r.resultado });
  } catch (e) {
    console.error("[assinatura] aviso do Asaas não processado", aviso.id, aviso.evento, e instanceof Error ? e.message : e);
    return NextResponse.json({ erro: "Não foi possível processar o aviso agora." }, { status: 500 });
  }
}
