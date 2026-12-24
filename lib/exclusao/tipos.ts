import type { Acao } from "@/lib/permissoes";

/**
 * CE-01: o que se cria e não tinha como apagar. Aqui ficam os registros que NÃO são cadastro padronizado (esses usam o
 * Excluir do CadastroPadrao). A regra é a mesma da casa: sem uso, exclui de vez; em uso, diz onde e o caminho é
 * inativar ou cancelar. Sem Prisma: a tela e o servidor leem daqui.
 */
export const TIPOS_EXCLUIVEIS = {
  contrato: { singular: "contrato", feminino: false, modulo: "contratos", acao: "excluir", saida: "cancele ou encerre" },
  orcamento: { singular: "orçamento", feminino: false, modulo: "orcamentos", acao: "excluir", saida: "cancele" },
  obra: { singular: "obra", feminino: true, modulo: "projetos", acao: "excluir", saida: "inative" },
  pmoc: { singular: "PMOC", feminino: false, modulo: "pmoc", acao: "excluir", saida: "inative" },
  equipamento: { singular: "equipamento", feminino: false, modulo: "equipamentos", acao: "excluir", saida: "inative" },
  equipe: { singular: "equipe", feminino: true, modulo: "equipes", acao: "excluir", saida: "inative" },
  colaborador: { singular: "colaborador", feminino: false, modulo: "equipes", acao: "excluir", saida: "inative" },
  veiculo: { singular: "veículo", feminino: false, modulo: "veiculos", acao: "excluir", saida: "inative" },
  formulario: { singular: "formulário", feminino: false, modulo: "configuracoes", acao: "gerenciar", saida: "arquive" },
  "checklist-veiculo": { singular: "modelo de checklist", feminino: false, modulo: "configuracoes", acao: "gerenciar", saida: "inative" },
  "checklist-equipamento": { singular: "modelo de checklist", feminino: false, modulo: "configuracoes", acao: "gerenciar", saida: "inative" },
  "regra-comissao": { singular: "regra de comissão", feminino: true, modulo: "desempenho", acao: "gerenciar", saida: "inative" },
  "pedido-compra": { singular: "pedido de compra", feminino: false, modulo: "compras", acao: "gerenciar", saida: "cancele" },
} as const satisfies Record<string, { singular: string; feminino: boolean; modulo: string; acao: Acao; saida: string }>;

export type TipoExcluivel = keyof typeof TIPOS_EXCLUIVEIS;
export const ehTipoExcluivel = (t: string): t is TipoExcluivel => Object.prototype.hasOwnProperty.call(TIPOS_EXCLUIVEIS, t);

/** O que a tela recebe antes de perguntar */
export type PreviaExclusao = { podeExcluir: boolean; motivo: string | null; /** O que sai junto (ex.: a entrada no estoque e as contas da compra) */ leva?: string | null; /** O que continua (ex.: a NF da compra), em frase pronta */ fica?: string | null };
