/** O item das Pendências "Cliente sem contato para receber relatório": a lista de clientes que ele abre, e a regra dos dois */
import type { Prisma } from "@prisma/client";
import { comEscopo } from "@/lib/escopo/proprios";
import { DIAS_PENDENCIA_SEM_CONTATO } from "@/lib/relatorio-envio/regras";

export const FILTRO_SEM_CONTATO_RELATORIO = "sem_contato";
/** Todos os cadastros, ativos ou não: o número conta o cliente pela OS concluída */
export const URL_CLIENTES_SEM_CONTATO_RELATORIO = `/clientes?relatorio=${FILTRO_SEM_CONTATO_RELATORIO}&perfil=todos&inativos=todos`;

/** As OS concluídas dos últimos dias da regra que esperam o envio do relatório, sem contato marcado para receber */
export const whereOsSemContatoRelatorio = (empresaId: string, agora: Date = new Date(), eo: Prisma.OrdemServicoWhereInput = {}): Prisma.OrdemServicoWhereInput =>
  comEscopo<Prisma.OrdemServicoWhereInput>({
    empresaId, status: "CONCLUIDA", dataConclusao: { gte: new Date(agora.getTime() - DIAS_PENDENCIA_SEM_CONTATO * 86_400_000) },
    atividades: { some: { status: "CONCLUIDA" } },
    relatorioEnvios: { none: {} },
    cliente: { comunicacaoPreferencias: { none: { tipo: "ORDENS", contato: { ativo: true } } } },
  }, eo);
