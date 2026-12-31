/**
 * Agregados do painel antigo (até 17/12) — só contas (count/sum/groupBy) ou listas curtas com `take`. Toda consulta
 * filtra por `empresaId`. "Hoje"/"mês" seguem o fuso de Brasília (lib/fuso), não o do servidor.
 * Desde 18/12 o Painel é a Visão geral (lib/dashboard/visao-geral-server): daqui ele usa só `dadosOsDoDia` (Equipe
 * hoje). Os outros continuam servindo à Frivo IA (`dadosFinanceiro`) e às regras que os testes de banco conferem.
 */
import { filtroStatusPmoc } from "@/lib/pmoc";
import { avisosAtivos } from "@/lib/pmoc-avisos-server";
import { configPmoc } from "@/lib/pmoc-documento-server";
import { recebidoNoPeriodo, saldoDoAgregado } from "@/lib/financeiro/parcelas-server";
import { vendasNoPeriodo } from "@/lib/financeiro/vendas-periodo-server";
import { lerPeriodo, mesAtual } from "@/lib/periodo";
import { ondeDiaDeHoje } from "@/lib/os/em-curso-server";
import { prisma } from "@/lib/prisma";
import { PAUSAS_DO_ANDAMENTO, retomadaDaReabertura } from "@/lib/pausas/regras";
import { whereOsAtrasada } from "@/lib/os/prazo-execucao";
import { contarPrazosDoPainel } from "@/lib/prazo-server";
import { contarAlertasVeiculos } from "@/lib/veiculo-server";
import { SOLICITACAO_PENDENTE } from "@/lib/solicitacoes";
import { chaveDiaBR, hojeDiaCivil, inicioHojeBR, inicioMesBR, inicioMesDiaCivil } from "@/lib/fuso";
import { comparaNatural } from "@/lib/utils";
import { DIAS_FORA_DA_FAIXA } from "@/lib/checklist/faixas";
import { prazosAvisoDaEmpresa } from "@/lib/prazos-aviso-server";
import { condContratoAtivo, condContratoVencendo, condContratoVencido } from "@/lib/contratos/vigencia";
import { CONTRATO_AVISO_DIAS_PADRAO } from "@/lib/contratos/renovacao";
import { diasAvisoContratoDaEmpresa } from "@/lib/contratos/renovacao-server";
import { comEscopo } from "@/lib/escopo/proprios";
import type { Prisma } from "@prisma/client";
import { inicioAoVivo, type AtividadeAoVivo } from "@/lib/os/andamento-ao-vivo";
import { aoVivoLigado } from "@/lib/os/andamento-ao-vivo-server";
import { condStatusVisualReceber } from "@/lib/listas/filtros";

/** Quantos técnicos o bloco Equipe hoje mostra; o resto fica no "+ N na agenda" */
export const MAX_EQUIPE = 8;

/** COM-1: "Ver só os próprios" — o escopo das OS / orçamentos de quem vê o painel (vazio = sem limite) */
type EscopoOs = Prisma.OrdemServicoWhereInput;
type EscopoOrc = Prisma.OrcamentoWhereInput;

const OS_FINAIS = ["CONCLUIDA", "CANCELADA"] as const;
const DIA = 864e5;
const nomeCliente = (c: { nome: string; nomeFantasia: string | null } | null) => (c ? c.nomeFantasia || c.nome : "—");
const num = (v: unknown) => Number(v ?? 0);

export async function dadosOperacional(empresaId: string, agora = new Date(), eo: EscopoOs = {}) {
  const hoje = inicioHojeBR(agora);
  const amanha = inicioHojeBR(agora, 1);
  const [abertas, agendadasHoje, atrasadas, concluidasMes, emAndamento] = await Promise.all([
    prisma.ordemServico.count({ where: comEscopo({ empresaId, status: { notIn: [...OS_FINAIS] } }, eo) }),
    prisma.ordemServico.count({
      where: comEscopo({
        empresaId, status: { notIn: [...OS_FINAIS] },
        atividades: { some: { dataAgendada: { gte: hoje, lt: amanha }, status: { not: "CANCELADA" } } },
      }, eo),
    }),
    // a regra única de "atrasada" (lib/os/prazo-execucao.ts): por DIA de Brasília, igual ao calendário e ao sino
    prisma.ordemServico.count({ where: comEscopo({ empresaId, ...whereOsAtrasada(agora) }, eo) }),
    prisma.ordemServico.count({ where: comEscopo({ empresaId, status: "CONCLUIDA", dataConclusao: { gte: inicioMesBR(agora) } }, eo) }),
    prisma.ordemServico.count({ where: comEscopo({ empresaId, status: "EM_ANDAMENTO" }, eo) }),
  ]);
  return { abertas, agendadasHoje, atrasadas, concluidasMes, emAndamento };
}

export async function dadosOsDoDia(empresaId: string, agora = new Date(), eo: EscopoOs = {}, teto = MAX_EQUIPE) {
  // DSH-03: a mesma regra do dia de hoje na Agenda (sem atividade nem OS cancelada, com a visita em curso que atravessou
  // a meia-noite), para os dois números baterem
  const where = { empresaId, AND: [await ondeDiaDeHoje(empresaId, agora)], status: { not: "CANCELADA" as const }, ordemServico: comEscopo({ status: { not: "CANCELADA" as const } } as EscopoOs, eo) };
  const grupos = await prisma.atividadeOs.groupBy({
    by: ["tecnicoId", "equipeId", "status"],
    where,
    _count: { _all: true },
  });
  const tecnicoIds = [...new Set(grupos.map((g) => g.tecnicoId).filter((x): x is string => !!x))];
  const equipeIds = [...new Set(grupos.map((g) => g.equipeId).filter((x): x is string => !!x))];
  const temAndamento = grupos.some((g) => g.status === "EM_ANDAMENTO");
  const [tecnicos, equipes, correndo] = await Promise.all([
    tecnicoIds.length ? prisma.tecnico.findMany({ where: { empresaId, id: { in: tecnicoIds } }, select: { id: true, nome: true } }) : [],
    equipeIds.length ? prisma.equipe.findMany({ where: { empresaId, id: { in: equipeIds } }, select: { id: true, nome: true } }) : [],
    // A19: as atividades de hoje em andamento (com a pausa aberta, se houver), só com a chave da empresa ligada
    temAndamento ? aoVivoLigado(empresaId).then((ligado) => (ligado ? prisma.atividadeOs.findMany({
      where: { ...where, status: "EM_ANDAMENTO", concluidaEm: null },
      select: { tecnicoId: true, status: true, iniciadaEm: true, dataAgendada: true, pausas: PAUSAS_DO_ANDAMENTO },
    }) : [])) : [],
  ]);
  const nomeTec = new Map(tecnicos.map((t) => [t.id, t.nome]));
  const nomeEq = new Map(equipes.map((e) => [e.id, e.nome]));
  const correndoDe = new Map<string, AtividadeAoVivo[]>();
  for (const a of correndo) {
    const chave = a.tecnicoId ?? "sem-tecnico";
    correndoDe.set(chave, [...(correndoDe.get(chave) ?? []), { ...a, pausada: a.pausas.some((p) => !p.fim), retomadaEm: retomadaDaReabertura(a.iniciadaEm, a.pausas) }]);
  }

  const linhas = new Map<string, { chave: string; nome: string; equipe: string | null; total: number; concluidas: number; emAndamento: number; aoVivoDesde: string | null }>();
  for (const g of grupos) {
    const chave = g.tecnicoId ?? "sem-tecnico";
    const l = linhas.get(chave) ?? {
      chave, nome: g.tecnicoId ? nomeTec.get(g.tecnicoId) ?? "Técnico" : "Sem técnico definido",
      equipe: g.equipeId ? nomeEq.get(g.equipeId) ?? null : null, total: 0, concluidas: 0, emAndamento: 0,
      // A19: o técnico está com uma atividade correndo agora? (a que começou primeiro; null = não)
      aoVivoDesde: inicioAoVivo(correndoDe.get(chave) ?? []),
    };
    const n = g._count._all;
    l.total += n;
    if (g.status === "CONCLUIDA") l.concluidas += n;
    if (g.status === "EM_ANDAMENTO") l.emAndamento += n;
    if (!l.equipe && g.equipeId) l.equipe = nomeEq.get(g.equipeId) ?? null;
    linhas.set(chave, l);
  }
  const lista = [...linhas.values()].sort((a, b) => b.total - a.total || comparaNatural(a.nome, b.nome));
  return { linhas: lista.slice(0, teto), outros: Math.max(0, lista.length - teto), total: lista.reduce((s, l) => s + l.total, 0) };
}

export async function dadosSolicitacoes(empresaId: string, eo: EscopoOs = {}) {
  const where = comEscopo({ empresaId, ...SOLICITACAO_PENDENTE } as EscopoOs, eo);
  const [total, recentes] = await Promise.all([
    prisma.ordemServico.count({ where }),
    prisma.ordemServico.findMany({
      where, take: 4, orderBy: { criadoEm: "desc" },
      select: { id: true, numero: true, chamadoNumero: true, descricao: true, prioridade: true, criadoEm: true, cliente: { select: { nome: true, nomeFantasia: true } } },
    }),
  ]);
  return {
    total,
    recentes: recentes.map((o) => ({
      id: o.id, numero: o.chamadoNumero ?? o.numero, cliente: nomeCliente(o.cliente),
      resumo: o.descricao.split("\n")[0].slice(0, 90), prioridade: o.prioridade, criadoEm: o.criadoEm.toISOString(),
    })),
  };
}

export async function dadosAgenda(empresaId: string, agora = new Date(), eo: EscopoOs = {}) {
  const hoje = inicioHojeBR(agora);
  const fim = inicioHojeBR(agora, 14);
  const where = { empresaId, dataAgendada: { gte: hoje, lt: fim }, status: { not: "CANCELADA" as const }, ordemServico: comEscopo({ status: { not: "CANCELADA" as const } } as EscopoOs, eo) };
  const [porHorario, proximas] = await Promise.all([
    // V-04: o banco conta por horário (uma linha por instante, não por atividade, e sem teto que corte a conta);
    // aqui só se somam os horários de cada dia de Brasília
    prisma.atividadeOs.groupBy({ by: ["dataAgendada"], where, _count: { _all: true } }),
    prisma.atividadeOs.findMany({
      where: { ...where, dataAgendada: { gte: agora, lt: fim } },
      take: 6, orderBy: { dataAgendada: "asc" },
      select: {
        id: true, titulo: true, dataAgendada: true, semHorario: true,
        tecnico: { select: { nome: true } },
        ordemServico: { select: { id: true, numero: true, cliente: { select: { nome: true, nomeFantasia: true } } } },
      },
    }),
  ]);
  const porDia = new Map<string, number>();
  for (const h of porHorario) {
    if (!h.dataAgendada) continue;
    const chave = chaveDiaBR(h.dataAgendada);
    porDia.set(chave, (porDia.get(chave) ?? 0) + h._count._all);
  }
  const dias = Array.from({ length: 14 }, (_, i) => {
    const inicio = new Date(hoje.getTime() + i * DIA);
    const chave = chaveDiaBR(inicio);
    return { chave, inicio: inicio.toISOString(), total: porDia.get(chave) ?? 0 };
  });
  return {
    dias,
    proximas: proximas.map((a) => ({
      id: a.id, osId: a.ordemServico.id, numero: a.ordemServico.numero, titulo: a.titulo,
      cliente: nomeCliente(a.ordemServico.cliente), tecnico: a.tecnico?.nome ?? null, quando: a.dataAgendada!.toISOString(),
      // visita "sem horário": a tela mostra "sem horário", não o meio-dia gravado só para ter um instante
      semHorario: a.semHorario,
    })),
  };
}

export async function dadosComercial(empresaId: string, ver: { contratos: boolean; orcamentos: boolean }, agora = new Date(), ec: EscopoOrc = {}) {
  // D14: ativos e vencidos pela regra única da lista de contratos (lib/contratos/vigencia); proposta 5.4: "vencendo"
  // nos dias de aviso da empresa (os mesmos da lista e de Pendências)
  const dias = ver.contratos ? await diasAvisoContratoDaEmpresa(empresaId) : CONTRATO_AVISO_DIAS_PADRAO;
  const [ativos, vencendo, vencidos, orcAbertos, orcEnviadosValor] = await Promise.all([
    ver.contratos ? prisma.contrato.count({ where: { empresaId, ...condContratoAtivo() } }) : null,
    ver.contratos ? prisma.contrato.count({ where: { empresaId, ...condContratoVencendo(dias, agora) } }) : null,
    ver.contratos ? prisma.contrato.count({ where: { empresaId, ...condContratoVencido(agora) } }) : null,
    ver.orcamentos ? prisma.orcamento.count({ where: comEscopo({ empresaId, status: { in: ["RASCUNHO", "ENVIADO"] } } as EscopoOrc, ec) }) : null,
    ver.orcamentos ? prisma.orcamento.aggregate({ where: comEscopo({ empresaId, status: "ENVIADO" } as EscopoOrc, ec), _sum: { totalGeral: true }, _count: { _all: true } }) : null,
  ]);
  return {
    contratosAtivos: ativos,
    contratosVencendo: vencendo,
    contratoAvisoDias: dias,
    contratosVencidos: vencidos,
    orcamentosAbertos: orcAbertos,
    orcamentosEnviados: orcEnviadosValor ? { quantidade: orcEnviadosValor._count._all, valor: num(orcEnviadosValor._sum.totalGeral) } : null,
  };
}

/**
 * Financeiro (contas a receber). "Previsto" de contrato fica de fora dos números de
 * cobrança: é projeção, não título emitido (ver auditoria C6). A fatura vencida entra, com ou sem a nota.
 */
export async function dadosFinanceiro(empresaId: string, agora = new Date()) {
  // Vencimento/recebimento são DIAS civis (meia-noite UTC): "hoje" e o mês pelo calendário de
  // Brasília — a conta que vence hoje não entra em "Vencidos" e o dia 1 entra no faturado do mês
  const hoje = hojeDiaCivil(agora);
  const em7 = hojeDiaCivil(agora, 8);
  const mesIni = inicioMesDiaCivil(agora);
  const mesFim = inicioMesDiaCivil(agora, 1);
  const EM_ABERTO = ["A_RECEBER", "ATRASADO"] as const;
  // Os vencidos do card "Vencidos" de Contas a receber: a fatura que passou do vencimento conta mesmo sem a nota
  const VENCIDAS = { empresaId, excluidaEm: null, AND: [condStatusVisualReceber("VENCIDO", agora) as object] };
  const [faturado, recebido, aReceber, vencidos, inadimplentes, prox7] = await Promise.all([
    // Faturado: as vendas do mês já cobradas, pela competência. O Gráfico de vendas soma também a mensalidade prevista
    // e o imposto retido. A perda conta (é despesa à parte) e a renegociada também; a renegociação não (o mesmo dinheiro)
    vendasNoPeriodo(empresaId, lerPeriodo({ mes: mesAtual(agora) }, agora), { previstas: false }),
    // Recebido pela data de cada recebimento (parcial ou total) + as recebidas antigas
    recebidoNoPeriodo(empresaId, { gte: mesIni, lt: mesFim }),
    // Em aberto pelo SALDO (a baixa parcial já entrou)
    prisma.contaReceber.aggregate({ where: { empresaId, excluidaEm: null, OR: [{ status: { in: [...EM_ABERTO] } }, { AND: VENCIDAS.AND }] }, _sum: { valor: true, valorRecebido: true }, _count: { _all: true } }),
    prisma.contaReceber.aggregate({ where: VENCIDAS, _sum: { valor: true, valorRecebido: true }, _count: { _all: true } }),
    prisma.contaReceber.groupBy({ by: ["clienteId"], where: VENCIDAS }),
    prisma.contaReceber.aggregate({ where: { empresaId, status: { in: [...EM_ABERTO] }, dataVencimento: { gte: hoje, lt: em7 } }, _sum: { valor: true, valorRecebido: true }, _count: { _all: true } }),
  ]);
  return {
    faturadoMes: faturado,
    recebidoMes: recebido.valor,
    aReceber: { valor: saldoDoAgregado(aReceber), quantidade: aReceber._count._all },
    vencidos: { valor: saldoDoAgregado(vencidos), quantidade: vencidos._count._all, clientes: inadimplentes.length },
    proximos7: { valor: saldoDoAgregado(prox7), quantidade: prox7._count._all },
  };
}

export async function dadosEquipamentos(empresaId: string, agora = new Date()) {
  const hoje = hojeDiaCivil(agora); // garantia é dia civil: a que vence hoje ainda é vigente
  // Mesma janela do filtro "Garantia vencendo" da lista de equipamentos (auditoria 05/12, N8: antes 60 aqui e 30 lá).
  // GER-05: os dois prazos vêm da configuração da empresa e voltam no dado, para o bloco dizer os dias certos.
  const prazos = await prazosAvisoDaEmpresa(empresaId);
  const limiteGarantia = hojeDiaCivil(agora, prazos.garantiaEquipamento);
  const [total, garantiaVencendo, garantiaVigente, semQr, foraDaFaixa] = await Promise.all([
    prisma.equipamento.count({ where: { empresaId, ativo: true } }),
    prisma.equipamento.count({ where: { empresaId, ativo: true, garantiaAte: { gte: hoje, lte: limiteGarantia } } }),
    prisma.equipamento.count({ where: { empresaId, ativo: true, garantiaAte: { gte: hoje } } }),
    prisma.equipamento.count({ where: { empresaId, ativo: true, qrcode: null } }),
    medicoesForaDaFaixa(empresaId, agora, prazos.foraDaFaixa),
  ]);
  return {
    total, garantiaVencendo, garantiaVigente, semQr, foraDaFaixa,
    avisoGarantiaDias: prazos.garantiaEquipamento, foraDaFaixaDias: prazos.foraDaFaixa,
  };
}


/**
 * Medições fora da faixa esperada (app ou escritório) nos últimos 30 dias: quantos equipamentos e as 3 leituras
 * mais recentes, cada uma com a OS (o gestor abre a OS e decide).
 */
export async function medicoesForaDaFaixa(empresaId: string, agora = new Date(), dias = DIAS_FORA_DA_FAIXA) {
  const desde = new Date(agora.getTime() - dias * 86_400_000);
  const where = { empresaId, foraDaFaixa: true, respondidoEm: { gte: desde }, equipamento: { ativo: true } };
  const [porEquipamento, ultimas] = await Promise.all([
    prisma.checklistResposta.groupBy({ by: ["equipamentoId"], where, _count: { _all: true } }),
    prisma.checklistResposta.findMany({
      where, orderBy: { respondidoEm: "desc" }, take: 3,
      select: {
        id: true, textoItem: true, valor: true, unidade: true, faixaMin: true, faixaMax: true,
        equipamento: { select: { nome: true, modelo: true } }, atividade: { select: { ordemServico: { select: { id: true, numero: true, chamadoNumero: true } } } },
      },
    }),
  ]);
  const n = (d: { toNumber(): number } | null) => (d === null ? null : d.toNumber());
  return {
    equipamentos: porEquipamento.length,
    ultimas: ultimas.map((r) => ({
      id: r.id, equipamento: r.equipamento.nome || r.equipamento.modelo || "Equipamento", item: r.textoItem,
      valor: n(r.valor), unidade: r.unidade, faixa: { min: n(r.faixaMin), max: n(r.faixaMax) },
      os: { id: r.atividade.ordemServico.id, numero: r.atividade.ordemServico.chamadoNumero ?? r.atividade.ordemServico.numero },
    })),
  };
}

/** PMOC: planos vigentes e os avisos de vencimento em aberto (os que ainda não tiveram ciência) */
export async function dadosPmoc(empresaId: string, agora = new Date()) {
  // V-04: a configuração uma vez só (os avisos usam os mesmos dias)
  const [vigentes, { avisos, diasAviso }] = await Promise.all([
    prisma.pmoc.count({ where: { empresaId, ativo: true, ...filtroStatusPmoc("VIGENTE", agora) } }),
    configPmoc(empresaId).then(async ({ diasAviso }) => ({ diasAviso, avisos: await avisosAtivos(empresaId, agora, diasAviso) })),
  ]);
  return {
    vigentes, diasAviso,
    vencendo: avisos.filter((a) => a.tipo === "VENCENDO").length,
    expirados: avisos.filter((a) => a.tipo === "EXPIRADO").length,
    // os mais urgentes primeiro: expirados, depois os que expiram antes
    avisos: [...avisos].sort((a, b) => (a.tipo === b.tipo ? a.dataExpiracao.localeCompare(b.dataExpiracao) : a.tipo === "EXPIRADO" ? -1 : 1)).slice(0, 5)
      .map((a) => ({ id: a.pmocId, nome: a.nome, cliente: a.cliente, tipo: a.tipo, texto: a.texto })),
  };
}

export const dadosFrota = (empresaId: string) => contarAlertasVeiculos(empresaId);

/** V-02: só os três números do bloco, só lendo (antes gravava os vencidos e contava seis coisas para usar três) */
export const dadosPrazos = (empresaId: string, comCompras: boolean, eo: EscopoOs = {}, agora = new Date()) =>
  contarPrazosDoPainel(empresaId, eo, comCompras, agora);
