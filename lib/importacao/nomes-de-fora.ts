/**
 * MUDAR DE SISTEMA: como o Conta Azul e o Field Control chamam cada coluna nas planilhas que exportam. O arquivo entra
 * sem ligar coluna à mão. Os nomes vão no fim dos apelidos: o do modelo do Frivo e o que já valia continuam na frente.
 * Conta Azul: os títulos da central de ajuda dele. Field Control: os da lista de cada tela.
 */
import type { ColunaImportacao, DefImportacao } from "@/lib/importacao/motor";
import { nomeDaColuna } from "@/lib/importacao/nome-coluna";

export const NOMES_DE_FORA: Record<string, Record<string, string[]>> = {
  clientes: {
    nome: ["razao_social_nome", "nome_ou_razao_social"], cnpj_cpf: ["cnpj_cpf_id_estrangeiro"], email: ["e_mail_principal"], telefone: ["telefone_principal"], contato: ["nome_de_contato"],
    situacao: ["status_situacao"],
  },
  fornecedores: {
    nome: ["razao_social_nome", "nome_ou_razao_social"], cnpj_cpf: ["cnpj_cpf_id_estrangeiro"], email: ["e_mail_principal"], telefone: ["telefone_principal"], situacao: ["status_situacao"],
  },
  equipamentos: {
    modelo: ["nome_do_modelo"], unidade: ["localizacao"], nome: ["equipamento", "nome_do_equipamento"],
    capacidade: ["capacidade_btus", "capacidade_btu_h", "capacidade_em_btu", "capacidade_em_btus", "btu_h", "capacidade_tr"],
  },
  servicos: { codigo_municipal: ["cod_servico_municipal", "codigo_servico_municipal", "cod_municipal"] },
  despesas: { fornecedor: ["cnpj_do_fornecedor", "cpf_cnpj_do_fornecedor", "cnpj_cpf_do_fornecedor"] },
  colaboradores: { cpf: ["cpf_cnpj", "cnpj_cpf"] },
  contratos: { periodicidade: ["frequencia"], descricao_servicos: ["objeto", "objeto_do_contrato"] },
};

export function comNomesDeFora(def: DefImportacao): DefImportacao {
  const nomes = NOMES_DE_FORA[def.entidade];
  if (!nomes) return def;
  const juntar = (c: ColunaImportacao) => (nomes[c.chave] ? { ...c, apelidos: [...(c.apelidos ?? []), ...nomes[c.chave]] } : c);
  return { ...def, colunas: def.colunas.map(juntar), ...(def.colunasLidas && { colunasLidas: def.colunasLidas.map(juntar) }) };
}

/**
 * O que faz falta no cadastro quando a planilha não traz coluna para ele: cada grupo vale com uma das colunas. O nome da
 * coluna que ninguém reconheceu some numa lista; este aviso diz o DADO que não vai entrar, antes de gravar.
 */
const FAZEM_FALTA: Record<string, string[][]> = {
  clientes: [["cnpj_cpf"], ["email"], ["telefone", "celular"]],
  fornecedores: [["cnpj_cpf"], ["email"], ["telefone"]],
  contatos: [["telefone", "whatsapp"], ["email"]],
  equipamentos: [["marca"], ["modelo"], ["numero_serie", "patrimonio"], ["ambiente", "nome"], ["capacidade"]],
  colaboradores: [["telefone"], ["email"], ["tipos_os"]],
  servicos: [["valor_padrao"]],
  produtos: [["valor_padrao"]],
  contratos: [["valor_mensal"], ["periodicidade"], ["dia_vencimento"]],
};
/** Só quando sobrou coluna na planilha: na que não tem o dado, não há o que ligar. Devolve o nome da 1ª coluna de cada grupo */
export function semColunaLigada(def: Pick<DefImportacao, "entidade" | "colunas">, ligadas: Record<string, string | null>, ignoradas: readonly string[]): string[] {
  if (!ignoradas.length) return [];
  const tem = new Set(def.colunas.map((c) => c.chave));
  return (FAZEM_FALTA[def.entidade] ?? []).map((g) => g.filter((k) => tem.has(k))).filter((g) => g.length && !g.some((k) => ligadas[k])).map((g) => nomeDaColuna(def.colunas.find((c) => c.chave === g[0])!.titulo));
}
