/**
 * Os nomes no formulário do cadastro (23/12, como no Conta Azul): na empresa, o nome fantasia vem primeiro e é obrigatório;
 * a razão social fica em Informações fiscais. No banco nada muda: "nome" é a razão social (a da nota) e "nomeFantasia", o
 * nome de exibição. Na pessoa física, "nome" é o nome completo. Regras puras, com teste.
 */
export interface NomesDoCadastro { nome?: string | null; nomeFantasia?: string | null }
const limpo = (v: string | null | undefined) => (v ?? "").trim();
export const ehPessoaFisica = (tipoPessoa: string | null | undefined) => tipoPessoa === "FISICA";

/**
 * Como os dois nomes gravados aparecem no formulário: a empresa sem fantasia mostra a razão social no lugar dele.
 * Sem documento e com os dois nomes iguais, a razão social é a cópia feita por nomesParaGravar: aparece vazia, senão
 * trocar o fantasia deixava o nome antigo na nota. Com documento, a igualdade pode ser a razão social de verdade: fica.
 */
export function nomesNoFormulario(tipoPessoa: string, c: NomesDoCadastro & { cpfCnpj?: string | null }) {
  if (ehPessoaFisica(tipoPessoa)) return { nome: c.nome ?? "", nomeFantasia: c.nomeFantasia ?? "" };
  if (!limpo(c.cpfCnpj) && limpo(c.nome) && limpo(c.nome) === limpo(c.nomeFantasia)) return { nome: "", nomeFantasia: limpo(c.nomeFantasia) };
  return { nome: c.nome ?? "", nomeFantasia: limpo(c.nomeFantasia) || limpo(c.nome) };
}

/**
 * O que grava: sem razão social, o fantasia vale pelos dois. `original`: o cadastro que tinha só a razão social e não mudou
 * de nome continua sem fantasia (salvar outro campo não mexe nos nomes).
 */
export function nomesParaGravar(tipoPessoa: string, v: NomesDoCadastro, original?: NomesDoCadastro | null) {
  const nome = limpo(v.nome), fantasia = limpo(v.nomeFantasia);
  if (ehPessoaFisica(tipoPessoa)) return { nome, nomeFantasia: fantasia };
  const semFantasia = !!original && !limpo(original.nomeFantasia) && fantasia === limpo(original.nome);
  return { nome: nome || fantasia, nomeFantasia: semFantasia ? "" : fantasia };
}

/** A pessoa trocou o tipo com um nome já digitado: ele acompanha, para o campo obrigatório não aparecer vazio */
export function nomesAoTrocarTipo(tipoNovo: string, v: NomesDoCadastro): { nome: string; nomeFantasia: string } | null {
  const nome = limpo(v.nome), fantasia = limpo(v.nomeFantasia);
  if (ehPessoaFisica(tipoNovo)) return !nome && fantasia ? { nome: fantasia, nomeFantasia: "" } : null;
  return !fantasia && nome ? { nome: "", nomeFantasia: nome } : null;
}
