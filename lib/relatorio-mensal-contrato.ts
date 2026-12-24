import { nomeOuFabricante } from "@/lib/equipamento-descricao";
import { prisma } from "@/lib/prisma";
import { inicioDiaBR, inicioHojeBR } from "@/lib/fuso";
import { mensalidadesDaFatura } from "@/lib/contratos/itens";
import { round2 } from "@/lib/orcamentos/calculo";
import { passoCobranca } from "@/lib/financeiro/contrato-previsao";

/**
 * D1 — Relatório mensal consolidado do contrato: a medição mensal leva junto, para o
 * cliente, (a) os relatórios das OS do contrato concluídas no mês (a preventiva completa,
 * com aparelhos, fotos e descrições), (b) o resumo das DEMAIS movimentações do mês —
 * serviço, equipamentos, quantidades, valores (quando cobrados) e o nº da OS para
 * acompanhar no portal — e (c) a data da próxima manutenção agendada do contrato.
 */

export interface LinhaResumoOs {
  descricao: string;
  quantidade: number;
  /** null = serviço sem cobrança (incluso no contrato / cortesia) */
  valorUnitario: number | null;
  valorTotal: number | null;
}

export interface ResumoOsDoMes {
  numero: string;          // nº da OS (ou do chamado) para buscar no portal
  descricao: string | null;
  dataConclusao: Date | null;
  equipamentos: string[];  // nomes dos equipamentos atendidos
  linhas: LinhaResumoOs[];
  relatorioToken: string | null; // relatório completo da OS, quando existir
}

export interface RelatorioMensalContrato {
  contratoNumero: string;
  /** O que a fatura cobrou do contrato, e não o valor de hoje: o reajuste depois dela não muda o documento */
  valorMensal: number | null;
  /** O contrato cobra a cada N meses: o valor é o da cobrança, não o do mês */
  cobrancaPeriodica: boolean;
  mes: number;
  ano: number;
  /** tokens dos relatórios completos do mês (embutidos no documento, preventiva primeiro) */
  relatoriosDoMes: string[];
  ossDoMes: ResumoOsDoMes[];
  proximaPreventiva: { data: Date; tipo: string | null } | null;
}

/**
 * O que a fatura cobrou deste contrato: as linhas da mensalidade dele menos o desconto dele. Sem as linhas (texto mudado
 * à mão), o valor do contrato.
 */
async function cobradoNaFatura(m: { id: string; empresaId: string; clienteId: string; mes: number; ano: number; valorTotal: unknown; valorLiquido: unknown }, contratoId: string): Promise<number | null> {
  const [itens, contratos, contas] = await Promise.all([
    prisma.medicaoItem.findMany({ where: { medicaoId: m.id, ordemServicoId: null, orcamentoId: null, osItemId: null }, orderBy: { ordem: "asc" }, select: { descricao: true, quantidade: true, valorTotal: true } }),
    prisma.contrato.findMany({
      where: { empresaId: m.empresaId, clienteId: m.clienteId },
      select: { id: true, numero: true, periodicidade: true, intervaloMeses: true, nfseReferencia: true, valorMensal: true, servicoId: true, descontoTipo: true, desconto: true, itens: { orderBy: [{ ordem: "asc" }, { criadoEm: "asc" }] } },
    }),
    prisma.contaReceber.findMany({ where: { medicaoId: m.id, excluidaEm: null, contratoId: { not: null } }, select: { contratoId: true } }),
  ]);
  const atual = contratos.find((c) => c.id === contratoId);
  const linhas = itens.map((i) => ({ descricao: i.descricao, quantidade: Number(i.quantidade), valorTotal: Number(i.valorTotal) }));
  const { contratoDa, desconto } = mensalidadesDaFatura(linhas, contratos, [...new Set([contratoId, ...contas.map((c) => c.contratoId!)])], m.ano, m.mes);
  const bruto = round2(linhas.reduce((s, l, k) => (contratoDa[k] === contratoId ? s + l.valorTotal : s), 0));
  if (bruto <= 0) return atual?.valorMensal != null ? Number(atual.valorMensal) : null;
  // Um contrato só na fatura: o desconto gravado nela. Com vários (ou com outro desconto por cima), a parte deste contrato
  const daFatura = round2(Number(m.valorTotal) - Number(m.valorLiquido)), doContrato = desconto.get(contratoId) ?? 0;
  return round2(bruto - (Math.abs(daFatura - doContrato) <= 0.05 ? daFatura : doContrato));
}

export async function dadosRelatorioMensalContrato(medicaoId: string): Promise<RelatorioMensalContrato | null> {
  const med = await prisma.medicao.findUnique({
    where: { id: medicaoId },
    select: { id: true, empresaId: true, clienteId: true, contratoId: true, mes: true, ano: true, valorTotal: true, valorLiquido: true },
  });
  if (!med?.contratoId || !med.mes || !med.ano) return null;

  // O mês é o de Brasília: a OS concluída às 23h30 do último dia é dele
  const inicioMes = inicioDiaBR(med.ano, med.mes - 1, 1);
  const fimMes = inicioDiaBR(med.ano, med.mes, 1);

  // DOC-44: o contrato, as OS do mês e a próxima manutenção não dependem uma da outra: em paralelo
  const [contrato, valorMensal, oss, proxima] = await Promise.all([
    prisma.contrato.findFirst({
      where: { id: med.contratoId, empresaId: med.empresaId },
      select: { numero: true, periodicidade: true, intervaloMeses: true },
    }),
    cobradoNaFatura({ ...med, mes: med.mes, ano: med.ano }, med.contratoId),
    prisma.ordemServico.findMany({
      where: { empresaId: med.empresaId, contratoId: med.contratoId, status: "CONCLUIDA", dataConclusao: { gte: inicioMes, lt: fimMes } },
      orderBy: { dataConclusao: "asc" },
      include: {
        itensOrcamento: { where: { executado: true }, orderBy: { id: "asc" } },
        servicosAdicionais: { orderBy: { criadoEm: "asc" } },
        relatorios: {
          where: { escopo: { in: ["GERAL", "MEDICAO_COMPLETA"] } },
          orderBy: { criadoEm: "desc" },
          select: { tokenPublico: true },
          take: 1,
        },
        atividades: {
          select: { equipamentos: { select: { equipamento: { select: { nome: true, marca: true, modelo: true } } } } },
        },
      },
    }),
    // Próxima manutenção do contrato pelos agendamentos (D1)
    prisma.atividadeOs.findFirst({
      where: {
        ordemServico: { empresaId: med.empresaId, contratoId: med.contratoId, status: { in: ["AGENDADA", "EM_ANDAMENTO"] } },
        status: "AGENDADA",
        dataAgendada: { gte: inicioHojeBR() }, // a visita de hoje continua sendo a próxima, mesmo depois da hora
      },
      orderBy: { dataAgendada: "asc" },
      select: { dataAgendada: true, tipoOs: { select: { nome: true } } },
    }),
  ]);
  if (!contrato) return null;

  const ossDoMes: ResumoOsDoMes[] = oss.map((os) => {
    const equipamentos = Array.from(new Set(
      os.atividades
        .flatMap((a) => a.equipamentos.map((e) => e.equipamento ? (nomeOuFabricante(e.equipamento)) : ""))
        .filter(Boolean),
    ));
    const linhas: LinhaResumoOs[] = [
      ...os.itensOrcamento.map((it) => ({
        descricao: it.descricao,
        quantidade: Number(it.quantidade),
        valorUnitario: Number(it.valorUnitario),
        valorTotal: Number(it.valorTotal),
      })),
      // Todos os serviços do mês aparecem; o valor só aparece quando há cobrança (D1)
      ...os.servicosAdicionais
        .map((a) => ({
          descricao: `Serviço adicional — ${a.descricao}`,
          quantidade: 1,
          valorUnitario: a.statusCobranca === "COBRAR" && a.valor ? Number(a.valor) : null,
          valorTotal: a.statusCobranca === "COBRAR" && a.valor ? Number(a.valor) : null,
        })),
    ];
    return {
      numero: os.chamadoNumero ?? os.numero,
      descricao: os.descricao,
      dataConclusao: os.dataConclusao,
      equipamentos,
      linhas,
      relatorioToken: os.relatorios[0]?.tokenPublico ?? null,
    };
  });

  return {
    contratoNumero: contrato.numero,
    valorMensal,
    cobrancaPeriodica: passoCobranca(contrato) > 1,
    mes: med.mes,
    ano: med.ano,
    relatoriosDoMes: ossDoMes.map((o) => o.relatorioToken).filter((t): t is string => !!t).slice(0, 3),
    ossDoMes,
    proximaPreventiva: proxima?.dataAgendada ? { data: proxima.dataAgendada, tipo: proxima.tipoOs?.nome ?? null } : null,
  };
}
