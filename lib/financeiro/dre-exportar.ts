/** O Exportar da DRE Gerencial e da Visão de caixa (lib/relatorios/tabela): a tabela e os filtros da tela. Regras PURAS. */
import type { BaseDre, LinhaEstruturaDre } from "@/lib/financeiro/dre";
import { ROTULO_PERIODICIDADE, TITULO_COLUNA_DRE, TITULO_PILULA_DRE, tituloTotalDre, type ColunaDre, type ColunaPeriodo, type OpcoesFiltroDre, type ParamsDre, type PilulaDre } from "@/lib/financeiro/dre-filtros";
import { ROTULO_FILTRO_PERIODO, rotuloMes } from "@/lib/financeiro/relacao-contas";
import type { LinhaTabela, RelatorioTabela } from "@/lib/relatorios/tabela";

export const TITULO_DRE: Record<BaseDre, string> = { competencia: "DRE Gerencial", caixa: "Visão de caixa" };

const TITULO_FILTRO: Record<PilulaDre | ColunaDre, string> = { ...TITULO_PILULA_DRE, ...TITULO_COLUNA_DRE, meses: "Só os períodos" };

/** "Período: Dezembro de 2026" ou "Período: 2026, mensal", a data que vale e cada pílula ou engrenagem com escolha, pelo nome */
export function filtrosDaDreEmTexto(base: BaseDre, p: ParamsDre, opcoes: OpcoesFiltroDre): string[] {
  const nomes = (k: PilulaDre | ColunaDre) => p[k]!.map((v) => opcoes[k].find((o) => o.valor === v)?.rotulo ?? v).join(", ");
  return [
    p.mes ? `Período: ${rotuloMes(p.mes)}` : `Período: ${p.ano}, ${ROTULO_PERIODICIDADE[p.periodicidade].toLowerCase()}`,
    `Filtrar período por: ${ROTULO_FILTRO_PERIODO[p.por]}`,
    ...(Object.keys(TITULO_FILTRO) as (PilulaDre | ColunaDre)[]).filter((k) => p[k]?.length).map((k) => `${TITULO_FILTRO[k]}: ${nomes(k)}`),
  ];
}

export function tabelaDoRelatorioDre(r: { base: BaseDre; params: ParamsDre; colunas: ColunaPeriodo[]; linhas: LinhaEstruturaDre[]; quantidade: number; opcoes: OpcoesFiltroDre }): RelatorioTabela {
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
    titulo, filtros: filtrosDaDreEmTexto(r.base, r.params, r.opcoes), arquivo: `${r.base === "competencia" ? "dre" : "visao-de-caixa"}-${r.params.mes ?? r.params.ano}`,
    secoes: [{
      titulo, vazio: "Nenhum lançamento no período.", linhas: r.quantidade ? linhas : [],
      colunas: [{ titulo: "Descrição", largura: 44 }, ...r.colunas.map((c) => ({ titulo: c.rotulo, tipo: "valor" as const })), { titulo: tituloTotalDre(r.params), tipo: "valor" as const }],
    }],
  };
}
