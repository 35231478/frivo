/**
 * D-20 (22/12) — o lado do servidor da fila de visitas: lê a jornada da empresa e a de cada técnico, a folga e o almoço
 * padrão da agenda, as coordenadas dos locais e o que os técnicos já têm marcado nos dias que a fila pode usar; devolve
 * o lugar (dia e hora) de cada visita nova. A regra está em lib/calendario/fila-de-visitas.
 */
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { chaveDiaBR, horaBR, instanteBR } from "@/lib/fuso";
import { jornadaDaEmpresa } from "@/lib/atendimento/prazo-server";
import { faixasDoColaborador } from "@/lib/colaborador/jornada";
import {
  enfileirarVisitas, janelaDaJornada, FOLGA_PADRAO_MIN, LIMITE_DIAS, somarDias,
  type Janela, type LocalDaVisita, type Lugar, type Ocupacao, type VisitaNaFila,
} from "@/lib/calendario/fila-de-visitas";
import type { Expediente } from "@/lib/atendimento/prazo";

type Db = Prisma.TransactionClient | typeof prisma;

const emMinutos = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));
const inicioDoDia = (dia: string) => { const [a, m, d] = dia.split("-").map(Number); return instanteBR(a, m - 1, d, 0, 0); };
const HORA = /^([01]\d|2[0-3]):[0-5]\d$/;

/** O almoço padrão gravado (os dois HH:MM e o fim depois do início), ou null */
export function almocoDaAgenda(inicio: string | null | undefined, fim: string | null | undefined): Expediente | null {
  if (!inicio || !fim || !HORA.test(inicio) || !HORA.test(fim)) return null;
  const i = emMinutos(inicio), f = emMinutos(fim);
  return f > i ? { inicio: i, fim: f } : null;
}

/** As visitas chegam com o id do local; o servidor completa as coordenadas. `jaOcupado`: o que não está marcado na agenda (o dia que já passou) */
export async function lugaresDasVisitas(db: Db, empresaId: string, visitas: readonly VisitaNaFila[], horaPadrao: string, op: { jaOcupado?: readonly Ocupacao[]; cadaUmaSozinha?: boolean } = {}): Promise<Map<string, Lugar>> {
  const comTecnico = visitas.filter((v) => v.tecnicos.length);
  const tecnicos = [...new Set(comTecnico.flatMap((v) => v.tecnicos))];
  const cfg = await db.configuracao.findUnique({ where: { empresaId }, select: { agendaFolgaMin: true, agendaAlmocoInicio: true, agendaAlmocoFim: true } });
  const almocoPadrao = cfg ? almocoDaAgenda(cfg.agendaAlmocoInicio, cfg.agendaAlmocoFim) : { inicio: 12 * 60, fim: 13 * 60 };
  const folgaMin = cfg?.agendaFolgaMin ?? FOLGA_PADRAO_MIN;
  let ocupadas: Ocupacao[] = [];
  const janelas = new Map<string, (dia: number) => Janela | null | undefined>();
  const locais = new Map<string, LocalDaVisita>();
  if (comTecnico.length) {
    const dias = comTecnico.map((v) => v.dia).sort();
    const [marcadas, fichas] = await Promise.all([
      db.atividadeOs.findMany({
        where: {
          empresaId, status: { not: "CANCELADA" }, semHorario: false, ordemServico: { status: { not: "CANCELADA" } },
          dataAgendada: { gte: inicioDoDia(dias[0]), lt: inicioDoDia(somarDias(dias[dias.length - 1], LIMITE_DIAS + 7)) },
          OR: [{ tecnicoId: { in: tecnicos } }, { tecnicosEquipe: { some: { tecnicoId: { in: tecnicos } } } }],
        },
        select: {
          dataAgendada: true, duracaoMin: true, tecnicoId: true, tecnicosEquipe: { select: { tecnicoId: true } },
          ordemServico: { select: { unidade: { select: { id: true, latitude: true, longitude: true } } } },
        },
      }),
      db.tecnico.findMany({ where: { empresaId, id: { in: tecnicos } }, select: { id: true, jornadaFaixas: true, jornadaEntrada: true, jornadaSaida: true, jornadaDias: true, jornadaEscala: true } }),
    ]);
    for (const t of fichas) {
      const faixas = t.jornadaEscala ? [] : faixasDoColaborador(t);
      janelas.set(t.id, (dia) => janelaDaJornada(faixas, dia, almocoPadrao));
    }
    const daFila = new Set(tecnicos);
    ocupadas = marcadas.flatMap((a) => {
      const dia = chaveDiaBR(a.dataAgendada!);
      const inicioMin = emMinutos(horaBR(a.dataAgendada!));
      const u = a.ordemServico.unidade;
      const local = u ? { id: u.id, lat: u.latitude, lng: u.longitude } : null;
      return [a.tecnicoId, ...a.tecnicosEquipe.map((t) => t.tecnicoId)]
        .filter((t): t is string => !!t && daFila.has(t))
        .map((tecnicoId) => ({ tecnicoId, dia, inicioMin, duracaoMin: a.duracaoMin, local }));
    });
    const ids = [...new Set(comTecnico.flatMap((v) => (v.local?.id ? [v.local.id] : [])))];
    if (ids.length) for (const u of await db.unidade.findMany({ where: { id: { in: ids } }, select: { id: true, latitude: true, longitude: true } })) locais.set(u.id, { id: u.id, lat: u.latitude, lng: u.longitude });
  }
  const comCoordenadas = visitas.map((v) => (v.local?.id ? { ...v, local: locais.get(v.local.id) ?? v.local } : v));
  return enfileirarVisitas(comCoordenadas, [...ocupadas, ...(op.jaOcupado ?? [])], await jornadaDaEmpresa(db, empresaId), emMinutos(horaPadrao), {
    janelaDoTecnico: (t, dia) => janelas.get(t)?.(dia), almocoPadrao, folgaMin, cadaUmaSozinha: op.cadaUmaSozinha,
  });
}
