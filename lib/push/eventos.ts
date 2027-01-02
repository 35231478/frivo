/**
 * Os EVENTOS que viram notificação push: cada função carrega o contexto (OS, cliente, data), escolhe quem
 * recebe e chama o envio único (lib/push/servidor › enviarPush). Quem grava chama `agendarPush(() => …)`
 * DEPOIS de gravar: o envio corre depois da resposta (não atrasa a tela) e nunca derruba a gravação.
 *
 * Técnico: só as atividades DELE (responsável ou na composição). Escritório: quem tem a permissão do tipo,
 * fora do modo técnico. O aviso fica registrado para todos eles (é a lista do sino e da Central de notificações);
 * o aparelho só toca para quem o ativou, e com as chaves VAPID no ambiente.
 *
 * Ligados: atribuição, reagendamento e cancelamento da OS, atividade esquecida (sino e agendador), aceite com
 * ressalva/comentário/nota baixa, chamado do portal e do QR Code, resposta de orçamento, fatura e relatório aprovados, saldo negativo em campo, comentário
 * na OS e despesa de campo (enviada, aprovada, recusada).
 */
import { MOTIVO_REABERTA, retomadaDaReabertura } from "@/lib/pausas/regras";
import { AsyncLocalStorage } from "node:async_hooks";
import { urlConversaApp, urlConversaEscritorio, urlConversaPessoa, urlConversaSetor } from "@/lib/chat/regras";
import { atendentesDoSetor, identidadeDoSetor, setorDaEmpresa } from "@/lib/chat/setores-dados";
import { after } from "next/server";
import type { Prisma } from "@prisma/client";
import { NOME_CATEGORIA, type CategoriaDespesa } from "@/lib/tecnico/despesas";
import { prisma } from "@/lib/prisma";
import { whereAtividadesEsquecidas } from "@/lib/execucao/andamento-server";
import { revisaoRtDaOs } from "@/lib/relatorio-os/revisao-rt-server";
import { comResumoDePush, enviarPush, quemSao, usuarioDeCadaTecnico, usuariosComAparelho, usuariosDaEmpresa, usuariosDosTecnicos } from "@/lib/push/servidor";
import { aDesfazerDaNota, quemLancouANota } from "@/lib/compras/nota-cancelada-server";
import { pode } from "@/lib/permissoes";
import {
  aceiteMereceAviso, clienteNoAviso, msgAceite, msgComentario, msgConversaOs, msgDespesa, msgEsquecida, msgEstoqueNegativo, msgNotaCancelada, msgImpedimento, msgNaoEntrou, msgFeitoAntesDoCancelamento, msgVisitaAssumida, msgVisitaDoColega, quandoBR, msgOsCancelada, msgOsNova,
  msgAlarmeWhatsapp, msgOsOutroLocal, msgOsReagendada, msgPedidoRecebido, msgPedidoRetirado, msgDespesaCorrigida, msgCancelamentoPortal, msgComentarioCorrigido, msgRespostaOrcamento, msgRespostaDaVisita, msgDiasDoCliente, msgAjusteOrcamento, msgOrcamentoAberto, msgDescontoDecidido, msgDescontoPedido, msgRespostaPortal, msgSolicitacaoPortal, msgFaturaAprovada, msgRelatorioAprovado, msgRelatorioParaAssinar, urlAppAtividade, urlOs,
  msgVisitaJaFeita, TIPOS_PUSH, type MensagemPush, type QuemRecebe, type SituacaoDespesa,
} from "@/lib/push/tipos";
import { rotuloFatura } from "@/lib/faturamento/fatura-detalhe";
import { pctBR } from "@/lib/orcamentos/aprovacao-desconto";
import { textoDosDias } from "@/lib/orcamentos/dias-do-cliente";
import { quandoPorExtenso } from "@/lib/visitas/confirmacao";
import { encerrarPedidosAntigos } from "@/lib/visitas/pedidos-antigos";
import { chaveDiaBR, ehDiaCivil, partesBR } from "@/lib/fuso";
import { baixarAvisosResolvidos } from "@/lib/notificacoes/servidor";
import { identidadeDaConversa } from "@/lib/chat/identidade-servidor";
import { encarregadosDoTecnico, tecnicoDoLogin } from "@/lib/chat/encarregado-servidor";
import { NOME_ENCARREGADO } from "@/lib/chat/canais";
import { alarmesAbertos } from "@/lib/whatsapp/alarmes-server";

const agendados = new AsyncLocalStorage<(() => Promise<unknown>)[]>();

/**
 * Roda o envio depois da resposta (Next `after`); fora de uma requisição (rotina, teste), roda já. Dentro de
 * `comLoteDePush`, espera o fim do lote. Nunca lança.
 */
export function agendarPush(fn: () => Promise<unknown>): void {
  const seguro = () => fn().catch((e) => console.error("[push] evento", (e as Error)?.message));
  const doLote = agendados.getStore();
  if (doLote) { doLote.push(seguro); return; }
  try { after(seguro); } catch { void seguro(); }
}

/**
 * Uma ação que mexe em muitos registros (ação em massa, plano de visitas, fila do app que subiu de uma vez): os avisos
 * agendados dentro de `fn` saem juntos, depois da resposta, e cada pessoa recebe um resumo em vez de um por registro.
 */
export async function comLoteDePush<T>(fn: () => Promise<T>): Promise<T> {
  if (agendados.getStore()) return fn();
  const fila: (() => Promise<unknown>)[] = [];
  try { return await agendados.run(fila, fn); }
  finally {
    if (fila.length === 1) agendarPush(fila[0]);
    else if (fila.length) agendarPush(() => comResumoDePush(async () => { for (const enviar of fila) await enviar(); }));
  }
}

const juntos = new WeakMap<object, Map<string, unknown[]>>();
/**
 * Como o agendarPush, para o aviso que reúne vários itens num envio só: dentro de `comLoteDePush`, os itens da mesma
 * `chave` são somados e `fn` roda uma vez, com todos. Fora do lote, roda com os que vieram.
 */
export function agendarJunto<T>(chave: string, itens: T[], fn: (todos: T[]) => Promise<unknown>): void {
  if (!itens.length) return;
  const fila = agendados.getStore();
  if (!fila) return agendarPush(() => fn(itens));
  const doLote = juntos.get(fila) ?? new Map<string, unknown[]>();
  juntos.set(fila, doLote);
  const ja = doLote.get(chave);
  if (ja) { ja.push(...itens); return; }
  const todos = [...itens];
  doLote.set(chave, todos);
  agendarPush(() => fn(todos));
}

/** Os avisos juntados durante uma transação, soltos depois dela (gravação desfeita não avisa ninguém) */
export const agendarLote = (avisos: (() => Promise<unknown>)[]) => comLoteDePush(async () => { for (const a of avisos) agendarPush(a); });

const nomeCliente = (c: { nome: string; nomeFantasia: string | null } | null | undefined) => (c ? c.nomeFantasia || c.nome : null);
/** O técnico (modo técnico) abre a atividade no app; quem está no sistema inteiro abre a OS */
const paraQuem = (q: QuemRecebe, msg: MensagemPush, osId: string): MensagemPush => (q.restrito ? msg : { ...msg, url: urlOs(osId) });
const tecnicosDaAtividade = (a: { tecnicoId: string | null; tecnicosEquipe: { tecnicoId: string }[] }) =>
  [a.tecnicoId, ...a.tecnicosEquipe.map((t) => t.tecnicoId)].filter((x): x is string => !!x);

const SELECT_ATIVIDADE = {
  id: true, titulo: true, status: true, dataAgendada: true, semHorario: true, tecnicoId: true, iniciadaEm: true,
  tecnicosEquipe: { select: { tecnicoId: true } },
  ordemServico: { select: { id: true, numero: true, empresaId: true, cliente: { select: { nome: true, nomeFantasia: true } } } },
} satisfies Prisma.AtividadeOsSelect;

/* ───────── Técnico: nova OS, reagendada, cancelada ───────── */

/**
 * Quem já recebeu "Nova OS" desta visita, foi avisado de que ela saiu dele e VOLTOU: a chave muda, para o aviso chegar de
 * novo (sem isso, a última notícia dele era "Não precisa mais ir"). A saída em lote é um aviso só para várias visitas e não
 * diz quais: vale qualquer saída depois do último "Nova OS", porque só chega aqui quem entrou na visita agora.
 */
async function chavesDaNovaOs(atividadeId: string, chave: string, usuarios: string[]): Promise<Map<string, string>> {
  const feitos = await prisma.pushEnvio.findMany({ where: { usuarioId: { in: usuarios }, chave: { startsWith: chave } }, orderBy: { criadoEm: "asc" }, select: { usuarioId: true, criadoEm: true } });
  const chaves = new Map<string, string>();
  for (const usuarioId of new Set(feitos.map((f) => f.usuarioId))) {
    const dele = feitos.filter((f) => f.usuarioId === usuarioId);
    const saiu = await prisma.pushEnvio.count({ where: { usuarioId, criadoEm: { gt: dele.at(-1)!.criadoEm }, OR: [{ chave: { startsWith: "saiu-da-visita:" } }, { chave: { startsWith: `assumida:${atividadeId}:` } }] } });
    if (saiu) chaves.set(usuarioId, `${chave}#${dele.length}`);
  }
  return chaves;
}

/**
 * Atividade atribuída a técnicos NOVOS nela (quem já estava não recebe de novo), o responsável primeiro. Roda depois da
 * gravação e RELÊ a atividade: só avisa quem está nela agora (transação desfeita ou técnico retirado: nada).
 */
export async function notificarAtribuicao(atividadeId: string, tecnicoIdsNovos: string[]) {
  if (!tecnicoIdsNovos.length) return null;
  const a = await prisma.atividadeOs.findUnique({ where: { id: atividadeId }, select: SELECT_ATIVIDADE });
  if (!a || a.status === "CONCLUIDA" || a.status === "CANCELADA") return null;
  const empresaId = a.ordemServico.empresaId;
  // `tecnicosDaAtividade` começa pelo responsável, e o envio segue a ordem
  const usuarios = await usuariosDosTecnicos(empresaId, tecnicosDaAtividade(a).filter((t) => tecnicoIdsNovos.includes(t)));
  // a data entra na chave: quem saiu da atividade e voltou a ela em outra data recebe de novo
  const chave = `os-nova:${a.id}:${a.dataAgendada?.toISOString() ?? "sem-data"}`;
  const deQuemVoltou = await chavesDaNovaOs(a.id, chave, usuarios);
  const msg = (q: QuemRecebe) => msgOsNova({
    atividadeId: a.id, osId: a.ordemServico.id, osNumero: a.ordemServico.numero, cliente: clienteNoAviso(q, nomeCliente(a.ordemServico.cliente)),
    // visita "sem horário": o aviso leva só o dia (nunca "às 12:00")
    titulo: a.titulo, quando: a.dataAgendada, soDia: !!a.dataAgendada && (a.semHorario || ehDiaCivil(a.dataAgendada)),
  });
  return enviarPush({ empresaId, tipo: "OS_NOVA", alcance: "pessoal", usuarios,
    chave: (usuarioId) => deQuemVoltou.get(usuarioId) ?? chave, mensagem: (q) => paraQuem(q, msg(q), a.ordemServico.id) });
}

/**
 * A chave do reagendamento: a mesma data não avisa duas vezes seguidas, mas a visita que foi para outro dia e VOLTOU
 * avisa de novo (antes a chave era só a data, e a volta não avisava ninguém). null = o último aviso já dizia esta data.
 */
async function chaveDoReagendamento(atividadeId: string, depois: Date | null): Promise<string | null> {
  const prefixo = `reagendada:${atividadeId}:`, data = depois?.toISOString() ?? "sem-data";
  const feitos = await prisma.pushEnvio.findMany({ where: { chave: { startsWith: prefixo } }, orderBy: { criadoEm: "asc" }, distinct: ["chave"], select: { chave: true } });
  const ultimo = feitos.at(-1)?.chave;
  if (ultimo === `${prefixo}${data}` || ultimo?.startsWith(`${prefixo}${data}#`)) return null;
  return feitos.length ? `${prefixo}${data}#${feitos.length}` : `${prefixo}${data}`;
}

/**
 * A data/hora de uma atividade mudou: avisa os técnicos dela (uma vez por mudança). `novos`: quem entrou na atividade na
 * mesma gravação (já recebe "Nova OS" com a data certa, e não um segundo aviso dizendo que mudou).
 */
export async function notificarReagendamento(empresaId: string, atividadeId: string, antes: Date | null, novos: string[] = []) {
  const a = await prisma.atividadeOs.findFirst({ where: { id: atividadeId, empresaId }, select: SELECT_ATIVIDADE });
  if (!a || a.status === "CONCLUIDA" || a.status === "CANCELADA") return null;
  const depois = a.dataAgendada;
  if ((antes?.getTime() ?? null) === (depois?.getTime() ?? null)) return null;
  // Todo caminho que muda o dia ou a hora passa por aqui: o pedido de confirmação do dia antigo se encerra
  await encerrarPedidosAntigos(empresaId, atividadeId).catch((e) => console.error("[confirmação da visita] pedido antigo", e));
  const usuarios = await usuariosDosTecnicos(empresaId, tecnicosDaAtividade(a).filter((t) => !novos.includes(t)));
  if (!usuarios.length) return null;
  const chave = await chaveDoReagendamento(a.id, depois);
  if (!chave) return null;
  const msg = (q: QuemRecebe) => msgOsReagendada({
    atividadeId: a.id, osId: a.ordemServico.id, osNumero: a.ordemServico.numero, cliente: clienteNoAviso(q, nomeCliente(a.ordemServico.cliente)),
    quando: depois, antes, soDia: !!depois && (a.semHorario || ehDiaCivil(depois)),
  });
  return enviarPush({ empresaId, tipo: "OS_REAGENDADA", alcance: "pessoal", usuarios, chave, mensagem: (q) => paraQuem(q, msg(q), a.ordemServico.id) });
}

/**
 * O cliente ou o local da OS mudou (24/12): avisa os técnicos das visitas em aberto, com o endereço de agora. A chave leva
 * o cliente e o local: o mesmo destino não avisa duas vezes no dia, e corrigir de novo avisa de novo.
 */
export async function notificarTrocaDeLocal(empresaId: string, osId: string, agora: Date = new Date()) {
  const [os, atividades] = await Promise.all([
    prisma.ordemServico.findFirst({ where: { id: osId, empresaId }, select: { clienteId: true, unidadeId: true, unidade: { select: { nome: true } } } }),
    prisma.atividadeOs.findMany({ where: { ordemServicoId: osId, empresaId, status: { notIn: ["CONCLUIDA", "CANCELADA"] }, arquivadaEm: null }, select: SELECT_ATIVIDADE, orderBy: { dataAgendada: "asc" } }),
  ]);
  if (!os) return [];
  const enviados = [];
  for (const a of atividades) {
    const usuarios = await usuariosDosTecnicos(empresaId, tecnicosDaAtividade(a));
    if (!usuarios.length) continue;
    const msg = (q: QuemRecebe) => msgOsOutroLocal({
      atividadeId: a.id, osId, osNumero: a.ordemServico.numero, cliente: clienteNoAviso(q, nomeCliente(a.ordemServico.cliente)), local: clienteNoAviso(q, os.unidade?.nome),
      quando: a.dataAgendada, soDia: !!a.dataAgendada && (a.semHorario || ehDiaCivil(a.dataAgendada)),
    });
    enviados.push(await enviarPush({ empresaId, tipo: "OS_REAGENDADA", alcance: "pessoal", usuarios,
      chave: `outro-local:${a.id}:${os.clienteId}:${os.unidadeId ?? "sem-local"}:${chaveDiaBR(agora)}`, mensagem: (q) => paraQuem(q, msg(q), osId) }));
  }
  return enviados;
}

/**
 * A OS foi cancelada: avisa os técnicos das atividades que ainda não tinham terminado. Relê a OS (cancelamento desfeito
 * não avisa) e leva o dia na chave: a OS reaberta e cancelada de novo em outro dia avisa outra vez.
 */
export async function notificarOsCancelada(empresaId: string, osId: string, motivo?: string | null, agora: Date = new Date()) {
  if (!(await prisma.ordemServico.count({ where: { id: osId, empresaId, status: "CANCELADA" } }))) return [];
  const atividades = await prisma.atividadeOs.findMany({
    where: { ordemServicoId: osId, empresaId, status: { not: "CONCLUIDA" } }, select: SELECT_ATIVIDADE, orderBy: { dataAgendada: "asc" },
  });
  const enviados = [];
  for (const a of atividades) {
    const usuarios = await usuariosDosTecnicos(empresaId, tecnicosDaAtividade(a));
    const msg = (q: QuemRecebe) => msgOsCancelada({ osNumero: a.ordemServico.numero, cliente: clienteNoAviso(q, nomeCliente(a.ordemServico.cliente)), atividadeId: a.id, motivo });
    // a chave é da OS: quem está em mais de uma atividade dela recebe um aviso só
    enviados.push(await enviarPush({ empresaId, tipo: "OS_CANCELADA", alcance: "pessoal", usuarios, chave: `cancelada:${osId}:${chaveDiaBR(agora)}`, mensagem: (q) => paraQuem(q, msg(q), osId) }));
  }
  return enviados;
}

/* ───────── Atividade esquecida em andamento (o sino e o agendador conferem; a chave não repete) ───────── */

/** Máximo de avisos novos por conferência (o resto vai na próxima; o sino e as Pendências mostram todos) */
export const MAX_AVISOS_CONFERENCIA = 50;

/**
 * Os que ninguém recebeu ainda, primeiro. Sem isto, os 50 mais antigos ocupavam toda conferência e o 51º nunca avisava
 * enquanto um deles não fosse resolvido.
 */
async function aindaNaoAvisados<T extends { chave: string }>(empresaId: string, itens: T[]): Promise<T[]> {
  if (itens.length <= MAX_AVISOS_CONFERENCIA) return itens;
  const feitos = new Set((await prisma.pushEnvio.findMany({ where: { empresaId, chave: { in: itens.map((i) => i.chave) } }, distinct: ["chave"], select: { chave: true } })).map((e) => e.chave));
  return itens.filter((i) => !feitos.has(i.chave)).slice(0, MAX_AVISOS_CONFERENCIA);
}

/** A hora de Brasília a partir da qual a atividade esquecida de outro dia avisa de novo */
export const HORA_DA_REPETICAO = 7;
/** As que ainda não avisaram nenhuma vez (a que já avisou em outro dia espera a hora da repetição) */
async function semAvisoDeOutroDia<T extends { a: { id: string } }>(empresaId: string, itens: T[]): Promise<T[]> {
  const jaAvisou = new Set((await prisma.pushEnvio.findMany({
    where: { empresaId, tipo: "ATIVIDADE_ESQUECIDA", OR: itens.map((i) => ({ chave: { startsWith: `esquecida:${i.a.id}:` } })) }, distinct: ["chave"], select: { chave: true },
  })).map((e) => e.chave.split(":")[1]));
  return itens.filter((i) => !jaAvisou.has(i.a.id));
}

/** Confere as atividades esquecidas da empresa e avisa: o técnico da atividade e o escritório. */
export async function verificarEsquecidas(empresaId: string, agora: Date = new Date()) {
  const where = await whereAtividadesEsquecidas(empresaId, agora);
  const atividades = await prisma.atividadeOs.findMany({
    where, orderBy: [{ iniciadaEm: { sort: "asc", nulls: "first" } }, { dataAgendada: "asc" }],
    select: { ...SELECT_ATIVIDADE, tecnico: { select: { nome: true } }, pausas: { where: { motivo: MOTIVO_REABERTA, fim: { not: null } }, select: { motivo: true, fim: true } } },
  });
  await baixarAvisosResolvidos(empresaId, new Set(atividades.map((a) => a.id)), agora);
  if (!atividades.length) return 0;
  const escritorio = await usuariosDaEmpresa(empresaId);
  const hoje = chaveDiaBR(agora);
  const todas = atividades.map((a) => {
    // OS reaberta: conta da retomada (a mesma base de whereAtividadesEsquecidas)
    const desde = retomadaDaReabertura(a.iniciadaEm, a.pausas) ?? a.iniciadaEm ?? a.dataAgendada ?? agora;
    // Leva campo (item 18): a que passou a noite em andamento avisa de novo, uma vez por dia (técnico e escritório); no
    // dia em que começou, um aviso só
    return { a, desde, chave: `esquecida:${a.id}:${desde.toISOString()}${chaveDiaBR(desde) !== hoje ? `:dia:${hoje}` : ""}` };
  });
  // A repetição do dia espera a manhã: com uma tela aberta de madrugada, o aviso saía logo depois da meia-noite
  const itens = partesBR(agora).hora >= HORA_DA_REPETICAO ? todas : await semAvisoDeOutroDia(empresaId, todas);
  await comResumoDePush(async () => { for (const { a, desde, chave } of await aindaNaoAvisados(empresaId, itens)) {
    const base = { osNumero: a.ordemServico.numero, cliente: nomeCliente(a.ordemServico.cliente), desde, tecnico: a.tecnico?.nome ?? null };
    const tecnicos = await usuariosDosTecnicos(empresaId, tecnicosDaAtividade(a));
    await enviarPush({ empresaId, tipo: "ATIVIDADE_ESQUECIDA", alcance: "pessoal", usuarios: tecnicos, chave,
      mensagem: (q) => paraQuem(q, msgEsquecida({ ...base, cliente: clienteNoAviso(q, base.cliente) }, true, urlAppAtividade(a.id)), a.ordemServico.id) });
    await enviarPush({ empresaId, tipo: "ATIVIDADE_ESQUECIDA", alcance: "escritorio", registro: { tipo: "ordem", id: a.ordemServico.id }, usuarios: escritorio.filter((u) => !tecnicos.includes(u)), chave,
      mensagem: msgEsquecida(base, false, urlOs(a.ordemServico.id)) });
    // Uma linha por ler por atividade: a de hoje no lugar da de ontem
    await prisma.pushEnvio.updateMany({ where: { empresaId, chave: { startsWith: `esquecida:${a.id}:`, not: chave }, lidoEm: null }, data: { lidoEm: agora } });
  } });
  return atividades.length;
}

/** O sino atualiza a cada 2 min por pessoa: no máximo uma conferência a cada 5 min por empresa. */
const ultimaConferencia = new Map<string, number>();
export const INTERVALO_ESQUECIDAS_MS = 5 * 60_000;
export function conferirEsquecidasPeloSino(empresaId: string, agora = Date.now()): boolean {
  const ultima = ultimaConferencia.get(empresaId) ?? 0;
  if (agora - ultima < INTERVALO_ESQUECIDAS_MS) return false;
  ultimaConferencia.set(empresaId, agora);
  agendarPush(() => verificarEsquecidas(empresaId));
  return true;
}

/* ───────── Atendimento WhatsApp (PR 5): conversa em alarme (o sino confere; a chave não repete) ───────── */

/**
 * Confere os alarmes do WhatsApp da empresa e avisa: o DONO da conversa; sem dono, quem atende (o envio filtra pela
 * permissão Atendimento › Atender e pela preferência de cada um). Um aviso por alarme: a chave leva o instante de onde
 * ele conta (a mensagem do cliente, ou a abertura do atendimento) — a mesma situação não avisa de novo.
 */
export async function verificarAlarmesWhatsapp(empresaId: string, agora: Date = new Date()) {
  const abertos = (await alarmesAbertos(empresaId, agora)).map((a) => ({ ...a, chave: `whatsapp-${a.tipo === "SEM_RESPOSTA" ? "sem-resposta" : "sem-os"}:${a.conversaId}:${a.desde.toISOString()}` }));
  const alarmes = await aindaNaoAvisados(empresaId, abertos);
  if (!alarmes.length) return abertos.length;
  const fila = alarmes.some((a) => !a.atendenteId) ? await usuariosDaEmpresa(empresaId) : [];
  await comResumoDePush(async () => { for (const a of alarmes) {
    await enviarPush({
      empresaId, tipo: "WHATSAPP_ALARME", alcance: "escritorio", usuarios: a.atendenteId ? [a.atendenteId] : fila,
      chave: a.chave,
      mensagem: msgAlarmeWhatsapp({ conversaId: a.conversaId, tipo: a.tipo, titulo: a.titulo, minutos: a.minutos }),
    });
  } });
  return abertos.length;
}

/** Como as esquecidas: o sino de qualquer pessoa da empresa dispara a conferência, no máximo uma a cada 5 min */
const ultimaConferenciaWhatsapp = new Map<string, number>();
export function conferirAlarmesWhatsappPeloSino(empresaId: string, agora = Date.now()): boolean {
  const ultima = ultimaConferenciaWhatsapp.get(empresaId) ?? 0;
  if (agora - ultima < INTERVALO_ESQUECIDAS_MS) return false;
  ultimaConferenciaWhatsapp.set(empresaId, agora);
  agendarPush(() => verificarAlarmesWhatsapp(empresaId));
  return true;
}

/* ───────── Técnico + escritório: aceite, comentário (pronto), despesa (pronta) ───────── */

/**
 * Os usuários técnicos da OS e a atividade que o app abre para CADA um: a mais recente em que ele está (o app só abre a
 * atividade da própria pessoa; a da outra equipe dava "não encontrada").
 */
async function tecnicosDaOs(empresaId: string, osId: string): Promise<{ usuarios: string[]; urlApp: Map<string, string> }> {
  const atividades = await prisma.atividadeOs.findMany({
    where: { ordemServicoId: osId, empresaId }, orderBy: [{ dataAgendada: { sort: "desc", nulls: "last" } }, { criadoEm: "desc" }],
    select: { id: true, tecnicoId: true, tecnicosEquipe: { select: { tecnicoId: true } } },
  });
  const usuarioDe = await usuarioDeCadaTecnico(empresaId, atividades.flatMap(tecnicosDaAtividade));
  const urlApp = new Map<string, string>();
  for (const a of atividades) for (const t of tecnicosDaAtividade(a)) {
    const u = usuarioDe.get(t);
    if (u && !urlApp.has(u)) urlApp.set(u, urlAppAtividade(a.id));
  }
  return { usuarios: [...urlApp.keys()], urlApp };
}

/** O cliente confirmou com ressalva, comentário ou nota baixa: o técnico da OS e o escritório (menos quem colheu). */
export async function notificarAceite(empresaId: string, osId: string) {
  const aceite = await prisma.osAceite.findFirst({
    where: { ordemServicoId: osId, empresaId, situacao: "CONFIRMADO" },
    select: { avaliacao: true, ressalva: true, avaliacaoComentario: true, colhidoPorId: true, confirmadoEm: true, ordemServico: { select: { numero: true, cliente: { select: { nome: true, nomeFantasia: true } } } } },
  });
  if (!aceite) return null;
  const resumo = { osNumero: aceite.ordemServico.numero, cliente: nomeCliente(aceite.ordemServico.cliente), avaliacao: aceite.avaliacao, ressalva: aceite.ressalva, comentario: aceite.avaliacaoComentario };
  if (!aceiteMereceAviso(resumo)) return null;
  const sem = (xs: string[]) => xs.filter((u) => u !== aceite.colhidoPorId);
  const daOs = await tecnicosDaOs(empresaId, osId);
  const tecnicos = sem(daOs.usuarios);
  // o instante da confirmação entra na chave: a OS reaberta e confirmada de novo pelo cliente avisa outra vez
  const chave = `aceite:${osId}:${aceite.confirmadoEm?.toISOString() ?? ""}`;
  await enviarPush({ empresaId, tipo: "ACEITE", alcance: "pessoal", usuarios: tecnicos, chave, mensagem: (q, u) => msgAceite({ ...resumo, cliente: clienteNoAviso(q, resumo.cliente) }, (q.restrito && daOs.urlApp.get(u)) || urlOs(osId)) });
  return enviarPush({ empresaId, tipo: "ACEITE", alcance: "escritorio", registro: { tipo: "ordem", id: osId }, usuarios: sem(await usuariosDaEmpresa(empresaId)).filter((u) => !tecnicos.includes(u)), chave, mensagem: msgAceite(resumo, urlOs(osId)) });
}

/**
 * Decisão D1 (varredura do chat) — o push do chat segue o critério da TELA: no escritório, só quem vê a mensagem.
 *  - Com OS: OS › Visualizar e o "Ver só os próprios" (o chat da OS continua de quem vê a OS, mesmo sem Conversas).
 *  - Sem OS: a permissão Conversas.
 *  - De setor: Conversas e o setor que a pessoa atende (mesmo sem OS › Visualizar).
 * Sem mensagem (o aviso de transferência), basta Conversas. Quem está no modo técnico não abre a tela do escritório.
 */
export async function soQuemVeNoEscritorio(empresaId: string, usuarios: string[], comentarioId: string | null): Promise<string[]> {
  if (!usuarios.length) return [];
  // import tardio: pessoas-servidor → comentarios → este arquivo
  const { escritorioVeMensagem, podeConversas } = await import("@/lib/chat/pessoas-servidor");
  const quem = await quemSao(empresaId, usuarios);
  const ve = await Promise.all(usuarios.map(async (id) => {
    const q = quem.get(id);
    if (!q || q.restrito) return false;
    const u = { id, empresaId, permissoes: q.permissoes ?? null, role: q.role ?? null };
    return comentarioId ? escritorioVeMensagem(u, comentarioId) : podeConversas(u, "visualizar");
  }));
  return usuarios.filter((_, i) => ve[i]);
}

/**
 * Quem, no escritório, recebe a mensagem do chat: os ligados à conversa; sem nenhum ligado, todos que veem. Quando
 * nenhum ligado tem aparelho, quem tem aparelho e vê a mensagem recebe também, para o aviso não esperar no sino.
 */
export async function alvoDoEscritorio(empresaId: string, veem: string[], idsLigados: string[]): Promise<string[]> {
  const ligados = veem.filter((u) => idsLigados.includes(u));
  if (!ligados.length) return veem;
  const comAparelho = new Set(await usuariosComAparelho(empresaId));
  if (ligados.some((u) => comAparelho.has(u))) return ligados;
  return veem.filter((u) => ligados.includes(u) || comAparelho.has(u));
}

/** Abre a conversa da pessoa só quem tem Conversas; sem ela, a da OS (D1 e D2: o chat da OS é de quem vê a OS) */
const veConversas = (q: QuemRecebe) => pode(q.permissoes ?? null, "conversas", "visualizar", q.role ?? undefined);

/**
 * Comentário novo na OS (lib/execucao/comentarios: do app e do escritório). Recebem os técnicos da OS e, no escritório,
 * quem está ligado à OS (sem ninguém ligado com aparelho, o escritório todo que vê OS), menos o autor; o mesmo
 * comentário não repete (chave pelo id).
 */
export async function notificarComentarioOS(osId: string, autorId: string, opts: { comentarioId?: string; texto?: string | null; doTecnico?: boolean } = {}) {
  const os = await prisma.ordemServico.findUnique({ where: { id: osId }, select: { id: true, numero: true, empresaId: true, cliente: { select: { nome: true, nomeFantasia: true } } } });
  if (!os) return null;
  const autor = await prisma.usuario.findFirst({ where: { id: autorId, empresaId: os.empresaId }, select: { nome: true } });
  const sem = (xs: string[]) => xs.filter((u) => u !== autorId);
  const daOs = await tecnicosDaOs(os.empresaId, os.id);
  const tecnicos = sem(daOs.usuarios);
  const tecnicoAutor = !!opts.doTecnico;
  const base = { osNumero: os.numero, cliente: nomeCliente(os.cliente), autor: autor?.nome ?? null, texto: opts.texto };
  const chave = `comentario:${opts.comentarioId ?? `${os.id}:${autorId}:${Date.now()}`}`;
  // CHAT-1.3: do escritório para o técnico, o nome e a imagem da conversa (de outro técnico, não)
  const identidade = tecnicoAutor || !tecnicos.length ? null : await identidadeDaConversa(os.empresaId);
  await enviarPush({ empresaId: os.empresaId, tipo: "OS_COMENTARIO", alcance: "pessoal", usuarios: tecnicos, chave,
    // CHAT-1: o toque abre a conversa (no app, o Chat com o escritório; quem não está no modo técnico, a de Conversas)
    // A conversa: no app, a do técnico com o Escritório (uma só); fora do modo técnico, a da OS
    mensagem: (q) => (q.restrito ? msgComentario({ ...base, cliente: clienteNoAviso(q, base.cliente) }, urlConversaApp(null, "principal"), "escritorio", identidade) : msgComentario(base, urlConversaEscritorio(os.id), `os-${os.id}`)) });
  // Hotfix: no escritório, QUEM ESTÁ LIGADO À OS (responsável, quem abriu, quem já conversou ou leu a conversa); se
  // nenhum deles tem aparelho, o escritório todo que vê OS (como antes), para o aviso não se perder
  // D1: só quem vê a mensagem na tela (a permissão e o "Ver só os próprios")
  const veem = await soQuemVeNoEscritorio(os.empresaId, sem(await usuariosDaEmpresa(os.empresaId)).filter((u) => !tecnicos.includes(u)), opts.comentarioId ?? null);
  const alvo = await alvoDoEscritorio(os.empresaId, veem, await usuariosLigadosAOs(os.empresaId, os.id));
  return enviarPush({ empresaId: os.empresaId, tipo: "OS_COMENTARIO", alcance: "escritorio", usuarios: alvo, chave,
    // CHAT-1: a do técnico abre a conversa COM ELE (a lista é por pessoa); a de outra pessoa do escritório, a da OS
    mensagem: (q) => (tecnicoAutor && veConversas(q) ? msgComentario(base, urlConversaPessoa(autorId), autorId) : msgComentario(base, urlConversaEscritorio(os.id), `os-${os.id}`)) });
}

/**
 * CHAT-2 — a mensagem da conversa do encarregado (o técnico dono e os líderes atuais dele):
 *  - o técnico escreveu: os líderes dele (no app), e o toque abre a conversa daquele membro;
 *  - um líder escreveu (para o técnico): só o técnico, e o toque abre "Meu encarregado".
 */
async function notificarEncarregado(m: { empresaId: string; comentarioId: string; osId: string | null; autorId: string; paraUsuarioId: string | null; texto?: string | null }) {
  const dono = m.paraUsuarioId ?? m.autorId;
  const [autor, os] = await Promise.all([
    prisma.usuario.findFirst({ where: { id: m.autorId, empresaId: m.empresaId }, select: { nome: true } }),
    m.osId ? prisma.ordemServico.findFirst({ where: { id: m.osId, empresaId: m.empresaId }, select: { numero: true, cliente: { select: { nome: true, nomeFantasia: true } } } }) : null,
  ]);
  const base = { osNumero: os?.numero ?? null, cliente: os ? nomeCliente(os.cliente) : null, autor: autor?.nome ?? null, texto: m.texto };
  const chave = `comentario:${m.comentarioId}`;
  if (dono === m.autorId) {
    const lideres = (await encarregadosDoTecnico(m.empresaId, await tecnicoDoLogin(m.empresaId, dono))).map((l) => l.usuarioId).filter((u) => u !== m.autorId);
    if (!lideres.length) return null;
    return enviarPush({ empresaId: m.empresaId, tipo: "OS_COMENTARIO", alcance: "pessoal", usuarios: lideres, chave,
      mensagem: (q) => msgComentario({ ...base, cliente: clienteNoAviso(q, base.cliente) }, urlConversaApp(null, `equipe:${dono}`), `encarregado-${dono}`) });
  }
  return enviarPush({ empresaId: m.empresaId, tipo: "OS_COMENTARIO", alcance: "pessoal", usuarios: [dono], chave,
    mensagem: (q) => msgComentario({ ...base, cliente: clienteNoAviso(q, base.cliente) }, urlConversaApp(null, "encarregado"), "encarregado", { nome: NOME_ENCARREGADO, personalizado: true, imagem: null }) });
}

/**
 * CHAT-2 (PR B) — a mensagem da conversa de um setor (o técnico dono × quem atende):
 *  - o técnico escreveu: só quem atende o setor (o toque abre a conversa dele naquele setor, no escritório);
 *  - quem atende escreveu (para o técnico): só o técnico, com o nome e a imagem do setor; o toque abre a conversa.
 */
async function notificarSetor(m: { empresaId: string; comentarioId: string; osId: string | null; autorId: string; paraUsuarioId: string | null; texto?: string | null; setorId: string }) {
  const dono = m.paraUsuarioId ?? m.autorId;
  const [autor, os, setor] = await Promise.all([
    prisma.usuario.findFirst({ where: { id: m.autorId, empresaId: m.empresaId }, select: { nome: true } }),
    m.osId ? prisma.ordemServico.findFirst({ where: { id: m.osId, empresaId: m.empresaId }, select: { numero: true, cliente: { select: { nome: true, nomeFantasia: true } } } }) : null,
    setorDaEmpresa(m.empresaId, m.setorId),
  ]);
  if (!setor) return null;
  const base = { osNumero: os?.numero ?? null, cliente: os ? nomeCliente(os.cliente) : null, autor: autor?.nome ?? null, texto: m.texto };
  const chave = `comentario:${m.comentarioId}`;
  if (dono === m.autorId) {
    // D1: quem atende o setor e vê a mensagem na tela (Conversas; não precisa de OS › Visualizar)
    const alvo = await soQuemVeNoEscritorio(m.empresaId, (await atendentesDoSetor(m.empresaId, m.setorId)).filter((u) => u !== m.autorId), m.comentarioId);
    if (!alvo.length) return null;
    return enviarPush({ empresaId: m.empresaId, tipo: "OS_COMENTARIO", alcance: "pessoal", usuarios: alvo, chave,
      mensagem: msgComentario(base, urlConversaSetor(dono, m.setorId), `setor-${m.setorId}-${dono}`, identidadeDoSetor(setor)) });
  }
  return enviarPush({ empresaId: m.empresaId, tipo: "OS_COMENTARIO", alcance: "pessoal", usuarios: [dono], chave,
    mensagem: (q) => msgComentario({ ...base, cliente: clienteNoAviso(q, base.cliente) }, urlConversaApp(null, `setor:${m.setorId}`), `setor-${m.setorId}`, identidadeDoSetor(setor)) });
}

/**
 * CHAT-2 (PR B) — uma conversa passada para um setor: quem atende o setor de destino (menos quem passou) é avisado; o
 * toque abre a conversa do técnico naquele setor. O técnico vê o aviso no balão.
 */
export async function notificarTransferencia(m: { empresaId: string; autorId: string; dono: string; tecnico: string; setorId: string }) {
  const [setor, autor] = await Promise.all([
    setorDaEmpresa(m.empresaId, m.setorId), prisma.usuario.findFirst({ where: { id: m.autorId, empresaId: m.empresaId }, select: { nome: true } }),
  ]);
  const alvo = await soQuemVeNoEscritorio(m.empresaId, (await atendentesDoSetor(m.empresaId, m.setorId)).filter((u) => u !== m.autorId), null);
  if (!setor || !alvo.length) return null;
  return enviarPush({ empresaId: m.empresaId, tipo: "OS_COMENTARIO", alcance: "pessoal", usuarios: alvo, chave: `transferencia:${m.dono}:${m.setorId}:${Date.now()}`,
    mensagem: msgComentario({ osNumero: null, autor: autor?.nome ?? null, texto: `Conversa de ${m.tecnico} passada para ${setor.nome}.` },
      urlConversaSetor(m.dono, m.setorId), `setor-${m.setorId}-${m.dono}`, identidadeDoSetor(setor)) });
}

/**
 * A26 — a mensagem da conversa da OS: todos que têm atividade (não cancelada) na OS e, no escritório, quem está ligado
 * à OS e vê a mensagem (sem ninguém ligado com aparelho, o escritório todo que vê a OS), menos o autor. Título:
 * "Pergunta da Equipe 3 sobre a OS-4475". O toque abre a conversa da OS (no app) ou a OS (no escritório).
 */
async function notificarConversaOs(m: { empresaId: string; comentarioId: string; osId: string; autorId: string; origem: string; texto?: string | null }) {
  const [os, autor, tecnicoAutor] = await Promise.all([
    prisma.ordemServico.findFirst({
      where: { id: m.osId, empresaId: m.empresaId },
      select: { numero: true, atividades: { where: { status: { not: "CANCELADA" } }, orderBy: { criadoEm: "desc" }, select: { tecnicoId: true, tecnicosEquipe: { select: { tecnicoId: true } }, equipe: { select: { nome: true } } } } },
    }),
    prisma.usuario.findFirst({ where: { id: m.autorId, empresaId: m.empresaId }, select: { nome: true } }),
    m.origem === "APP" ? tecnicoDoLogin(m.empresaId, m.autorId) : Promise.resolve(null),
  ]);
  if (!os) return null;
  const { tituloAvisoConversaOs } = await import("@/lib/os/continuidade");
  const { rotuloEquipe } = await import("@/lib/atividade-equipe");
  const daEquipe = tecnicoAutor ? os.atividades.find((a) => a.equipe && tecnicosDaAtividade(a).includes(tecnicoAutor))?.equipe?.nome : null;
  const nomeAutor = (autor?.nome ?? "").trim() || "Alguém";
  const titulo = tituloAvisoConversaOs({ equipe: daEquipe ? rotuloEquipe(daEquipe) : null, autor: nomeAutor, escritorio: m.origem !== "APP", osNumero: os.numero, texto: m.texto ?? "" });
  const msg = (url: string) => msgConversaOs({ titulo, autor: nomeAutor, texto: m.texto, osId: m.osId }, url);
  const chave = `comentario:${m.comentarioId}`;
  const tecnicos = (await usuariosDosTecnicos(m.empresaId, os.atividades.flatMap(tecnicosDaAtividade))).filter((u) => u !== m.autorId);
  await enviarPush({ empresaId: m.empresaId, tipo: "OS_COMENTARIO", alcance: "pessoal", usuarios: tecnicos, chave,
    mensagem: (q) => msg(q.restrito ? urlConversaApp(null, `os:${m.osId}`) : `${urlOs(m.osId)}#conversa-os`) });
  const veem = await soQuemVeNoEscritorio(m.empresaId, (await usuariosDaEmpresa(m.empresaId)).filter((u) => u !== m.autorId && !tecnicos.includes(u)), m.comentarioId);
  const alvo = await alvoDoEscritorio(m.empresaId, veem, await usuariosLigadosAOs(m.empresaId, m.osId));
  return enviarPush({ empresaId: m.empresaId, tipo: "OS_COMENTARIO", alcance: "escritorio", usuarios: alvo, chave, mensagem: msg(`${urlOs(m.osId)}#conversa-os`) });
}

/**
 * CHAT-1 — o aviso de uma mensagem do chat, pelo tipo dela:
 *  - com OS e sem destinatário (a do técnico, ou a do escritório para todos da OS): `notificarComentarioOS`;
 *  - do escritório para UMA pessoa (com ou sem OS): só ela, no app (o Chat com o escritório);
 *  - do técnico SEM OS: o escritório que conversa com ele (quem escreveu para ele ou leu a conversa dele); sem ninguém
 *    com aparelho, o escritório que vê OS. O toque abre a conversa com ele.
 */
export async function notificarMensagem(m: { empresaId: string; comentarioId: string; osId: string | null; autorId: string; paraUsuarioId: string | null; origem: string; texto?: string | null; canal?: string; setorId?: string | null }) {
  // CHAT-2: a conversa do encarregado avisa só o líder (ou só o técnico) — nunca o escritório nem os outros da OS
  if (m.canal === "ENCARREGADO") return notificarEncarregado(m);
  // CHAT-2 (PR B): a de setor avisa só quem atende o setor (ou só o técnico)
  if (m.canal === "SETOR" && m.setorId) return notificarSetor({ ...m, setorId: m.setorId });
  // A26: a conversa da OS avisa todos da OS e o escritório ligado a ela
  if (m.canal === "OS") return m.osId ? notificarConversaOs({ ...m, osId: m.osId }) : null;
  if (m.osId && !m.paraUsuarioId) return notificarComentarioOS(m.osId, m.autorId, { comentarioId: m.comentarioId, texto: m.texto, doTecnico: m.origem === "APP" });
  const [autor, os] = await Promise.all([
    prisma.usuario.findFirst({ where: { id: m.autorId, empresaId: m.empresaId }, select: { nome: true } }),
    m.osId ? prisma.ordemServico.findFirst({ where: { id: m.osId, empresaId: m.empresaId }, select: { numero: true, cliente: { select: { nome: true, nomeFantasia: true } } } }) : null,
  ]);
  const base = { osNumero: os?.numero ?? null, cliente: os ? nomeCliente(os.cliente) : null, autor: autor?.nome ?? null, texto: m.texto };
  const chave = `comentario:${m.comentarioId}`;
  if (m.origem === "ESCRITORIO" && m.paraUsuarioId && m.paraUsuarioId !== m.autorId) {
    const identidade = await identidadeDaConversa(m.empresaId);
    return enviarPush({ empresaId: m.empresaId, tipo: "OS_COMENTARIO", alcance: "pessoal", usuarios: [m.paraUsuarioId], chave,
      mensagem: (q) => (q.restrito ? msgComentario({ ...base, cliente: clienteNoAviso(q, base.cliente) }, urlConversaApp(null, "principal"), "escritorio", identidade) : msgComentario(base, urlConversaPessoa(m.paraUsuarioId), m.paraUsuarioId!)) });
  }
  if (m.origem !== "APP") return null;
  const veem = await soQuemVeNoEscritorio(m.empresaId, (await usuariosDaEmpresa(m.empresaId)).filter((u) => u !== m.autorId), m.comentarioId);
  const alvo = await alvoDoEscritorio(m.empresaId, veem, await usuariosLigadosAPessoa(m.empresaId, m.autorId));
  return enviarPush({ empresaId: m.empresaId, tipo: "OS_COMENTARIO", alcance: "escritorio", usuarios: alvo, chave, mensagem: msgComentario(base, urlConversaPessoa(m.autorId), m.autorId) });
}

/** As pessoas do escritório ligadas à conversa de um técnico: quem escreveu para ele e quem leu a conversa dele */
export async function usuariosLigadosAPessoa(empresaId: string, tecnicoUsuarioId: string): Promise<string[]> {
  const [escreveram, leram] = await Promise.all([
    prisma.osComentario.findMany({ where: { empresaId, paraUsuarioId: tecnicoUsuarioId, origem: "ESCRITORIO" }, select: { usuarioId: true }, distinct: ["usuarioId"] }),
    prisma.conversaLeitura.findMany({ where: { conversaUsuarioId: tecnicoUsuarioId, usuarioId: { not: tecnicoUsuarioId } }, select: { usuarioId: true } }),
  ]);
  return [...new Set([...escreveram.map((c) => c.usuarioId), ...leram.map((l) => l.usuarioId)])];
}

/** As pessoas do escritório ligadas à OS: o responsável, quem abriu, quem comentou pelo escritório e quem leu a conversa */
export async function usuariosLigadosAOs(empresaId: string, osId: string): Promise<string[]> {
  const [os, comentaram, leram] = await Promise.all([
    prisma.ordemServico.findFirst({ where: { id: osId, empresaId }, select: { responsavelId: true, criadoPorId: true } }),
    prisma.osComentario.findMany({ where: { empresaId, ordemServicoId: osId, origem: "ESCRITORIO" }, select: { usuarioId: true }, distinct: ["usuarioId"] }),
    prisma.osComentarioLeitura.findMany({ where: { ordemServicoId: osId }, select: { usuarioId: true } }),
  ]);
  return [...new Set([os?.responsavelId, os?.criadoPorId, ...comentaram.map((c) => c.usuarioId), ...leram.map((l) => l.usuarioId)].filter((x): x is string => !!x))];
}

export interface EventoDespesa {
  empresaId: string;
  despesaId: string;
  situacao: SituacaoDespesa;
  /** Quem lançou a despesa (o técnico) */
  autorUsuarioId: string;
  descricao?: string | null;
  valor?: number | null;
  motivo?: string | null;
  /** Para onde o toque leva (a tela da despesa) */
  url: string;
}

/** Onde a despesa se vê: o escritório decide em Financeiro › Despesas de campo; o técnico acompanha no app */
export const URL_DESPESAS_ESCRITORIO = "/financeiro/despesas-campo";
export const URL_DESPESAS_APP = "/tecnico?ver=despesas";
const STATUS_DA_SITUACAO: Record<SituacaoDespesa, string> = { ENVIADA: "PENDENTE", APROVADA: "APROVADA", RECUSADA: "RECUSADA" };

/**
 * Despesa de campo (lib/execucao/despesas: lançar, aprovar, recusar). ENVIADA → o escritório que aprova
 * (lib/despesas-campo/acesso), menos o autor; APROVADA/RECUSADA → o autor. Relê a despesa: se a situação
 * não é mais a do aviso (a aprovação foi desfeita, outra decisão veio antes), não avisa.
 */
export async function notificarDespesa(e: EventoDespesa) {
  const atual = await prisma.despesaCampo.findFirst({ where: { id: e.despesaId, empresaId: e.empresaId }, select: { status: true } });
  if (!atual || atual.status !== STATUS_DA_SITUACAO[e.situacao]) return null;
  const chave = `despesa:${e.despesaId}:${e.situacao}`;
  if (e.situacao === "ENVIADA") {
    const autor = await prisma.usuario.findFirst({ where: { id: e.autorUsuarioId, empresaId: e.empresaId }, select: { nome: true } });
    const usuarios = (await usuariosDaEmpresa(e.empresaId)).filter((u) => u !== e.autorUsuarioId);
    return enviarPush({ empresaId: e.empresaId, tipo: "DESPESA", alcance: "escritorio", usuarios, chave, mensagem: msgDespesa({ ...e, autor: autor?.nome }, e.url) });
  }
  return enviarPush({ empresaId: e.empresaId, tipo: "DESPESA", alcance: "pessoal", usuarios: [e.autorUsuarioId], chave,
    // quem lançou pelo escritório, sem ser colaborador do app, acompanha em Despesas de campo (o app não abre para ele)
    mensagem: (q) => msgDespesa(e, q.restrito || q.temTecnico ? e.url : URL_DESPESAS_ESCRITORIO) });
}

/** O escritório corrigiu a despesa (lib/execucao/corrigir-despesa-server) → quem lançou. Um aviso por correção. */
export async function notificarDespesaCorrigida(empresaId: string, despesaId: string, trilhaId: string, motivo: string) {
  const d = await prisma.despesaCampo.findFirst({ where: { id: despesaId, empresaId }, select: { usuarioId: true, valor: true, categoria: true, descricao: true } });
  if (!d) return null;
  return enviarPush({ empresaId, tipo: "DESPESA", alcance: "pessoal", usuarios: [d.usuarioId], chave: `despesa-corrigida:${trilhaId}`,
    mensagem: msgDespesaCorrigida({ despesaId, descricao: d.descricao || NOME_CATEGORIA[d.categoria as CategoriaDespesa], valor: Number(d.valor), motivo }, URL_DESPESAS_APP) });
}

/* ───────── Escritório: chamado do portal, resposta de orçamento, saldo negativo ───────── */

export async function notificarSolicitacaoPortal(empresaId: string, osId: string) {
  const os = await prisma.ordemServico.findFirst({ where: { id: osId, empresaId }, select: { id: true, numero: true, chamadoNumero: true, descricao: true, canalAbertura: true, cliente: { select: { nome: true, nomeFantasia: true } } } });
  if (!os) return null;
  return enviarPush({ empresaId, tipo: "SOLICITACAO_PORTAL", alcance: "escritorio", registro: { tipo: "ordem", id: os.id }, usuarios: await usuariosDaEmpresa(empresaId), chave: `portal:${os.id}`,
    mensagem: msgSolicitacaoPortal({ osId: os.id, osNumero: os.chamadoNumero ?? os.numero, cliente: nomeCliente(os.cliente), descricao: os.descricao, peloQr: os.canalAbertura === "QR_CODE" }) });
}

/** Parte 16: o cliente respondeu no portal (um aviso por resposta), para quem recebe o chamado novo do portal */
export async function notificarRespostaPortal(empresaId: string, osId: string, comentarioId: string, texto: string) {
  const os = await prisma.ordemServico.findFirst({ where: { id: osId, empresaId }, select: { id: true, numero: true, chamadoNumero: true, cliente: { select: { nome: true, nomeFantasia: true } } } });
  if (!os) return null;
  return enviarPush({ empresaId, tipo: "SOLICITACAO_PORTAL", alcance: "escritorio", registro: { tipo: "ordem", id: os.id }, usuarios: await usuariosDaEmpresa(empresaId), chave: `portal-resposta:${comentarioId}`,
    mensagem: msgRespostaPortal({ osId: os.id, osNumero: os.chamadoNumero ?? os.numero, cliente: nomeCliente(os.cliente), texto }) });
}

/** O cliente aprovou a fatura pelo link ou pelo portal (um aviso por fatura), para quem cuida das faturas */
export async function notificarFaturaAprovada(empresaId: string, medicaoId: string) {
  const m = await prisma.medicao.findFirst({ where: { id: medicaoId, empresaId, dataAprovacao: { not: null } }, select: { id: true, numero: true, valorLiquido: true, assinadoPor: true, cliente: { select: { nome: true, nomeFantasia: true } } } });
  if (!m) return null;
  return enviarPush({ empresaId, tipo: "FATURA_APROVADA", alcance: "escritorio", usuarios: await usuariosDaEmpresa(empresaId), chave: `fatura-aprovada:${m.id}`,
    mensagem: msgFaturaAprovada({ id: m.id, rotulo: rotuloFatura(m.numero), cliente: nomeCliente(m.cliente), quem: m.assinadoPor, valor: Number(m.valorLiquido) }) });
}

/** O cliente aprovou o relatório pelo link (um aviso por relatório) */
export async function notificarRelatorioAprovado(empresaId: string, relatorioId: string) {
  const r = await prisma.relatorioOs.findFirst({ where: { id: relatorioId, empresaId, status: "APROVADO" }, select: { id: true, assinadoPor: true, ordemServico: { select: { id: true, numero: true, cliente: { select: { nome: true, nomeFantasia: true } } } } } });
  if (!r) return null;
  return enviarPush({ empresaId, tipo: "ACEITE", alcance: "escritorio", registro: { tipo: "ordem", id: r.ordemServico.id }, usuarios: await usuariosDaEmpresa(empresaId), chave: `relatorio-aprovado:${r.id}`,
    mensagem: msgRelatorioAprovado({ osId: r.ordemServico.id, osNumero: r.ordemServico.numero, cliente: nomeCliente(r.ordemServico.cliente), quem: r.assinadoPor }) });
}

/** A OS concluiu, e o modelo do relatório exige responsável técnico: só ele recebe (um aviso por conclusão) */
export async function notificarRelatorioParaAssinar(empresaId: string, osId: string) {
  const rt = await revisaoRtDaOs(osId, empresaId);
  if (rt?.situacao !== "PENDENTE" || !rt.rt || !rt.osConcluida) return null;
  const os = await prisma.ordemServico.findFirst({ where: { id: osId, empresaId }, select: { numero: true, dataConclusao: true, cliente: { select: { nome: true, nomeFantasia: true } } } });
  if (!os) return null;
  return enviarPush({ empresaId, tipo: "ACEITE", alcance: "escritorio", registro: { tipo: "ordem", id: osId }, usuarios: await usuariosDosTecnicos(empresaId, [rt.rt.id]), chave: `relatorio-rt:${osId}:${os.dataConclusao?.getTime() ?? 0}`,
    mensagem: msgRelatorioParaAssinar({ osId, osNumero: os.numero, cliente: nomeCliente(os.cliente) }) });
}

/** O cliente abriu a proposta (a primeira vez de cada envio): só o vendedor recebe, ou quem criou, sem vendedor */
export async function notificarOrcamentoAberto(empresaId: string, orcamentoId: string, eventoId: string) {
  const o = await prisma.orcamento.findFirst({ where: { id: orcamentoId, empresaId }, select: { id: true, codigo: true, nome: true, status: true, vendedorId: true, criadoPorId: true, cliente: { select: { nome: true, nomeFantasia: true } } } });
  if (!o || o.status !== "ENVIADO") return null;
  return enviarPush({ empresaId, tipo: "ORCAMENTO_RESPOSTA", alcance: "escritorio", registro: { tipo: "orcamento", id: o.id }, usuarios: [o.vendedorId ?? o.criadoPorId], chave: `orcamento:${o.id}:ABERTO:${eventoId}`,
    mensagem: msgOrcamentoAberto({ id: o.id, codigo: o.codigo, nome: o.nome, cliente: nomeCliente(o.cliente) }) });
}

export async function notificarRespostaOrcamento(empresaId: string, orcamentoId: string) {
  const o = await prisma.orcamento.findFirst({ where: { id: orcamentoId, empresaId }, select: { id: true, codigo: true, status: true, diasIndicados: true, periodoIndicado: true, cliente: { select: { nome: true, nomeFantasia: true } } } });
  if (!o || (o.status !== "APROVADO" && o.status !== "REPROVADO")) return null;
  // O evento da resposta entra na chave: o orçamento revisto, enviado e respondido outra vez avisa outra vez
  const resposta = await prisma.orcamentoEvento.findFirst({ where: { orcamentoId: o.id, empresaId, tipo: o.status === "APROVADO" ? "APROVADO" : "RECUSADO" }, orderBy: { criadoEm: "desc" }, select: { id: true } });
  return enviarPush({ empresaId, tipo: "ORCAMENTO_RESPOSTA", alcance: "escritorio", registro: { tipo: "orcamento", id: o.id }, usuarios: await usuariosDaEmpresa(empresaId), chave: `orcamento:${o.id}:${o.status}${resposta ? `:${resposta.id}` : ""}`,
    mensagem: msgRespostaOrcamento({ id: o.id, codigo: o.codigo, cliente: nomeCliente(o.cliente), aprovado: o.status === "APROVADO", dias: textoDosDias(o) }) });
}
/** O cliente indicou dias ao aprovar: quem edita OS e não vê Orçamentos recebe pela OS (os outros leem no aviso da resposta) */
export async function notificarDiasDoCliente(empresaId: string, osId: string, dias: string) {
  const os = await prisma.ordemServico.findFirst({ where: { id: osId, empresaId }, select: { id: true, numero: true, cliente: { select: { nome: true, nomeFantasia: true } } } });
  if (!os) return null;
  const quem = await quemSao(empresaId, await usuariosDaEmpresa(empresaId));
  const agendam = [...quem].filter(([, q]) => pode(q.permissoes, "ordens", "editar", q.role ?? undefined) && !pode(q.permissoes, "orcamentos", "visualizar", q.role ?? undefined)).map(([id]) => id);
  return enviarPush({ empresaId, tipo: "SOLICITACAO_PORTAL", alcance: "escritorio", registro: { tipo: "ordem", id: os.id }, usuarios: agendam, chave: `os-dias:${os.id}:${dias}`,
    mensagem: msgDiasDoCliente({ osId: os.id, numero: os.numero, cliente: nomeCliente(os.cliente), dias }) });
}

/** O cliente respondeu pelo link ao pedido de confirmação da visita: avisa quem agenda. Uma vez por resposta */
export async function notificarRespostaDaVisita(empresaId: string, pedidoId: string) {
  const p = await prisma.atividadeConfirmacao.findFirst({ where: { id: pedidoId, empresaId, resposta: { not: null } }, select: {
    resposta: true, respondidaEm: true, dataAgendada: true, semHorario: true, diasIndicados: true, periodoIndicado: true,
    atividade: { select: { ordemServico: { select: { id: true, numero: true, cliente: { select: { nome: true, nomeFantasia: true } } } } } },
  } });
  if (!p) return null;
  const os = p.atividade.ordemServico;
  return enviarPush({ empresaId, tipo: "VISITA_RESPOSTA", alcance: "escritorio", registro: { tipo: "ordem", id: os.id }, usuarios: await usuariosDaEmpresa(empresaId), chave: `visita-resposta:${pedidoId}:${p.respondidaEm?.getTime() ?? 0}`,
    mensagem: msgRespostaDaVisita({ osId: os.id, numero: os.numero, cliente: nomeCliente(os.cliente), confirmou: p.resposta === "CONFIRMADA", quando: quandoPorExtenso(p.dataAgendada, p.semHorario), dias: textoDosDias(p) }) });
}

const SELECT_AVISO_DESCONTO = {
  id: true, codigo: true, descontoAprovacao: true, descontoPedidoPct: true, descontoMotivo: true, descontoPedidoPorId: true,
  cliente: { select: { nome: true, nomeFantasia: true } }, descontoPedidoPor: { select: { nome: true } }, descontoDecididoPor: { select: { nome: true } },
} as const;
/** O evento que gerou o aviso existe (a gravação valeu) e o orçamento ainda está na situação dele */
async function descontoDoAviso(empresaId: string, orcamentoId: string, eventoId: string) {
  if (!(await prisma.orcamentoEvento.count({ where: { id: eventoId, orcamentoId, empresaId } }))) return null;
  return prisma.orcamento.findFirst({ where: { id: orcamentoId, empresaId }, select: SELECT_AVISO_DESCONTO });
}
/** Orçamento acima do limite de desconto: avisa quem aprova (menos quem pediu). Um aviso por pedido */
export async function notificarDescontoPedido(empresaId: string, orcamentoId: string, eventoId: string) {
  const o = await descontoDoAviso(empresaId, orcamentoId, eventoId);
  if (!o || o.descontoAprovacao !== "AGUARDANDO") return null;
  const quem = await quemSao(empresaId, await usuariosDaEmpresa(empresaId));
  const aprovam = [...quem].filter(([id, q]) => id !== o.descontoPedidoPorId && pode(q.permissoes, "orcamentos", "aprovarDesconto", q.role ?? undefined)).map(([id]) => id);
  return enviarPush({ empresaId, tipo: "ORCAMENTO_DESCONTO", alcance: "escritorio", registro: { tipo: "orcamento", id: o.id }, usuarios: aprovam, chave: `orcamento:${o.id}:DESCONTO:${eventoId}`,
    mensagem: msgDescontoPedido({ id: o.id, codigo: o.codigo, cliente: nomeCliente(o.cliente), quem: o.descontoPedidoPor?.nome, desconto: `${pctBR(o.descontoPedidoPct)} de desconto` }) });
}
/** O desconto foi aprovado ou recusado: avisa quem pediu */
export async function notificarDescontoDecidido(empresaId: string, orcamentoId: string, eventoId: string) {
  const o = await descontoDoAviso(empresaId, orcamentoId, eventoId);
  if (!o?.descontoPedidoPorId || (o.descontoAprovacao !== "APROVADO" && o.descontoAprovacao !== "RECUSADO")) return null;
  return enviarPush({ empresaId, tipo: "ORCAMENTO_DESCONTO", alcance: "escritorio", registro: { tipo: "orcamento", id: o.id }, usuarios: [o.descontoPedidoPorId], chave: `orcamento:${o.id}:DESCONTO:${eventoId}`,
    mensagem: msgDescontoDecidido({ id: o.id, codigo: o.codigo, cliente: nomeCliente(o.cliente), quem: o.descontoDecididoPor?.nome, aprovado: o.descontoAprovacao === "APROVADO", motivo: o.descontoMotivo }) });
}

/** PC2-13: o cliente pediu ajuste pelo link. Um aviso por pedido (o mesmo orçamento pode receber mais de um) */
export async function notificarAjusteOrcamento(empresaId: string, orcamentoId: string, quem: string | null, eventoId: string) {
  const o = await prisma.orcamento.findFirst({ where: { id: orcamentoId, empresaId }, select: { id: true, codigo: true, status: true, cliente: { select: { nome: true, nomeFantasia: true } } } });
  if (!o || o.status !== "RASCUNHO") return null;
  return enviarPush({ empresaId, tipo: "ORCAMENTO_RESPOSTA", alcance: "escritorio", registro: { tipo: "orcamento", id: o.id }, usuarios: await usuariosDaEmpresa(empresaId), chave: `orcamento:${o.id}:AJUSTE:${eventoId}`,
    mensagem: msgAjusteOrcamento({ id: o.id, codigo: o.codigo, cliente: nomeCliente(o.cliente), quem }) });
}

/** Uma OS: ela; um orçamento só: ele (a lista de OS não mostra orçamento); o resto: `varios` */
const urlDoPedidoDoPortal = (p: { osPropostas: string[]; orcamentosPropostos: string[] }, varios: string) =>
  p.osPropostas.length === 1 && !p.orcamentosPropostos.length ? urlOs(p.osPropostas[0])
    : !p.osPropostas.length && p.orcamentosPropostos.length === 1 ? `/orcamentos/${p.orcamentosPropostos[0]}` : varios;
/** PC-2: o comprador anexou o pedido de compra no portal — o escritório confere (um aviso por pedido) */
export async function notificarPedidoRecebido(empresaId: string, pedidoId: string) {
  const p = await prisma.pedidoCliente.findFirst({ where: { id: pedidoId, empresaId, situacao: "CONFERIR" }, select: { id: true, numero: true, osPropostas: true, orcamentosPropostos: true, cliente: { select: { nome: true, nomeFantasia: true } } } });
  if (!p) return null;
  const itens = p.osPropostas.length + p.orcamentosPropostos.length;
  const url = urlDoPedidoDoPortal(p, "/ordens?pedido=conferir&periodo=todos");
  return enviarPush({ empresaId, tipo: "PEDIDO_CLIENTE", alcance: "escritorio", registro: { tipo: "pedido", id: p.id }, usuarios: await usuariosDaEmpresa(empresaId), chave: `pedido-cliente:${p.id}`,
    mensagem: msgPedidoRecebido({ pedidoId: p.id, numero: p.numero, cliente: nomeCliente(p.cliente), itens, url }) });
}

/* ───────── O cliente desfez no portal (lib/portal/voltas-server) ───────── */

const osDoAviso = (empresaId: string, osId: string) =>
  prisma.ordemServico.findFirst({ where: { id: osId, empresaId }, select: { id: true, numero: true, chamadoNumero: true, status: true, cliente: { select: { nome: true, nomeFantasia: true } } } });

export async function notificarCancelamentoPortal(empresaId: string, osId: string, motivo: string) {
  const os = await osDoAviso(empresaId, osId);
  if (os?.status !== "CANCELADA") return null;
  return enviarPush({ empresaId, tipo: "SOLICITACAO_PORTAL", alcance: "escritorio", registro: { tipo: "ordem", id: os.id }, usuarios: await usuariosDaEmpresa(empresaId), chave: `portal-cancelado:${os.id}`,
    mensagem: msgCancelamentoPortal({ osId: os.id, osNumero: os.chamadoNumero ?? os.numero, cliente: nomeCliente(os.cliente), motivo }) });
}

export async function notificarComentarioCorrigido(empresaId: string, osId: string, comentarioId: string, texto: string, em: Date) {
  const os = await osDoAviso(empresaId, osId);
  if (!os) return null;
  return enviarPush({ empresaId, tipo: "SOLICITACAO_PORTAL", alcance: "escritorio", registro: { tipo: "ordem", id: os.id }, usuarios: await usuariosDaEmpresa(empresaId), chave: `portal-corrigida:${comentarioId}:${em.getTime()}`,
    mensagem: msgComentarioCorrigido({ osId: os.id, osNumero: os.chamadoNumero ?? os.numero, cliente: nomeCliente(os.cliente), texto }) });
}

export async function notificarPedidoRetirado(empresaId: string, pedidoId: string) {
  const p = await prisma.pedidoCliente.findFirst({ where: { id: pedidoId, empresaId, situacao: "RETIRADO" }, select: { id: true, numero: true, osPropostas: true, orcamentosPropostos: true, cliente: { select: { nome: true, nomeFantasia: true } } } });
  if (!p) return null;
  return enviarPush({ empresaId, tipo: "PEDIDO_CLIENTE", alcance: "escritorio", registro: { tipo: "pedido", id: p.id }, usuarios: await usuariosDaEmpresa(empresaId), chave: `pedido-cliente-retirado:${p.id}`,
    mensagem: msgPedidoRetirado({ pedidoId: p.id, numero: p.numero, cliente: nomeCliente(p.cliente), url: urlDoPedidoDoPortal(p, "/ordens?periodo=todos") }) });
}

/** Pausa por IMPEDIMENTO no app do técnico: avisa o escritório (um aviso por pausa; almoço não avisa). */
export function notificarImpedimento(pausaId: string) {
  agendarPush(async () => {
    const p = await prisma.atividadePausa.findUnique({ where: { id: pausaId }, select: {
      empresaId: true, motivo: true, observacao: true, impedimento: true,
      atividade: { select: { ordemServicoId: true, ordemServico: { select: { numero: true } }, tecnico: { select: { nome: true } } } },
    } });
    if (!p || !p.impedimento) return;
    await enviarPush({ empresaId: p.empresaId, tipo: "IMPEDIMENTO", alcance: "escritorio", registro: { tipo: "ordem", id: p.atividade.ordemServicoId }, usuarios: await usuariosDaEmpresa(p.empresaId), chave: `impedimento:${pausaId}`,
      mensagem: msgImpedimento({ osNumero: p.atividade.ordemServico.numero, tecnico: p.atividade.tecnico?.nome, motivo: p.motivo, observacao: p.observacao, osId: p.atividade.ordemServicoId }) });
  });
}

/** D-80: a OS cancelada já tinha serviço feito: avisa o escritório uma vez por visita (o detalhe fica no histórico da OS). */
export async function notificarFeitoAntesDoCancelamento(p: { empresaId: string; atividadeId: string; usuarioId: string }) {
  const [a, quem] = await Promise.all([
    prisma.atividadeOs.findFirst({ where: { id: p.atividadeId, empresaId: p.empresaId, ordemServico: { status: "CANCELADA" } }, select: { iniciadaEm: true, ordemServicoId: true, ordemServico: { select: { numero: true } } } }),
    prisma.usuario.findFirst({ where: { id: p.usuarioId, empresaId: p.empresaId }, select: { nome: true } }),
  ]);
  if (!a) return;
  await enviarPush({ empresaId: p.empresaId, tipo: "NAO_ENTROU", alcance: "escritorio", registro: { tipo: "ordem", id: a.ordemServicoId }, usuarios: await usuariosDaEmpresa(p.empresaId),
    chave: `antes-do-cancelamento:${p.atividadeId}:${p.usuarioId}:${a.iniciadaEm?.getTime() ?? 0}`,
    mensagem: msgFeitoAntesDoCancelamento({ osNumero: a.ordemServico.numero, osId: a.ordemServicoId, quem: quem?.nome, desde: a.iniciadaEm ? quandoBR(a.iniciadaEm) : null }) });
}

/** O que o técnico fez sem sinal voltou recusado: avisa o escritório uma vez por visita (o detalhe fica no histórico da OS). */
export async function notificarNaoEntrou(p: { empresaId: string; atividadeId: string; usuarioId: string; motivo: string }) {
  const [a, quem] = await Promise.all([
    prisma.atividadeOs.findFirst({ where: { id: p.atividadeId, empresaId: p.empresaId }, select: { ordemServicoId: true, ordemServico: { select: { numero: true } } } }),
    prisma.usuario.findFirst({ where: { id: p.usuarioId, empresaId: p.empresaId }, select: { nome: true } }),
  ]);
  if (!a) return;
  await enviarPush({ empresaId: p.empresaId, tipo: "NAO_ENTROU", alcance: "escritorio", registro: { tipo: "ordem", id: a.ordemServicoId }, usuarios: await usuariosDaEmpresa(p.empresaId), chave: `nao-entrou:${p.atividadeId}:${p.usuarioId}`,
    mensagem: msgNaoEntrou({ osNumero: a.ordemServico.numero, osId: a.ordemServicoId, quem: quem?.nome, motivo: p.motivo }) });
}

/** Assumir visita (24/12): o colega que saiu (ou para quem ela voltou) e o escritório. Cada toque é um evento. */
export async function notificarVisitaAssumida(p: { empresaId: string; atividadeId: string; sai: string; entra: string; devolvida: boolean }, agora: Date = new Date()) {
  const [a, pessoas] = await Promise.all([
    prisma.atividadeOs.findFirst({ where: { id: p.atividadeId, empresaId: p.empresaId, tecnicoId: p.entra }, select: { dataAgendada: true, semHorario: true, ordemServicoId: true, ordemServico: { select: { numero: true, cliente: { select: { nome: true, nomeFantasia: true } } } } } }),
    prisma.tecnico.findMany({ where: { empresaId: p.empresaId, id: { in: [p.sai, p.entra] } }, select: { id: true, nome: true } }),
  ]);
  // Assumida e devolvida antes de o aviso sair: vale só o último toque
  if (!a) return;
  const nome = (id: string) => pessoas.find((x) => x.id === id)?.nome ?? "";
  const comum = { osNumero: a.ordemServico.numero, cliente: a.ordemServico.cliente?.nomeFantasia || a.ordemServico.cliente?.nome, quando: a.dataAgendada ? quandoBR(a.dataAgendada, !a.semHorario) : null, devolvida: p.devolvida };
  const chave = `assumida:${p.atividadeId}:${agora.getTime()}`;
  const colega = p.devolvida ? p.entra : p.sai, quemTocou = p.devolvida ? p.sai : p.entra;
  // Com os dados do cliente desligados no app, o aviso do colega sai sem o nome dele, como os outros avisos da visita
  const doColega = (q: QuemRecebe) => msgVisitaDoColega({ ...comum, cliente: clienteNoAviso(q, comum.cliente), colega: nome(quemTocou), agora: agora.getTime() });
  await enviarPush({ empresaId: p.empresaId, tipo: "OS_REAGENDADA", alcance: "pessoal", usuarios: await usuariosDosTecnicos(p.empresaId, [colega]), chave: `${chave}:colega`,
    mensagem: (q) => (q.restrito ? doColega(q) : { ...doColega(q), url: "/atividades?hoje=1" }) });
  await enviarPush({ empresaId: p.empresaId, tipo: "VISITA_ASSUMIDA", alcance: "escritorio", registro: { tipo: "ordem", id: a.ordemServicoId }, usuarios: await usuariosDaEmpresa(p.empresaId), chave,
    mensagem: msgVisitaAssumida({ ...comum, osId: a.ordemServicoId, de: nome(p.sai), para: nome(p.entra) }) });
}

/** D-79: a visita voltou a quem já a tinha feito sem sinal: avisa quem tinha entrado no lugar */
export async function notificarVisitaJaFeita(p: { empresaId: string; atividadeId: string; fez: string; sairam: string[] }, agora: Date = new Date()) {
  const [a, fez] = await Promise.all([
    prisma.atividadeOs.findFirst({ where: { id: p.atividadeId, empresaId: p.empresaId }, select: { dataAgendada: true, semHorario: true, ordemServico: { select: { numero: true, cliente: { select: { nome: true, nomeFantasia: true } } } } } }),
    prisma.tecnico.findFirst({ where: { id: p.fez, empresaId: p.empresaId }, select: { nome: true } }),
  ]);
  if (!a || !fez) return null;
  const msg = (q: QuemRecebe) => msgVisitaJaFeita({
    osNumero: a.ordemServico.numero, cliente: clienteNoAviso(q, nomeCliente(a.ordemServico.cliente)), quando: a.dataAgendada ? quandoBR(a.dataAgendada, !a.semHorario) : null,
    fez: fez.nome, agora: agora.getTime(),
  });
  return enviarPush({
    empresaId: p.empresaId, tipo: "OS_REAGENDADA", alcance: "pessoal", usuarios: await usuariosDosTecnicos(p.empresaId, p.sairam), chave: `ja-feita:${p.atividadeId}:${agora.getTime()}`,
    mensagem: (q) => (q.restrito ? msg(q) : { ...msg(q), url: "/atividades?hoje=1" }),
  });
}

/** O material lançado em campo deixou o produto negativo: um aviso por produto por dia. */
export async function notificarEstoqueNegativo(empresaId: string, produtoId: string, osNumero?: string | null, agora: Date = new Date()) {
  const p = await prisma.produto.findFirst({ where: { id: produtoId, empresaId }, select: { id: true, nome: true, saldo: true, unidade: true } });
  if (!p || Number(p.saldo) >= 0) return null;
  return enviarPush({ empresaId, tipo: "ESTOQUE_NEGATIVO", alcance: "escritorio", usuarios: await usuariosDaEmpresa(empresaId), chave: `estoque-negativo:${p.id}:${chaveDiaBR(agora)}`,
    mensagem: msgEstoqueNegativo({ produto: p.nome, saldo: Number(p.saldo), unidade: p.unidade, osNumero }) });
}

/**
 * O emitente cancelou uma NF já lançada: avisa quem lançou, uma vez por nota, e nada é desfeito sozinho. Sem essa pessoa
 * (saiu da empresa ou não vê mais as notas), avisa quem vê as notas. Sem nada a desfazer, não avisa.
 */
export async function notificarNotaCancelada(empresaId: string, notaId: string) {
  const nota = await prisma.notaCompra.findFirst({ where: { id: notaId, empresaId, status: "LANCADA" }, select: { id: true, numero: true, fornecedor: { select: { nome: true } } } });
  if (!nota) return null;
  const resta = await aDesfazerDaNota(empresaId, notaId);
  if (!resta.estoque.length && !resta.contas.length && !resta.compra) return null;
  const lancou = await quemLancouANota(empresaId, notaId);
  const q = lancou ? (await quemSao(empresaId, [lancou])).get(lancou) : undefined;
  const recebe = !!q && !!TIPOS_PUSH.find((t) => t.id === "NOTA_CANCELADA")!.podeReceber(q);
  return enviarPush({ empresaId, tipo: "NOTA_CANCELADA", alcance: "escritorio", usuarios: recebe ? [lancou!] : await usuariosDaEmpresa(empresaId), chave: `nota-cancelada:${notaId}`,
    mensagem: msgNotaCancelada({ notaId, numero: nota.numero, fornecedor: nota.fornecedor.nome, produtos: resta.estoque.length, contas: resta.contas.length, compra: resta.compra?.numero }) });
}
