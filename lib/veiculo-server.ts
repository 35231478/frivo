import { prisma } from "@/lib/prisma";
import { contarNaoVaiUsar } from "@/lib/checklist-diario/servidor";
import { chaveDiaBR, hojeDiaCivil, inicioHojeBR } from "@/lib/fuso";
import { whereChecklistNoPeriodo } from "@/lib/veiculos/frequencia-checklist";
import { diasAvisoVeiculoDaEmpresa, documentosQuitados } from "@/lib/veiculos/despesas-server";

/**
 * Conta os alertas relacionados à frota de veículos para o sino e o dashboard:
 * - checklistPendente: veículos ativos sem checklist que valha no período (FR 4: a frequência do modelo; se houver
 *   modelo ativo). Mesma regra do "Sem checklist" da Frota (lib/veiculo-listagem › whereAviso)
 * - checklistsComAlertas: checklists preenchidos hoje com itens em alerta (notifica o gestor)
 * - documentosVencendo: veículos com documento/seguro vencendo nos dias de aviso da empresa (ou vencido)
 * - veiculosManutencao: veículos com status MANUTENCAO
 * - revisaoChegando: veículos com próxima revisão nos dias de aviso da empresa
 */
export async function contarAlertasVeiculos(empresaId: string) {
  const agora = new Date();
  const inicioHoje = inicioHojeBR(agora); // checklist de hoje (instante) — dia de Brasília
  const hojeCivil = hojeDiaCivil(agora); // vencimentos/revisão são dias civis
  // Os dias de aviso da empresa (Configurações › veiculoAvisoDias; padrão de fábrica 30, o prazo fixo de antes)
  // D-43: o IPVA e o licenciamento com a conta paga não avisam mais
  const [diasAviso, quitados] = await Promise.all([diasAvisoVeiculoDaEmpresa(empresaId), documentosQuitados(empresaId)]);
  const em30 = hojeDiaCivil(agora, diasAviso);
  // O inativo (vendido, devolvido) não avisa mais: a Frota e o Painel já não o contam
  const emUso = { empresaId, status: { not: "INATIVO" as const } };

  const [templatesAtivos, veiculosAtivos, checklistsHoje, [checklistsComAlertas, checklistAlerta], veiculosManutencao, docsVencendo, seguroVencendo, revisaoChegando] =
    await Promise.all([
      prisma.checklistTemplate.count({ where: { empresaId, ativo: true } }),
      prisma.veiculo.findMany({ where: { empresaId, status: { not: "INATIVO" } }, select: { id: true } }),
      prisma.checklistPreenchido.findMany({ where: { empresaId, ...whereChecklistNoPeriodo(chaveDiaBR(agora)) }, select: { veiculoId: true }, distinct: ["veiculoId"] }),
      // A contagem e o mais recente (o sino leva direto à ficha do veículo quando é um só)
      Promise.all([
        prisma.checklistPreenchido.count({ where: { empresaId, status: "COM_ALERTAS", criadoEm: { gte: inicioHoje }, inativadoEm: null } }),
        prisma.checklistPreenchido.findFirst({ where: { empresaId, status: "COM_ALERTAS", criadoEm: { gte: inicioHoje }, inativadoEm: null }, orderBy: { criadoEm: "desc" }, select: { id: true, veiculoId: true } }),
      ]),
      prisma.veiculo.count({ where: { empresaId, status: "MANUTENCAO" } }),
      prisma.veiculo.findMany({ where: { ...emUso, documentos: { some: { dataVencimento: { lte: em30 }, id: { notIn: quitados } } } }, select: { id: true } }),
      prisma.veiculo.findMany({ where: { ...emUso, seguroVencimento: { lte: em30 } }, select: { id: true } }),
      prisma.veiculo.count({ where: { ...emUso, proximaRevisaoData: { gte: hojeCivil, lte: em30 } } }),
    ]);

  const idsComChecklist = new Set(checklistsHoje.map((c) => c.veiculoId));
  const checklistPendente = templatesAtivos > 0 ? veiculosAtivos.filter((v) => !idsComChecklist.has(v.id)).length : 0;

  const idsDocVencendo = new Set([...docsVencendo.map((v) => v.id), ...seguroVencendo.map((v) => v.id)]);
  const documentosVencendo = idsDocVencendo.size;
  // O veículo quando é um só (o sino abre a ficha dele, na aba Documentos)
  const documentoVencendoVeiculoId = documentosVencendo === 1 ? [...idsDocVencendo][0] : null;

  return {
    checklistPendente,
    checklistsComAlertas,
    /** Leva I.2: o checklist com alertas mais recente de hoje e o veículo dele (o sino abre a ficha do veículo) */
    checklistAlertaId: checklistAlerta?.id ?? null,
    checklistAlertaVeiculoId: checklistAlerta?.veiculoId ?? null,
    // Checklist obrigatório no app: colaborador marcou "Hoje não vou usar o veículo" e ninguém do escritório viu
    checklistNaoVaiUsar: await contarNaoVaiUsar(empresaId, agora),
    documentosVencendo,
    documentoVencendoVeiculoId,
    veiculosManutencao,
    revisaoChegando,
    /** Os dias de aviso da empresa (o painel mostra "próximos N dias") */
    diasAvisoVeiculo: diasAviso,
  };
}
