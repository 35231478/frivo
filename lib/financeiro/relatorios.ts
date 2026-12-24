import { pode, podeEntrarNoModulo, type Acao, type Permissoes } from "@/lib/permissoes";
import { TITULO_IMPOSTOS_NOTAS, URL_IMPOSTOS_NOTAS } from "@/lib/financeiro/impostos-notas";
import { hrefFluxoMensal } from "@/lib/financeiro/fluxo-mensal";
import { hrefDre } from "@/lib/financeiro/dre";
import { TITULO_VENDAS_CLIENTES, TITULO_VENDAS_VENDEDORES, URL_VENDAS_CLIENTES, URL_VENDAS_VENDEDORES } from "@/lib/financeiro/vendas-relatorios";
import { TITULO_ITENS, TITULO_RELACAO_VENDAS, URL_ITENS_VENDIDOS, URL_RELACAO_VENDAS } from "@/lib/financeiro/vendas-detalhe";
import { SUB_VISAO_CENTROS, TITULO_DRE_CENTROS, TITULO_VISAO_CENTROS, URL_DRE_CENTROS } from "@/lib/financeiro/dre-centros";
import { TITULO_MARGEM, URL_MARGEM } from "@/lib/financeiro/margem";
import { URL_INADIMPLENTES } from "@/lib/financeiro/inadimplentes";
import { TITULO_COMPRAS, URL_COMPRAS } from "@/lib/financeiro/compras-relatorio";
import { TITULO_VISAO_COMPRAS } from "@/lib/financeiro/compras-detalhe";
import { SUB_VISAO_GIRO, TITULO_MOVIMENTACOES, TITULO_VISAO_GIRO, URL_GIRO, URL_MOVIMENTACOES } from "@/lib/estoque/relatorios-estoque";
import { TITULO_LADO_BAIXAS, URL_BAIXAS } from "@/lib/financeiro/baixas";
import { URL_RELACAO_CONTAS } from "@/lib/financeiro/relacao-contas";
import { TITULO_CENTROS, URL_CENTROS } from "@/lib/financeiro/centros-analise";
import { TITULO_LANCAMENTOS_CENTROS } from "@/lib/financeiro/centros-lancamentos";
import { TITULO_CATEGORIAS_MES, URL_CATEGORIAS_MES } from "@/lib/financeiro/categorias-mensal";
import { URL_RETENCOES } from "@/lib/financeiro/relatorio-retencoes";
import { podeVerCustoDeCompra } from "@/lib/estoque/custo-acesso";
import { hrefModelo, LIVRES, modeloPorId } from "@/lib/relatorios/modelos";
import { TITULO_POSICAO, URL_POSICAO } from "@/lib/financeiro/posicao-contas";
import { TITULO_SITUACAO_CONTRATOS, URL_SITUACAO_CONTRATOS } from "@/lib/financeiro/situacao-contratos";
import { TITULO_SITUACAO_ORCAMENTOS, URL_SITUACAO_ORCAMENTOS } from "@/lib/financeiro/situacao-orcamentos";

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

/** A tela de trabalho aberta pela página Relatórios: ela troca o título pelo topo dos relatórios */
export const DE_RELATORIOS = "voltar=relatorios";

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
interface Exige {
  modulo: string; permissao: [string, Acao]; ou?: [string, Acao]; entrar?: string;
  /** Mostra o custo de compra: só para quem vê custo (lib/estoque/custo-acesso) */
  custo?: true;
}
interface Definicao extends Relatorio {
  exige: Exige;
  /** Quem vê o relatório na lista, quando a tela abre para mais gente do que ele mostra */
  lista?: Exige;
}

const FLUXO: Exige = { modulo: "financeiro", permissao: ["financeiro", "fluxoCaixa"] };
const RECEBER: Exige = { modulo: "financeiro", permissao: ["financeiro", "contasReceber"] };
const PAGAR: Exige = { modulo: "financeiro", permissao: ["financeiro", "visualizar"] };
/** Abre para quem vê o receber ou o pagar; a tela mostra só o lado de cada um */
const CONTAS: Exige = { ...RECEBER, ou: PAGAR.permissao };

/** Um relatório pronto do montador (lib/relatorios/modelos.ts) no catálogo */
function doModelo(id: string, exige: Exige): Definicao {
  const m = modeloPorId(id)!;
  return { id, nome: m.nome, descricao: m.sub, href: hrefModelo(id), modo: "pagina", exige };
}

/** O catálogo, na ordem do Conta Azul. `ano` é o ano de hoje em Brasília (o Fluxo mensal abre nele). */
export function catalogoRelatorios(ano: number): { id: string; nome: string; relatorios: Definicao[] }[] {
  return [
    {
      id: "dre", nome: "DRE", relatorios: [
        { id: "dre", nome: "DRE Gerencial", href: "/financeiro/relatorios/dre", modo: "pagina", exige: FLUXO,
          descricao: "O resultado do mês ou do ano pela competência: receita, deduções, custos, despesas e o resultado, com análise vertical e horizontal." },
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
        { id: "visao-caixa-centro", nome: TITULO_VISAO_CENTROS, href: `${URL_DRE_CENTROS}?regime=caixa`, modo: "pagina", exige: FLUXO, descricao: SUB_VISAO_CENTROS },
      ],
    },
    {
      id: "analise-financeira", nome: "Análise financeira", relatorios: [
        { id: "inadimplentes", nome: "Inadimplentes", href: URL_INADIMPLENTES, modo: "pagina", exige: RECEBER,
          descricao: "As contas a receber vencidas em aberto por cliente, com os dias de atraso e as faixas de atraso." },
        // 21/12, Relatórios item 4: as baixas pela data, com a conta, os juros, a multa, o desconto e a tarifa
        { id: "baixas", nome: TITULO_LADO_BAIXAS.receber, href: `${URL_BAIXAS}?lado=receber`, modo: "pagina", exige: CONTAS, lista: RECEBER,
          descricao: "Cada recebimento do período com o cliente, a categoria, o centro de custo, a conta, juros, multa, desconto e tarifa." },
        { id: "baixas-pagar", nome: TITULO_LADO_BAIXAS.pagar, href: `${URL_BAIXAS}?lado=pagar`, modo: "pagina", exige: PAGAR,
          descricao: "Cada pagamento do período com o fornecedor, a categoria, o centro de custo, a conta, juros, multa e desconto." },
        { id: "analise-categorias", nome: "Análise por categorias", href: "/financeiro/fluxo-caixa/categorias", modo: "pagina", exige: FLUXO,
          descricao: "Quanto entrou e saiu em cada categoria no período, realizado ou previsto." },
        doModelo("categorias-situacao", CONTAS),
        // Frente E, item 13: cada categoria mês a mês, em barras
        { id: "categorias-mensal", nome: TITULO_CATEGORIAS_MES, href: URL_CATEGORIAS_MES, modo: "pagina", exige: FLUXO,
          descricao: "As receitas ou as despesas de cada categoria mês a mês, em gráfico e tabela, realizado ou previsto." },
        // Frente E, item 5: as receitas, as despesas e o saldo de cada centro de custo, e o saldo mês a mês
        { id: "analise-centros", nome: TITULO_CENTROS, href: URL_CENTROS, modo: "pagina", exige: FLUXO,
          descricao: "As receitas, as despesas e o saldo de cada centro de custo no período, com o gráfico do saldo mensal de cada um." },
        { id: "lancamentos-centros", nome: TITULO_LANCAMENTOS_CENTROS, href: `${URL_CENTROS}?visao=lancamentos`, modo: "pagina", exige: FLUXO,
          descricao: "Cada lançamento do período com a categoria e o centro de custo, já dividido pelo rateio da conta." },
        doModelo("centros-situacao", CONTAS),
        // Um relatório só das duas listas, como o do CA (prints r01 a r06): abre para quem vê o receber ou o pagar
        { id: "relacao-contas", nome: ROTULO_RELACAO_MENU, href: URL_RELACAO_CONTAS, modo: "pagina",
          exige: { modulo: "financeiro", permissao: ["financeiro", "contasReceber"], ou: ["financeiro", "visualizar"] },
          descricao: "As contas a receber e a pagar do mês por data, descrição e cliente ou fornecedor: em aberto, a vencer, vencido, baixado e perda." },
        // Frente E, item 6: o em aberto, o vencido e o baixado de cada cliente ou fornecedor (as mesmas parcelas da Relação)
        { id: "posicao-contas", nome: TITULO_POSICAO, href: URL_POSICAO, modo: "pagina",
          exige: { modulo: "financeiro", permissao: ["financeiro", "contasReceber"], ou: ["financeiro", "visualizar"] },
          descricao: "Quanto cada cliente ou fornecedor tem em aberto, vencido e a vencer, e o que já foi recebido ou pago, com o maior atraso." },
        doModelo("vencimento-grafico", CONTAS),
        doModelo("vendedores-situacao", RECEBER),
        // 17/12, item 6: o que os clientes retiveram nas faturas (o contador confere as guias por aqui)
        { id: "retencoes", nome: "Retenções na fonte", href: URL_RETENCOES, modo: "pagina", exige: RECEBER,
          descricao: "O ISS, IR, PIS, COFINS, CSLL e INSS retidos pelos clientes nas faturas, por mês, imposto e cliente, com Excel." },
        doModelo("relacao-lancamentos", FLUXO),
      ],
    },
    {
      id: "vendas", nome: "Vendas", relatorios: [
        // Frente E, itens 7 e 10: a venda é a receita da DRE (pela competência), com as retenções do cliente
        { id: "vendas-clientes", nome: TITULO_VENDAS_CLIENTES, href: URL_VENDAS_CLIENTES, modo: "pagina", exige: RECEBER,
          descricao: "Os maiores clientes do período, com a parte de cada um, e os clientes há mais tempo sem comprar." },
        { id: "vendas-vendedores", nome: TITULO_VENDAS_VENDEDORES, href: URL_VENDAS_VENDEDORES, modo: "pagina", exige: RECEBER,
          descricao: "O que cada vendedor vendeu no período: o valor, as vendas, os clientes e o ticket médio." },
        { id: "vendas-relacao", nome: TITULO_RELACAO_VENDAS, href: URL_RELACAO_VENDAS, modo: "pagina", exige: RECEBER,
          descricao: "Cada venda do período com a nota fiscal, a negociação, o vendedor, os valores e a situação, e o total por mês." },
        doModelo("vendas-mes", RECEBER),
        { id: "servicos-prestados", nome: TITULO_ITENS.servico, href: `${URL_ITENS_VENDIDOS}?tipo=servico`, modo: "pagina", exige: RECEBER,
          descricao: "Cada serviço vendido no período: a quantidade, o valor, os clientes e o que já foi recebido." },
        doModelo("servicos-detalhe", RECEBER),
        doModelo("cliente-servico", RECEBER),
        { id: "produtos-vendidos", nome: TITULO_ITENS.produto, href: `${URL_ITENS_VENDIDOS}?tipo=produto`, modo: "pagina", exige: RECEBER,
          descricao: "Cada produto vendido no período: a quantidade, o valor, os clientes e o que já foi recebido." },
        doModelo("produtos-detalhe", RECEBER),
        doModelo("produtos-vendedor", RECEBER),
        doModelo("cmv", { ...RECEBER, custo: true }),
        { id: "faturamento-contratos", nome: "Faturamento de contratos", href: "/financeiro/faturamento-contratos", modo: "pagina",
          exige: { modulo: "financeiro", permissao: ["financeiro", "medicoes"] },
          descricao: "Cada contrato com faturamento no mês: a medição, a nota fiscal, o boleto e o que falhou." },
        // Frente E, item 9: as cobranças de cada contrato (em aberto, pago, vencido) e as etapas dos orçamentos
        { id: "situacao-contratos", nome: TITULO_SITUACAO_CONTRATOS, href: URL_SITUACAO_CONTRATOS, modo: "pagina", exige: RECEBER,
          descricao: "Cada contrato com o vendedor, a vigência, as parcelas, o último pagamento, o em aberto, o vencido e o recebido do período." },
        // A tela fica em /financeiro (a porta do middleware é a do Financeiro); a permissão é a dos Orçamentos
        { id: "situacao-orcamentos", nome: TITULO_SITUACAO_ORCAMENTOS, href: URL_SITUACAO_ORCAMENTOS, modo: "pagina",
          exige: { modulo: "orcamentos", permissao: ["orcamentos", "visualizar"], entrar: "financeiro" },
          descricao: "Os orçamentos criados no período em cada etapa (rascunho, enviado, aprovado, recusado, vencido), com o valor e a taxa de aprovação." },
        // Frente E, item 8: cada NFS-e autorizada com o ISS e as retenções federais que levou (as regras da emissão)
        { id: "impostos-notas", nome: TITULO_IMPOSTOS_NOTAS, href: URL_IMPOSTOS_NOTAS, modo: "pagina", exige: { modulo: "fiscal", permissao: ["financeiro", "fiscal"] },
          descricao: "Cada NFS-e autorizada no período com o ISS (a recolher ou retido) e o PIS, COFINS, IRRF, CSLL e INSS retidos." },
        // 21/12, item 2: o lucro bruto de cada OS, obra e contrato (receita menos material, mão de obra e despesa de campo)
        { id: "margem", nome: TITULO_MARGEM, href: URL_MARGEM, modo: "pagina", exige: FLUXO,
          descricao: "A receita menos o material, a mão de obra e a despesa de campo por OS, obra, contrato, cliente ou técnico: o lucro bruto e a margem, no total e mês a mês." },
      ],
    },
    {
      // Frente E, item 11: a compra é a nota lançada (a NF-e que deu entrada e virou conta a pagar) ou a recebida sem nota
      id: "compras", nome: "Compras", relatorios: [
        { id: "compras-categorias", nome: TITULO_COMPRAS, href: URL_COMPRAS, modo: "pagina", exige: PAGAR,
          descricao: "O que a empresa comprou em cada categoria mês a mês, com nota lançada ou recebida sem nota, em gráfico e tabela." },
        { id: "compras-produtos", nome: TITULO_VISAO_COMPRAS.produtos, href: `${URL_COMPRAS}?visao=produtos`, modo: "pagina", exige: { modulo: "financeiro", permissao: ["financeiro", "visualizar"] },
          descricao: "Cada produto comprado no período: a quantidade, o valor, as compras, os fornecedores e o custo médio." },
        { id: "compras-notas", nome: TITULO_VISAO_COMPRAS.notas, href: `${URL_COMPRAS}?visao=notas`, modo: "pagina", exige: { modulo: "financeiro", permissao: ["financeiro", "visualizar"] },
          descricao: "Cada compra do período, com nota lançada ou recebida sem nota: o fornecedor, a categoria e o valor." },
        doModelo("compras-fornecedor", PAGAR),
        { id: "compras-itens", nome: TITULO_VISAO_COMPRAS.itens, href: `${URL_COMPRAS}?visao=itens`, modo: "pagina", exige: { modulo: "financeiro", permissao: ["financeiro", "visualizar"] },
          descricao: "Cada item comprado no período, com o fornecedor, a quantidade, o valor unitário, o desconto e o valor líquido." },
      ],
    },
    {
      id: "estoque", nome: "Estoque", relatorios: [
        { id: "posicao-estoque", nome: "Posição de estoque", href: `/estoque?${DE_RELATORIOS}`, modo: "pagina",
          exige: { modulo: "estoque", permissao: ["estoque", "visualizar"] },
          descricao: "O saldo de cada produto, com o custo médio e o que está no mínimo, zerado ou negativo." },
        // Frente E, item 12: o razão do estoque no período (o custo é o médio de hoje)
        { id: "giro-abc", nome: TITULO_VISAO_GIRO.giro, href: URL_GIRO, modo: "pagina", exige: { modulo: "estoque", permissao: ["estoque", "visualizar"] },
          descricao: SUB_VISAO_GIRO.giro },
        { id: "curva-abc", nome: TITULO_VISAO_GIRO.abc, href: `${URL_GIRO}?visao=abc`, modo: "pagina", exige: { modulo: "estoque", permissao: ["estoque", "visualizar"] },
          descricao: SUB_VISAO_GIRO.abc },
        { id: "movimentacoes-estoque", nome: TITULO_MOVIMENTACOES, href: URL_MOVIMENTACOES, modo: "pagina", exige: { modulo: "estoque", permissao: ["estoque", "visualizar"] },
          descricao: "Cada entrada, saída, separação, devolução e ajuste do período, de todos os produtos, com o saldo depois." },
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
      // Os do operacional (decisão 2): o CA não tem; vêm depois dos grupos dele, como o Pessoal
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

/** Os pontos de partida do relatório personalizado: valem para abrir, salvar e agendar, e não aparecem na lista */
const PORTA_DO_LIVRE: Record<string, { grupo: string; exige: Exige }> = {
  "livre-vendas": { grupo: "vendas", exige: RECEBER }, "livre-itens-venda": { grupo: "vendas", exige: RECEBER },
  "livre-lancamentos": { grupo: "analise-financeira", exige: CONTAS }, "livre-caixa": { grupo: "fluxo-caixa", exige: FLUXO },
  "livre-compras": { grupo: "compras", exige: PAGAR }, "livre-itens-compra": { grupo: "compras", exige: PAGAR },
};
export function catalogoComLivres(ano: number): ReturnType<typeof catalogoRelatorios> {
  return catalogoRelatorios(ano).map((g) => ({ ...g, relatorios: [...g.relatorios, ...LIVRES.filter((m) => PORTA_DO_LIVRE[m.id].grupo === g.id).map((m) => doModelo(m.id, PORTA_DO_LIVRE[m.id].exige))] }));
}

/**
 * O link do relatório no catálogo em partes: `fixos` diz qual relatório é (o lado das Baixas, o modelo do montador) e
 * `padrao` é o filtro que o link já traz (o ano de hoje). Os filtros lembrados separam os dois do que a pessoa escolheu.
 */
export function padraoDoRelatorio(id: string, ano: number): { caminho: string; fixos: Record<string, string>; chavesFixas: string[]; padrao: Record<string, string> } | null {
  const r = catalogoComLivres(ano).flatMap((g) => g.relatorios).find((x) => x.id === id);
  if (!r) return null;
  const [caminho, q = ""] = r.href.split("?");
  const fixos: Record<string, string> = {}, padrao: Record<string, string> = {};
  for (const [k, v] of new URLSearchParams(q)) { if (k === "voltar") continue; if (k === "ano") padrao[k] = v; else fixos[k] = v; }
  return { caminho, fixos, chavesFixas: Object.keys(fixos), padrao };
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
type QuemAbre = { permissoes: Permissoes | null | undefined; role?: string };

/** A pessoa abre o relatório: o módulo ligado, a permissão da tela (ou a alternativa) e a porta do módulo da tela */
function abre(exige: Exige, u: QuemAbre, moduloLigado: (modulo: string) => boolean): boolean {
  return moduloLigado(exige.modulo)
    && (pode(u.permissoes, exige.permissao[0], exige.permissao[1], u.role) || (!!exige.ou && pode(u.permissoes, exige.ou[0], exige.ou[1], u.role)))
    && (!exige.entrar || podeEntrarNoModulo(u.permissoes, exige.entrar, u.role))
    && (!exige.custo || podeVerCustoDeCompra((m, a) => pode(u.permissoes, m, a, u.role)));
}

export function relatoriosVisiveis(
  ano: number,
  u: QuemAbre,
  moduloLigado: (modulo: string) => boolean,
  /** Também os pontos de partida do relatório personalizado */
  { livres = false }: { livres?: boolean } = {},
): GrupoRelatorios[] {
  return (livres ? catalogoComLivres(ano) : catalogoRelatorios(ano))
    .map((g) => ({
      id: g.id, nome: g.nome,
      relatorios: g.relatorios.filter((r) => abre(r.lista ?? r.exige, u, moduloLigado)).map(({ exige: _exige, lista: _lista, ...r }) => r),
    }))
    .filter((g) => g.relatorios.length > 0);
}

/**
 * Os módulos que o catálogo exige: quem monta o `moduloLigado` consulta todos. Um módulo fora da consulta vira
 * `undefined`, e `!== false` o trataria como ligado (o relatório apareceria com o módulo desligado).
 */
export function modulosDoCatalogo(): string[] {
  return [...new Set(catalogoRelatorios(2000).flatMap((g) => g.relatorios.map((r) => r.exige.modulo)))];
}

/**
 * A pessoa abre o relatório `id` do catálogo (a mesma regra da página: o agendador de relatórios usa para saber o que
 * cada um pode agendar e o que o responsável ainda pode enviar). Id fora do catálogo: não.
 */
export function podeAbrirRelatorio(id: string, u: QuemAbre, moduloLigado: (modulo: string) => boolean): boolean {
  const r = catalogoComLivres(2000).flatMap((g) => g.relatorios).find((x) => x.id === id);
  return !!r && abre(r.exige, u, moduloLigado);
}

/** Os favoritos na ordem em que foram marcados, só os que a pessoa ainda vê (id que sumiu do catálogo é ignorado) */
export function relatoriosFavoritos(grupos: GrupoRelatorios[], favoritos: string[]): Relatorio[] {
  const porId = new Map(grupos.flatMap((g) => g.relatorios).map((r) => [r.id, r]));
  return favoritos.map((id) => porId.get(id)).filter((r): r is Relatorio => !!r);
}
