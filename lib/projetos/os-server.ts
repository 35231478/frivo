/**
 * PROJETOS / OBRAS (O-1, PR B) — as OS da obra no banco: gerar pelas etapas (prévia e idempotente), reagendar e cancelar
 * em lote só o que não começou (com motivo e trilha), ligar e desligar OS avulsa, a quantidade executada e as leituras
 * (a aba, a Central da OS, o Resumo, as Pendências). As regras puras estão em lib/projetos/geracao.ts.
 *
 * A OS gerada é uma OS comum (número pelo contador, status Agendada, uma atividade com o tipo de OS da etapa no dia, ao
 * meio-dia): entra no calendário, na lista de OS e no app do técnico sem nada a mais. Quem executa vem da etapa, pela
 * mesma regra do PMOC e da OS aberta à mão (lib/pmoc-executor-server › composicaoParaGerar, só lida).
 * Tudo sob uma trava por obra (`pg_advisory_xact_lock`): dois cliques não duplicam nem correm juntos.
 */
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { agendarLote, notificarOsCancelada, notificarReagendamento } from "@/lib/push/eventos";
import { comEscopo, daOs } from "@/lib/escopo/proprios";
import { temModulo } from "@/lib/modulos/servidor";
import { reservarNumeros } from "@/lib/numeracao-server";
import { motivoBloqueioInativacao } from "@/lib/os-server";
import { chaveDiaBR, instanteBR } from "@/lib/fuso";
import { horaAoRemarcar, naHora } from "@/lib/calendario/hora-padrao";
import { horaPadraoDaEmpresa } from "@/lib/calendario/hora-padrao-server";
import { composicaoParaGerar, dadosDaComposicao } from "@/lib/pmoc-executor-server";
import { whereOsAtrasada } from "@/lib/os/prazo-execucao";
import { dataBR, dataISO, hojeISO, LIMITE_OS_DA_OBRA, paraData, SITUACOES_EM_ANDAMENTO, type Frequencia } from "@/lib/projetos/regras";
import {
  descricaoDaOs, futurasNaoIniciadas, MAX_OS_POR_GERACAO, MSG_OS_EM_OUTRA_OBRA, MSG_OS_NAO_ENCONTRADA, MSG_OS_OUTRO_CLIENTE, MSG_SO_VINCULADA,
  feriadosNasEtapas, planoDeGeracao, planoReagendar, type DiasDaObra, type EtapaParaGerar, type OsExistente, type OsPlanejada,
} from "@/lib/projetos/geracao";
import { ErroProjeto, MSG_PROJETO_INATIVO, MSG_PROJETO_NAO_ENCONTRADO, registrar, validarVinculosEtapa, type QuemFez } from "@/lib/projetos/servidor";
import { rotuloEquipe } from "@/lib/atividade-equipe";
import { ehFeriado } from "@/lib/atendimento/prazo";
import { feriadosDaEmpresa } from "@/lib/atendimento/prazo-server";

type Tx = Prisma.TransactionClient;
type Db = Tx | typeof prisma;
/** "1 OS movida", "3 OS movidas" (PRJ-11: sem "(s)") */
const contarOs = (n: number, um: string, varios: string) => `${n} OS ${n === 1 ? um : varios}`;

/** `escopoOrdens`: "Ver só os próprios" (COM-1); vale para ligar e desligar OS da obra */
/** O que avisar aos técnicos depois de gravar (muitas OS juntas: um resumo por pessoa) */
type Avisos = (() => Promise<unknown>)[];

export interface AtorObra extends QuemFez { empresaId: string; podeCancelarOs: boolean; escopoOrdens?: Prisma.OrdemServicoWhereInput }

const travar = (tx: Tx, projetoId: string) => tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`projeto-os:${projetoId}`}))`;
/** O dia "AAAA-MM-DD" ao meio-dia de Brasília (a hora das OS geradas, como no PMOC): só um instante — a atividade vai "sem horário" */
const meioDia = (dia: string) => { const [a, m, d] = dia.split("-").map(Number); return instanteBR(a, m - 1, d, 12, 0); };

/* ───────── leitura do estado ───────── */

export async function carregarObra(db: Db, empresaId: string, projetoId: string) {
  const p = await db.projeto.findFirst({
    where: { id: projetoId, empresaId },
    select: {
      id: true, numero: true, titulo: true, ativo: true, situacao: true, clienteId: true, unidadeId: true, incluiSabado: true, incluiDomingo: true,
      etapas: { orderBy: [{ ordem: "asc" }, { criadoEm: "asc" }], select: { id: true, nome: true, dataInicio: true, dataFim: true, frequenciaOs: true, tipoOsId: true, tecnicoId: true, equipeId: true } },
      ordens: {
        select: {
          id: true, etapaId: true, chave: true, origem: true, dataPrevista: true,
          ordemServico: {
            select: {
              id: true, numero: true, status: true,
              atividades: { orderBy: { criadoEm: "asc" }, take: 1, select: { id: true, status: true, dataAgendada: true, _count: { select: { equipamentos: { where: { feito: true } } } } } },
            },
          },
        },
      },
    },
  });
  if (!p) return null;
  const feriados = await feriadosDaEmpresa(db, empresaId);
  const existentes: OsExistente[] = p.ordens.map((x) => {
    const os = x.ordemServico; const a = os?.atividades[0];
    return {
      vinculoId: x.id, etapaId: x.etapaId, chave: x.chave, origem: x.origem, dataPrevista: x.dataPrevista ? chaveDiaBR(x.dataPrevista) : null,
      os: os ? { id: os.id, numero: os.numero, status: os.status, atividadeId: a?.id ?? null, atividadeStatus: a?.status ?? null, dia: a?.dataAgendada ? chaveDiaBR(a.dataAgendada) : null, feitos: a?._count.equipamentos ?? 0 } : null,
    };
  });
  const etapas: (EtapaParaGerar & { tecnicoId: string | null; equipeId: string | null })[] = p.etapas.map((e) => ({
    id: e.id, nome: e.nome, dataInicio: dataISO(e.dataInicio), dataFim: dataISO(e.dataFim), frequenciaOs: e.frequenciaOs, tipoOsId: e.tipoOsId, tecnicoId: e.tecnicoId, equipeId: e.equipeId,
  }));
  return { ...p, etapasGerar: etapas, existentes, dias: { incluiSabado: p.incluiSabado, incluiDomingo: p.incluiDomingo, ehFeriado: (dia: string) => ehFeriado(dia, feriados) } as DiasDaObra };
}
type Obra = NonNullable<Awaited<ReturnType<typeof carregarObra>>>;

async function obraOuErro(db: Db, empresaId: string, projetoId: string, exigirAtiva = true): Promise<Obra> {
  const o = await carregarObra(db, empresaId, projetoId);
  if (!o) throw new ErroProjeto(null, MSG_PROJETO_NAO_ENCONTRADO, 404);
  if (exigirAtiva && !o.ativo) throw new ErroProjeto(null, MSG_PROJETO_INATIVO, 409);
  return o;
}

/* ───────── criar as OS ───────── */

async function criarOs(tx: Tx, o: Obra, novas: OsPlanejada[], ator: AtorObra): Promise<{ id: string; numero: string }[]> {
  if (!novas.length) return [];
  const etapaPorId = new Map(o.etapasGerar.map((e) => [e.id, e]));
  const tipos = new Map((await tx.tipoOs.findMany({ where: { empresaId: ator.empresaId, id: { in: [...new Set(o.etapasGerar.map((e) => e.tipoOsId).filter(Boolean) as string[])] } }, select: { id: true, nome: true } })).map((t) => [t.id, t.nome]));
  const composicoes = new Map<string, Awaited<ReturnType<typeof composicaoParaGerar>> | null>();
  const composicao = async (e: (typeof o.etapasGerar)[number]) => {
    if (!composicoes.has(e.id)) {
      composicoes.set(e.id, (e.tecnicoId || e.equipeId) && e.tipoOsId
        ? await composicaoParaGerar(tx, ator.empresaId, { tecnicoId: e.tecnicoId, equipeId: e.equipeId }, e.tipoOsId) : null);
    }
    return composicoes.get(e.id)!;
  };
  const numeros = await reservarNumeros(tx, ator.empresaId, "os", novas.length);
  // 17/12 ("não pode haver OS sem horário"): a visita nasce na hora padrão da agenda da empresa
  const horaPadrao = await horaPadraoDaEmpresa(ator.empresaId, tx);
  const criadas: { id: string; numero: string }[] = [];
  for (const [i, n] of novas.entries()) {
    const e = etapaPorId.get(n.etapaId)!;
    const comp = await composicao(e);
    const executor = comp && "responsavel" in comp ? dadosDaComposicao(comp) : {};
    const semExecutor = comp && "motivo" in comp ? ` Sem técnico: ${comp.motivo}.` : "";
    const quando = meioDia(n.dia);
    const os = await tx.ordemServico.create({
      data: {
        empresaId: ator.empresaId, numero: numeros[i], clienteId: o.clienteId, unidadeId: o.unidadeId, criadoPorId: ator.usuarioId, tipoOsId: e.tipoOsId,
        status: "AGENDADA", origem: "MANUAL", prioridade: "NORMAL", descricao: descricaoDaOs(e.nome, o),
        previsaoConclusao: quando, prazoExecucao: paraData(n.prazo),
        atividades: { create: { empresaId: ator.empresaId, tipoOsId: e.tipoOsId, titulo: tipos.get(e.tipoOsId ?? "") ?? e.nome, status: "AGENDADA", dataAgendada: naHora(n.dia, horaPadrao), semHorario: false, ...executor } },
        historico: { create: { usuarioId: ator.usuarioId, acao: "OS gerada pela obra", detalhes: `${o.numero} ${o.titulo}, etapa ${e.nome}: ${dataBR(n.dia)}${n.prazo !== n.dia ? ` (prazo ${dataBR(n.prazo)})` : ""}.${semExecutor}` } },
      },
      select: { id: true, numero: true },
    });
    await tx.projetoOs.create({ data: { empresaId: ator.empresaId, projetoId: o.id, etapaId: e.id, ordemServicoId: os.id, origem: "GERADA", chave: n.chave, dataPrevista: quando, criadoPorId: ator.usuarioId } });
    criadas.push(os);
  }
  return criadas;
}

export interface AjusteEtapa { id: string; frequenciaOs: Frequencia; tipoOsId: string | null; tecnicoId: string | null; equipeId: string | null }

/**
 * "Gerar OS": a prévia (confirmar = false: nada é gravado) ou a geração (os ajustes da tela vão para as etapas e para a
 * obra, com a trilha, e as OS que faltam são criadas). Só as etapas pedidas; gerar de novo não duplica.
 */
export async function gerarOs(projetoId: string, ator: AtorObra, d: { etapas: AjusteEtapa[]; incluiSabado: boolean; incluiDomingo: boolean; confirmar: boolean }, agora = new Date()) {
  for (const a of d.etapas) await validarVinculosEtapa(ator.empresaId, a);
  return prisma.$transaction(async (tx) => {
    await travar(tx, projetoId);
    const o = await obraOuErro(tx, ator.empresaId, projetoId);
    const pedidas = new Map(d.etapas.map((a) => [a.id, a]));
    if (d.etapas.some((a) => !o.etapasGerar.some((e) => e.id === a.id))) throw new ErroProjeto(null, "Etapa não encontrada. Atualize a página.", 404);
    // A prévia já com os ajustes da tela
    const etapas = o.etapasGerar.filter((e) => pedidas.has(e.id)).map((e) => ({ ...e, ...pedidas.get(e.id)! }));
    const dias: DiasDaObra = { ...o.dias, incluiSabado: d.incluiSabado, incluiDomingo: d.incluiDomingo };
    const { criar, previa } = planoDeGeracao(etapas, dias, o.existentes, hojeISO(agora));
    if (criar.length > MAX_OS_POR_GERACAO) throw new ErroProjeto(null, `São ${criar.length} OS de uma vez; o limite é ${MAX_OS_POR_GERACAO}. Gere por etapa.`, 409);
    const feriados = feriadosNasEtapas(etapas, dias, hojeISO(agora));
    // Quem foi escolhido não pode executar: a prévia avisa antes (a OS nasceria sem técnico e o motivo ficaria só no histórico)
    for (const p of previa) {
      const e = etapas.find((x) => x.id === p.etapaId)!;
      if (!p.novas || !e.tipoOsId || !(e.tecnicoId || e.equipeId)) continue;
      const c = await composicaoParaGerar(tx, ator.empresaId, { tecnicoId: e.tecnicoId, equipeId: e.equipeId }, e.tipoOsId);
      if ("motivo" in c) p.semTecnico = c.motivo;
    }
    if (!d.confirmar) return { previa, total: criar.length, feriados, criadas: [] as { id: string; numero: string }[] };
    // Os ajustes feitos na tela ficam na etapa e na obra (com a trilha)
    for (const a of d.etapas) {
      const atual = o.etapasGerar.find((e) => e.id === a.id)!;
      if (atual.frequenciaOs !== a.frequenciaOs || atual.tipoOsId !== a.tipoOsId || atual.tecnicoId !== a.tecnicoId || atual.equipeId !== a.equipeId) {
        await tx.projetoEtapa.update({ where: { id: a.id }, data: { frequenciaOs: a.frequenciaOs, tipoOsId: a.tipoOsId, tecnicoId: a.tecnicoId, equipeId: a.equipeId } });
        await registrar(tx, ator.empresaId, projetoId, ator, "ETAPA_EDITADA", `${atual.nome}: ajustada ao gerar as OS`);
      }
    }
    if (o.incluiSabado !== d.incluiSabado || o.incluiDomingo !== d.incluiDomingo) {
      await tx.projeto.update({ where: { id: projetoId }, data: { incluiSabado: d.incluiSabado, incluiDomingo: d.incluiDomingo } });
      await registrar(tx, ator.empresaId, projetoId, ator, "EDITOU", `OS no sábado: ${d.incluiSabado ? "Sim" : "Não"}; OS no domingo: ${d.incluiDomingo ? "Sim" : "Não"}`);
    }
    const o2 = { ...o, etapasGerar: o.etapasGerar.map((e) => ({ ...e, ...(pedidas.get(e.id) ?? {}) })) };
    const criadas = await criarOs(tx, o2, criar, ator);
    if (criadas.length) await registrar(tx, ator.empresaId, projetoId, ator, "OS_GERADAS", `${criadas.length} OS: ${previa.filter((p) => p.novas).map((p) => `${p.nome} (${p.novas})`).join("; ")}`);
    return { previa, total: criar.length, feriados, criadas };
  }, { timeout: 120_000, maxWait: 20_000 });
}

/* ───────── reagendar ───────── */

/** "Reagendar": deixa a agenda igual às etapas (prévia sem gravar; com confirmar, move, cria e cancela com o motivo) */
export async function reagendar(projetoId: string, ator: AtorObra, d: { confirmar: boolean; motivo?: string | null }, agora = new Date()) {
  const avisos: Avisos = [];
  const resultado = await prisma.$transaction(async (tx) => {
    await travar(tx, projetoId);
    const o = await obraOuErro(tx, ator.empresaId, projetoId);
    const plano = planoReagendar(o.etapasGerar, o.dias, o.existentes, hojeISO(agora));
    const resumo = {
      mover: plano.mover.map((m) => ({ numero: m.numero, de: m.de, para: m.para })), criar: plano.criar.length,
      cancelar: plano.cancelar.map((c) => ({ numero: c.numero, dia: c.dia })), mantidas: plano.mantidas,
    };
    if (!d.confirmar) return { ...resumo, feito: null };
    if (plano.cancelar.length && !d.motivo) throw new ErroProjeto("motivo", "Informe o motivo.", 400);
    const horaPadrao = plano.mover.length ? await horaPadraoDaEmpresa(ator.empresaId, tx) : "";
    for (const m of plano.mover) {
      const para = meioDia(m.para);
      if (m.atividadeId) {
        // o novo dia com a hora que a visita já tinha; a antiga "sem horário" recebe a hora padrão (17/12)
        const atual = await tx.atividadeOs.findUnique({ where: { id: m.atividadeId }, select: { dataAgendada: true, semHorario: true } });
        await tx.atividadeOs.update({ where: { id: m.atividadeId }, data: { dataAgendada: naHora(m.para, horaAoRemarcar(atual, horaPadrao)), semHorario: false } });
        const atividadeId = m.atividadeId;
        avisos.push(() => notificarReagendamento(ator.empresaId, atividadeId, atual?.dataAgendada ?? null));
      }
      await tx.ordemServico.update({ where: { id: m.osId }, data: { previsaoConclusao: para, prazoExecucao: paraData(m.prazo) } });
      await tx.projetoOs.update({ where: { id: m.vinculoId }, data: { dataPrevista: para } });
      await tx.osHistorico.create({ data: { ordemServicoId: m.osId, usuarioId: ator.usuarioId, acao: "OS reagendada pela obra", detalhes: `${o.numero}: de ${dataBR(m.de)} para ${dataBR(m.para)}.` } });
    }
    const canceladas = await cancelar(tx, o, plano.cancelar, ator, d.motivo ?? "", "reagendamento", avisos);
    const criadas = await criarOs(tx, o, plano.criar, ator);
    const partes = [plano.mover.length && contarOs(plano.mover.length, "movida", "movidas"), criadas.length && contarOs(criadas.length, "criada", "criadas"), canceladas.canceladas.length && contarOs(canceladas.canceladas.length, "cancelada", "canceladas")].filter(Boolean);
    if (partes.length) await registrar(tx, ator.empresaId, projetoId, ator, "OS_REAGENDADAS", `${partes.join(", ")}${canceladas.canceladas.length ? ` — Motivo: ${d.motivo}` : ""}${canceladas.travadas.length ? `. Ficaram: ${canceladas.travadas.map((t) => t.numero).join(", ")}` : ""}`);
    return { ...resumo, feito: { movidas: plano.mover.length, criadas: criadas.length, canceladas: canceladas.canceladas, travadas: canceladas.travadas } };
  }, { timeout: 120_000, maxWait: 20_000 });
  await agendarLote(avisos);
  return resultado;
}

/**
 * Cancela as OS (que ainda não começaram) com o motivo no histórico de cada uma. A chave de geração é liberada: gerar de
 * novo pode recriar aquele dia (cancelar pela obra tira da agenda, não proíbe para sempre). A OS cancelada continua ligada
 * à obra. Sem a permissão de cancelar OS, ou com a OS numa medição, ela fica e o motivo volta.
 */
async function cancelar(tx: Tx, o: Obra, lista: { vinculoId: string; osId: string; numero: string }[], ator: AtorObra, motivo: string, como: string, avisos: Avisos) {
  const r = { canceladas: [] as string[], travadas: [] as { numero: string; motivo: string }[] };
  for (const c of lista) {
    const bloqueio = ator.podeCancelarOs ? await motivoBloqueioInativacao(c.osId) : "sem permissão para cancelar OS";
    if (bloqueio) { r.travadas.push({ numero: c.numero, motivo: bloqueio }); continue; }
    // Confere de novo, dentro da trava: ninguém começou a OS entre a tela e o clique
    const n = await tx.ordemServico.updateMany({ where: { id: c.osId, status: { in: ["ABERTA", "AGENDADA"] } }, data: { status: "CANCELADA" } });
    if (!n.count) continue;
    await tx.projetoOs.update({ where: { id: c.vinculoId }, data: { chave: null } });
    await tx.osHistorico.create({ data: { ordemServicoId: c.osId, usuarioId: ator.usuarioId, acao: "OS inativada (cancelada)", detalhes: `AGENDADA → CANCELADA — Motivo: ${motivo} (${como} da obra ${o.numero}).` } });
    avisos.push(() => notificarOsCancelada(ator.empresaId, c.osId, motivo));
    r.canceladas.push(c.numero);
  }
  return r;
}

/* ───────── cancelar em lote ───────── */

/** As OS futuras não iniciadas da obra (ou da etapa): o impacto antes de cancelar em lote; com confirmar, cancela */
export async function cancelarFuturas(projetoId: string, ator: AtorObra, d: { motivo: string; etapaId: string | null; confirmar: boolean }, agora = new Date()) {
  const avisos: Avisos = [];
  const resultado = await prisma.$transaction(async (tx) => {
    await travar(tx, projetoId);
    const o = await obraOuErro(tx, ator.empresaId, projetoId, false);
    const lista = futurasNaoIniciadas(o.existentes, hojeISO(agora), d.etapaId);
    const impacto = lista.map((x) => ({ numero: x.numero, dia: x.dia, etapa: o.etapasGerar.find((e) => e.id === x.etapaId)?.nome ?? null }));
    if (!d.confirmar) return { impacto, feito: null };
    const r = await cancelar(tx, o, lista, ator, d.motivo, "cancelamento em lote", avisos);
    if (r.canceladas.length) await registrar(tx, ator.empresaId, projetoId, ator, "OS_CANCELADAS", `${contarOs(r.canceladas.length, "futura", "futuras")}: ${r.canceladas.join(", ")} — Motivo: ${d.motivo}${r.travadas.length ? `. Ficaram: ${r.travadas.map((t) => `${t.numero} (${t.motivo})`).join(", ")}` : ""}`);
    return { impacto, feito: r };
  }, { timeout: 120_000, maxWait: 20_000 });
  await agendarLote(avisos);
  return resultado;
}

/** Só quantas (o cabeçalho oferece o cancelamento depois de pausar ou cancelar a obra) */
export async function contarFuturas(empresaId: string, projetoId: string, agora = new Date()): Promise<number> {
  const o = await carregarObra(prisma, empresaId, projetoId);
  return o ? futurasNaoIniciadas(o.existentes, hojeISO(agora)).length : 0;
}

/* ───────── ligar e desligar OS avulsa ───────── */

export async function vincularOs(projetoId: string, ator: AtorObra, d: { numero: string; etapaId: string | null }) {
  const o = await obraOuErro(prisma, ator.empresaId, projetoId);
  const numero = d.numero.trim().toUpperCase();
  const os = await prisma.ordemServico.findFirst({
    where: comEscopo({ empresaId: ator.empresaId, OR: [{ numero }, { numero: `OS-${numero.replace(/^OS-?/i, "")}` }] }, ator.escopoOrdens ?? {}),
    select: { id: true, numero: true, clienteId: true, projetoVinculo: { select: { projeto: { select: { numero: true } } } } },
  });
  if (!os) throw new ErroProjeto("numero", MSG_OS_NAO_ENCONTRADA, 404);
  if (os.clienteId !== o.clienteId) throw new ErroProjeto("numero", MSG_OS_OUTRO_CLIENTE);
  if (os.projetoVinculo) throw new ErroProjeto("numero", MSG_OS_EM_OUTRA_OBRA(os.projetoVinculo.projeto.numero), 409);
  if (d.etapaId && !o.etapasGerar.some((e) => e.id === d.etapaId)) throw new ErroProjeto("etapaId", "Etapa não encontrada. Atualize a página.", 404);
  const etapa = o.etapasGerar.find((e) => e.id === d.etapaId)?.nome ?? null;
  await prisma.$transaction(async (tx) => {
    await tx.projetoOs.create({ data: { empresaId: ator.empresaId, projetoId, etapaId: d.etapaId, ordemServicoId: os.id, origem: "VINCULADA", criadoPorId: ator.usuarioId } });
    await tx.osHistorico.create({ data: { ordemServicoId: os.id, usuarioId: ator.usuarioId, acao: "OS ligada à obra", detalhes: `${o.numero} ${o.titulo}${etapa ? `, etapa ${etapa}` : ""}.` } });
    await registrar(tx, ator.empresaId, projetoId, ator, "OS_VINCULADA", `${os.numero}${etapa ? ` (etapa ${etapa})` : ""}`);
  });
  return { numero: os.numero };
}

/** PRJ-08: quantas OS o seletor de "Adicionar OS existente" traz (as mais recentes; a busca do seletor aperta) */
export const LIMITE_OS_CANDIDATAS = 200;

/**
 * PRJ-08: as OS que podem entrar na obra, para escolher em vez de digitar o número: do mesmo cliente, fora de qualquer
 * obra e não canceladas, das mais recentes para as mais antigas.
 */
export async function osCandidatasDaObra(empresaId: string, projetoId: string, escopo: Prisma.OrdemServicoWhereInput = {}) {
  const o = await prisma.projeto.findFirst({ where: { id: projetoId, empresaId }, select: { clienteId: true } });
  if (!o) throw new ErroProjeto(null, MSG_PROJETO_NAO_ENCONTRADO, 404);
  const l = await prisma.ordemServico.findMany({
    where: comEscopo({ empresaId, clienteId: o.clienteId, projetoVinculo: null, status: { not: "CANCELADA" } }, escopo),
    orderBy: { criadoEm: "desc" }, take: LIMITE_OS_CANDIDATAS,
    select: { id: true, numero: true, status: true, criadoEm: true, unidade: { select: { nome: true } } },
  });
  return l.map((x) => ({ id: x.id, numero: x.numero, status: x.status, aberta: chaveDiaBR(x.criadoEm), local: x.unidade?.nome ?? null }));
}
export type OsCandidata = Awaited<ReturnType<typeof osCandidatasDaObra>>[number];

export async function desvincularOs(projetoId: string, vinculoId: string, ator: AtorObra) {
  const o = await obraOuErro(prisma, ator.empresaId, projetoId);
  const v = await prisma.projetoOs.findFirst({ where: { id: vinculoId, projetoId, empresaId: ator.empresaId, ...daOs(ator.escopoOrdens ?? {}) }, select: { origem: true, ordemServico: { select: { id: true, numero: true } } } });
  if (!v) throw new ErroProjeto(null, MSG_OS_NAO_ENCONTRADA, 404);
  if (v.origem !== "VINCULADA") throw new ErroProjeto(null, MSG_SO_VINCULADA, 409);
  await prisma.$transaction(async (tx) => {
    await tx.projetoOs.delete({ where: { id: vinculoId } });
    if (v.ordemServico) await tx.osHistorico.create({ data: { ordemServicoId: v.ordemServico.id, usuarioId: ator.usuarioId, acao: "OS desligada da obra", detalhes: `${o.numero} ${o.titulo}.` } });
    await registrar(tx, ator.empresaId, projetoId, ator, "OS_DESVINCULADA", v.ordemServico?.numero ?? "OS apagada");
  });
}

/** A quantidade executada nesta OS (da quantidade prevista da etapa), com a trilha na OS e na obra */
export async function definirQuantidade(empresaId: string, osId: string, quantidade: number | null, quem: QuemFez, onde: "ESCRITORIO" | "CAMPO" = "ESCRITORIO") {
  const v = await prisma.projetoOs.findFirst({
    where: { ordemServicoId: osId, empresaId },
    select: { id: true, projetoId: true, quantidadeExecutada: true, etapa: { select: { nome: true, unidadeQuantidade: true } }, projeto: { select: { ativo: true, numero: true } }, ordemServico: { select: { numero: true } } },
  });
  if (!v) throw new ErroProjeto(null, "Esta OS não está em uma obra.", 404);
  if (!v.projeto.ativo) throw new ErroProjeto(null, MSG_PROJETO_INATIVO, 409);
  const antes = v.quantidadeExecutada === null ? null : Number(v.quantidadeExecutada);
  if (antes === quantidade) return { mudou: false };
  const t = (q: number | null) => (q === null ? "—" : `${String(q).replace(".", ",")}${v.etapa?.unidadeQuantidade ? ` ${v.etapa.unidadeQuantidade}` : ""}`);
  await prisma.$transaction(async (tx) => {
    await tx.projetoOs.update({ where: { id: v.id }, data: { quantidadeExecutada: quantidade } });
    const origem = onde === "CAMPO" ? " (informada no app, ao concluir)" : "";
    await tx.osHistorico.create({ data: { ordemServicoId: osId, usuarioId: quem.usuarioId, acao: "Quantidade executada na obra", detalhes: `${v.etapa?.nome ?? "Obra"}: ${t(antes)} → ${t(quantidade)}${origem}.` } });
    await registrar(tx, empresaId, v.projetoId, quem, "QUANTIDADE", `${v.ordemServico?.numero ?? ""} (${v.etapa?.nome ?? "sem etapa"}): ${t(antes)} → ${t(quantidade)}${origem}`);
  });
  return { mudou: true };
}

/**
 * O-2: a quantidade que o TÉCNICO informou no app ao concluir a atividade da OS de obra. Só vale para a OS ligada a uma
 * etapa com quantidade prevista, com o módulo ligado; nunca trava a conclusão (o que não cabe é ignorado). Repetir o mesmo
 * valor não grava de novo (idempotente; a fila do app já não repete a operação).
 */
export async function quantidadeDoCampo(empresaId: string, osId: string, quantidade: number, usuarioId: string): Promise<boolean> {
  if (!(await temModulo(empresaId, "projetos"))) return false;
  const v = await prisma.projetoOs.findFirst({ where: { ordemServicoId: osId, empresaId, etapa: { quantidadePrevista: { not: null } } }, select: { id: true } });
  if (!v) return false;
  const u = await prisma.usuario.findFirst({ where: { id: usuarioId, empresaId }, select: { nome: true } });
  try {
    await definirQuantidade(empresaId, osId, Math.round(quantidade * 100) / 100, { usuarioId, usuarioNome: u?.nome ?? "Técnico" }, "CAMPO");
    return true;
  } catch (e) {
    if (e instanceof ErroProjeto) return false;
    throw e;
  }
}

/* ───────── leituras ───────── */

/** As OS da obra para a aba (da mais próxima para a mais distante; as sem data no fim), até LIMITE_OS_DA_OBRA */
/** `escopo`: "Ver só os próprios" em OS (lib/escopo/proprios › filtroOrdens); vazio = todas as OS da obra */
export async function osDaObra(empresaId: string, projetoId: string, escopo: Prisma.OrdemServicoWhereInput = {}, agora = new Date()) {
  const hoje = hojeISO(agora);
  const linhas = await prisma.projetoOs.findMany({
    where: { projetoId, empresaId, ordemServicoId: { not: null }, ordemServico: escopo },
    // PRJ-03: as mais recentes, com teto
    orderBy: { ordemServico: { criadoEm: "desc" } }, take: LIMITE_OS_DA_OBRA,
    select: {
      id: true, origem: true, quantidadeExecutada: true, etapaId: true, etapa: { select: { nome: true, quantidadePrevista: true, unidadeQuantidade: true } },
      ordemServico: {
        select: {
          id: true, numero: true, status: true, previsaoConclusao: true, prazoExecucao: true,
          _count: { select: { atividades: { where: { formulariosDaAtividade: { some: { finalidade: "TESTE" } } } } } },
          atividades: { orderBy: { criadoEm: "asc" }, take: 1, select: { dataAgendada: true, status: true, tecnico: { select: { nome: true } }, equipe: { select: { nome: true } } } },
        },
      },
    },
  });
  const atrasadas = new Set((await prisma.ordemServico.findMany({ where: { id: { in: linhas.map((l) => l.ordemServico!.id) }, ...whereOsAtrasada(agora) }, select: { id: true } })).map((o) => o.id));
  // D-62: quantos equipamentos estão no teste de pressão e vácuo de cada OS (só as que têm teste)
  const comTeste = linhas.filter((l) => l.ordemServico!._count.atividades).map((l) => l.ordemServico!.id);
  const teste = new Map<string, number>();
  if (comTeste.length) {
    for (const x of await prisma.atividadeOs.findMany({
      where: { empresaId, ordemServicoId: { in: comTeste }, formulariosDaAtividade: { some: { finalidade: "TESTE" } } }, select: { ordemServicoId: true, _count: { select: { equipamentos: true } } },
    })) teste.set(x.ordemServicoId!, (teste.get(x.ordemServicoId!) ?? 0) + x._count.equipamentos);
  }
  return linhas.map((l) => {
    const os = l.ordemServico!; const a = os.atividades[0];
    const dia = a?.dataAgendada ? chaveDiaBR(a.dataAgendada) : os.previsaoConclusao ? chaveDiaBR(os.previsaoConclusao) : null;
    return {
      vinculoId: l.id, origem: l.origem as "GERADA" | "VINCULADA", osId: os.id, numero: os.numero, status: os.status, dia,
      etapaId: l.etapaId, etapa: l.etapa?.nome ?? null, quantidadePrevista: l.etapa?.quantidadePrevista === null || l.etapa?.quantidadePrevista === undefined ? null : Number(l.etapa.quantidadePrevista),
      unidadeQuantidade: l.etapa?.unidadeQuantidade ?? null, quantidadeExecutada: l.quantidadeExecutada === null ? null : Number(l.quantidadeExecutada),
      executor: a?.tecnico?.nome ?? (a?.equipe ? rotuloEquipe(a.equipe.nome) : null), atrasada: atrasadas.has(os.id), futura: !!dia && dia >= hoje,
      teste: teste.get(os.id) ?? 0,
    };
  }).sort((x, y) => (x.dia ?? "9999").localeCompare(y.dia ?? "9999") || x.numero.localeCompare(y.numero));
}
export type OsDaObraTela = Awaited<ReturnType<typeof osDaObra>>[number];

/** A obra e a etapa de uma OS (a Central da OS e o calendário) */
export async function obraDaOs(empresaId: string, osId: string) {
  const v = await prisma.projetoOs.findFirst({
    where: { ordemServicoId: osId, empresaId },
    select: { quantidadeExecutada: true, origem: true, projeto: { select: { id: true, numero: true, titulo: true, ativo: true } }, etapa: { select: { id: true, nome: true, quantidadePrevista: true, unidadeQuantidade: true } } },
  }).catch(() => null);
  if (!v) return null;
  return {
    projetoId: v.projeto.id, numero: v.projeto.numero, titulo: v.projeto.titulo, ativo: v.projeto.ativo, origem: v.origem,
    etapaId: v.etapa?.id ?? null, etapa: v.etapa?.nome ?? null,
    quantidadePrevista: v.etapa?.quantidadePrevista === null || v.etapa?.quantidadePrevista === undefined ? null : Number(v.etapa.quantidadePrevista),
    unidadeQuantidade: v.etapa?.unidadeQuantidade ?? null, quantidadeExecutada: v.quantidadeExecutada === null ? null : Number(v.quantidadeExecutada),
  };
}
export type ObraDaOs = NonNullable<Awaited<ReturnType<typeof obraDaOs>>>;

/**
 * As obras atrasadas (andando com o fim previsto antes de hoje) — a linha do Painel de Pendências e o filtro
 * "Só atrasadas" da lista usam a mesma regra (lib/projetos/regras › obraAtrasada).
 */
export async function contarObrasAtrasadas(empresaId: string, agora = new Date()): Promise<{ obras: number; obraId: string | null }> {
  const l = await prisma.projeto.findMany({
    where: { empresaId, ativo: true, situacao: { in: [...SITUACOES_EM_ANDAMENTO] }, dataFim: { lt: paraData(hojeISO(agora))! } },
    select: { id: true }, orderBy: { dataFim: "asc" }, take: 2,
  });
  const obras = l.length < 2 ? l.length : await prisma.projeto.count({ where: { empresaId, ativo: true, situacao: { in: [...SITUACOES_EM_ANDAMENTO] }, dataFim: { lt: paraData(hojeISO(agora))! } } });
  return { obras, obraId: obras === 1 ? l[0].id : null };
}
