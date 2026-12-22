import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { conferirBoletoDaConta } from "@/lib/financeiro/boleto-conferir-server";
import { registrarAvisoDoBanco, registrarConversaComBanco, textoDoAviso } from "@/lib/financeiro/integracao-avisos-server";
import { avisosDoCorpoItau, integracaoDoTokenAviso, tokenAvisoValido } from "@/lib/bancos/itau-regras";
import { segredoDoAvisoItau } from "@/lib/bancos/itau";
import { registrarAviso } from "@/lib/rotinas/servidor";

/**
 * Aviso de pagamento do Itaú (webhook_url, API Boletos v3: baixa efetiva e operacional). Chega com o token que o
 * nosso OAuth2 deu (/api/webhooks/itau/token), assinado com o segredo da integração: o token diz a empresa.
 *
 * O corpo é só um AVISO, nunca prova de pagamento: cada boleto avisado passa pela conferência no Itaú (consulta da
 * situação real, lib/financeiro/boleto-conferir-server). Um corpo forjado não baixa nada. Pública no middleware.
 */
export async function POST(req: NextRequest) {
  const token = /^Bearer\s+(.+)$/i.exec(req.headers.get("authorization") ?? "")?.[1] ?? "";
  const integracaoId = token ? integracaoDoTokenAviso(token) : null;
  const integ = integracaoId ? await segredoDoAvisoItau(integracaoId) : null;
  if (!integ || !tokenAvisoValido(token, integ.segredo)) return NextResponse.json({ erro: "não autorizado" }, { status: 401 });
  const empresaId = integ.empresaId;

  const avisos = avisosDoCorpoItau(await req.json().catch(() => null));
  let processados = 0;
  // Rotinas: o estado do aviso por empresa (sem resposta do banco = falha, com o aviso ao administrador; a
  // conferência diária cobre). Erro inesperado: registrado e 500, para o Itaú mandar de novo
  let semResposta: string | null = null;
  try {
  for (const a of avisos) {
    const conta = await prisma.contaReceber.findFirst({
      where: { empresaId, boletoBanco: "ITAU", boletoNossoNumero: a.nossoNumero },
      select: { id: true, numero: true },
    });
    if (!conta) continue;
    const dia = a.data ? new Date(`${a.data.slice(0, 10)}T15:00:00.000Z`) : new Date();
    const r = await conferirBoletoDaConta(empresaId, conta.id, Number.isNaN(dia.getTime()) ? new Date() : dia);
    if (r.mudou && r.conferencia !== "EM_ABERTO") processados++;
    await registrarAvisoDoBanco(empresaId, textoDoAviso(r.conferencia, conta.numero), new Date(), "ITAU");
    await registrarConversaComBanco(empresaId, r.conferencia === null ? r.erro ?? "o banco não respondeu" : null, new Date(), "ITAU");
    if (r.conferencia === null) semResposta = r.erro ?? "O Itaú não respondeu à consulta do boleto.";
  }
  } catch (e) {
    await registrarAviso("aviso-itau", empresaId, { ok: false, erro: e });
    return NextResponse.json({ erro: "Falha ao conferir" }, { status: 500 });
  }
  await registrarAviso("aviso-itau", empresaId, semResposta ? { ok: false, erro: new Error(semResposta) } : { ok: true });
  return NextResponse.json({ ok: true, processados });
}
