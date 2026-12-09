import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { conferirBoletoDaConta } from "@/lib/financeiro/boleto-conferir-server";
import { registrarAvisoDoBanco, registrarConversaComBanco, textoDoAviso } from "@/lib/financeiro/integracao-avisos-server";

/**
 * Webhook de cobrança do Banco Inter. A URL registrada inclui ?token=<webhookSecret>
 * (gerado por empresa) — o token identifica a empresa e autentica a notificação.
 *
 * O corpo do webhook é só um AVISO de que algo mudou, nunca prova de pagamento: cada conta avisada
 * passa pela conferência no Inter (lib/financeiro/boleto-conferir-server), que consulta a situação
 * REAL da cobrança. Um corpo forjado por quem conheça o token não baixa nada.
 *
 * Liberado no middleware (rota pública).
 */
export async function POST(req: NextRequest) {
  const token = req.nextUrl.searchParams.get("token");
  if (!token) return NextResponse.json({ erro: "token ausente" }, { status: 401 });

  const integracao = await prisma.integracaoInter.findFirst({ where: { webhookSecret: token } });
  if (!integracao) return NextResponse.json({ erro: "token inválido" }, { status: 401 });
  const empresaId = integracao.empresaId;

  const corpo = await req.json().catch(() => null);
  const eventos: any[] = Array.isArray(corpo) ? corpo : corpo ? [corpo] : [];

  let processados = 0;
  for (const ev of eventos) {
    const codigoSolicitacao = ev?.codigoSolicitacao ?? ev?.cobranca?.codigoSolicitacao;
    const nossoNumero = ev?.nossoNumero ?? ev?.boleto?.nossoNumero;
    if (!codigoSolicitacao && !nossoNumero) continue;

    const conta = await prisma.contaReceber.findFirst({
      where: {
        empresaId,
        OR: [
          codigoSolicitacao ? { boletoId: String(codigoSolicitacao) } : undefined,
          nossoNumero ? { boletoNossoNumero: String(nossoNumero) } : undefined,
        ].filter(Boolean) as any,
      },
      select: { id: true, numero: true },
    });
    if (!conta) continue;

    // Dia do aviso: vale só quando o banco não informa o dia do pagamento na consulta
    const aviso = ev?.dataHoraSituacao ? new Date(ev.dataHoraSituacao) : new Date();
    const r = await conferirBoletoDaConta(empresaId, conta.id, Number.isNaN(aviso.getTime()) ? new Date() : aviso);
    if (r.mudou && r.conferencia !== "EM_ABERTO") processados++;
    // A tela de integração mostra o último aviso; a conferência que falhou vira "Com erro" com a causa
    await registrarAvisoDoBanco(empresaId, textoDoAviso(r.conferencia, conta.numero));
    await registrarConversaComBanco(empresaId, r.conferencia === null ? r.erro ?? "o banco não respondeu" : null);
  }

  return NextResponse.json({ ok: true, processados });
}

// O Inter pode validar a URL com um GET/HEAD — respondemos 200.
export async function GET() {
  return NextResponse.json({ ok: true });
}
