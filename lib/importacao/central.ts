import { URL_IMPORTAR_DESPESAS } from "@/lib/importacao/despesas";
import { ENTIDADES_IMPORTACAO, MODULO_DA_IMPORTACAO, PERMISSOES_IMPORTACAO, type EntidadeImportacao } from "@/lib/importacao/entidades";
import { URL_IMPORTAR_RECEITAS } from "@/lib/importacao/receitas";
import type { Acao } from "@/lib/permissoes";

/**
 * Configurações › Importar dados: o caminho de TODAS as planilhas numa tela só (o "Importar dados" do Conta Azul). Cada
 * uma continua também no seu cadastro. Toda entidade nova do motor de importação aparece aqui: a que não estiver em um
 * grupo cai em "Outros".
 */
export interface PlanilhaCentral { entidade: EntidadeImportacao; /** A que tem página própria abre a página */ href?: string }
export interface GrupoCentral { titulo: string; planilhas: PlanilhaCentral[] }

const HREF: Partial<Record<EntidadeImportacao, string>> = { receitas: URL_IMPORTAR_RECEITAS, despesas: URL_IMPORTAR_DESPESAS };
const GRUPOS: { titulo: string; entidades: EntidadeImportacao[] }[] = [
  { titulo: "Clientes", entidades: ["clientes", "unidades", "contatos", "equipamentos"] },
  { titulo: "Produtos, serviços e estoque", entidades: ["produtos", "servicos", "estoque", "fornecedores"] },
  { titulo: "Financeiro", entidades: ["categorias-financeiras", "centros-custo", "contas-bancarias", "receitas", "despesas"] },
  { titulo: "Equipe e frota", entidades: ["colaboradores", "veiculos"] },
  { titulo: "Contratos", entidades: ["contratos", "pmocs"] },
];

export function planilhasDaCentral(pode: (modulo: string, acao: Acao) => boolean, temModulo: (modulo: string) => boolean): GrupoCentral[] {
  // A mesma regra de temRequisito (lib/importacao/servidor): sem exigência, qualquer pessoa logada
  const libera = (e: EntidadeImportacao) => (PERMISSOES_IMPORTACAO[e].criar?.some(([m, a]) => pode(m, a)) ?? true) && (!MODULO_DA_IMPORTACAO[e] || temModulo(MODULO_DA_IMPORTACAO[e]!));
  const agrupadas = new Set(GRUPOS.flatMap((g) => g.entidades));
  return [...GRUPOS, { titulo: "Outros", entidades: ENTIDADES_IMPORTACAO.filter((e) => !agrupadas.has(e)) }]
    .map((g) => ({ titulo: g.titulo, planilhas: g.entidades.filter(libera).map((entidade) => ({ entidade, ...(HREF[entidade] && { href: HREF[entidade] }) })) }))
    .filter((g) => g.planilhas.length > 0);
}
