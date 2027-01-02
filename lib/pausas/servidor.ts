/**
 * PAUSAR / IMPEDIMENTO — o servidor: os motivos da empresa (os padrões nascem na 1ª leitura), pausar, retomar e
 * encerrar a visita como "Não concluída — precisa voltar". Tudo idempotente: o aparelho manda o mesmo pedido de novo
 * (sem sinal, depois de fechar o app) e nada se repete. As regras puras estão em lib/pausas/regras.
 */
import { daOs } from "@/lib/escopo/proprios";
import { quemConta, SELECT_QUEM_CONTA } from "@/lib/equipes/presentes";
import { congelarNaoConcluida } from "@/lib/projetos/apontamentos-server";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { momentoDaConclusao, type RelogioDaConclusao } from "@/lib/os/conclusao-atividade";
import { sincronizarStatusOs } from "@/lib/os/sincronizar-status";
import type { ContextoExecucao } from "@/lib/execucao/contexto";
import { registrarExigenciaNova } from "@/lib/execucao/exigencia-nova";
import { mensagemFaltaFormularios, textoFaltaFormulario } from "@/lib/execucao/pendencias";
import { faltamNosFormularios } from "@/lib/formularios/tipo-os-server";
import {
  MOTIVOS_PADRAO, MSG_JA_PAUSADA, MSG_JA_RETOMADA, MSG_NAO_EM_ANDAMENTO, MSG_NAO_PAUSADA, MSG_SO_IMPEDIMENTO, MSG_TEXTO_OBRIGATORIO,
  textoNaoConcluida, type MotivoPausaTela, PREFIXO_REABERTURA, type TipoMotivo,
} from "@/lib/pausas/regras";

type Resultado = { ok: true; status: number; dados: Record<string, unknown> } | { ok: false; status: number; erro: string };
const ok = (dados: Record<string, unknown>, status = 200): Resultado => ({ ok: true, status, dados });
const erro = (status: number, mensagem: string): Resultado => ({ ok: false, status, erro: mensagem });
const ehDuplicado = (e: unknown) => e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002";

/** Os motivos da empresa, na ordem; a 1ª leitura cria os padrões (a empresa edita, inativa e cria outros depois) */
export async function motivosDaEmpresa(empresaId: string, o: { inativos?: boolean } = {}): Promise<(MotivoPausaTela & { ativo: boolean; ordem: number })[]> {
  const ler = () => prisma.motivoPausa.findMany({
    where: { empresaId, ...(o.inativos ? {} : { ativo: true }) }, orderBy: [{ ordem: "asc" }, { nome: "asc" }],
    select: { id: true, nome: true, tipo: true, pedeTexto: true, ativo: true, ordem: true },
  });
  // A lista que a empresa já tem é dela: motivo pronto novo (24/12: "Retirado para a oficina") só entra pelo toque em Configurações
  if (!(await prisma.motivoPausa.count({ where: { empresaId } }))) {
    await prisma.motivoPausa.createMany({ data: MOTIVOS_PADRAO.map((m) => ({ empresaId, ...m })), skipDuplicates: true });
  }
  return (await ler()).map((m) => ({ ...m, tipo: m.tipo as TipoMotivo }));
}

/** O motivo que vale: o do cadastro (mesmo inativado depois de o técnico escolher sem sinal); sem ele, o que o aparelho mandou */
async function motivoQueVale(empresaId: string, d: { motivoId: string | null; motivo: string; impedimento: boolean }) {
  const m = d.motivoId ? await prisma.motivoPausa.findFirst({ where: { id: d.motivoId, empresaId }, select: { id: true, nome: true, tipo: true, pedeTexto: true } }) : null;
  return m ? { motivoId: m.id, motivo: m.nome, impedimento: m.tipo === "IMPEDIMENTO", pedeTexto: m.pedeTexto } : { motivoId: null, motivo: d.motivo, impedimento: d.impedimento, pedeTexto: false };
}

export interface DadosPausar { clientId: string; motivoId: string | null; motivo: string; impedimento: boolean; observacao?: string | null }

/**
 * Pausa a atividade em andamento. Mesmo clientId de novo = a mesma pausa (nada se repete). Já pausada por outra
 * pausa (A26: dois técnicos na mesma OS pausaram sem sinal): vale como já pausada — nada se grava (uma pausa aberta
 * por vez) e a fila do segundo não trava. Impedimento: o escritório é avisado (sino e push).
 */
export async function pausarAtividade(ctx: ContextoExecucao, d: DadosPausar, relogio?: RelogioDaConclusao): Promise<Resultado> {
  const ja = await prisma.atividadePausa.findUnique({ where: { clientId: d.clientId }, select: { id: true, atividadeId: true } });
  if (ja) return ja.atividadeId === ctx.atividade.id ? ok({ pausaId: ja.id, repetida: true }) : erro(409, "Identificador de pausa já usado em outra atividade.");
  if (ctx.atividade.status !== "EM_ANDAMENTO") return erro(409, MSG_NAO_EM_ANDAMENTO);
  const aberta = await prisma.atividadePausa.findFirst({ where: { atividadeId: ctx.atividade.id, fim: null }, select: { id: true } });
  if (aberta) return ok({ pausaId: aberta.id, jaPausada: true, aviso: MSG_JA_PAUSADA });
  const m = await motivoQueVale(ctx.empresaId, d);
  const observacao = d.observacao?.trim() || null;
  if (m.pedeTexto && (observacao ?? "").length < 3) return erro(422, MSG_TEXTO_OBRIGATORIO);
  const inicio = momentoDaConclusao(relogio);
  let pausa: { id: string };
  try {
    // Uma pausa aberta por vez: com a atividade travada, quem pausa junto recebe a que já abriu
    const r = await prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT id FROM atividades_os WHERE id = ${ctx.atividade.id} FOR UPDATE`;
      const outra = await tx.atividadePausa.findFirst({ where: { atividadeId: ctx.atividade.id, fim: null }, select: { id: true, clientId: true } });
      if (outra) return { outra };
      // Concluída ou cancelada enquanto o pedido chegava: não abre pausa numa visita encerrada
      const agora = await tx.atividadeOs.findUnique({ where: { id: ctx.atividade.id }, select: { status: true } });
      if (agora?.status !== "EM_ANDAMENTO") return { encerrada: true as const };
      const nova = await tx.atividadePausa.create({
        data: { empresaId: ctx.empresaId, atividadeId: ctx.atividade.id, motivoId: m.motivoId, motivo: m.motivo, impedimento: m.impedimento, observacao, inicio, pausadoPorId: ctx.usuarioId, clientId: d.clientId },
        select: { id: true },
      });
      return { nova };
    });
    if (r.encerrada) return erro(409, MSG_NAO_EM_ANDAMENTO);
    if (r.outra) return ok(r.outra.clientId === d.clientId ? { pausaId: r.outra.id, repetida: true } : { pausaId: r.outra.id, jaPausada: true, aviso: MSG_JA_PAUSADA });
    pausa = r.nova;
  } catch (e) {
    if (!ehDuplicado(e)) throw e;
    const r = await prisma.atividadePausa.findUnique({ where: { clientId: d.clientId }, select: { id: true } });
    return ok({ pausaId: r?.id, repetida: true });
  }
  await prisma.osHistorico.create({
    data: { ordemServicoId: ctx.atividade.ordemServico.id, usuarioId: ctx.usuarioId, acao: m.impedimento ? "Atividade pausada (impedimento)" : "Atividade pausada",
      detalhes: `"${ctx.atividade.titulo}": ${m.motivo}${observacao ? ` — ${observacao}` : ""}`, criadoEm: inicio },
  });
  if (m.impedimento) {
    const { notificarImpedimento } = await import("@/lib/push/eventos");
    notificarImpedimento(pausa.id);
  }
  return ok({ pausaId: pausa.id, impedimento: m.impedimento }, 201);
}

/**
 * Retoma: fecha a pausa (a hora do toque). Já retomada = nada a fazer. A26: a pausa deste aparelho que entrou como
 * "já pausada" (outro técnico pausou antes) não existe no servidor com o identificador dele — retomar por ela vale
 * para a pausa ABERTA da atividade (uma por vez); sem nenhuma aberta, nada a fazer.
 */
export async function retomarAtividade(ctx: ContextoExecucao, d: { pausaClientId: string }, relogio?: RelogioDaConclusao): Promise<Resultado> {
  const p = await prisma.atividadePausa.findFirst({ where: { clientId: d.pausaClientId, atividadeId: ctx.atividade.id }, select: { id: true, fim: true, inicio: true, motivo: true } })
    ?? await prisma.atividadePausa.findFirst({ where: { atividadeId: ctx.atividade.id, fim: null }, select: { id: true, fim: true, inicio: true, motivo: true } });
  // A26: a pausa deste aparelho entrou como "já pausada" e a do outro técnico já foi retomada: nada a fazer
  if (!p) return ok({ jaEstava: true });
  if (p.fim) return ok({ pausaId: p.id, jaEstava: true });
  const fim = new Date(Math.max(momentoDaConclusao(relogio).getTime(), p.inicio.getTime()));
  const { count } = await prisma.atividadePausa.updateMany({ where: { id: p.id, fim: null }, data: { fim, retomadoPorId: ctx.usuarioId } });
  if (count) {
    await prisma.osHistorico.create({ data: { ordemServicoId: ctx.atividade.ordemServico.id, usuarioId: ctx.usuarioId, acao: "Atividade retomada", detalhes: `"${ctx.atividade.titulo}": depois de “${p.motivo}”`, criadoEm: fim } });
  }
  return ok({ pausaId: p.id });
}

/**
 * Encerra a visita como "Não concluída — precisa voltar" (só com uma pausa ABERTA de impedimento): fecha a pausa,
 * os equipamentos não feitos ficam "não atendidos" com o motivo (o mesmo "não atendido" de sempre, no relatório), e a
 * atividade volta a AGENDADA sem data — a reagendar, com o motivo no histórico da OS.
 */
export async function naoConcluirAtividade(ctx: ContextoExecucao, d: { pausaClientId: string; observacao?: string | null }, relogio?: RelogioDaConclusao & { /** D-81: as perguntas que o aparelho cobrou */ campos?: string[] }): Promise<Resultado> {
  const sel = { id: true, fim: true, inicio: true, motivo: true, impedimento: true, naoConcluida: true } as const;
  // A26: a pausa deste aparelho entrou como "já pausada": vale a aberta da atividade (se for impedimento)
  const p = await prisma.atividadePausa.findFirst({ where: { clientId: d.pausaClientId, atividadeId: ctx.atividade.id }, select: sel })
    ?? await prisma.atividadePausa.findFirst({ where: { atividadeId: ctx.atividade.id, fim: null }, select: sel });
  if (p?.naoConcluida) return ok({ pausaId: p.id, jaEstava: true });
  // 23/12: dois técnicos na mesma OS. O colega já encerrou (nada a fazer) ou já retomou (a visita segue aberta, com
  // aviso). Recusar aqui segurava no celular todas as próximas gravações desta OS, sem nada para o técnico resolver
  if (!p || p.fim) {
    if (await naoConcluidaParaRetrato(ctx.atividade.id)) return ok({ pausaId: p?.id, jaEstava: true });
    if (ctx.atividade.status === "EM_ANDAMENTO") return ok({ pausaId: p?.id, jaRetomada: true, aviso: MSG_JA_RETOMADA });
    return p ? erro(409, MSG_SO_IMPEDIMENTO) : erro(404, MSG_NAO_PAUSADA);
  }
  if (!p.impedimento) return erro(409, MSG_SO_IMPEDIMENTO);
  // O formulário do tipo de OS obrigatório ao impedir (o app cobra antes; aqui, de novo)
  const vistos = ctx.canal === "app" && relogio?.campos ? new Set(relogio.campos) : null;
  const semFormulario = mensagemFaltaFormularios(await faltamNosFormularios(ctx.empresaId, ctx.atividade.id, "impedir", vistos ? (c) => vistos.has(c) : undefined), "impedir");
  if (semFormulario) return erro(422, semFormulario);
  const novos = vistos ? await faltamNosFormularios(ctx.empresaId, ctx.atividade.id, "impedir", (c) => !vistos.has(c)) : [];
  const fim = new Date(Math.max(momentoDaConclusao(relogio).getTime(), p.inicio.getTime()));
  const texto = textoNaoConcluida(p.motivo, d.observacao);
  const feito = await prisma.$transaction(async (tx) => {
    // A visita reaberta: as horas já feitas continuam no custo (lib/projetos/horas-nao-concluidas-server)
    const a = await tx.atividadeOs.findUnique({
      where: { id: ctx.atividade.id, empresaId: ctx.empresaId },
      select: { iniciadaEm: true, ...SELECT_QUEM_CONTA, pausas: { where: { clientId: { startsWith: PREFIXO_REABERTURA } }, select: { inicio: true } } },
    });
    const desde = a?.iniciadaEm && a.iniciadaEm < p.inicio && a.pausas.some((x) => x.inicio >= a.iniciadaEm!) ? a.iniciadaEm : null;
    const { count } = await tx.atividadePausa.updateMany({ where: { id: p.id, fim: null }, data: { fim, naoConcluida: true, ...(desde && { trabalhoDesde: desde, trabalhoTecnicoIds: quemConta(a!) }), retomadoPorId: ctx.usuarioId, ...(d.observacao?.trim() ? { observacao: d.observacao.trim() } : {}) } });
    if (!count) return false;
    await tx.atividadeEquipamento.updateMany({ where: { atividadeId: ctx.atividade.id, feito: false, observacao: null }, data: { observacao: texto } });
    await tx.atividadeOs.updateMany({ where: { id: ctx.atividade.id, status: "EM_ANDAMENTO" }, data: { status: "AGENDADA", dataAgendada: null, iniciadaEm: null, concluidaEm: null } });
    await tx.osHistorico.create({ data: { ordemServicoId: ctx.atividade.ordemServico.id, usuarioId: ctx.usuarioId, acao: "Visita não concluída — reagendar", detalhes: `"${ctx.atividade.titulo}": ${texto}`, criadoEm: fim } });
    return true;
  });
  if (!feito) {
    // Retomada (ou encerrada) pelo colega entre a leitura e a gravação
    return (await naoConcluidaParaRetrato(ctx.atividade.id)) ? ok({ pausaId: p.id, jaEstava: true }) : ok({ pausaId: p.id, jaRetomada: true, aviso: MSG_JA_RETOMADA });
  }
  await registrarExigenciaNova({ id: ctx.atividade.id, titulo: ctx.atividade.titulo, ordemServicoId: ctx.atividade.ordemServico.id, usuarioId: ctx.usuarioId }, novos.map(textoFaltaFormulario), [], fim);
  await congelarNaoConcluida(ctx.empresaId, ctx.atividade.id, ctx.usuarioId)
    .catch((e) => console.error("[obra] custo da não concluída falhou:", e instanceof Error ? e.message : "erro"));
  ctx.atividade.status = "AGENDADA";
  ctx.atividade.concluidaEm = null;
  await sincronizarStatusOs(ctx.atividade.ordemServico.id, ctx.empresaId, ctx.usuarioId, fim);
  return ok({ pausaId: p.id, status: "AGENDADA" });
}

/** Concluir com uma pausa aberta: a pausa fecha na hora da conclusão (o tempo depois dela não é pausa) */
export async function fecharPausaAoConcluir(atividadeId: string, concluidaEm: Date, usuarioId: string) {
  await prisma.atividadePausa.updateMany({ where: { atividadeId, fim: null }, data: { fim: concluidaEm, retomadoPorId: usuarioId } });
}

/** As pausas abertas da empresa (escritório: OS, lista, Pendências) — da atividade em andamento */
export async function pausasAbertas(empresaId: string, o: { soImpedimento?: boolean; osIds?: string[] } = {}) {
  return prisma.atividadePausa.findMany({
    where: { empresaId, fim: null, ...(o.soImpedimento ? { impedimento: true } : {}), atividade: { status: "EM_ANDAMENTO", ...(o.osIds ? { ordemServicoId: { in: o.osIds } } : {}) } },
    orderBy: { inicio: "asc" },
    select: { id: true, motivo: true, impedimento: true, inicio: true, observacao: true, atividade: { select: { id: true, titulo: true, ordemServicoId: true, ordemServico: { select: { numero: true } }, tecnico: { select: { nome: true } } } } },
  });
}

/** A pausa aberta da atividade no formato do app (retrato) — null = em execução */
export async function pausaParaRetrato(atividadeId: string) {
  const p = await prisma.atividadePausa.findFirst({ where: { atividadeId, fim: null }, orderBy: { inicio: "desc" }, select: { clientId: true, motivo: true, impedimento: true, inicio: true, observacao: true } });
  return p ? { clientId: p.clientId, motivo: p.motivo, impedimento: p.impedimento, inicio: p.inicio.toISOString(), observacao: p.observacao } : null;
}

/**
 * B10 (auditoria 05/12): a visita encerrada como "Não concluída", no formato do app (retrato) — null = não está assim.
 * Vale enquanto o escritório não deu nova data (o "não concluir" volta a atividade para AGENDADA sem data). Antes, isso
 * só existia no aparelho: o retrato novo reabria a OS editável e o próximo toque mandava "iniciar", desfazendo o
 * "reagendar" do escritório.
 */
export async function naoConcluidaParaRetrato(atividadeId: string): Promise<{ motivo: string; em: string } | null> {
  const a = await prisma.atividadeOs.findUnique({ where: { id: atividadeId }, select: { status: true, dataAgendada: true } });
  if (!a || a.status !== "AGENDADA" || a.dataAgendada) return null;
  const p = await prisma.atividadePausa.findFirst({ where: { atividadeId, naoConcluida: true }, orderBy: { inicio: "desc" }, select: { motivo: true, fim: true, inicio: true } });
  return p ? { motivo: p.motivo, em: (p.fim ?? p.inicio).toISOString() } : null;
}

/** A atividade parada por impedimento (a pausa aberta; a da OS cancelada fica fora) e a visita "Não concluída" à espera de nova data: o sino e a lista */
const OS_DE_PE = { AND: [{ ordemServico: { status: { not: "CANCELADA" as const } } }] };
export const whereImpedimentoAberto = (empresaId: string) => ({ ...OS_DE_PE, empresaId, status: "EM_ANDAMENTO" as const, pausas: { some: { fim: null, impedimento: true } } });
export const whereNaoConcluida = (empresaId: string) => ({ ...OS_DE_PE, empresaId, status: "AGENDADA" as const, dataAgendada: null, pausas: { some: { naoConcluida: true } } });

/**
 * Sino / Pendências (D1): impedimentos em aberto (pausa de impedimento sem retomar, atividade em andamento) e visitas
 * encerradas como "Não concluída" esperando nova data. A OS mais antiga vai no link quando é uma só.
 */
export async function contarPausasDoSino(empresaId: string, escopo: Prisma.OrdemServicoWhereInput = {}) {
  const whereImp = { empresaId, fim: null, impedimento: true, atividade: { ...OS_DE_PE, status: "EM_ANDAMENTO" as const, ...daOs(escopo) } };
  const whereNc = { ...whereNaoConcluida(empresaId), ...daOs(escopo) };
  const [impedimentosAbertos, imp, visitasNaoConcluidas, nc] = await Promise.all([
    prisma.atividadePausa.count({ where: whereImp }),
    prisma.atividadePausa.findFirst({ where: whereImp, orderBy: { inicio: "asc" }, select: { atividade: { select: { ordemServicoId: true } } } }),
    prisma.atividadeOs.count({ where: whereNc }),
    prisma.atividadeOs.findFirst({ where: whereNc, orderBy: { criadoEm: "asc" }, select: { ordemServicoId: true } }),
  ]);
  return { impedimentosAbertos, impedimentoOsId: imp?.atividade.ordemServicoId ?? null, visitasNaoConcluidas, naoConcluidaOsId: nc?.ordemServicoId ?? null };
}
export const SEM_PAUSAS_NO_SINO = { impedimentosAbertos: 0, impedimentoOsId: null, visitasNaoConcluidas: 0, naoConcluidaOsId: null } as const;
