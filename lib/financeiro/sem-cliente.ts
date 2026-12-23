import { nomeExibido } from "@/lib/clientes/nome-exibido";

/**
 * A receita sem cliente (opcional na entrada criada pela conciliação, como no Conta Azul e como o fornecedor da
 * despesa): o traço no lugar do nome, igual ao da despesa sem fornecedor. Cobrar, emitir boleto e mandar lembrete
 * pedem o cliente: a pessoa informa no Editar do lançamento.
 */
export const SEM_CLIENTE = "—";
export const MSG_SEM_CLIENTE = "Esta receita não tem cliente. Informe o cliente no Editar.";

export const nomeDoCliente = (c: { nome: string; nomeFantasia?: string | null } | null | undefined): string => (c ? nomeExibido(c) : SEM_CLIENTE);
