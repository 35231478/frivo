import { pode, podeEntrarNoModulo, type Acao, type Permissoes } from "@/lib/permissoes";
import { hrefFluxoMensal } from "@/lib/financeiro/fluxo-mensal";
import { hrefDre } from "@/lib/financeiro/dre";
import { TITULO_DRE_CENTROS, URL_DRE_CENTROS } from "@/lib/financeiro/dre-centros";
import { TITULO_MARGEM, URL_MARGEM } from "@/lib/financeiro/margem";
import { URL_INADIMPLENTES } from "@/lib/financeiro/inadimplentes";
import { TITULO_COMPRAS, URL_COMPRAS } from "@/lib/financeiro/compras-relatorio";
import { TITULO_VISAO_COMPRAS } from "@/lib/financeiro/compras-detalhe";
import { TITULO_GIRO, TITULO_MOVIMENTACOES, URL_GIRO, URL_MOVIMENTACOES } from "@/lib/estoque/relatorios-estoque";
import { TITULO_BAIXAS, URL_BAIXAS } from "@/lib/financeiro/baixas";
import { URL_RELACAO_CONTAS } from "@/lib/financeiro/relacao-contas";
import { URL_RETENCOES } from "@/lib/financeiro/relatorio-retencoes";

/**
 * Relatórios (docs/financeiro/relatorios.md): a página única que reúne os relatórios, no desenho do Conta Azul
 * (grupos que abrem e fecham; cada relatório com o nome, uma linha do que mostra e a estrela de favorito).
 *
 * Só entra o que o Frivo já tem e abre de verdade. O que o Conta Azul tem e o Frivo não (relatórios personalizados,
 * agendador…) fica fora e está listado no documento.
 * Os grupos seguem a ordem do Conta Azul; grupo sem relatório visível para a pessoa não aparece.
 */

/** A página (o item "Relatórios financeiros" dos menus Relatórios ▾ e o menu lateral) */
export const URL_RELATORIOS = "/financeiro/relatorios";

/**
 * O nome do item da relação nos menus Relatórios ▾ do Contas a pagar, do Contas a receber e da Visão de competência,
 * igual ao do Conta Azul (prints de 11/12). O item abre a tela da Relação (hrefRelacaoDaTela, em relacao-contas.ts).
 */
export const ROTULO_RELACAO_MENU = "Relação de contas a receber/pagar";

/**
 * Relatórios ▾ › "Gráfico de despesas por categoria" do Contas a pagar: a Análise por categorias no período da lista,
 * pelo previsto (as contas pelo vencimento, como a lista), aberta nas despesas. Só o período passa: os demais filtros
 * da lista não existem na análise.
 */
export function hrefGraficoDespesas(params: { get(k: string): string | null } | null): string {
  const q = new URLSearchParams();
  for (const k of ["mes", "de", "ate", "periodo"]) {
    const v = params?.get(k);
    if (v) q.set(k, v);
  }
  q.set("lado", "previsto");
  return `/financeiro/fluxo-caixa/categorias?${q.toString()}#despesas`;
}

/**
 * Contratos › Relatório de manutenções (o do operacional, decisão 2). Aberto pela página Relatórios, leva
 * `voltar=relatorios`: a seta da tela volta para a página, e a troca de mês guarda a origem. `voltar`, o mesmo nome
 * do Cumprimento de prazos (lá o `de` é o começo do período).
 */
export function hrefManutencoes(p: { mes?: number; ano?: number; deRelatorios?: boolean } = {}): string {
  const q = new URLSearchParams();
  if (p.mes) q.set("mes", String(p.mes));
  if (p.ano) q.set("ano", String(p.ano));
  if (p.deRelatorios) q.set("voltar", "relatorios");
  const s = q.toString();
  return `/contratos/relatorio${s ? `?${s}` : ""}`;
}

/** Como o clique abre o relatório: a tela no lugar, a impressão numa aba nova ou o PDF baixado */
export type ModoRelatorio = "pagina" | "aba" | "baixar";

export interface Relatorio {
  id: string;
  nome: string;
  /** Uma linha: o que o relatório mostra */
  descricao: string;
  href: string;
  modo: ModoRelatorio;
}

export interface GrupoRelatorios {
  id: string;
  nome: string;
  relatorios: Relatorio[];
}

/**
 * O que a pessoa precisa para abrir o relatório: o módulo ligado, a permissão da tela e, quando a tela fica num endereço
 * de outro módulo, a porta dele no middleware (`entrar`: `podeEntrarNoModulo`, como o Cumprimento de prazos em /ordens)
 */
interface Exige { modulo: string; permissao: [string, Acao]; ou?: [string, Acao]; entrar?: string }
interface Definicao extends Relatorio { exige: Exige }

const FLUXO: Exige = { modulo: "financeiro", permissao: ["financeiro", "fluxoCaixa"] };
const RECEBER: Exige = { modulo: "financeiro", permissao: ["financeiro", "contasReceber"] };

/** O catálogo, na ordem do Conta Azul. `ano` é o ano de hoje em Brasília (o Fluxo mensal abre nele). */
export function catalogoRelatorios(ano: number): { id: string; nome: string; relatorios: Definicao[] }[] {
  return [
    {
      id: "dre", nome: "DRE", relatorios: [
        { id: "dre", nome: "DRE", href: hrefDre("competencia", ano), modo: "pagina", exige: FLUXO,
          descricao: "O resultado do ano mês a mês pela competência: receita, deduções, custos, despesas e o resultado, com análise vertical e horizontal." },
        // 21/12, item 1: o resultado de cada centro de custo (a empresa que usa um centro por obra vê cada obra)
        { id: "dre-centro-custo", nome: TITULO_DRE_CENTROS, href: URL_DRE_CENTROS, modo: "pagina", exige: FLUXO,
          descricao: "A DRE do período com um centro de custo (ou obra) por coluna: receita, custos, lucro bruto, despesas, resultado e margem, com o rateio das contas." },
      ],
    },
    {
      id: "fluxo-caixa", nome: "Fluxo de caixa", relatorios: [
        { id: "fluxo-diario", nome: "Fluxo de caixa diário", href: "/financeiro/fluxo-caixa", modo: "pagina", exige: FLUXO,
          descricao: "Recebimentos, pagamentos, transferências e o saldo de cada dia do mês, em gráfico e tabela." },
        { id: "fluxo-mensal", nome: "Fluxo de caixa mensal", href: hrefFluxoMensal(ano), modo: "pagina", exige: FLUXO,
          descricao: "Recebimentos e pagamentos por categoria, mês a mês no ano, previsto e realizado." },
      ],
    },
    {
      id: "visao-caixa", nome: "Visão de caixa", relatorios: [
        { id: "visao-de-caixa", nome: "Visão de caixa", href: hrefDre("caixa", ano), modo: "pagina", exige: FLUXO,
          descricao: "O resultado do ano mês a mês pelo que entrou e saiu das contas, na mesma estrutura da DRE." },
      ],
    },
    {
      id: "analise-financeira", nome: "Análise financeira", relatorios: [
        { id: "inadimplentes", nome: "Análise de inadimplentes", href: URL_INADIMPLENTES, modo: "pagina", exige: RECEBER,
          descricao: "As contas a receber vencidas em aberto por cliente, com os dias de atraso e as faixas de atraso." },
        // 21/12, Relatórios item 4: as baixas pela data, com a conta, os juros, a multa, o desconto e a tarifa
        { id: "baixas", nome: TITULO_BAIXAS, href: URL_BAIXAS, modo: "pagina",
          exige: { modulo: "financeiro", permissao: ["financeiro", "contasReceber"], ou: ["financeiro", "visualizar"] },
          descricao: "Os recebimentos e os pagamentos do período pela data da baixa e pela conta, com juros, multa, desconto e tarifa." },
        { id: "analise-categorias", nome: "Análise por categorias", href: "/financeiro/fluxo-caixa/categorias", modo: "pagina", exige: FLUXO,
          descricao: "Quanto entrou e saiu em cada categoria no período, realizado ou previsto." },
        // Um relatório só das duas listas, como o do CA (prints r01 a r06): abre para quem vê o receber ou o pagar
        { id: "relacao-contas", nome: ROTULO_RELACAO_MENU, href: URL_RELACAO_CONTAS, modo: "pagina",
          exige: { modulo: "financeiro", permissao: ["financeiro", "contasReceber"], ou: ["financeiro", "visualizar"] },
          descricao: "As contas a receber e a pagar do mês por data, descrição e cliente ou fornecedor: em aberto, a vencer, vencido, baixado e perda." },
        // 17/12, item 6: o que os clientes retiveram nas faturas (o contador confere as guias por aqui)
        { id: "retencoes", nome: "Retenções na fonte", href: URL_RETENCOES, modo: "pagina", exige: RECEBER,
          descricao: "O ISS, IR, PIS, COFINS, CSLL e INSS retidos pelos clientes nas faturas, por mês, imposto e cliente, com Excel." },
        // 21/12, item 2: o lucro bruto de cada OS, obra e contrato (receita menos material, mão de obra e despesa de campo)
        { id: "margem", nome: TITULO_MARGEM, href: URL_MARGEM, modo: "pagina", exige: FLUXO,
          descricao: "A receita menos o material, a mão de obra e a despesa de campo de cada OS, obra ou contrato: o lucro bruto e a margem, no total e mês a mês." },
        { id: "relacao-lancamentos", nome: "Relação de lançamentos no caixa", href: "/financeiro/extrato/imprimir", modo: "aba", exige: FLUXO,
          descricao: "Os lançamentos do mês em todas as contas, com a situação, o valor e o saldo, pronto para imprimir." },
      ],
    },
    {
      id: "vendas", nome: "Vendas", relatorios: [
        { id: "faturamento-contratos", nome: "Faturamento de contratos", href: "/financeiro/faturamento-contratos", modo: "pagina",
          exige: { modulo: "financeiro", permissao: ["financeiro", "medicoes"] },
          descricao: "Cada contrato com faturamento no mês: a medição, a nota fiscal, o boleto e o que falhou." },
      ],
    },
    {
      // 16/12: saiu do menu do Financeiro e abre por aqui (a mesma porta de antes: módulo Custo de pessoal e Financeiro › Folha)
      id: "pessoal", nome: "Pessoal", relatorios: [
        { id: "custo-pessoal", nome: "Custo de pessoal", href: "/financeiro/custo-pessoal", modo: "pagina",
          exige: { modulo: "folha", permissao: ["financeiro", "folha"] },
          descricao: "Salários, encargos e benefícios de cada colaborador no mês, com o custo por hora." },
      ],
    },
    {
      // Frente E, item 11: a compra é a nota de compra lançada (a NF-e do fornecedor que deu entrada e virou conta a pagar)
      id: "compras", nome: "Compras", relatorios: [
        { id: "compras-categorias", nome: TITULO_COMPRAS, href: URL_COMPRAS, modo: "pagina", exige: { modulo: "financeiro", permissao: ["financeiro", "visualizar"] },
          descricao: "O que a empresa comprou em cada categoria mês a mês, pelas notas de compra lançadas, em gráfico e tabela." },
        { id: "compras-produtos", nome: TITULO_VISAO_COMPRAS.produtos, href: `${URL_COMPRAS}?visao=produtos`, modo: "pagina", exige: { modulo: "financeiro", permissao: ["financeiro", "visualizar"] },
          descricao: "Cada produto comprado no período: a quantidade, o valor, as notas, os fornecedores e o custo médio." },
        { id: "compras-notas", nome: TITULO_VISAO_COMPRAS.notas, href: `${URL_COMPRAS}?visao=notas`, modo: "pagina", exige: { modulo: "financeiro", permissao: ["financeiro", "visualizar"] },
          descricao: "Cada nota de compra lançada no período, com o fornecedor, a categoria e o valor." },
        { id: "compras-itens", nome: TITULO_VISAO_COMPRAS.itens, href: `${URL_COMPRAS}?visao=itens`, modo: "pagina", exige: { modulo: "financeiro", permissao: ["financeiro", "visualizar"] },
          descricao: "Cada item das notas de compra lançadas no período, com o fornecedor, a quantidade e o valor." },
      ],
    },
    {
      id: "estoque", nome: "Estoque", relatorios: [
        { id: "posicao-estoque", nome: "Posição de estoque", href: "/estoque", modo: "pagina",
          exige: { modulo: "estoque", permissao: ["estoque", "visualizar"] },
          descricao: "O saldo de cada produto, com o custo médio e o que está no mínimo, zerado ou negativo." },
        // Frente E, item 12: o razão do estoque no período (o custo é o médio de hoje)
        { id: "giro-abc", nome: TITULO_GIRO, href: URL_GIRO, modo: "pagina", exige: { modulo: "estoque", permissao: ["estoque", "visualizar"] },
          descricao: "O consumo de cada produto no período, o giro, em quantos dias o saldo acaba e a classe na curva ABC." },
        { id: "movimentacoes-estoque", nome: TITULO_MOVIMENTACOES, href: URL_MOVIMENTACOES, modo: "pagina", exige: { modulo: "estoque", permissao: ["estoque", "visualizar"] },
          descricao: "Cada entrada, saída, separação, devolução e ajuste do período, de todos os produtos, com o saldo depois." },
      ],
    },
    {
      // Os do operacional (decisão 2): o CA não tem; vêm depois dos grupos dele
      id: "servicos", nome: "Serviços", relatorios: [
        { id: "manutencoes", nome: "Manutenções de contratos", href: hrefManutencoes({ deRelatorios: true }), modo: "pagina",
          exige: { modulo: "contratos", permissao: ["contratos", "visualizar"] },
          descricao: "Cada contrato com manutenção no mês: a OS, o técnico, o progresso e o que está pendente ou atrasado." },
        { id: "cumprimento-prazos", nome: "Cumprimento de prazos", href: URL_CUMPRIMENTO_DOS_RELATORIOS, modo: "pagina",
          exige: { modulo: "relatorios", permissao: ["relatorios", "visualizar"], entrar: "ordens" },
          descricao: "O que foi prometido ao cliente e o que foi cumprido: o atendimento e a conclusão de cada OS no prazo." },
      ],
    },
  ];
}

/**
 * Ordens › Cumprimento de prazos aberto pela página Relatórios: a seta da tela volta para ela. O parâmetro é `voltar`
 * (navegação, não filtro: o "Limpar filtros" das listas o mantém); não `de`, que nessa tela é o começo do período.
 */
export const URL_CUMPRIMENTO_DOS_RELATORIOS = "/ordens/cumprimento?voltar=relatorios";

/**
 * Os grupos que a pessoa vê: só o relatório cujo módulo está ligado e cuja tela ela pode abrir; grupo vazio sai.
 * `moduloLigado` vem do servidor (lib/modulos/servidor).
 */
export function relatoriosVisiveis(
  ano: number,
  u: { permissoes: Permissoes | null | undefined; role?: string },
  moduloLigado: (modulo: string) => boolean,
): GrupoRelatorios[] {
  return catalogoRelatorios(ano)
    .map((g) => ({
      id: g.id, nome: g.nome,
      relatorios: g.relatorios
        .filter((r) => moduloLigado(r.exige.modulo)
          && (pode(u.permissoes, r.exige.permissao[0], r.exige.permissao[1], u.role) || (!!r.exige.ou && pode(u.permissoes, r.exige.ou[0], r.exige.ou[1], u.role)))
          && (!r.exige.entrar || podeEntrarNoModulo(u.permissoes, r.exige.entrar, u.role)))
        .map(({ exige: _exige, ...r }) => r),
    }))
    .filter((g) => g.relatorios.length > 0);
}

/** Os favoritos na ordem em que foram marcados, só os que a pessoa ainda vê (id que sumiu do catálogo é ignorado) */
export function relatoriosFavoritos(grupos: GrupoRelatorios[], favoritos: string[]): Relatorio[] {
  const porId = new Map(grupos.flatMap((g) => g.relatorios).map((r) => [r.id, r]));
  return favoritos.map((id) => porId.get(id)).filter((r): r is Relatorio => !!r);
}
