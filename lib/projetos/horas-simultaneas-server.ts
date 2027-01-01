/**
 * HORAS SEM CONTAR EM DOBRO (leva campo 05/12, item 18): com OS simultâneas, o mesmo técnico fica em andamento em mais
 * de uma atividade ao mesmo tempo. As horas de cada pessoa em cada atividade passam a ser a PARTE dela: os intervalos
 * do técnico que se sobrepõem são unidos e o pedaço sobreposto é dividido entre as atividades daquele momento
 * (lib/tecnico/simultaneas › partilharHoras). Somando as atividades, dá o tempo real trabalhado. O teto da jornada por
 * dia continua (lib/projetos/custo-real › limitarJornada). Tudo filtrado pela empresa.
 *
 * Só a CONCLUÍDA divide o tempo: a visita em aberto (em andamento, reaberta ou esquecida) ainda não tem horas e não tira
 * das outras. Contada até agora, uma visita esquecida em março cortava pela metade as horas e o custo de tudo o que a
 * pessoa fez depois. Ao ser concluída, ela entra na divisão. O trecho da reaberta que terminou como "Não concluída" também
 * divide: as horas dele estão no custo (lib/projetos/horas-nao-concluidas-server).
 */
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { faixasDeExecucao, partilharHoras } from "@/lib/tecnico/simultaneas";
import { limitarJornada, trechosDeTrabalho, type Intervalo } from "@/lib/projetos/custo-real";
import { trechosNaoConcluidos } from "@/lib/projetos/horas-nao-concluidas-server";
import { quemConta, SELECT_QUEM_CONTA, type AtividadeComPresentes } from "@/lib/equipes/presentes";

type Db = Prisma.TransactionClient | typeof prisma;

export interface AtividadeHoras extends AtividadeComPresentes {
  id: string; iniciadaEm: Date | null; concluidaEm: Date | null; pausas: readonly Intervalo[];
}

/** A9: as horas da atividade valem para cada técnico PRESENTE (sem a informação do app, todos os escolhidos) */
const pessoasDa = (a: AtividadeComPresentes) => quemConta(a);

/** O cálculo puro: as horas de cada pessoa em cada atividade, dadas TODAS as atividades das pessoas no período */
export function horasPartilhadas(alvos: readonly AtividadeHoras[], todas: readonly AtividadeHoras[]): Map<string, number> {
  const porPessoa = new Map<string, Map<string, AtividadeHoras>>();
  for (const a of [...alvos, ...todas]) {
    if (!a.iniciadaEm || !a.concluidaEm) continue;
    for (const t of pessoasDa(a)) {
      const m = porPessoa.get(t) ?? new Map<string, AtividadeHoras>();
      m.set(a.id, a);
      porPessoa.set(t, m);
    }
  }
  const idsDosAlvos = new Set(alvos.map((a) => a.id));
  const out = new Map<string, number>();
  for (const [t, atividades] of porPessoa) {
    // Cada trecho separado por pausa que vira o dia tem o seu teto de jornada
    const trechos = new Map([...atividades.values()].map((a) => [a.id, trechosDeTrabalho(a.iniciadaEm!, a.concluidaEm!, a.pausas)]));
    const partes = partilharHoras([...atividades.values()].flatMap((a) => trechos.get(a.id)!.map((v, i) => ({ id: `${a.id}|${i}`, faixas: faixasDeExecucao(v.inicio, v.fim, a.pausas) }))));
    // Só as da pessoa (e não todas, para cada pessoa): num ano de empresa grande era o que mais demorava
    for (const a of atividades.values()) {
      if (!idsDosAlvos.has(a.id) || !a.iniciadaEm || !a.concluidaEm) continue;
      out.set(`${a.id}|${t}`, Math.round(trechos.get(a.id)!.reduce((s, v, i) => s + limitarJornada(v.inicio, v.fim, partes.get(`${a.id}|${i}`) ?? 0), 0) * 10_000) / 10_000);
    }
  }
  return out;
}

/** O banco aceita 32 mil parâmetros por consulta, e os ids do lote vão na exclusão ("as outras") */
const LOTE_ALVOS = 15_000;

/**
 * As horas de cada pessoa em cada atividade (chave `atividadeId|tecnicoId`), sem contar em dobro com as outras
 * atividades concluídas da mesma pessoa no mesmo período (de qualquer OS).
 */
export async function horasSemDobra(db: Db, empresaId: string, alvos: readonly AtividadeHoras[], lote = LOTE_ALVOS): Promise<Map<string, number>> {
  const validas = alvos.filter((a) => a.iniciadaEm && a.concluidaEm && a.concluidaEm > a.iniciadaEm);
  if (validas.length <= lote) return horasDoLote(db, empresaId, validas);
  // Período longo numa empresa grande: em partes, pela ordem do início. Cada parte lê as outras atividades que se
  // cruzam com ela, inclusive as da parte vizinha: o resultado é o mesmo da conta inteira.
  const ordenadas = [...validas].sort((a, b) => a.iniciadaEm!.getTime() - b.iniciadaEm!.getTime());
  const out = new Map<string, number>();
  for (let i = 0; i < ordenadas.length; i += lote) {
    for (const [k, h] of await horasDoLote(db, empresaId, ordenadas.slice(i, i + lote))) out.set(k, h);
  }
  return out;
}

async function horasDoLote(db: Db, empresaId: string, validas: readonly AtividadeHoras[]): Promise<Map<string, number>> {
  const pessoas = [...new Set(validas.flatMap(pessoasDa))];
  if (!validas.length || !pessoas.length) return new Map();
  const de = new Date(Math.min(...validas.map((a) => a.iniciadaEm!.getTime())));
  const ate = new Date(Math.max(...validas.map((a) => a.concluidaEm!.getTime())));
  const [outras, trechos] = [await db.atividadeOs.findMany({
    where: {
      AND: [
        { empresaId, status: { not: "CANCELADA" }, id: { notIn: validas.map((a) => a.id) }, iniciadaEm: { not: null, lt: ate }, concluidaEm: { gt: de } },
        { OR: [{ tecnicoId: { in: pessoas } }, { tecnicosEquipe: { some: { tecnicoId: { in: pessoas } } } }] },
      ],
    },
    select: { id: true, iniciadaEm: true, concluidaEm: true, ...SELECT_QUEM_CONTA, pausas: { select: { inicio: true, fim: true } } },
  }), await trechosNaoConcluidos(db, empresaId, { trabalhoDesde: { lt: ate }, inicio: { gt: de }, trabalhoTecnicoIds: { hasSome: pessoas } })];
  return horasPartilhadas(validas, [...outras, ...trechos]);
}
