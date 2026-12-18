/**
 * CO-02 (decisão do Edione): o lead do site conta como CONVERTIDO quando gerou contrato OU OS. O lead é um orçamento
 * comum, que não muda de status ao virar contrato ou OS (só a proposta de contrato vira "Convertida"); por isso a
 * conversão é lida dos vínculos: o contrato que nasceu dele (`contratoGerado`), a OS gerada (`osGerada`) ou uma OS
 * vinculada (`ordensServico`), os mesmos de "Gerar OS". Descartado (Cancelado) não conta como convertido.
 *
 * Com isso os filtros Rascunho, Em andamento e Convertido da tela "Leads do site" não se cruzam.
 */
export const LEAD_COM_CONVERSAO = {
  OR: [{ contratoGerado: { isNot: null } }, { osGerada: { isNot: null } }, { ordensServico: { some: {} } }],
};
const SEM_CONVERSAO = { contratoGerado: { is: null }, osGerada: { is: null }, ordensServico: { none: {} } };

export const WHERE_LEAD_CONVERTIDO = {
  OR: [{ status: "CONVERTIDA" }, { AND: [{ status: { not: "CANCELADO" } }, LEAD_COM_CONVERSAO] }],
};

/**
 * O que a conversão acrescenta ao filtro da tela (o status de cada filtro fica na tela): Rascunho e Em andamento
 * deixam de fora o que já gerou contrato ou OS; Convertido pega a proposta convertida e o que gerou contrato ou OS.
 */
export function conversaoDoFiltroLead(filtro: string): Record<string, unknown> {
  if (filtro === "aguardando" || filtro === "andamento") return SEM_CONVERSAO;
  if (filtro === "convertido") return WHERE_LEAD_CONVERTIDO;
  return {};
}

/** A situação que a lista mostra: "CONVERTIDA" quando gerou contrato ou OS (fora os descartados) */
export function statusDoLead(o: { status: string; contratoGerado?: { id: string } | null; osGerada?: { id: string } | null; _count?: { ordensServico: number } }) {
  if (o.status === "CANCELADO") return o.status;
  return o.contratoGerado || o.osGerada || (o._count?.ordensServico ?? 0) > 0 ? "CONVERTIDA" : o.status;
}
