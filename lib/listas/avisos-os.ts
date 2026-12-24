/**
 * As OS de um aviso do sino ou das Pendências (`/ordens?aviso=…`): a lista abre com exatamente as OS que o número contou.
 * Antes o aviso com mais de uma OS abria só a mais nova delas, ou uma lista maior que o número. As regras são as mesmas da
 * contagem: o aceite (lib/os/aceite-server), o orçamento a fazer (lib/orcamentos/pendencia) e o pedido do cliente
 * (lib/pedido-cliente/server, que devolve os ids: lib/listas/filtros-server). Regras puras.
 */
import type { Prisma } from "@prisma/client";
import { NOTA_BAIXA_ACEITE } from "@/lib/alertas/sino";
import { FILTRO_AVISO_CHEGADA, ROTULO_PENDENCIA_AVISO_CHEGADA } from "@/lib/os/aviso-chegada";

export const AVISO_PEDIDO_PARADO = "pedido-parado";

const naoVisto = { situacao: "CONFIRMADO" as const, vistoEm: null };
const DE_PE = { status: { not: "CANCELADA" as const } };

const AVISOS: Record<string, { rotulo: string; where?: (agora: Date) => Prisma.OrdemServicoWhereInput }> = {
  [FILTRO_AVISO_CHEGADA]: { rotulo: ROTULO_PENDENCIA_AVISO_CHEGADA },
  [AVISO_PEDIDO_PARADO]: { rotulo: "Pedido do cliente atrasado" },
  ressalva: { rotulo: "Ressalva do cliente não vista", where: () => ({ ...DE_PE, aceite: { is: { ...naoVisto, ressalva: { not: null } } } }) },
  "nota-baixa": { rotulo: "Avaliação baixa não vista", where: () => ({ ...DE_PE, aceite: { is: { ...naoVisto, ressalva: null, avaliacao: { gte: 1, lte: NOTA_BAIXA_ACEITE } } } }) },
  confirmado: { rotulo: "Confirmação do cliente não vista", where: () => ({ ...DE_PE, aceite: { is: { ...naoVisto, ressalva: null, OR: [{ avaliacao: null }, { avaliacao: { gt: NOTA_BAIXA_ACEITE } }] } } }) },
  "orcamento-no-prazo": { rotulo: "Orçamento a fazer no prazo", where: (agora) => ({ ...DE_PE, pendenciaOrcamento: { is: { situacao: "ABERTA", prazoEm: { gte: agora } } } }) },
  "orcamento-vencido": { rotulo: "Orçamento a fazer com prazo vencido", where: (agora) => ({ ...DE_PE, pendenciaOrcamento: { is: { situacao: "ABERTA", prazoEm: { lt: agora } } } }) },
};

export type AvisoDaLista = "ressalva" | "nota-baixa" | "confirmado" | "orcamento-no-prazo" | "orcamento-vencido" | typeof AVISO_PEDIDO_PARADO;
/** O endereço da lista de um aviso (sem recorte de período: a OS antiga também conta) */
export const urlDoAvisoOs = (aviso: AvisoDaLista) => `/ordens?aviso=${aviso}&periodo=todos`;

const aviso = (v: string | null | undefined) => (v && Object.hasOwn(AVISOS, v) ? AVISOS[v] : null);
/** O nome do filtro na etiqueta da lista; valor desconhecido = null (a lista abre sem ele) */
export const rotuloDoAvisoOs = (v: string | null | undefined): string | null => aviso(v)?.rotulo ?? null;
export const whereDoAvisoOs = (v: string | null | undefined, agora: Date): Prisma.OrdemServicoWhereInput | null => aviso(v)?.where?.(agora) ?? null;
