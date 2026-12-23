import { NextRequest, NextResponse } from "next/server";
import { assinaturaDoWebhookValida, configRecebimento } from "@/lib/importacoes/email";
import { ErroResend, receberEmail, type AvisoEmailRecebido } from "@/lib/importacoes/email-server";

/**
 * IMPORTAÇÕES › e-mail de entrada — o webhook `email.received` do Resend (rota pública: /api/webhooks está liberado no
 * middleware). Desligado (404) enquanto o servidor não tiver RESEND_RECEBIMENTO_DOMINIO, _CHAVE e _SEGREDO.
 * NADA é lido antes de a assinatura (svix-id, svix-timestamp, svix-signature) conferir com o CORPO CRU; sem ela, 401.
 * Conferida: 200 também para endereço desconhecido e remetente recusado (o Resend não fica reenviando); falha na API do
 * Resend: 502 (o Resend reenvia, e o mesmo arquivo não entra duas vezes). Nada daqui vai para log além de ids.
 */
export const maxDuration = 60;

/** O aviso é só metadado (sem corpo nem anexo): acima disso nem lê */
const LIMITE_CORPO = 256 * 1024;

export async function POST(req: NextRequest) {
  const cfg = configRecebimento();
  if (!cfg) return NextResponse.json({ erro: "Recebimento por e-mail desligado" }, { status: 404 });
  if (Number(req.headers.get("content-length") ?? 0) > LIMITE_CORPO) return NextResponse.json({ erro: "Grande demais" }, { status: 413 });
  const corpo = await req.text();
  if (corpo.length > LIMITE_CORPO) return NextResponse.json({ erro: "Grande demais" }, { status: 413 });

  const h = (nome: string) => req.headers.get(`svix-${nome}`) ?? req.headers.get(`webhook-${nome}`);
  if (!assinaturaDoWebhookValida(corpo, { id: h("id"), timestamp: h("timestamp"), assinatura: h("signature") }, cfg.segredo)) {
    return NextResponse.json({ erro: "Assinatura inválida" }, { status: 401 });
  }

  let aviso: AvisoEmailRecebido;
  try {
    aviso = JSON.parse(corpo);
  } catch {
    return NextResponse.json({ erro: "Corpo inválido" }, { status: 400 });
  }
  try {
    const r = await receberEmail(aviso, cfg);
    return NextResponse.json(r.situacao === "recebido" ? r : { situacao: r.situacao });
  } catch (e) {
    console.error("[importacoes/email] recebimento falhou:", aviso?.data?.email_id ?? "-", e instanceof ErroResend ? e.message : (e as Error)?.message);
    return NextResponse.json({ erro: "Falha ao buscar os anexos" }, { status: 502 });
  }
}
