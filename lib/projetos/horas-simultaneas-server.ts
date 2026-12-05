/**
 * HORAS SEM CONTAR EM DOBRO (leva campo 05/12, item 18): com OS simultâneas, o mesmo técnico fica em andamento em mais
 * de uma atividade ao mesmo tempo. As horas de cada pessoa em cada atividade passam a ser a PARTE dela: os intervalos
 * do técnico que se sobrepõem são unidos e o pedaço sobreposto é dividido entre as atividades daquele momento
 * (lib/tecnico/simultaneas › partilharHoras). Somando as atividades, dá o tempo real trabalhado. O teto da jornada por
 * dia continua (lib/projetos/custo-real › limitarJornada). Tudo filtrado pela empresa.
 */
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { faixasDeExecucao, partilharHoras } from "@/lib/tecnico/simultaneas";
import { limitarJornada, type Intervalo } from "@/lib/projetos/custo-real";

type Db = Prisma.TransactionClient | typeof prisma;

export interface AtividadeHoras {
  id: string; iniciadaEm: Date | null; concluidaEm: Date | null; pausas: readonly Intervalo[];
  tecnicoId: string | null; tecnicosEquipe: readonly { tecnicoId: string }[];
}

const pessoasDa = (a: Pick<AtividadeHoras, "tecnicoId" | "tecnicosEquipe">) =>
  [...new Set([a.tecnicoId, ...a.tecnicosEquipe.map((t) => t.tecnicoId)].filter((x): x is string => !!x))];

/** O cálculo puro: as horas de cada pessoa em cada atividade, dadas TODAS as atividades das pessoas no período */
export function horasPartilhadas(alvos: readonly AtividadeHoras[], todas: readonly AtividadeHoras[], agora: Date): Map<string, number> {
  const porPessoa = new Map<string, Map<string, AtividadeHoras>>();
  for (const a of [...alvos, ...todas]) {
    if (!a.iniciadaEm) continue;
    for (const t of pessoasDa(a)) {
      const m = porPessoa.get(t) ?? new Map<string, AtividadeHoras>();
      m.set(a.id, a);
      porPessoa.set(t, m);
    }
  }
  const out = new Map<string, number>();
  for (const [t, atividades] of porPessoa) {
    const partes = partilharHoras([...atividades.values()].map((a) => ({ id: a.id, faixas: faixasDeExecucao(a.iniciadaEm!, a.concluidaEm ?? agora, a.pausas) })));
    for (const a of alvos) {
      if (!a.iniciadaEm || !a.concluidaEm || !pessoasDa(a).includes(t)) continue;
      out.set(`${a.id}|${t}`, limitarJornada(a.iniciadaEm, a.concluidaEm, partes.get(a.id) ?? 0));
    }
  }
  return out;
}

/**
 * As horas de cada pessoa em cada atividade (chave `atividadeId|tecnicoId`), sem contar em dobro com as outras
 * atividades da mesma pessoa no mesmo período (de qualquer OS, também as em andamento).
 */
export async function horasSemDobra(db: Db, empresaId: string, alvos: readonly AtividadeHoras[], agora: Date = new Date()): Promise<Map<string, number>> {
  const validas = alvos.filter((a) => a.iniciadaEm && a.concluidaEm && a.concluidaEm > a.iniciadaEm);
  const pessoas = [...new Set(validas.flatMap(pessoasDa))];
  if (!validas.length || !pessoas.length) return new Map();
  const de = new Date(Math.min(...validas.map((a) => a.iniciadaEm!.getTime())));
  const ate = new Date(Math.max(...validas.map((a) => a.concluidaEm!.getTime())));
  const outras = await db.atividadeOs.findMany({
    where: {
      AND: [
        { empresaId, status: { not: "CANCELADA" }, id: { notIn: validas.map((a) => a.id) }, iniciadaEm: { not: null, lt: ate } },
        { OR: [{ concluidaEm: null }, { concluidaEm: { gt: de } }] },
        { OR: [{ tecnicoId: { in: pessoas } }, { tecnicosEquipe: { some: { tecnicoId: { in: pessoas } } } }] },
      ],
    },
    select: { id: true, iniciadaEm: true, concluidaEm: true, tecnicoId: true, tecnicosEquipe: { select: { tecnicoId: true } }, pausas: { select: { inicio: true, fim: true } } },
    take: 2000,
  });
  return horasPartilhadas(validas, outras, agora);
}
