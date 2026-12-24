import { prisma } from "@/lib/prisma";
import { filtroOrdensQueVe, type QuemVe } from "@/lib/escopo/proprios";
import { rotuloDaOs } from "@/lib/os/rotulo";
import { fimDoChecklist, quemEstava, usoPorDia, type DiaDeUso, type QuemEstava, type UsoDoVeiculo } from "@/lib/veiculos/uso";

const DIA_MS = 86_400_000;

/** O que o app registrou do veículo entre os dois instantes: os checklists de saída e as atividades iniciadas com ele */
async function usosDoVeiculo(empresaId: string, veiculoId: string, de: Date, ate: Date, quem: QuemVe): Promise<UsoDoVeiculo[]> {
  const periodo = { gte: de, lt: ate };
  const feitos = await prisma.checklistPreenchido.findMany({
    where: { empresaId, veiculoId, inativadoEm: null, colaboradorId: { not: null }, criadoEm: periodo },
    select: { veiculoId: true, colaboradorId: true, criadoEm: true, colaborador: { select: { nome: true } }, hodometro: { select: { quilometragem: true } } },
  });
  const [outros, atividades] = await Promise.all([
    // As mesmas pessoas em outro veículo: a troca no meio do dia encerra o uso deste
    feitos.length ? prisma.checklistPreenchido.findMany({
      where: { empresaId, inativadoEm: null, criadoEm: periodo, colaboradorId: { in: [...new Set(feitos.map((c) => c.colaboradorId!))] }, veiculoId: { not: veiculoId } },
      select: { veiculoId: true, colaboradorId: true, criadoEm: true },
    }) : [],
    prisma.atividadeOs.findMany({
      where: { empresaId, veiculoId, tecnicoId: { not: null }, iniciadaEm: periodo, ordemServico: filtroOrdensQueVe(quem) },
      select: { tecnicoId: true, iniciadaEm: true, concluidaEm: true, tecnico: { select: { nome: true } }, ordemServico: { select: { numero: true, chamadoNumero: true } } },
    }),
  ]);
  const todos = [...feitos, ...outros];
  return [
    ...feitos.map((c): UsoDoVeiculo => ({
      tecnicoId: c.colaboradorId!, nome: c.colaborador?.nome ?? "Sem nome", origem: "checklist", inicio: c.criadoEm, fim: fimDoChecklist(c, todos), km: c.hodometro?.quilometragem ?? null,
    })),
    ...atividades.map((a): UsoDoVeiculo => ({
      tecnicoId: a.tecnicoId!, nome: a.tecnico?.nome ?? "Sem nome", origem: "atividade", inicio: a.iniciadaEm!, fim: a.concluidaEm, os: rotuloDaOs(a.ordemServico.chamadoNumero ?? a.ordemServico.numero),
    })),
  ];
}

/** null = não é desta empresa */
export async function quemEstavaComOVeiculo(empresaId: string, veiculoId: string, quando: Date, quem: QuemVe): Promise<{ quem: QuemEstava | null } | null> {
  const v = await prisma.veiculo.findFirst({ where: { id: veiculoId, empresaId }, select: { responsavel: { select: { id: true, nome: true } } } });
  if (!v) return null;
  const usos = await usosDoVeiculo(empresaId, veiculoId, new Date(quando.getTime() - 16 * DIA_MS), new Date(quando.getTime() + DIA_MS), quem);
  return { quem: quemEstava(usos, quando, v.responsavel) };
}

export async function usoDoPeriodo(empresaId: string, veiculoId: string, dias: number, quem: QuemVe, agora = new Date()): Promise<DiaDeUso[]> {
  return usoPorDia(await usosDoVeiculo(empresaId, veiculoId, new Date(agora.getTime() - dias * DIA_MS), new Date(agora.getTime() + DIA_MS), quem));
}
