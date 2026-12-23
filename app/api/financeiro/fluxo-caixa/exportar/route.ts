import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { paramsDe } from "@/lib/listagem";
import { formatarData } from "@/lib/utils";
import { protegerFormula } from "@/lib/exportacao/formula";
import { dinheiro } from "@/lib/exportacao/arquivos";
import { analiseCategoriasDaEmpresa, fluxoDiarioDaEmpresa, fluxoMensalDaEmpresa, visaoDoFluxo } from "@/lib/financeiro/fluxo-caixa-server";
import { ROTULO_LADO } from "@/lib/financeiro/analise-categorias";
import { um } from "@/lib/listagem";
import { LINHAS_MENSAL, ROTULO_VER, parDaLinha, parDoGrupo, rotuloMesCurto, type MesFluxo, type Par } from "@/lib/financeiro/fluxo-mensal";
import { nomesDasContas } from "@/lib/financeiro/fluxo-diario";
import { registrarExportacao } from "@/lib/auditoria/trilha-server";

/**
 * Exportar do Fluxo de caixa, com a mesma permissão da tela (Fluxo de caixa):
 *  - diário (Exportar ▾ › Planilha): o mês e as contas da tela, um dia por linha, as mesmas colunas da tabela.
 *    GET /api/financeiro/fluxo-caixa/exportar?mes=AAAA-MM&contas=…
 *  - mensal (Exportar): o ano, as contas e o Previsto/Realizado da tela, com as categorias abertas.
 *    GET /api/financeiro/fluxo-caixa/exportar?visao=mensal&ano=AAAA&contas=…&ver=…
 *  - análise por categorias (Exportar): o período, as contas e o lado da tela, receitas e despesas por categoria.
 *    GET /api/financeiro/fluxo-caixa/exportar?visao=categorias&mes=AAAA-MM&contas=…&lado=…
 */
const reais = dinheiro;
// O nome da conta e da categoria são digitados: texto que começa com = + - @ sai com apóstrofo (lib/exportacao/formula)
const paraCsv = (linhas: string[][]) => "\uFEFF" + linhas.map((l) => l.map((x) => `"${String(protegerFormula(x)).replace(/"/g, '""')}"`).join(";")).join("\n");
const resposta = (csv: string, nome: string) => new NextResponse(csv, {
  status: 200,
  headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${nome}"` },
});

export async function GET(req: NextRequest) {
  const g = await exigirPermissao("financeiro", "fluxoCaixa");
  if (g.erro) return g.resposta;
  const sp = paramsDe(new URL(req.url).searchParams);
  await registrarExportacao(g.session.user!, "Fluxo de caixa", { formato: "csv" });
  if (visaoDoFluxo(sp) === "mensal") return mensal(g.session.user!.empresaId, sp);
  if (um(sp.visao) === "categorias") return categorias(g.session.user!.empresaId, sp);
  const f = await fluxoDiarioDaEmpresa(g.session.user!.empresaId, sp);

  const linhas = [
    ["Fluxo de caixa diário", f.periodo.rotulo, `Conta: ${nomesDasContas(f.contas, f.escolhidas)}`],
    ["Data", "Recebimentos", "Pagamentos", "Transferências (entrada)", "Transferências (saída)", "Saldo final"],
    ["Saldo do mês anterior", "", "", "", "", reais(f.saldoAnterior)],
  ];
  for (const d of f.dias) {
    linhas.push([formatarData(d.dia), reais(d.recebimentos), reais(-d.pagamentos), reais(d.transferenciasEntrada), reais(-d.transferenciasSaida), reais(d.saldoFinal)]);
  }
  linhas.push(["Total", reais(f.totais.recebimentos), reais(-f.totais.pagamentos), reais(f.totais.transferenciasEntrada), reais(-f.totais.transferenciasSaida), reais(f.saldoFinal)]);
  return resposta(paraCsv(linhas), `fluxo-de-caixa-${f.mes}.csv`);
}

async function mensal(empresaId: string, sp: ReturnType<typeof paramsDe>) {
  const m = await fluxoMensalDaEmpresa(empresaId, sp);
  const lados: (keyof Par)[] = m.ver === "ambos" ? ["previsto", "realizado"] : [m.ver];
  const colunas: { rotulo: string; dados: Omit<MesFluxo, "mes"> }[] = [
    ...m.meses.map((x) => ({ rotulo: rotuloMesCurto(x.mes), dados: x })), { rotulo: `Total ${m.ano}`, dados: m.total },
  ];
  const valores = (par: Par, saida?: boolean) => lados.map((l) => reais(saida ? -par[l] : par[l]));
  const linhas: string[][] = [
    ["Fluxo de caixa mensal", String(m.ano), `Conta: ${nomesDasContas(m.contas, m.escolhidas)}`, ROTULO_VER[m.ver]],
    ["Categoria", ...colunas.flatMap((c) => lados.map((l) => `${c.rotulo} ${ROTULO_VER[l]}`))],
  ];
  for (const l of LINHAS_MENSAL) {
    linhas.push([l.rotulo, ...colunas.flatMap((c) => valores(parDaLinha(c.dados, l.chave), l.saida && !l.destaque))]);
    if (!l.grupo) continue;
    // A mesma árvore da tela: o grupo do plano (3.01…) com a soma dele, e as categorias embaixo
    const porCat = (d: Omit<MesFluxo, "mes">) => (l.grupo === "recebimentos" ? d.recebimentosPorCategoria : d.pagamentosPorCategoria);
    for (const g of l.grupo === "recebimentos" ? m.gruposRecebimento : m.gruposPagamento) {
      if (g.rotulo) linhas.push([`  ${g.rotulo}`, ...colunas.flatMap((c) => valores(parDoGrupo(porCat(c.dados), g), l.saida))]);
      const recuo = g.rotulo ? "    " : "  ";
      for (const nome of g.categorias) {
        linhas.push([`${recuo}${nome}`, ...colunas.flatMap((c) => valores(porCat(c.dados)[nome] ?? { previsto: 0, realizado: 0 }, l.saida))]);
      }
    }
  }
  return resposta(paraCsv(linhas), `fluxo-de-caixa-mensal-${m.ano}.csv`);
}

async function categorias(empresaId: string, sp: ReturnType<typeof paramsDe>) {
  const a = await analiseCategoriasDaEmpresa(empresaId, sp);
  const linhas: string[][] = [
    ["Análise por categorias", a.periodo.rotulo, `Conta: ${nomesDasContas(a.contas, a.escolhidas)}`, ROTULO_LADO[a.lado]],
    ["Tipo", "Categoria", "Valor", "% do total", "Lançamentos"],
  ];
  for (const i of a.receitas) linhas.push(["Receita", i.nome, reais(i.valor), reais(i.percentual), String(i.quantidade)]);
  linhas.push(["Total de receitas", "", reais(a.totalReceitas), reais(a.receitas.length ? 100 : 0), String(a.receitas.reduce((s, i) => s + i.quantidade, 0))]);
  for (const i of a.despesas) linhas.push(["Despesa", i.nome, reais(-i.valor), reais(i.percentual), String(i.quantidade)]);
  linhas.push(["Total de despesas", "", reais(-a.totalDespesas), reais(a.despesas.length ? 100 : 0), String(a.despesas.reduce((s, i) => s + i.quantidade, 0))]);
  linhas.push(["Resultado", "", reais(a.resultado), "", ""]);
  return resposta(paraCsv(linhas), `analise-por-categorias-${a.dias.de}-a-${a.dias.ate}.csv`);
}
