/**
 * A planilha de clientes com o mesmo CNPJ em várias linhas (uma por endereço): a linha repetida vira local do cliente,
 * na planilha de locais, montada na própria tela. Puro, sem banco.
 */
import { chaveNome } from "@/lib/importacao/motor";

/** O motivo da linha de cliente que repete o documento de outra: o número da primeira */
export const MESMO_DOCUMENTO = /^Repete a linha (\d+) \(mesmo CNPJ\/CPF\)/;
const COLUNAS = ["cnpj_cpf", "nome", "cep", "endereco", "numero", "complemento", "bairro", "cidade", "estado", "telefone", "observacoes"] as const;

/**
 * O local da linha repetida. O nome é o que a distingue da primeira: o nome fantasia, o nome ou o endereço. Sem nada
 * disso, "Local da linha 48", para a pessoa corrigir na conferência.
 */
export function localDaLinha(linha: number, v: Record<string, string>, primeira: Record<string, string> = {}): Record<string, string> {
  const difere = (c: string) => v[c]?.trim() && chaveNome(v[c]) !== chaveNome(primeira[c] ?? "") && chaveNome(v[c]) !== chaveNome(primeira.nome ?? "");
  const endereco = [v.endereco, v.numero].map((x) => x?.trim()).filter(Boolean).join(", ");
  const nome = difere("nome_fantasia") ? v.nome_fantasia : difere("nome") ? v.nome : endereco || `Local da linha ${linha}`;
  return { ...Object.fromEntries(COLUNAS.map((c) => [c, v[c]?.trim() ?? ""])), nome: nome.trim() };
}

/** A planilha de locais (CSV), no formato que a importação lê. Dois com o mesmo nome no cliente ganham um número */
export function planilhaDeLocais(locais: readonly Record<string, string>[]): string {
  const usados = new Set<string>();
  const celula = (t: string) => `"${t.replace(/"/g, '""')}"`;
  const linhas = locais.map((l) => {
    let nome = l.nome;
    for (let i = 2; usados.has(`${l.cnpj_cpf}|${chaveNome(nome)}`); i++) nome = `${l.nome} ${i}`;
    usados.add(`${l.cnpj_cpf}|${chaveNome(nome)}`);
    return COLUNAS.map((c) => celula(c === "nome" ? nome : l[c] ?? "")).join(";");
  });
  return [COLUNAS.join(";"), ...linhas].join("\r\n");
}
