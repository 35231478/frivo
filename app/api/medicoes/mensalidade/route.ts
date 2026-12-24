import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { prisma } from "@/lib/prisma";
import { contratoCobraNaCompetencia, descricaoItemContrato, passoCobranca, valorMensalDe } from "@/lib/financeiro/contrato-previsao";
import { contratosNaCompetencia } from "@/lib/contratos/troca-repeticao-server";
import { valoresPrevistos, valoresVigentes } from "@/lib/contratos/valor-parcela-server";
import { cobrancaDoContrato, contaLancadaDoContrato } from "@/lib/faturamento/medicao-contrato-server";

/**
 * QA-40: a linha da mensalidade do contrato na competência, para a "Nova medição" (Mensal fixo + contrato vinculado)
 * já trazer o que o contrato cobra. Diz também se a competência já está cobrada, numa medição viva ou numa conta
 * lançada fora de medição (a tela avisa antes de salvar).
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
    select: { id: true, numero: true, valorMensal: true, periodicidade: true, intervaloMeses: true, nfseReferencia: true, servicoId: true, dataInicio: true, dataFim: true },
  });
  if (!ct) return NextResponse.json({ erro: "Contrato não encontrado. Atualize a página." }, { status: 404 });

  // O mesmo valor do Faturar o mês: a parcela prevista da competência; sem ela, o valor do contrato naquele mês
  const valor = valorMensalDe(ct) > 0
    ? (await valoresPrevistos(prisma, [ct.id], ano, mes)).get(ct.id) ?? (await valoresVigentes(prisma, [ct]))(ct.id, ano, mes) : 0;
  // Trocou a repetição no meio da vigência: vale como ele cobra neste mês (lib/contratos/troca-repeticao)
  const [noMes] = await contratosNaCompetencia(prisma, [ct], ano, mes);
  const cobra = valor > 0 && !!noMes && contratoCobraNaCompetencia(noMes.dataInicio, noMes.dataFim, ano, mes, passoCobranca(noMes));
  // A medição viva da competência ou, sem ela, a conta já lançada fora de medição (QA-32)
  const medicao = await cobrancaDoContrato(prisma, ct.id, ano, mes);
  const conta = medicao ? null : await contaLancadaDoContrato(prisma, ct.id, ano, mes);
  return NextResponse.json({
    linha: cobra ? { descricao: descricaoItemContrato(noMes, ano, mes), valor, servicoId: ct.servicoId } : null,
    jaCobrado: medicao ? { tipo: "medicao", id: medicao.id, numero: medicao.numero }
      : conta ? { tipo: "conta", id: conta.id, numero: conta.numero } : null,
  });
}
