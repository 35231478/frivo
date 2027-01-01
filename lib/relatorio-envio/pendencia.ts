/** O item das Pendências "Cliente sem contato para receber relatório": a lista de clientes que ele abre, e a regra dos dois */
import type { Prisma } from "@prisma/client";
import { comEscopo } from "@/lib/escopo/proprios";
import { CONTATO_DO_CLIENTE_INTEIRO } from "@/lib/portal/avisos-local";
import { DIAS_PENDENCIA_SEM_CONTATO } from "@/lib/relatorio-envio/regras";

export const FILTRO_SEM_CONTATO_RELATORIO = "sem_contato";
/** Todos os cadastros, ativos ou não: o número conta o cliente pela OS concluída */
export const URL_CLIENTES_SEM_CONTATO_RELATORIO = `/clientes?relatorio=${FILTRO_SEM_CONTATO_RELATORIO}&perfil=todos&inativos=todos`;

const vazio = (campo: "email" | "celular") => [{ [campo]: null }, { [campo]: "" }];
const principalSem = (campo: "email" | "whatsapp"): Prisma.ClienteWhereInput => ({ contatosCliente: { none: { ativo: true, principal: true, ...CONTATO_DO_CLIENTE_INTEIRO, [campo]: { not: "" } } } });

/**
 * Ninguém marcado e nada a usar no lugar: sem celular nem e-mail, no contato principal e no cadastro. Com qualquer um
 * deles o relatório tem para onde ir (destinatariosDoRelatorio), e não há pendência.
 */
const CLIENTE_SEM_DESTINO: Prisma.ClienteWhereInput = {
  comunicacaoPreferencias: { none: { tipo: "ORDENS", contato: { ativo: true } } },
  AND: [
    { OR: vazio("celular") }, principalSem("whatsapp"),
    { OR: [{ emailReceberRelatorios: false }, { AND: [{ OR: vazio("email") }, principalSem("email")] }] },
  ],
};

/** As OS concluídas dos últimos dias da regra que esperam o envio do relatório, sem para onde mandar */
export const whereOsSemContatoRelatorio = (empresaId: string, agora: Date = new Date(), eo: Prisma.OrdemServicoWhereInput = {}): Prisma.OrdemServicoWhereInput =>
  comEscopo<Prisma.OrdemServicoWhereInput>({
    empresaId, status: "CONCLUIDA", dataConclusao: { gte: new Date(agora.getTime() - DIAS_PENDENCIA_SEM_CONTATO * 86_400_000) },
    atividades: { some: { status: "CONCLUIDA" } },
    relatorioEnvios: { none: {} },
    cliente: CLIENTE_SEM_DESTINO,
  }, eo);
