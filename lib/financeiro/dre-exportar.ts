/** O Exportar da DRE Gerencial e da Visão de caixa (lib/relatorios/tabela): a tabela e os filtros da tela. Regras PURAS. */
import type { BaseDre, LinhaEstruturaDre } from "@/lib/financeiro/dre";
import { PILULAS_DRE, ROTULO_PERIODICIDADE, TITULO_PILULA_DRE, type ColunaPeriodo, type ParamsDre, type PilulaDre } from "@/lib/financeiro/dre-filtros";
import { ROTULO_FILTRO_PERIODO, type OpcaoChip } from "@/lib/financeiro/relacao-contas";
import type { LinhaTabela, RelatorioTabela } from "@/lib/relatorios/tabela";

export const TITULO_DRE: Record<BaseDre, string> = { competencia: "DRE Gerencial", caixa: "Visão de caixa" };

/** "Período: 2026, mensal", a data que vale e cada pílula com escolha, pelo nome */
export function filtrosDaDreEmTexto(base: BaseDre, p: ParamsDre, opcoes: Record<PilulaDre, OpcaoChip[]>): string[] {
  const nomes = (k: PilulaDre) => p[k]!.map((v) => opcoes[k].find((o) => o.valor === v)?.rotulo ?? v).join(", ");
  return [
    `Período: ${p.ano}, ${ROTULO_PERIODICIDADE[p.periodicidade].toLowerCase()}`,
    `Filtrar período por: ${ROTULO_FILTRO_PERIODO[p.por]}`,
    ...PILULAS_DRE.filter((k) => p[k]?.length).map((k) => `${TITULO_PILULA_DRE[k]}: ${nomes(k)}`),
  ];
}

export function tabelaDoRelatorioDre(r: { base: BaseDre; params: ParamsDre; colunas: ColunaPeriodo[]; linhas: LinhaEstruturaDre[]; quantidade: number; opcoes: Record<PilulaDre, OpcaoChip[]> }): RelatorioTabela {
  const linhas: LinhaTabela[] = [];
  for (const l of r.linhas) {
    if (l.tipo === "resultado") { linhas.push({ celulas: [l.rotulo, ...l.valores], estilo: "total" }); continue; }
    linhas.push({ celulas: [l.secao.rotulo, ...l.secao.valores], estilo: "secao" });
    for (const g of l.secao.grupos) {
      linhas.push({ celulas: [g.rotulo, ...g.valores], nivel: 1 });
      for (const c of g.categorias) linhas.push({ celulas: [c.rotulo, ...c.valores], nivel: 2 });
    }
  }
  const titulo = TITULO_DRE[r.base];
  return {
    titulo, filtros: filtrosDaDreEmTexto(r.base, r.params, r.opcoes), arquivo: `${r.base === "competencia" ? "dre" : "visao-de-caixa"}-${r.params.ano}`,
    secoes: [{
      titulo, vazio: "Nenhum lançamento no período.", linhas: r.quantidade ? linhas : [],
      colunas: [{ titulo: "Descrição", largura: 44 }, ...r.colunas.map((c) => ({ titulo: c.rotulo, tipo: "valor" as const })), { titulo: `Total ${r.params.ano}`, tipo: "valor" as const }],
    }],
  };
}
