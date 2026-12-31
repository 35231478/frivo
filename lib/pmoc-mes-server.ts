/**
 * O MÊS QUE NÃO FOI FEITO, lado do servidor (as regras: lib/pmoc-mes). Vale para todos os planos ativos do cliente: quem
 * tem um plano por local remarca ou justifica o mês inteiro de uma vez. Cada visita é gravada sozinha: a falha de uma
 * volta com o motivo e não para as outras. As mudanças ficam no histórico da OS e no de cada plano.
 */
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { lugaresDasVisitas } from "@/lib/calendario/fila-de-visitas-server";
import { horaAoRemarcar, naHora } from "@/lib/calendario/hora-padrao";
import { horaPadraoDaEmpresa } from "@/lib/calendario/hora-padrao-server";
import { horaDeMinutos } from "@/lib/atendimento/prazo";
import { avisarClienteRemarcacao } from "@/lib/despacho/aviso-cliente-server";
import { moverAtividade } from "@/lib/despacho/mover-server";
import { comEscopo } from "@/lib/escopo/proprios";
import { horaBR } from "@/lib/fuso";
import { reservarNumeros } from "@/lib/numeracao-server";
import { prazoPadrao } from "@/lib/os/prazo-execucao";
import { motivoBloqueioInativacao } from "@/lib/os-server";
import { dataBR, hojeISO } from "@/lib/pmoc";
import { descricaoDaOs, periodoDaOs } from "@/lib/pmoc-cronograma";
import { carregarCronograma, executorDaLinha, type PlanoCarregado } from "@/lib/pmoc-cronograma-server";
import { registrarHistorico } from "@/lib/pmoc-documento-server";
import { composicaoParaGerar, dadosDaComposicao, fraseDaReserva, type Composicao } from "@/lib/pmoc-executor-server";
import {
  ACAO_JUSTIFICOU, ACAO_NOVA_VISITA, ACAO_REMARCOU_MES, ACAO_RETIROU_JUSTIFICATIVA, detalheDaJustificativa, porMesEDia, visitasSemFazer,
  type PedidoDoMes, type ResultadoDaVisita, type VisitaDoMes, type VisitaNaTela,
} from "@/lib/pmoc-mes";
import { veiculoSugerido } from "@/lib/veiculos/sugerido-server";
import { rotuloDoEquipamento } from "@/lib/pmoc-ocorrencias";
import { tituloCompetencia } from "@/lib/pmoc-relatorio-mensal";
import { agendarLote, notificarAtribuicao, notificarOsCancelada } from "@/lib/push/eventos";
import { plural } from "@/lib/texto/plural";

type Tx = Prisma.TransactionClient;
const travar = (tx: Tx, pmocId: string) => tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`pmoc-cronograma:${pmocId}`}))`;
/** `escopoOrdens`: "Ver só os próprios" em OS (lib/escopo/proprios › filtroOrdens); vazio = todas */
export interface AtorDoMes { empresaId: string; usuarioId: string; podeCancelarOs: boolean; escopoOrdens?: Prisma.OrdemServicoWhereInput }

/** Só as visitas cujas OS a pessoa alcança: o plano não é atalho para mudar a OS que ela não abre */
async function doEscopo<V extends { osId: string }>(empresaId: string, visitas: V[], escopo?: Prisma.OrdemServicoWhereInput): Promise<V[]> {
  if (!escopo || !Object.keys(escopo).length || !visitas.length) return visitas;
  const minhas = new Set((await prisma.ordemServico.findMany({ where: comEscopo<Prisma.OrdemServicoWhereInput>({ empresaId, id: { in: visitas.map((v) => v.osId) } }, escopo), select: { id: true } })).map((o) => o.id));
  return visitas.filter((v) => minhas.has(v.osId));
}

/** O plano e os outros planos publicados e ativos do mesmo cliente (null = não existe nesta empresa) */
async function planosDoCliente(pmocId: string, empresaId: string): Promise<PlanoCarregado[] | null> {
  const p = await prisma.pmoc.findFirst({ where: { id: pmocId, empresaId }, select: { clienteId: true } });
  if (!p) return null;
  const outros = await prisma.pmoc.findMany({ where: { empresaId, clienteId: p.clienteId, ativo: true, status: "PUBLICADO", id: { not: pmocId } }, orderBy: { criadoEm: "asc" }, select: { id: true } });
  const planos: PlanoCarregado[] = [];
  for (const id of [pmocId, ...outros.map((o) => o.id)]) { const c = await carregarCronograma(prisma, id, empresaId); if (c) planos.push(c); }
  return planos.length ? planos : null;
}

/** As visitas sem fazer do cliente, com o que a tela mostra */
export async function lerMeses(pmocId: string, empresaId: string, escopoOrdens?: Prisma.OrdemServicoWhereInput, agora = new Date()): Promise<VisitaNaTela[] | null> {
  const planos = await planosDoCliente(pmocId, empresaId);
  if (!planos) return null;
  const hoje = hojeISO(agora), plano = new Map(planos.map((c) => [c.id, c]));
  const servico = new Map(planos.flatMap((c) => c.linhas.map((l) => [l.id, l.tipoOs.nome] as const)));
  const visitas = await doEscopo(empresaId, planos.flatMap((c) => visitasSemFazer(c.id, c.estado, hoje)).sort(porMesEDia), escopoOrdens);
  const [ordens, equipamentos] = await Promise.all([
    prisma.ordemServico.findMany({
      where: { id: { in: visitas.map((v) => v.osId) }, empresaId },
      select: { id: true, unidade: { select: { nome: true } }, atividades: { orderBy: { criadoEm: "asc" }, take: 1, select: { dataAgendada: true, semHorario: true, tecnico: { select: { nome: true } } } } },
    }),
    // Só os que ficaram sem atender aparecem pelo nome; a visita inteira mostra a quantidade
    prisma.equipamento.findMany({ where: { id: { in: [...new Set(visitas.filter((v) => !v.remarcavel).flatMap((v) => v.equipamentos.map((e) => e.id)))] }, empresaId }, select: { id: true, patrimonio: true, nome: true, marca: true, modelo: true } }),
  ]);
  const os = new Map(ordens.map((o) => [o.id, o])), eq = new Map(equipamentos.map((e) => [e.id, rotuloDoEquipamento(e)]));
  return visitas.map((v) => {
    const o = os.get(v.osId), a = o?.atividades[0];
    return {
      ...v, plano: plano.get(v.pmocId)!.nome, fimDoPlano: plano.get(v.pmocId)!.estado.pmoc.dataExpiracao, local: o?.unidade?.nome ?? null, servico: servico.get(v.cronogramaId) ?? "", tecnico: a?.tecnico?.nome ?? null,
      hora: a?.dataAgendada && !a.semHorario ? horaBR(a.dataAgendada) : null,
      equipamentos: v.equipamentos.map((e) => ({ ...e, rotulo: eq.get(e.id) ?? "" })),
    };
  });
}

type Pedido<A extends PedidoDoMes["acao"]> = Extract<PedidoDoMes, { acao: A }>;
const SEM_VISITA = "Esta visita não está mais entre as que faltam fazer. Atualize a página.";
export type RespostaDoMes = { ok: true; resultados: ResultadoDaVisita[] } | { ok: false; status: number; erro: string };
const recusa = (status: number, erro: string): RespostaDoMes => ({ ok: false, status, erro });
const NAO_EXISTE = recusa(404, "PMOC não encontrado. Atualize a página.");

/** Uma linha no histórico de cada plano e mês, com as visitas que deram certo */
async function anotarPorMes(ator: AtorDoMes, feitas: VisitaDoMes[], acao: string, texto: (titulo: string, vs: VisitaDoMes[]) => string) {
  const grupos = new Map<string, VisitaDoMes[]>();
  for (const v of feitas) grupos.set(`${v.pmocId}|${v.mes}`, [...(grupos.get(`${v.pmocId}|${v.mes}`) ?? []), v]);
  for (const vs of grupos.values()) await registrarHistorico(prisma, { pmocId: vs[0].pmocId, usuarioId: ator.usuarioId, acao, detalhes: texto(tituloCompetencia(vs[0].mes), vs) });
}

export async function remarcarMes(pmocId: string, ator: AtorDoMes, d: Pedido<"remarcar">, agora = new Date()): Promise<RespostaDoMes> {
  const hoje = hojeISO(agora);
  if (d.visitas.some((v) => v.dia < hoje)) return recusa(400, "Escolha hoje ou um dia à frente.");
  const planos = await planosDoCliente(pmocId, ator.empresaId);
  if (!planos) return NAO_EXISTE;
  const daqui = new Map((await doEscopo(ator.empresaId, planos.flatMap((c) => visitasSemFazer(c.id, c.estado, hoje)), ator.escopoOrdens)).map((v) => [v.osId, v]));
  const horaPadrao = await horaPadraoDaEmpresa(ator.empresaId);
  const resultados: ResultadoDaVisita[] = [], feitas: VisitaDoMes[] = [], para = new Map<string, string>(), avisar: { r: ResultadoDaVisita; quando: Date }[] = [];
  for (const { osId, dia } of d.visitas) {
    const v = daqui.get(osId);
    if (!v?.remarcavel || !v.atividadeId) { resultados.push({ osId, numero: v?.numero ?? "", ok: false, erro: SEM_VISITA }); continue; }
    const a = await prisma.atividadeOs.findUnique({ where: { id: v.atividadeId }, select: { dataAgendada: true, semHorario: true } });
    const m = await moverAtividade(ator, { atividadeId: v.atividadeId, dia, hora: horaAoRemarcar(a, horaPadrao), confirmarConflito: d.confirmarConflito, origem: "pelo plano de manutenção" });
    if (!m.ok) { resultados.push({ osId, numero: v.numero, ok: false, erro: m.erro, ...(m.conflitos ? { conflito: true } : {}) }); continue; }
    const r: ResultadoDaVisita = { osId, numero: v.numero, ok: true };
    resultados.push(r); feitas.push(v); para.set(osId, dia);
    if (d.avisarCliente) avisar.push({ r, quando: m.visita.quando });
  }
  await anotarPorMes(ator, feitas, ACAO_REMARCOU_MES, (titulo, vs) =>
    [`${titulo}: ${vs.map((v) => `${v.numero} de ${dataBR(v.dia)} para ${dataBR(para.get(v.osId)!)}`).join("; ")}.`, d.motivo ? `Motivo: ${d.motivo}` : ""].filter(Boolean).join("\n"));
  for (const { r, quando } of avisar) { const e = await avisarClienteRemarcacao(ator.empresaId, ator.usuarioId, { osId: r.osId, quando }); if (!e.ok) r.aviso = e.motivo; }
  return { ok: true, resultados };
}

export async function justificarMes(pmocId: string, ator: AtorDoMes, d: Pedido<"justificar">, agora = new Date()): Promise<RespostaDoMes> {
  if (d.cancelar && !ator.podeCancelarOs) return recusa(403, "Cancelar OS exige a permissão Ordens de serviço › Excluir.");
  const planos = await planosDoCliente(pmocId, ator.empresaId);
  if (!planos) return NAO_EXISTE;
  const daqui = new Map((await doEscopo(ator.empresaId, planos.flatMap((c) => visitasSemFazer(c.id, c.estado, hojeISO(agora))), ator.escopoOrdens)).map((v) => [v.osId, v]));
  const j = { motivo: d.motivo, observacao: d.observacao }, porque = [d.motivo, d.observacao].filter(Boolean).join(": ");
  const resultados: ResultadoDaVisita[] = [], feitas: VisitaDoMes[] = [], avisos: (() => Promise<unknown>)[] = [];
  for (const osId of new Set(d.osIds)) {
    const v = daqui.get(osId), falha = (erro: string) => resultados.push({ osId, numero: v?.numero ?? "", ok: false, erro });
    if (!v) { falha(SEM_VISITA); continue; }
    const cancela = !!d.cancelar && v.remarcavel;
    if (v.tipo === "POR_VIR" && !cancela) { falha("A visita ainda está no prazo: cancele a OS ou remarque."); continue; }
    const bloqueio = cancela ? await motivoBloqueioInativacao(osId) : null;
    if (bloqueio) { falha(bloqueio); continue; }
    const feito = await prisma.$transaction(async (tx) => {
      await travar(tx, v.pmocId);
      if (cancela) {
        // De novo dentro da trava: ninguém começou a visita entre a tela e o toque
        // sem-empresa: a OS está entre as visitas dos planos lidos com a empresa
        const n = await tx.ordemServico.updateMany({ where: { id: osId, status: { in: ["ABERTA", "AGUARDANDO_ATENDIMENTO", "AGENDADA"] }, atividades: { every: { status: "AGENDADA" } } }, data: { status: "CANCELADA" } });
        if (!n.count) return false;
        await tx.osHistorico.create({ data: { ordemServicoId: osId, usuarioId: ator.usuarioId, acao: "OS inativada (cancelada)", detalhes: `AGENDADA → CANCELADA — Motivo: ${porque} (visita não feita do plano de manutenção).` } });
      } else await tx.osHistorico.create({ data: { ordemServicoId: osId, usuarioId: ator.usuarioId, acao: "Visita não feita justificada", detalhes: porque } });
      return true;
    });
    if (!feito) { falha("A visita já começou. Atualize a página."); continue; }
    if (cancela) avisos.push(() => notificarOsCancelada(ator.empresaId, osId, porque));
    resultados.push({ osId, numero: v.numero, ok: true }); feitas.push(v);
  }
  await anotarPorMes(ator, feitas, ACAO_JUSTIFICOU, (titulo, vs) => detalheDaJustificativa(titulo, vs.map((v) => v.numero), j));
  await agendarLote(avisos);
  return { ok: true, resultados };
}

export async function retirarJustificativa(pmocId: string, ator: AtorDoMes, d: Pedido<"retirar">, agora = new Date()): Promise<RespostaDoMes> {
  const planos = await planosDoCliente(pmocId, ator.empresaId);
  if (!planos) return NAO_EXISTE;
  const [v] = await doEscopo(ator.empresaId, planos.flatMap((c) => visitasSemFazer(c.id, c.estado, hojeISO(agora))).filter((x) => x.osId === d.osId), ator.escopoOrdens);
  if (!v?.justificativa) return recusa(409, "Esta visita não tem justificativa.");
  await anotarPorMes(ator, [v], ACAO_RETIROU_JUSTIFICATIVA, (titulo) => detalheDaJustificativa(titulo, [v.numero], null));
  await prisma.osHistorico.create({ data: { ordemServicoId: v.osId, usuarioId: ator.usuarioId, acao: "Visita não feita: justificativa retirada", detalhes: v.justificativa.motivo } });
  return { ok: true, resultados: [{ osId: v.osId, numero: v.numero, ok: true }] };
}

/**
 * A NOVA VISITA dos equipamentos que ficaram sem fazer: uma OS nova, com o mesmo serviço, local e técnico, na mesma
 * competência. As execuções passam para ela (a de antes fica no histórico das duas OS e na ligação entre elas). O dia
 * previsto pelo cronograma não muda, então o "Reagendar atividades" trata a data como escolhida à mão e não a puxa.
 */
export async function marcarNovaVisita(pmocId: string, ator: AtorDoMes, d: Pedido<"nova-visita">, agora = new Date()): Promise<RespostaDoMes & { dia?: string }> {
  const hoje = hojeISO(agora);
  if (d.dia < hoje) return recusa(400, "Escolha hoje ou um dia à frente.");
  const planos = await planosDoCliente(pmocId, ator.empresaId);
  if (!planos) return NAO_EXISTE;
  const dono = planos.find((c) => c.estado.execucoes.some((x) => x.os?.id === d.osId));
  if (!dono || !(await doEscopo(ator.empresaId, [{ osId: d.osId }], ator.escopoOrdens)).length) return recusa(404, SEM_VISITA);
  const avisos: (() => Promise<unknown>)[] = [];
  const feito = await prisma.$transaction(async (tx) => {
    await travar(tx, dono.id);
    const c = (await carregarCronograma(tx, dono.id, ator.empresaId))!;
    const v = visitasSemFazer(c.id, c.estado, hoje).find((x) => x.osId === d.osId && !x.remarcavel);
    const ids = [...new Set(d.equipamentoIds)];
    if (!v || ids.some((e) => !v.equipamentos.some((x) => x.id === e))) return recusa(409, SEM_VISITA);
    const cobertos = new Set(c.estado.equipamentos.filter((e) => e.ativo).map((e) => e.id));
    if (ids.some((e) => !cobertos.has(e))) return recusa(409, "Um dos equipamentos está inativo ou saiu do cliente.");
    // sem-empresa: a OS está entre as visitas do plano lido com a empresa
    const antiga = await tx.ordemServico.findUniqueOrThrow({
      where: { id: d.osId },
      select: { unidadeId: true, tipoOsId: true, contratoId: true, atividades: { orderBy: { criadoEm: "asc" }, take: 1, select: { titulo: true, duracaoMin: true, equipeId: true, tecnico: { select: { id: true, ativo: true } }, tecnicosEquipe: { select: { tecnico: { select: { id: true, ativo: true } } } } } } },
    });
    const a = antiga.atividades[0], linha = c.linhas.find((l) => l.id === v.cronogramaId)!;
    // Quem fez a primeira; se saiu da empresa, quem o plano manda
    const outros = (a?.tecnicosEquipe ?? []).filter((t) => t.tecnico.ativo).map((t) => t.tecnico.id);
    const doPlano = executorDaLinha(c, linha);
    const mesmos = a?.tecnico?.ativo ? { responsavel: a.tecnico.id, equipeId: a.equipeId } : null;
    const comp = mesmos ? { ...mesmos, outros, veiculoId: await veiculoSugerido(tx, c.empresaId, mesmos) } : doPlano ? await composicaoParaGerar(tx, c.empresaId, doPlano, linha.tipoOsId) : null;
    const executor: Composicao | null = comp && "responsavel" in comp ? comp : null;
    const horaPadrao = await horaPadraoDaEmpresa(c.empresaId, tx);
    const lugar = (await lugaresDasVisitas(tx, c.empresaId, [{ chave: "0", dia: d.dia, tecnicos: executor ? [executor.responsavel, ...executor.outros] : [], local: { id: antiga.unidadeId! } }], horaPadrao)).get("0");
    const dia = lugar?.dia ?? d.dia, quando = naHora(dia, lugar ? horaDeMinutos(lugar.inicioMin) : horaPadrao);
    const [numero] = await reservarNumeros(tx, c.empresaId, "os", 1);
    const titulo = a?.titulo ?? linha.tipoOs.nome, quantos = plural(ids.length, "equipamento", "equipamentos");
    const nova = await tx.ordemServico.create({
      data: {
        empresaId: c.empresaId, numero, clienteId: c.clienteId, unidadeId: antiga.unidadeId, criadoPorId: ator.usuarioId, contratoId: antiga.contratoId, tipoOsId: antiga.tipoOsId,
        status: "AGENDADA", origem: "RECORRENTE", periodoRecorrencia: periodoDaOs(v.mes), prioridade: "NORMAL",
        descricao: `${descricaoDaOs(titulo, c.nome, v.mes)}\nNova visita da ${v.numero}, de ${dataBR(v.dia)}: ${quantos}.`, previsaoConclusao: quando, prazoExecucao: prazoPadrao(quando, linha.tipoOs.prazoExecucaoDias),
        atividades: { create: {
          empresaId: c.empresaId, tipoOsId: antiga.tipoOsId, titulo, status: "AGENDADA", dataAgendada: quando, semHorario: false, duracaoMin: a?.duracaoMin ?? null,
          ...(executor ? dadosDaComposicao(executor) : {}), equipamentos: { create: ids.map((equipamentoId) => ({ equipamentoId })) },
        } },
        historico: { create: { usuarioId: ator.usuarioId, acao: "OS gerada como nova visita do PMOC", detalhes: `${tituloCompetencia(v.mes)}, plano ${c.nome}: ${quantos} da ${v.numero}.${executor ? fraseDaReserva(executor) : ""}` } },
      },
      select: { id: true, numero: true, atividades: { select: { id: true } } },
    });
    await tx.pmocExecucao.updateMany({ where: { pmocId: c.id, ordemServicoId: d.osId, equipamentoId: { in: ids } }, data: { ordemServicoId: nova.id } });
    await tx.osVinculo.create({ data: { empresaId: c.empresaId, ordemServicoId: nova.id, vinculadaId: d.osId, criadoPorId: ator.usuarioId } });
    await tx.osHistorico.create({ data: { ordemServicoId: d.osId, usuarioId: ator.usuarioId, acao: "Nova visita marcada", detalhes: `${nova.numero} em ${dataBR(dia)}: ${quantos}.` } });
    const nomes = (await tx.equipamento.findMany({ where: { id: { in: ids } }, select: { patrimonio: true, nome: true, marca: true, modelo: true } })).map(rotuloDoEquipamento);
    const motivos = [...new Set(v.equipamentos.filter((e) => ids.includes(e.id) && e.motivo).map((e) => e.motivo!))];
    await registrarHistorico(tx, { pmocId: c.id, usuarioId: ator.usuarioId, acao: ACAO_NOVA_VISITA, detalhes: `${tituloCompetencia(v.mes)}: ${nova.numero} em ${dataBR(dia)}, no lugar da ${v.numero} de ${dataBR(v.dia)}.\n${nomes.slice(0, 5).join("; ")}${nomes.length > 5 ? ` e mais ${nomes.length - 5}` : ""}.${motivos.length ? `\nAntes: ${motivos.join("; ")}` : ""}` });
    if (executor) avisos.push(() => notificarAtribuicao(nova.atividades[0].id, [executor.responsavel, ...executor.outros]));
    return { ok: true as const, dia, resultados: [{ osId: nova.id, numero: nova.numero, ok: true }] };
  }, { timeout: 60_000, maxWait: 20_000 });
  await agendarLote(avisos);
  return feito;
}

/** Uma porta só para as quatro ações */
export function agirNoMes(pmocId: string, ator: AtorDoMes, d: PedidoDoMes): Promise<RespostaDoMes> {
  if (d.acao === "remarcar") return remarcarMes(pmocId, ator, d);
  if (d.acao === "justificar") return justificarMes(pmocId, ator, d);
  return d.acao === "retirar" ? retirarJustificativa(pmocId, ator, d) : marcarNovaVisita(pmocId, ator, d);
}
