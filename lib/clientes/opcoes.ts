/**
 * Cobertura do operacional (VO-08): as opções de cliente dos filtros e seletores mostram o nome fantasia (sem ele, a
 * razão social), mas vinham na ordem da razão social do banco: "Academia Movimento", "Edifício Atrium Office",
 * "Casa & Estilo Móveis"... fora da ordem que a pessoa lê. Aqui a lista sai na ordem do nome que aparece.
 */
export interface ClienteDaOpcao {
  id: string;
  nome: string;
  nomeFantasia?: string | null;
}

export interface OpcaoCliente {
  value: string;
  label: string;
}

const COLACAO = new Intl.Collator("pt-BR", { sensitivity: "base", numeric: true });

/** As opções de cliente ({ value, label }) na ordem do nome exibido (o fantasia; sem ele, a razão social) */
export function opcoesDeClientes(clientes: readonly ClienteDaOpcao[]): OpcaoCliente[] {
  return clientes
    .map((c) => ({ value: c.id, label: c.nomeFantasia || c.nome }))
    .sort((a, b) => COLACAO.compare(a.label, b.label) || (a.value < b.value ? -1 : a.value > b.value ? 1 : 0));
}
