import type { Requisito } from "@/lib/cadastros/registro";
import type { EntidadeImportacao } from "@/lib/importacao/entidades";

// Fora de lib/importacao/entidades para o alto das listas saber quem baixa a planilha sem levar junto as colunas, os
// modelos e as validações da importação inteira (~80 KB com gzip na lista de clientes)

/**
 * Baixar a planilha (exportar): ver o módulo da lista (tela e servidor usam esta tabela). Produtos e
 * serviços moram em Configurações; fornecedores, no Financeiro (ou Configurações); clientes, em Clientes.
 */
export const PERMISSOES_EXPORTACAO: Record<EntidadeImportacao, Requisito> = {
  clientes: [["clientes", "visualizar"]],
  unidades: [["clientes", "visualizar"]],
  contatos: [["clientes", "visualizar"]],
  equipamentos: [["equipamentos", "visualizar"]],
  fornecedores: [["financeiro", "visualizar"], ["configuracoes", "visualizar"]],
  servicos: [["configuracoes", "visualizar"]],
  produtos: [["configuracoes", "visualizar"]],
  estoque: [["estoque", "visualizar"]],
  // Dados pessoais (CPF, telefone, endereço) saindo do sistema: só quem gerencia a equipe
  colaboradores: [["equipes", "gerenciar"]],
  veiculos: [["veiculos", "visualizar"]],
  // Contratos e PMOC: a planilha só cadastra (não há "baixar os cadastrados")
  contratos: [["contratos", "visualizar"]],
  pmocs: [["pmoc", "visualizar"]],
  // Receitas: a planilha só lança (a lista tem o Exportar dela); a mesma permissão de criar conta a receber
  receitas: [["financeiro", "contasReceber"]],
  // Despesas: só lança; a mesma permissão de criar conta a pagar (o botão Nova despesa)
  despesas: [["financeiro", "fluxoCaixa"]],
  // Plano de categorias e centros de custo: quem lê o cadastro (Configurações); contas financeiras: a lista do Financeiro
  // (os mesmos "listar" do registro; escritos aqui para o alto das listas não trazer o registro inteiro. Teste: velocidade-telas-ui)
  "categorias-financeiras": null,
  "centros-custo": null,
  "contas-bancarias": [["financeiro", "visualizar"], ["configuracoes", "visualizar"]],
};
