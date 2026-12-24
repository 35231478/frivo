/**
 * O aviso do "Cheguei" que não saiu (lib/os/aviso-chegada), lado do banco: os da OS (Resumo), a contagem do painel
 * de Pendências e o "Ciente" do escritório. Empresa sempre da sessão.
 */
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { avisosQuePedemAcao, EVENTO_CHEGADA, STATUS_AVISO_NAO_SAIU, type AvisoChegadaNaoSaiu } from "@/lib/os/aviso-chegada";

const SELECT = { id: true, evento: true, avisoStatus: true, avisoDetalhe: true, registradoEm: true, atividade: { select: { titulo: true, ordemServicoId: true } } } as const;

const whereBase = (empresaId: string, os: Prisma.OrdemServicoWhereInput): Prisma.AtividadeAvisoWhereInput => ({
  empresaId, evento: EVENTO_CHEGADA, avisoStatus: { in: [...STATUS_AVISO_NAO_SAIU] }, avisoCienteEm: null,
  atividade: { ordemServico: { empresaId, ...os } },
});

/** Os avisos desta OS que pedem ação (os mais recentes primeiro) */
export async function avisosChegadaDaOs(empresaId: string, osId: string): Promise<AvisoChegadaNaoSaiu[]> {
  const linhas = await prisma.atividadeAviso.findMany({ where: whereBase(empresaId, { id: osId }), select: SELECT, orderBy: { registradoEm: "desc" } });
  return avisosQuePedemAcao(linhas);
}

export const SEM_AVISOS_CHEGADA = { avisosChegada: 0, avisoChegadaOsId: null as string | null };

/**
 * Painel de Pendências: quantas OS têm aviso do "Cheguei" que não saiu e ninguém marcou "Ciente" (e a mais recente,
 * para o toque). `escopoOs` = o "Ver só os próprios" de quem pergunta.
 */
export async function contarAvisosChegada(empresaId: string, escopoOs: Prisma.OrdemServicoWhereInput = {}): Promise<typeof SEM_AVISOS_CHEGADA> {
  const os = await osComAvisoChegada(empresaId, escopoOs);
  return { avisosChegada: os.length, avisoChegadaOsId: os[0] ?? null };
}

/** As OS com o aviso que não saiu e sem "Ciente", a mais recente primeiro (o número das Pendências e a lista que ele abre) */
export async function osComAvisoChegada(empresaId: string, escopoOs: Prisma.OrdemServicoWhereInput = {}): Promise<string[]> {
  const linhas = await prisma.atividadeAviso.findMany({ where: whereBase(empresaId, escopoOs), select: SELECT, orderBy: { registradoEm: "desc" } });
  const porId = new Map(linhas.map((l) => [l.id, l.atividade.ordemServicoId]));
  return [...new Set(avisosQuePedemAcao(linhas).map((a) => porId.get(a.id)!))];
}

/**
 * "Ciente": o escritório viu que o cliente não foi avisado (ligou, resolveu o cadastro). Marca todos os avisos da OS
 * que pedem ação e deixa no histórico. null = OS não é da empresa; 0 = nada a marcar.
 */
export async function marcarAvisosChegadaCiente(empresaId: string, osId: string, usuarioId: string): Promise<number | null> {
  const os = await prisma.ordemServico.findFirst({ where: { id: osId, empresaId }, select: { id: true } });
  if (!os) return null;
  const ids = (await avisosChegadaDaOs(empresaId, osId)).map((a) => a.id);
  if (!ids.length) return 0;
  return prisma.$transaction(async (tx) => {
    const { count } = await tx.atividadeAviso.updateMany({ where: { id: { in: ids }, empresaId, avisoCienteEm: null }, data: { avisoCienteEm: new Date(), avisoCientePorId: usuarioId } });
    if (count) {
      await tx.osHistorico.create({
        data: { ordemServicoId: osId, usuarioId, acao: "Aviso de chegada não enviado: ciente", detalhes: count === 1 ? "1 aviso ao cliente que não saiu" : `${count} avisos ao cliente que não saíram` },
      });
    }
    return count;
  });
}
