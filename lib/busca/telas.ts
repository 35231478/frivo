/**
 * Busca do topo: as TELAS (o "busca de funcionalidades" do Conta Azul). Prova de 22/12: "conciliação" no Pesquisar não
 * achava nada; a busca só trazia registros. Aqui, as telas do menu com o nome de lá e as palavras que levam a elas, e os
 * cartões de Configurações (lib/navegacao/configuracoes, com os termos que a busca de Configurações já usa).
 *
 * A permissão de cada tela é a da rota (moduloDaRota, a mesma do portão da página) ou a ação própria (a do menu). Regra
 * pura, sem banco.
 */
import { moduloDaRota, pode, podeEntrarNoModulo, type Acao, type Permissoes } from "@/lib/permissoes";
import { permissaoDeModuloDesligado, type ModulosDesligados } from "@/lib/modulos/catalogo";
import { ITENS_CONFIGURACOES, hrefSecaoConfig, podeVerItemConfig } from "@/lib/navegacao/configuracoes";
import { abreTela } from "@/lib/navegacao/abre-tela";

export interface TelaBusca {
  rotulo: string;
  href: string;
  /** Onde fica (aparece embaixo do nome) */
  detalhe: string;
  /** Outras palavras que acham a tela */
  termos?: string[];
  /** Permissão própria (a do menu); sem ela, a da rota */
  modulo?: string;
  /** Outro módulo sem o qual a tela não abre */
  exige?: string;
  acao?: Acao;
  /** Só aparece para quem não vê esta outra tela, que mostra a mesma coisa */
  senao?: string;
}

const FIN = "Financeiro";
/** Uma lista só, com um nome só nos dois menus: quem não tem o Estoque a abre pelo Financeiro */
const TERMOS_NOTAS = ["notas recebidas", "NFS-e tomadas", "notas de serviço recebidas", "NF-e de compra", "XML de compra", "importar nota"];
export const TELAS_BUSCA: TelaBusca[] = [
  { rotulo: "Painel financeiro", href: "/financeiro", detalhe: FIN, termos: ["visão geral", "início", "saldo", "a receber e a pagar"], modulo: "financeiro" },
  { rotulo: "Contas a receber", href: "/financeiro/contas-receber", detalhe: FIN, termos: ["receitas", "cobrança", "boleto", "parcelas", "recebimento"], modulo: "financeiro", acao: "contasReceber" },
  { rotulo: "Nova receita", href: "/financeiro/contas-receber/nova", detalhe: FIN, termos: ["lançar receita", "nova cobrança"], modulo: "financeiro", acao: "contasReceber" },
  { rotulo: "Contas a pagar", href: "/financeiro/contas-pagar", detalhe: FIN, termos: ["despesas", "pagamento", "boletos a pagar"], modulo: "financeiro" },
  { rotulo: "Nova despesa", href: "/financeiro/contas-pagar/nova", detalhe: FIN, termos: ["lançar despesa"], modulo: "financeiro", acao: "fluxoCaixa" },
  { rotulo: "Folha do mês", href: "/financeiro/folha-do-mes", detalhe: FIN, termos: ["folha de pagamento", "salário", "vale", "adiantamento de salário", "fechar folha", "custo de pessoal"], modulo: "financeiro", acao: "folha" },
  { rotulo: "Extrato de movimentações", href: "/financeiro/extrato", detalhe: FIN, termos: ["lançamentos", "movimentações", "transferência"], modulo: "financeiro", acao: "fluxoCaixa" },
  { rotulo: "Fluxo de caixa", href: "/financeiro/fluxo-caixa", detalhe: FIN, termos: ["caixa", "saldo diário"], modulo: "financeiro", acao: "fluxoCaixa" },
  { rotulo: "Visão de competência", href: "/financeiro/competencia", detalhe: FIN, termos: ["competência", "vendas do mês"], modulo: "financeiro", acao: "fluxoCaixa" },
  { rotulo: "Contas financeiras", href: "/financeiro/contas-financeiras", detalhe: FIN, termos: ["conciliação", "conciliar", "conciliação bancária", "extrato bancário", "OFX", "banco", "cartão de crédito", "saldo"], modulo: "financeiro" },
  { rotulo: "Notas fiscais", href: "/financeiro/notas-fiscais", detalhe: FIN, termos: ["NFS-e", "nota fiscal", "emitir nota"], modulo: "financeiro", acao: "fiscal" },
  { rotulo: "Notas de compras", href: "/financeiro/notas-recebidas", detalhe: FIN, termos: TERMOS_NOTAS, modulo: "financeiro", senao: "/estoque/notas" },
  { rotulo: "Faturas", href: "/financeiro/faturas", detalhe: FIN, termos: ["faturamento", "fatura"], modulo: "financeiro" },
  { rotulo: "Inadimplentes", href: "/financeiro/relatorios/inadimplentes", detalhe: `${FIN} › Relatórios`, termos: ["devedores", "atrasados", "cobrança", "lembrete"], modulo: "financeiro", acao: "contasReceber" },
  { rotulo: "Relatórios financeiros", href: "/financeiro/relatorios", detalhe: FIN, termos: ["relatório", "análise"], modulo: "financeiro" },
  { rotulo: "DRE", href: "/financeiro/relatorios/dre", detalhe: `${FIN} › Relatórios`, termos: ["demonstrativo de resultado", "resultado", "lucro"], modulo: "financeiro" },
  { rotulo: "Categorias financeiras", href: "/financeiro/categorias", detalhe: FIN, termos: ["plano de contas", "categoria"], modulo: "financeiro" },
  { rotulo: "Centros de custo", href: "/financeiro/centros-custo", detalhe: FIN, termos: ["centro de custo"], modulo: "financeiro" },
  { rotulo: "Fornecedores", href: "/financeiro/fornecedores", detalhe: FIN, termos: ["fornecedor"], modulo: "financeiro" },
  { rotulo: "Histórico do financeiro", href: "/financeiro/historico", detalhe: FIN, termos: ["histórico", "auditoria", "quem fez"], modulo: "financeiro" },
  { rotulo: "Agendador de relatórios", href: "/financeiro/agendador", detalhe: FIN, termos: ["envio automático", "agendar relatório"], modulo: "financeiro" },
  { rotulo: "Fechamento do mês", href: "/financeiro/fechamento", detalhe: FIN, termos: ["contador", "fechamento"], modulo: "financeiro", acao: "fiscal" },
  { rotulo: "Ordens de serviço", href: "/ordens", detalhe: "Operações", termos: ["OS", "serviços"] },
  { rotulo: "Nova OS", href: "/ordens/nova", detalhe: "Operações", termos: ["nova ordem de serviço", "abrir OS"], modulo: "ordens", acao: "criar" },
  { rotulo: "Serviço já feito", href: "/ordens/ja-feita", detalhe: "Operações", termos: ["registrar serviço feito", "OS atrasada", "OS depois do serviço"], modulo: "ordens", acao: "criar", exige: "frivoIa" },
  { rotulo: "Agenda", href: "/calendario", detalhe: "Operações", termos: ["calendário", "visitas"] },
  { rotulo: "Orçamentos", href: "/orcamentos", detalhe: "Comercial", termos: ["vendas", "propostas"] },
  { rotulo: "Novo orçamento", href: "/orcamentos/novo", detalhe: "Comercial", termos: ["nova venda", "venda avulsa", "proposta"], modulo: "orcamentos", acao: "criar" },
  { rotulo: "Contratos", href: "/contratos", detalhe: "Comercial", termos: ["contrato de manutenção", "recorrente"] },
  { rotulo: "Clientes", href: "/clientes", detalhe: "Cadastros", termos: ["cliente", "cadastro de clientes"] },
  { rotulo: "Novo cliente", href: "/clientes/novo", detalhe: "Cadastros", termos: ["cadastrar cliente"], modulo: "clientes", acao: "criar" },
  { rotulo: "Equipamentos", href: "/equipamentos", detalhe: "Equipamentos", termos: ["ar-condicionado", "split"] },
  { rotulo: "PMOC", href: "/pmoc", detalhe: "Equipamentos", termos: ["plano de manutenção"] },
  { rotulo: "Estoque", href: "/estoque", detalhe: "Estoque", termos: ["saldos", "produtos em estoque"] },
  { rotulo: "Notas de compras", href: "/estoque/notas", detalhe: "Estoque", termos: TERMOS_NOTAS, modulo: "estoque" },
  { rotulo: "Pedidos de compra", href: "/compras/pedidos", detalhe: "Estoque", termos: ["compras", "pedido"] },
];

const norm = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

/** Todas as palavras da busca aparecem no nome ou nos termos; o nome que começa pela busca vem antes */
function pontos(rotulo: string, outros: readonly string[], q: string): number {
  const palavras = norm(q).split(/\s+/).filter(Boolean);
  if (!palavras.length) return 0;
  const nome = norm(rotulo);
  const tudo = [nome, ...outros.map(norm)].join(" | ");
  if (!palavras.every((p) => tudo.includes(p))) return 0;
  const frase = palavras.join(" ");
  if (nome.startsWith(frase)) return 3;
  if (nome.includes(frase)) return 2;
  return 1;
}

export interface QuemBuscaTela { permissoes: Permissoes | null | undefined; role?: string | null; /** O contador: consulta, e as telas de Nova, Importar e Configurações não abrem */ somenteLeitura?: boolean }

const abre = (href: string, quem: QuemBuscaTela) => abreTela(href, { permissoes: quem.permissoes, role: quem.role ?? undefined, somenteLeitura: quem.somenteLeitura });

function podeVerTela(t: TelaBusca, quem: QuemBuscaTela, desligados: ModulosDesligados | null | undefined): boolean {
  if (!abre(t.href, quem)) return false;
  const role = quem.role ?? undefined;
  const modulo = t.modulo ?? moduloDaRota(t.href);
  if (!modulo) return true;
  if (permissaoDeModuloDesligado(desligados, modulo, t.acao ?? "visualizar") || (t.exige && desligados?.has(t.exige))) return false;
  return t.acao ? pode(quem.permissoes, modulo, t.acao, role) : podeEntrarNoModulo(quem.permissoes, modulo, role);
}

export const LIMITE_TELAS = 5;

/** As telas que a busca acha e a pessoa pode abrir: as do menu e os cartões de Configurações */
export function telasDaBusca(q: string, quem: QuemBuscaTela, desligados: ModulosDesligados | null | undefined): { id: string; rotulo: string; detalhe: string; href: string }[] {
  const role = quem.role ?? undefined;
  const visiveis = TELAS_BUSCA.filter((t) => podeVerTela(t, quem, desligados));
  const menu = visiveis.filter((t) => !t.senao || !visiveis.some((o) => o.href === t.senao))
    .map((t) => ({ id: t.href, rotulo: t.rotulo, detalhe: t.detalhe, href: t.href, p: pontos(t.rotulo, t.termos ?? [], q) }));
  const config = ITENS_CONFIGURACOES.filter((i) => podeVerItemConfig(i, quem.permissoes, role))
    .filter((i) => { const m = i.modulo ?? moduloDaRota(i.href.split("#")[0]); return !m || !permissaoDeModuloDesligado(desligados, m, i.acao ?? "visualizar"); })
    .map((i) => ({ id: `config-${i.id}`, rotulo: i.label, detalhe: "Configurações", href: i.pagina ? i.href : hrefSecaoConfig(i.id), p: pontos(i.label, [i.dica, ...(i.termos ?? [])], q) }))
    .filter((t) => abre(t.href, quem));
  return [...menu, ...config]
    .filter((t) => t.p > 0)
    .sort((a, b) => b.p - a.p || a.rotulo.localeCompare(b.rotulo, "pt-BR"))
    .slice(0, LIMITE_TELAS)
    .map(({ p: _p, ...t }) => t);
}
