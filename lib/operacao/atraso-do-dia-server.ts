/**
 * QUEM ESTÁ ATRASADO no dia do Mapa: o mesmo filtro da lista de Atividades (`atrasadas=1` e `passouHorario=1`, em
 * lib/atividades/lista › whereAtividades), recortado no dia. Não há segunda conta: o que a lista chama de atrasado é o que o
 * mapa marca, com o mesmo "Ver só os próprios".
 */
import { prisma } from "@/lib/prisma";
import { filtroOrdens, type QuemVe } from "@/lib/escopo/proprios";
import { whereAtividades } from "@/lib/atividades/lista";
import { chaveDiaBR } from "@/lib/fuso";
import type { AtrasoDoDia } from "@/lib/operacao/atraso-do-dia";

export async function atrasoDoDia(empresaId: string, quem: QuemVe, dia: string, agora: Date = new Date()): Promise<AtrasoDoDia> {
  const escopo = filtroOrdens(quem), hoje = dia === chaveDiaBR(agora);
  const ids = (sp: Record<string, string>) => prisma.atividadeOs.findMany({ where: whereAtividades(empresaId, sp, agora, escopo), select: { id: true } });
  const [atrasadas, passou, todas] = await Promise.all([
    ids({ atrasadas: "1", de: dia, ate: dia }),
    hoje ? ids({ passouHorario: "1" }) : [],
    hoje ? prisma.atividadeOs.count({ where: whereAtividades(empresaId, { atrasadas: "1" }, agora, escopo) }) : 0,
  ]);
  // A que tem as duas marcas é "Atrasada": o prazo próprio já venceu
  return {
    doDia: Object.fromEntries([...passou.map((a) => [a.id, "PASSOU_HORARIO"]), ...atrasadas.map((a) => [a.id, "ATRASADA"])]),
    outrosDias: hoje ? todas - atrasadas.length : 0,
  };
}
