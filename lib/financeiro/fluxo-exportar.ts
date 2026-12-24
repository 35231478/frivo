/** O Exportar do Fluxo de caixa (lib/relatorios/tabela): o mensal, o diário e a Análise por categorias, com as linhas e os filtros da tela. Regras PURAS. */
import type { Periodo } from "@/lib/periodo";
import { ROTULO_LADO, type AnaliseCategorias, type LadoAnalise } from "@/lib/financeiro/analise-categorias";
import { nomesDasContas, type FluxoDiario } from "@/lib/financeiro/fluxo-diario";
import {
  ROTULO_LADO_MENSAL, ROTULO_VER, ladosDoVer, linhasDoMensal, parDaLinha, parDoGrupo, rotuloMesCurto, valorDoLado,
  type FluxoMensal, type MesFluxo, type Par, type VerMensal,
} from "@/lib/financeiro/fluxo-mensal";
import { dataBr, type OpcaoChip } from "@/lib/financeiro/relacao-contas";
import type { ColunaTabela, LinhaTabela, RelatorioTabela } from "@/lib/relatorios/tabela";

type Contas = { contas: { id: string; nome: string; ativo: boolean }[]; escolhidas: ReadonlySet<string> };
const conta = (c: Contas) => `Conta: ${nomesDasContas(c.contas, c.escolhidas)}`;
const valor = (titulo: string): ColunaTabela => ({ titulo, tipo: "valor" });

export function tabelaFluxoMensal(m: FluxoMensal & Contas & { ver: VerMensal; centros: string[] | null; opcoesCentro: OpcaoChip[] }): RelatorioTabela {
  const lados = ladosDoVer(m.ver);
  type Dados = Omit<MesFluxo, "mes">;
  const colunas: { rotulo: string; dados: Dados }[] = [...m.meses.map((x) => ({ rotulo: rotuloMesCurto(x.mes), dados: x })), { rotulo: `Total ${m.ano}`, dados: m.total }];
  const celulas = (de: (d: Dados) => Par, saida?: boolean) => colunas.flatMap((c) => lados.map((l) => valorDoLado(de(c.dados), l, saida)));
  const linhas: LinhaTabela[] = [];
  for (const l of linhasDoMensal(!!m.centros)) {
    linhas.push({ celulas: [l.rotulo, ...celulas((d) => parDaLinha(d, l.chave), l.saida)], estilo: l.destaque ? "total" : l.grupo ? "secao" : "normal" });
    if (!l.grupo) continue;
    // A mesma árvore da tela: o grupo do plano (3.01…) com a soma dele, e as categorias embaixo
    const porCat = (d: Dados) => (l.grupo === "recebimentos" ? d.recebimentosPorCategoria : d.pagamentosPorCategoria);
    for (const g of l.grupo === "recebimentos" ? m.gruposRecebimento : m.gruposPagamento) {
      if (g.rotulo) linhas.push({ celulas: [g.rotulo, ...celulas((d) => parDoGrupo(porCat(d), g), l.saida)], nivel: 1 });
      for (const nome of g.categorias) linhas.push({ celulas: [nome, ...celulas((d) => porCat(d)[nome] ?? { previsto: 0, realizado: 0 }, l.saida)], nivel: g.rotulo ? 2 : 1 });
    }
  }
  return {
    titulo: "Fluxo de caixa mensal", arquivo: `fluxo-de-caixa-mensal-${m.ano}`,
    filtros: [
      `Período: ${m.ano}`, conta(m), `Mostrar: ${ROTULO_VER[m.ver]}`,
      ...(m.centros ? [`Centro de custo: ${m.opcoesCentro.filter((o) => m.centros!.includes(o.valor)).map((o) => o.rotulo).join(", ")}`] : []),
    ],
    secoes: [{
      titulo: "Fluxo de caixa mensal", linhas,
      colunas: [{ titulo: "Categoria", largura: 44 }, ...colunas.flatMap((c) => lados.map((l) => valor(lados.length > 1 ? `${c.rotulo} ${ROTULO_LADO_MENSAL[l]}` : c.rotulo)))],
    }],
  };
}

export function tabelaFluxoDiario(f: FluxoDiario & Contas & { mes: string; periodo: Pick<Periodo, "rotulo"> }): RelatorioTabela {
  const vazias = [null, null, null, null];
  return {
    titulo: "Fluxo de caixa diário", arquivo: `fluxo-de-caixa-${f.mes}`, filtros: [`Período: ${f.periodo.rotulo}`, conta(f)],
    secoes: [{
      titulo: "Fluxo de caixa diário", larguraPrimeiraPdf: 110,
      colunas: [{ titulo: "Data", largura: 24 }, valor("Recebimentos"), valor("Pagamentos"), valor("Transferências (entrada)"), valor("Transferências (saída)"), valor("Saldo final")],
      linhas: [
        { celulas: ["Saldo do mês anterior", ...vazias, f.saldoAnterior], estilo: "secao" },
        ...(f.saldoInicial ? [{ celulas: ["Saldo inicial", ...vazias, f.saldoInicial], estilo: "secao" as const }] : []),
        ...f.dias.map((d) => ({ celulas: [dataBr(d.dia), d.recebimentos, -d.pagamentos || 0, d.transferenciasEntrada, -d.transferenciasSaida || 0, d.saldoFinal] })),
        { celulas: ["Total", f.totais.recebimentos, -f.totais.pagamentos || 0, f.totais.transferenciasEntrada, -f.totais.transferenciasSaida || 0, f.saldoFinal], estilo: "total" },
      ],
    }],
  };
}

export function tabelaAnaliseCategorias(a: AnaliseCategorias & Contas & { periodo: Pick<Periodo, "rotulo">; dias: { de: string; ate: string }; lado: LadoAnalise }): RelatorioTabela {
  const secao = (titulo: string, itens: AnaliseCategorias["receitas"], total: number, sinal: 1 | -1) => ({
    titulo, vazio: "Nenhum lançamento no período.",
    colunas: [{ titulo: "Categoria", largura: 44 }, valor("Valor"), { titulo: "% do total", tipo: "percentual" as const }, { titulo: "Lançamentos", tipo: "numero" as const }],
    linhas: itens.length ? [
      ...itens.map((i): LinhaTabela => ({ celulas: [i.nome, sinal * i.valor, i.percentual, i.quantidade] })),
      { celulas: ["Total", sinal * total, 100, itens.reduce((s, i) => s + i.quantidade, 0)], estilo: "total" as const },
    ] : [],
  });
  return {
    titulo: "Análise por categorias", arquivo: `analise-por-categorias-${a.dias.de}-a-${a.dias.ate}`,
    filtros: [`Período: ${a.periodo.rotulo}`, conta(a), `Mostrar: ${ROTULO_LADO[a.lado]}`],
    secoes: [
      secao("Receitas por categoria", a.receitas, a.totalReceitas, 1), secao("Despesas por categoria", a.despesas, a.totalDespesas, -1),
      { titulo: "Resultado", colunas: [{ titulo: "Resultado", largura: 44 }, valor("Valor")], linhas: [{ celulas: ["Receitas menos despesas", a.resultado], estilo: "total" }] },
    ],
  };
}
