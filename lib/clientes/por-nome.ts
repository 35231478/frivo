/**
 * O cliente pelo NOME, para a planilha do sistema anterior que não traz o CNPJ/CPF (contas a receber, equipamentos,
 * contratos…): vale o nome do cadastro e, sem ele, o nome fantasia. Nome de dois clientes não identifica nenhum.
 */
import { digitos } from "@/lib/documento";
import { chaveNome } from "@/lib/importacao/motor";

export type ClienteComNome = { id: string; nome: string; nomeFantasia?: string | null; cpfCnpj: string | null };

export function clientesPeloNome(clientes: readonly ClienteComNome[]): { docs: Map<string, string>; ambiguos: Map<string, string> } {
  const doNome = new Map<string, ClienteComNome[]>();
  const por = (nome: string | null | undefined, c: ClienteComNome) => { const k = chaveNome(nome ?? ""); if (k) doNome.set(k, [...(doNome.get(k) ?? []), c]); };
  for (const c of clientes) por(c.nome, c);
  const nomes = new Set(doNome.keys());
  for (const c of clientes) if (!nomes.has(chaveNome(c.nomeFantasia ?? ""))) por(c.nomeFantasia, c);
  const docs = new Map<string, string>(), ambiguos = new Map<string, string>();
  for (const [k, cs] of doNome) {
    if (cs.length > 1) ambiguos.set(k, String(cs.length));
    else if (digitos(cs[0].cpfCnpj ?? "")) docs.set(k, digitos(cs[0].cpfCnpj ?? ""));
  }
  return { docs, ambiguos };
}
