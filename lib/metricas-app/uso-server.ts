import { prisma } from "@/lib/prisma";
import { linhaDaMedicao, type Medicao, type RespostaMedicoes } from "@/lib/metricas-app/uso";

/** "Medir o uso do app" ligado na empresa? Sem linha de configuração, o padrão de fábrica (ligado) */
export async function medindoUso(empresaId: string): Promise<boolean> {
  const cfg = await prisma.configuracao.findUnique({ where: { empresaId }, select: { appMedirUso: true } });
  return cfg?.appMedirUso ?? true;
}

/**
 * Grava as medições que o app enviou (app_metricas). Só as de atividades DA EMPRESA da sessão; a de outra empresa (ou
 * de atividade apagada) é ignorada sem erro. O usuário é sempre o da sessão. O mesmo id do aparelho não entra duas vezes.
 * Medição desligada: nada é gravado e a resposta diz `medindo: false`.
 */
export async function gravarMedicoes(empresaId: string, usuarioId: string, medicoes: Medicao[]): Promise<RespostaMedicoes> {
  if (!(await medindoUso(empresaId))) return { medindo: false, gravadas: 0 };
  const ids = [...new Set(medicoes.map((m) => m.atividadeId))];
  const atividades = await prisma.atividadeOs.findMany({ where: { id: { in: ids }, empresaId }, select: { id: true, ordemServicoId: true } });
  const osDa = new Map(atividades.map((a) => [a.id, a.ordemServicoId]));
  const data = medicoes.flatMap((m) => {
    const ordemServicoId = osDa.get(m.atividadeId);
    return ordemServicoId ? [linhaDaMedicao(m, { empresaId, usuarioId, ordemServicoId })] : [];
  });
  if (!data.length) return { medindo: true, gravadas: 0 };
  const r = await prisma.appMetrica.createMany({ data, skipDuplicates: true });
  return { medindo: true, gravadas: r.count };
}
