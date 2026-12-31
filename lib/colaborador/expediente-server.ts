/** O expediente dos colaboradores no banco (a regra: lib/colaborador/expediente). Tudo por empresa. */
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { MOTIVO_REABERTA, PAUSAS_DO_ANDAMENTO, retomadaDaReabertura } from "@/lib/pausas/regras";
import { jornadaDaEmpresa } from "@/lib/atendimento/prazo-server";
import { ehFeriado } from "@/lib/atendimento/prazo";
import { chaveDiaBR } from "@/lib/fuso";
import {
  LIMITE_EM_SERVICO_MS, SELECT_EXPEDIENTE, emServico, expedienteAgora, situacaoDoExpediente,
  type ExpedienteNoAparelho, type QuemTrabalha, type SituacaoExpediente, type VisitaEmServico,
} from "@/lib/colaborador/expediente";

const SELECT_VISITA = {
  tecnicoId: true, tecnicosEquipe: { select: { tecnicoId: true } }, iniciadaEm: true, concluidaEm: true,
  pausas: PAUSAS_DO_ANDAMENTO,
  avisosCliente: { orderBy: { registradoEm: "desc" }, take: 1, select: { registradoEm: true } },
} satisfies Prisma.AtividadeOsSelect;

/** As visitas que podem estar em curso perto da hora: começadas, ou com o "A caminho" ou o "Cheguei", nas últimas horas */
async function visitasEmCurso(empresaId: string, quando: Date, tecnicoId?: string): Promise<Map<string, VisitaEmServico[]>> {
  const desde = new Date(quando.getTime() - LIMITE_EM_SERVICO_MS);
  const linhas = await prisma.atividadeOs.findMany({
    where: {
      empresaId, status: { not: "CANCELADA" },
      AND: [
        { OR: [{ iniciadaEm: { gte: desde } }, { pausas: { some: { motivo: MOTIVO_REABERTA, fim: { gte: desde } } } }, { avisosCliente: { some: { registradoEm: { gte: desde } } } }] },
        { OR: [{ concluidaEm: null }, { concluidaEm: { gt: desde } }] },
        ...(tecnicoId ? [{ OR: [{ tecnicoId }, { tecnicosEquipe: { some: { tecnicoId } } }] }] : []),
      ],
    },
    select: SELECT_VISITA,
  });
  const mapa = new Map<string, VisitaEmServico[]>();
  for (const a of linhas) {
    const v = { iniciadaEm: a.iniciadaEm, retomadaEm: retomadaDaReabertura(a.iniciadaEm, a.pausas), concluidaEm: a.concluidaEm, pausada: a.pausas.some((p) => !p.fim), ultimoToqueEm: a.avisosCliente[0]?.registradoEm ?? null };
    for (const id of new Set([a.tecnicoId, ...a.tecnicosEquipe.map((t) => t.tecnicoId)])) if (id) mapa.set(id, [...(mapa.get(id) ?? []), v]);
  }
  return mapa;
}

/** A situação de cada colaborador na hora. As visitas só são lidas quando alguém está fora da jornada. */
export async function expedienteDosColaboradores(empresaId: string, pessoas: ({ id: string } & QuemTrabalha)[], quando: Date): Promise<Map<string, SituacaoExpediente>> {
  const comercial = await jornadaDaEmpresa(prisma, empresaId);
  const pela = new Map(pessoas.map((p) => [p.id, situacaoDoExpediente(p, comercial, quando)]));
  if ([...pela.values()].every((s) => s.estado === "DENTRO")) return pela;
  const visitas = await visitasEmCurso(empresaId, quando);
  return new Map(pessoas.map((p) => [p.id, expedienteAgora(p, comercial, visitas.get(p.id) ?? [], quando)]));
}

/** Diz, para um colaborador, se cada hora de um lote de leituras é de expediente (a fila de quem ficou sem sinal) */
export async function leiturasNoExpediente(empresaId: string, tecnicoId: string, horas: Date[]): Promise<boolean[]> {
  const [quem, comercial] = await Promise.all([
    prisma.tecnico.findFirst({ where: { id: tecnicoId, empresaId }, select: SELECT_EXPEDIENTE }), jornadaDaEmpresa(prisma, empresaId),
  ]);
  if (!quem || quem.statusColaborador === "FERIAS" || quem.statusColaborador === "AFASTADO") return horas.map(() => false);
  const dentro = horas.map((h) => situacaoDoExpediente(quem, comercial, h).estado === "DENTRO");
  const restam = horas.filter((_, i) => !dentro[i]);
  if (!restam.length) return dentro;
  const primeira = new Date(Math.min(...restam.map((h) => h.getTime())));
  const visitas = (await visitasEmCurso(empresaId, primeira, tecnicoId)).get(tecnicoId) ?? [];
  return horas.map((h, i) => dentro[i] || emServico(visitas, h));
}

const DIAS_DE_FERIADOS = 60;
/** O que vai para o aparelho decidir sozinho, sem sinal */
export async function expedienteParaOAparelho(empresaId: string, tecnicoId: string, agora: Date = new Date()): Promise<ExpedienteNoAparelho | null> {
  const [quem, comercial] = await Promise.all([
    prisma.tecnico.findFirst({ where: { id: tecnicoId, empresaId }, select: SELECT_EXPEDIENTE }), jornadaDaEmpresa(prisma, empresaId),
  ]);
  if (!quem) return null;
  const dias = Array.from({ length: DIAS_DE_FERIADOS + 1 }, (_, i) => chaveDiaBR(new Date(agora.getTime() + (i - 1) * 86_400_000)));
  return { quem, comercial: [...comercial], feriados: comercial.feriados ? dias.filter((d) => ehFeriado(d, comercial.feriados!)) : [] };
}
