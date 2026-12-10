import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { paramsDe } from "@/lib/listagem";
import { formatarData } from "@/lib/utils";
import { protegerFormula } from "@/lib/exportacao/formula";
import { fluxoDiarioDaEmpresa } from "@/lib/financeiro/fluxo-caixa-server";
import { nomesDasContas } from "@/lib/financeiro/fluxo-diario";

/**
 * Exportar ▾ › Planilha do fluxo diário: o mês e as contas da tela, um dia por linha, as mesmas colunas da tabela.
 * A mesma permissão da tela (Fluxo de caixa). GET /api/financeiro/fluxo-caixa/exportar?mes=AAAA-MM&contas=…
 */
export async function GET(req: NextRequest) {
  const g = await exigirPermissao("financeiro", "fluxoCaixa");
  if (g.erro) return g.resposta;
  const f = await fluxoDiarioDaEmpresa(g.session.user!.empresaId, paramsDe(new URL(req.url).searchParams));
  const reais = (v: number) => String(v).replace(".", ",");

  const linhas = [
    ["Fluxo de caixa diário", f.periodo.rotulo, `Conta: ${nomesDasContas(f.contas, f.escolhidas)}`],
    ["Data", "Recebimentos", "Pagamentos", "Transferências (entrada)", "Transferências (saída)", "Saldo final"],
    ["Saldo do mês anterior", "", "", "", "", reais(f.saldoAnterior)],
  ];
  for (const d of f.dias) {
    linhas.push([formatarData(d.dia), reais(d.recebimentos), reais(-d.pagamentos), reais(d.transferenciasEntrada), reais(-d.transferenciasSaida), reais(d.saldoFinal)]);
  }
  linhas.push(["Total", reais(f.totais.recebimentos), reais(-f.totais.pagamentos), reais(f.totais.transferenciasEntrada), reais(-f.totais.transferenciasSaida), reais(f.saldoFinal)]);
  // O nome da conta é digitado: texto que começa com = + - @ sai com apóstrofo (lib/exportacao/formula)
  const csv = linhas.map((l) => l.map((x) => `"${String(protegerFormula(x)).replace(/"/g, '""')}"`).join(";")).join("\n");
  return new NextResponse("﻿" + csv, {
    status: 200,
    headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="fluxo-de-caixa-${f.mes}.csv"` },
  });
}
