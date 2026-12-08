import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { prisma } from "@/lib/prisma";
import { contratoCobraNaCompetencia, descricaoItemContrato, passoCobranca, valorMensalDe } from "@/lib/financeiro/contrato-previsao";
import { cobrancaDoContrato } from "@/lib/faturamento/medicao-contrato-server";

/**
 * QA-40: a linha da mensalidade do contrato na competência, para a "Nova medição" (Mensal fixo + contrato vinculado)
 * já trazer o que o contrato cobra. Diz também se a competência já tem medição viva (a tela avisa antes de salvar).
 * GET ?contratoId=&ano=&mes= — só contrato da empresa da sessão.
 */
export async function GET(req: NextRequest) {
  const guard = await exigirPermissao("financeiro", "medicoes");
  if (guard.erro) return guard.resposta;
  const empresaId = guard.session.user!.empresaId;
  const sp = req.nextUrl.searchParams;
  const ano = Number(sp.get("ano"));
  const mes = Number(sp.get("mes"));
  if (!sp.get("contratoId") || !ano || !(mes >= 1 && mes <= 12)) return NextResponse.json({ erro: "Contrato e competência obrigatórios." }, { status: 400 });

  const ct = await prisma.contrato.findFirst({
    where: { id: sp.get("contratoId")!, empresaId },
    select: { id: true, numero: true, valorMensal: true, periodicidade: true, nfseReferencia: true, servicoId: true, dataInicio: true, dataFim: true },
  });
  if (!ct) return NextResponse.json({ erro: "Contrato não encontrado." }, { status: 404 });

  const valor = valorMensalDe(ct);
  const cobra = valor > 0 && contratoCobraNaCompetencia(ct.dataInicio, ct.dataFim, ano, mes, passoCobranca(ct.periodicidade));
  const ja = await cobrancaDoContrato(prisma, ct.id, ano, mes);
  return NextResponse.json({
    linha: cobra ? { descricao: descricaoItemContrato(ct, ano, mes), valor, servicoId: ct.servicoId } : null,
    jaCobrado: ja ? { id: ja.id, numero: ja.numero } : null,
  });
}
