/** QUEM PODE IR, o lado do servidor: os técnicos de campo da empresa com as visitas, a ausência e a posição do dia (lib/despacho/quem-pode). */
import { prisma } from "@/lib/prisma";
import { chaveDiaBR, partesBR } from "@/lib/fuso";
import { DURACAO_PADRAO_MIN } from "@/lib/calendario/sugestao-horario";
import { limitesDoDia } from "@/lib/operacao/atividades-do-dia-server";
import { motivoDaAusencia, SELECT_AUSENCIA } from "@/lib/operacao/ausencia";
import { posicoesDoMapa } from "@/lib/tecnico/posicao-server";
import { frescor } from "@/lib/tecnico/posicao";
import { rotuloDaOs } from "@/lib/os/rotulo";
import type { Candidato, Local } from "./quem-pode";

export const minutosBR = (d: Date) => { const p = partesBR(d); return p.hora * 60 + p.minuto; };
export const localDe = (u: { latitude: number | null; longitude: number | null } | null | undefined): Local | null => (u ? { lat: u.latitude, lng: u.longitude } : null);

/** `verPosicao`: quem pede pode ver o Mapa (Equipes › Gerenciar). `exceto`: quem faltou não cobre as próprias visitas */
export async function candidatosDoDia(empresaId: string, dia: string, op: { agora?: Date; verPosicao?: boolean; /** "Ver só os próprios": o número da OS dos outros não aparece */ semNumero?: boolean; exceto?: string | null } = {}): Promise<Candidato[]> {
  const agora = op.agora ?? new Date();
  const hoje = chaveDiaBR(agora) === dia, agoraMin = minutosBR(agora);
  const [tecnicos, visitas, mapa] = await Promise.all([
    prisma.tecnico.findMany({
      where: { empresaId, ativo: true, tipoEquipe: "CAMPO", ...(op.exceto && { id: { not: op.exceto } }) },
      select: { id: true, nome: true, competencias: { select: { id: true } }, ...SELECT_AUSENCIA }, orderBy: { nome: "asc" },
    }),
    prisma.atividadeOs.findMany({
      where: { empresaId, status: { not: "CANCELADA" }, ordemServico: { status: { not: "CANCELADA" } }, OR: [{ dataAgendada: limitesDoDia(dia) }, ...(hoje ? [{ status: "EM_ANDAMENTO" as const, concluidaEm: null }] : [])] },
      select: {
        id: true, status: true, dataAgendada: true, semHorario: true, duracaoMin: true, concluidaEm: true, tecnicoId: true, tecnicosEquipe: { select: { tecnicoId: true } },
        ordemServico: { select: { numero: true, unidade: { select: { latitude: true, longitude: true } } } },
      },
    }),
    hoje && op.verPosicao ? posicoesDoMapa(empresaId, agora).catch(() => null) : null,
  ]);
  const posicoes = new Map((mapa?.tecnicos ?? []).flatMap((t) => (t.posicao && frescor(t.posicao.registradoEm, agora.getTime()) !== "antiga" ? [[t.id, { lat: t.posicao.lat, lng: t.posicao.lng }] as const] : [])));
  return tecnicos.map((t) => ({
    id: t.id, nome: t.nome, tipos: t.competencias.map((c) => c.id), ausente: motivoDaAusencia(t, dia), posicao: posicoes.get(t.id) ?? null,
    visitas: visitas.filter((v) => v.tecnicoId === t.id || v.tecnicosEquipe.some((e) => e.tecnicoId === t.id)).map((v) => {
      const emCurso = hoje && v.status === "EM_ANDAMENTO" && !v.concluidaEm;
      const doDia = !!v.dataAgendada && chaveDiaBR(v.dataAgendada) === dia;
      const ini = doDia && !v.semHorario ? minutosBR(v.dataAgendada!) : emCurso ? 0 : null;
      const previsto = ini === null ? null : ini + (v.duracaoMin && v.duracaoMin > 0 ? v.duracaoMin : DURACAO_PADRAO_MIN);
      // Concluída antes da hora libera; em curso além do previsto ocupa até agora
      const fim = v.concluidaEm && previsto !== null && chaveDiaBR(v.concluidaEm) === dia ? Math.max(ini!, Math.min(previsto, minutosBR(v.concluidaEm)))
        : emCurso && previsto !== null ? Math.max(previsto, agoraMin + 1) : previsto;
      const alem = emCurso && (!doDia || (previsto !== null && agoraMin > previsto));
      return { id: v.id, inicioMin: ini, fimMin: fim, alem, local: localDe(v.ordemServico.unidade), rotulo: op.semNumero ? "outra visita" : rotuloDaOs(v.ordemServico.numero) };
    }),
  }));
}
