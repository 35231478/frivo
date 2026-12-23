import { catalogoRelatorios, hrefManutencoes, podeAbrir, URL_RELATORIOS, type Definicao, type GrupoRelatorios, type QuemAbre } from "@/lib/financeiro/relatorios";

/**
 * Relatórios do operacional (como no Field): a página própria, no menu Operacional. Só reúne telas que já existem; os
 * que também estão em Financeiro › Relatórios vêm da definição de lá (o mesmo nome, a mesma permissão), com a volta
 * para esta página.
 */
export const URL_RELATORIOS_OPERACIONAL = "/relatorios";

/** O `voltar` dos relatórios abertos por aqui (o do Financeiro é "relatorios") */
export const VOLTAR_OPERACIONAL = "operacional";

/** De onde o relatório foi aberto: a página de Relatórios do operacional, a do Financeiro ou nenhuma */
export const voltaDoRelatorio = (voltar: string | null | undefined): string | null =>
  voltar === VOLTAR_OPERACIONAL ? URL_RELATORIOS_OPERACIONAL : voltar === "relatorios" ? URL_RELATORIOS : null;

const comVolta = (href: string) => `${href}${href.includes("?") ? "&" : "?"}voltar=${VOLTAR_OPERACIONAL}`;

function catalogoOperacional(): { id: string; nome: string; relatorios: Definicao[] }[] {
  const doFinanceiro = new Map(catalogoRelatorios(2000).flatMap((g) => g.relatorios).map((r) => [r.id, r]));
  const de = (id: string, href?: string): Definicao => { const r = doFinanceiro.get(id)!; return { ...r, href: comVolta(href ?? r.href) }; };
  return [
    { id: "op-servicos", nome: "Serviços", relatorios: [
      { id: "atividades", nome: "Atividades", href: "/atividades", modo: "pagina", exige: { modulo: "ordens", permissao: ["ordens", "visualizar"] },
        descricao: "Cada atividade com o cliente, o colaborador, a data e a situação, com Excel." },
      de("cumprimento-prazos", "/ordens/cumprimento"),
      de("manutencoes", hrefManutencoes()),
    ] },
    { id: "op-equipe", nome: "Equipe", relatorios: [
      { id: "desempenho", nome: "Desempenho", href: "/desempenho", modo: "pagina", exige: { modulo: "desempenho", permissao: ["desempenho", "visualizar"] },
        descricao: "A pontuação de cada colaborador no mês, com o que somou e o que descontou." },
    ] },
    { id: "op-frota", nome: "Frota", relatorios: [
      { id: "viagens", nome: "Histórico de viagens", href: "/veiculos/viagens", modo: "pagina", exige: { modulo: "veiculos", permissao: ["ordens", "visualizar"], entrar: "veiculos" },
        descricao: "Os deslocamentos de cada veículo até o cliente: a saída, a chegada e a duração." },
    ] },
    { id: "op-estoque", nome: "Estoque", relatorios: ["posicao-estoque", "giro-abc", "movimentacoes-estoque"].map((id) => de(id)) },
  ];
}

/** Os módulos que o catálogo exige (quem monta o `moduloLigado` consulta todos) */
export const modulosDoOperacional = (): string[] => [...new Set(catalogoOperacional().flatMap((g) => g.relatorios.map((r) => r.exige.modulo)))];

/** Os grupos que a pessoa vê: o módulo ligado e a tela que ela pode abrir; grupo vazio sai */
export function relatoriosDoOperacional(u: QuemAbre, moduloLigado: (modulo: string) => boolean): GrupoRelatorios[] {
  return catalogoOperacional()
    .map((g) => ({ id: g.id, nome: g.nome, relatorios: g.relatorios.filter((r) => podeAbrir(r.exige, u, moduloLigado)).map(({ exige: _exige, ...r }) => r) }))
    .filter((g) => g.relatorios.length > 0);
}
