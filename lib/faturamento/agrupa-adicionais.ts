/**
 * "Agrupa adicionais na fatura": os orçamentos aprovados do cliente ainda não faturados entram na fatura
 * única do mês (lib/faturamento/medicao-contrato-server.ts).
 *
 * A opção está saindo do cliente e indo para o contrato (pedido do Edione, 07/12). Enquanto o contrato não
 * tiver o campo preenchido (nulo: contrato de antes, ou a tela do contrato ainda sem a opção), vale o valor
 * do cliente, e nada muda para quem já usa.
 */

/** O valor de um contrato: o dele quando preenchido; nulo, o do cliente */
export function agrupaAdicionaisDoContrato(
  contrato: { agrupaAdicionais?: boolean | null },
  cliente: { agrupaAdicionais: boolean },
): boolean {
  return contrato.agrupaAdicionais ?? cliente.agrupaAdicionais;
}

/**
 * A fatura única junta os contratos do cliente: agrupa quando algum deles agrupa. Sem contrato na lista,
 * vale o cliente.
 */
export function agrupaAdicionaisNaFatura(
  contratos: { agrupaAdicionais?: boolean | null }[],
  cliente: { agrupaAdicionais: boolean },
): boolean {
  if (contratos.length === 0) return cliente.agrupaAdicionais;
  return contratos.some((ct) => agrupaAdicionaisDoContrato(ct, cliente));
}
