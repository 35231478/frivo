/**
 * ASSUMIR VISITA no servidor: a lista das visitas da equipe (vai no Meu dia, para valer sem sinal), o assumir e o
 * desfazer. A regra, conferida com a visita travada:
 *  - a empresa ligou; a visita é de hoje, está agendada e ninguém registrou "A caminho" nem "Cheguei" hoje;
 *  - quem responde por ela é da mesma equipe ativa (membro ou líder) de quem assume;
 *  - o tipo de OS está nas habilidades de quem assume (a mesma regra do escritório);
 *  - só o responsável troca: quem mais estava na visita continua. O veículo acompanha, se estava vazio ou era o do colega
 *    (lib/veiculos/sugerido-server); o escolhido à mão fica. O Desfazer devolve o veículo junto.
 * O colega e o escritório são avisados, e o histórico da OS guarda de quem para quem (é dele que sai o Desfazer).
 */
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { chaveDiaBR, inicioHojeBR, partesBR } from "@/lib/fuso";
import { gravarTecnicos } from "@/lib/atividade-tecnicos";
import { travarVisitaNoDia } from "@/lib/despacho/mover-server";
import { visitasDosTecnicosNoDia } from "@/lib/calendario/sugestao-server";
import { conflitosNoHorario, trocaDeTecnico } from "@/lib/linha-do-tempo/regras";
import { sincronizarStatusOs } from "@/lib/os/sincronizar-status";
import { rotuloDaOs } from "@/lib/os/rotulo";
import { agendarPush, notificarVisitaAssumida } from "@/lib/push/eventos";
import { aplicarPrivacidade, horaMarcada, localDoAtendimento, type Privacidade } from "@/lib/tecnico/cartao";
import { trocaDeVeiculo, veiculoAcompanha, veiculoSugerido, type TrocaDeVeiculo } from "@/lib/veiculos/sugerido-server";
import { carregarConfigApp } from "@/lib/tecnico/config-app-server";
import {
  ACAO_ASSUMIDA, ACAO_DEVOLVIDA, MSG_ASSUMIR_DESLIGADO, MSG_ASSUMIR_DIA, MSG_ASSUMIR_EQUIPE, MSG_ASSUMIR_FECHADA, MSG_ASSUMIR_INICIADA,
  MSG_ASSUMIR_OUTRO, MSG_ASSUMIR_TIPO, MSG_DESFAZER_INICIADA, MSG_DESFAZER_MUDOU, type VisitaDaEquipe,
} from "@/lib/tecnico/assumir-visita";

type Resultado = { ok: true; status: number; dados: Record<string, unknown> } | { ok: false; status: number; erro: string };
interface Quem { empresaId: string; usuarioId: string; tecnicoId: string | null }
const recusa = (erro: string, status = 409): Resultado => ({ ok: false, status, erro });
type Db = Prisma.TransactionClient | typeof prisma;

const EM_ABERTO = { notIn: ["CONCLUIDA", "CANCELADA"] } satisfies Prisma.EnumStatusOSFilter;
/** De hoje, agendada e sem ninguém a caminho nem no local */
const naoIniciadaHoje = (agora: Date) => ({
  status: "AGENDADA", dataAgendada: { gte: inicioHojeBR(agora), lt: inicioHojeBR(agora, 1) },
  avisosCliente: { none: { registradoEm: { gte: inicioHojeBR(agora) } } }, ordemServico: { status: EM_ABERTO },
} satisfies Prisma.AtividadeOsWhereInput);

const daEquipe = (tecnicoId: string): Prisma.EquipeWhereInput => ({ status: "ATIVA", OR: [{ liderId: tecnicoId }, { membros: { some: { id: tecnicoId } } }] });

/** Os colegas (ativos) das equipes ativas do técnico, sem ele */
export async function colegasDeEquipe(empresaId: string, tecnicoId: string, db: Db = prisma): Promise<string[]> {
  const equipes = await db.equipe.findMany({
    where: { empresaId, ...daEquipe(tecnicoId) },
    select: { lider: { select: { id: true, ativo: true } }, membros: { where: { ativo: true }, select: { id: true } } },
  });
  const ids = new Set(equipes.flatMap((e) => [...(e.lider?.ativo ? [e.lider.id] : []), ...e.membros.map((m) => m.id)]));
  ids.delete(tecnicoId);
  return [...ids];
}

interface Assumida { id: string; nome: string; /** O veículo que mudou ao assumir */ veiculo?: { de: string | null; para: string | null } }
/** De quem a visita veio, se este técnico a assumiu e não devolveu (o último registro dele no histórico da OS) */
async function assumidasPor(db: Db, usuarioId: string, osIds: string[]): Promise<Map<string, Assumida>> {
  if (!osIds.length) return new Map();
  // sem-empresa: quem chama passa só OS já lidas pela empresa
  const linhas = await db.osHistorico.findMany({
    where: { usuarioId, ordemServicoId: { in: osIds }, acao: { in: [ACAO_ASSUMIDA, ACAO_DEVOLVIDA] } }, orderBy: { criadoEm: "asc" }, select: { acao: true, alteracoes: true },
  });
  const m = new Map<string, Assumida>();
  for (const l of linhas) {
    const a = l.alteracoes as { atividadeId?: unknown; de?: { id?: unknown; nome?: unknown }; veiculo?: Assumida["veiculo"] } | null;
    if (typeof a?.atividadeId !== "string") continue;
    if (l.acao === ACAO_ASSUMIDA && typeof a.de?.id === "string") m.set(a.atividadeId, { id: a.de.id, nome: String(a.de.nome ?? ""), ...(a.veiculo && { veiculo: a.veiculo }) });
    else m.delete(a.atividadeId);
  }
  return m;
}

const SELECT_VISITA = {
  id: true, dataAgendada: true, semHorario: true, tecnicoId: true, tecnico: { select: { id: true, nome: true } }, tipoOs: { select: { nome: true } },
  ordemServico: { select: {
    id: true, numero: true, clienteId: true, unidadeId: true,
    cliente: { select: { nome: true, nomeFantasia: true, endereco: true, numero: true, bairro: true, cidade: true, estado: true, cep: true } },
    unidade: { select: { nome: true, logradouro: true, numero: true, complemento: true, bairro: true, cidade: true, estado: true, cep: true } },
  } },
} satisfies Prisma.AtividadeOsSelect;

/** As visitas de hoje que este técnico pode assumir e as que ele assumiu e ainda pode devolver, por horário */
export async function visitasDaEquipe(empresaId: string, tecnicoId: string, usuarioId: string, config: Privacidade, agora = new Date()): Promise<VisitaDaEquipe[]> {
  const [colegas, eu] = await Promise.all([
    colegasDeEquipe(empresaId, tecnicoId), prisma.tecnico.findFirst({ where: { id: tecnicoId, empresaId }, select: { competencias: { select: { id: true } } } }),
  ]);
  const tipos = (eu?.competencias ?? []).map((c) => c.id);
  const linhas = await prisma.atividadeOs.findMany({
    where: { empresaId, ...naoIniciadaHoje(agora), OR: [
      { tecnicoId },
      { tecnicoId: { in: colegas }, tecnicosEquipe: { none: { tecnicoId } }, AND: { OR: [{ tipoOsId: null }, { tipoOsId: { in: tipos } }] } },
    ] },
    select: SELECT_VISITA, orderBy: [{ dataAgendada: "asc" }, { id: "asc" }], take: 100,
  });
  const vieram = await assumidasPor(prisma, usuarioId, linhas.filter((a) => a.tecnicoId === tecnicoId).map((a) => a.ordemServico.id));
  return linhas.flatMap((a) => {
    const minha = a.tecnicoId === tecnicoId;
    const com = minha ? vieram.get(a.id) : a.tecnico;
    if (!com) return [];
    const colega = { id: com.id, nome: com.nome };
    const { cliente: c, unidade: u, numero } = a.ordemServico;
    const v = aplicarPrivacidade({
      cliente: (c.nomeFantasia ?? "").trim() || c.nome, unidade: u?.nome ?? null, cidade: (localDoAtendimento(a.ordemServico).endereco.cidade ?? "").trim() || null,
      endereco: "", rota: null, telefone: null, descricao: "",
    }, config);
    return [{ atividadeId: a.id, osNumero: numero, hora: horaMarcada(a.dataAgendada, a.semHorario), cliente: v.cliente, unidade: v.unidade, cidade: v.cidade ?? null, tipoOs: a.tipoOs?.nome ?? null, colega, assumida: minha }];
  });
}

/** Troca o responsável `de` → `para` na visita travada, com o histórico; o resto da composição e as equipes ficam */
async function trocarResponsavel(q: { empresaId: string; usuarioId: string }, atividadeId: string, de: string, para: string, acao: string,
  conferir: (tx: Prisma.TransactionClient, a: Visita) => Promise<string | null>, veiculoDe: (tx: Prisma.TransactionClient, a: Visita) => Promise<TrocaDeVeiculo | null>) {
  const agora = new Date();
  return prisma.$transaction(async (tx) => {
    await travarVisitaNoDia(tx, atividadeId, [de, para], chaveDiaBR(agora));
    const a = await tx.atividadeOs.findFirst({ where: { id: atividadeId, empresaId: q.empresaId }, select: SELECT_TROCA });
    if (!a) return { erro: "Visita não encontrada. Atualize a tela.", status: 404 };
    const motivo = await conferir(tx, a);
    if (motivo) return { erro: motivo, status: 409 };
    const atuais = [a.tecnicoId, ...a.tecnicosEquipe.map((t) => t.tecnicoId)].filter((x): x is string => !!x);
    const nova = trocaDeTecnico({ tecnicoIds: atuais, responsavelId: a.tecnicoId }, de, para);
    // Quem tocou não recebe "Nova OS"; quem saiu recebe o aviso com o nome do colega (notificarVisitaAssumida)
    await gravarTecnicos(tx, a.id, {
      responsavel: nova.responsavelId, outros: nova.tecnicoIds.filter((t) => t !== nova.responsavelId), equipeId: a.equipeId, equipeIds: a.equipes.map((e) => e.equipeId),
    }, { avisarSaida: false, avisarEntrada: false });
    const veiculo = await veiculoDe(tx, a);
    if (veiculo) await tx.atividadeOs.update({ where: { id: a.id }, data: { veiculoId: veiculo.para } });
    const nomes = new Map((await tx.tecnico.findMany({ where: { empresaId: q.empresaId, id: { in: [de, para] } }, select: { id: true, nome: true } })).map((t) => [t.id, t.nome]));
    const nome = (id: string) => nomes.get(id) ?? "sem técnico";
    await tx.osHistorico.create({ data: {
      ordemServicoId: a.ordemServico.id, usuarioId: q.usuarioId, acao, detalhes: `“${a.titulo}”: de ${nome(de)} para ${nome(para)}${veiculo ? `.${veiculo.frase}` : ""}`,
      alteracoes: { atividadeId: a.id, de: { id: de, nome: nome(de) }, para: { id: para, nome: nome(para) }, mudancas: [{ campo: "Técnico responsável", antes: nome(de), depois: nome(para) }, ...(veiculo ? [veiculo.mudanca] : [])], ...(veiculo && { veiculo: { de: veiculo.de, para: veiculo.para } }) },
    } });
    return { a };
  });
}
const SELECT_TROCA = {
  id: true, titulo: true, status: true, dataAgendada: true, semHorario: true, duracaoMin: true, tipoOsId: true, tecnicoId: true, equipeId: true, veiculoId: true,
  tecnicosEquipe: { select: { tecnicoId: true }, orderBy: { criadoEm: "asc" } }, equipes: { select: { equipeId: true } },
  avisosCliente: { orderBy: { registradoEm: "desc" }, take: 1, select: { registradoEm: true } },
  ordemServico: { select: { id: true, status: true } },
} satisfies Prisma.AtividadeOsSelect;
type Visita = Prisma.AtividadeOsGetPayload<{ select: typeof SELECT_TROCA }>;

const jaComecou = (a: Visita) => a.status !== "AGENDADA" || (!!a.avisosCliente[0] && a.avisosCliente[0].registradoEm >= inicioHojeBR());
const deHoje = (a: Visita) => !!a.dataAgendada && chaveDiaBR(a.dataAgendada) === chaveDiaBR(new Date());
const osFechada = (a: Visita) => a.ordemServico.status === "CONCLUIDA" || a.ordemServico.status === "CANCELADA" || a.status === "CANCELADA";

export async function assumirVisita(q: Quem, atividadeId: string, d: { deTecnicoId: string }): Promise<Resultado> {
  const { empresaId, tecnicoId } = q;
  if (!tecnicoId) return recusa(MSG_ASSUMIR_EQUIPE);
  if (!(await carregarConfigApp(empresaId)).assumirVisita) return recusa(MSG_ASSUMIR_DESLIGADO);
  if (d.deTecnicoId === tecnicoId) return recusa(MSG_ASSUMIR_EQUIPE);
  const r = await trocarResponsavel(q, atividadeId, d.deTecnicoId, tecnicoId, ACAO_ASSUMIDA, async (tx, a) => {
    if (osFechada(a)) return MSG_ASSUMIR_FECHADA;
    if (a.tecnicoId !== d.deTecnicoId || a.tecnicosEquipe.some((t) => t.tecnicoId === tecnicoId)) return MSG_ASSUMIR_OUTRO;
    if (jaComecou(a)) return MSG_ASSUMIR_INICIADA;
    if (!deHoje(a)) return MSG_ASSUMIR_DIA;
    if (!(await colegasDeEquipe(empresaId, tecnicoId, tx)).includes(d.deTecnicoId)) return MSG_ASSUMIR_EQUIPE;
    if (a.tipoOsId && !(await tx.tecnico.count({ where: { id: tecnicoId, empresaId, competencias: { some: { id: a.tipoOsId } } } }))) return MSG_ASSUMIR_TIPO;
    return null;
  }, async (tx, a) => veiculoAcompanha(tx, empresaId, a.veiculoId, { responsavel: d.deTecnicoId, equipeId: a.equipeId }, await veiculoSugerido(tx, empresaId, { responsavel: tecnicoId, equipeId: a.equipeId })));
  if (!r.a) return recusa(r.erro, r.status);
  await sincronizarStatusOs(r.a.ordemServico.id, empresaId, q.usuarioId);
  agendarPush(() => notificarVisitaAssumida({ empresaId, atividadeId, sai: d.deTecnicoId, entra: tecnicoId, devolvida: false }));
  // O choque de horário não impede (a visita precisa de alguém hoje): quem assumiu é avisado
  const q0 = r.a.semHorario ? null : partesBR(r.a.dataAgendada!);
  const outras = q0 ? await visitasDosTecnicosNoDia(prisma, empresaId, [tecnicoId], { gte: inicioHojeBR(), lt: inicioHojeBR(new Date(), 1) }, atividadeId) : [];
  const choque = q0 ? conflitosNoHorario(outras.filter((o) => o.dataAgendada).map((o) => {
    const p = partesBR(o.dataAgendada!); return { id: o.id, inicioMin: p.hora * 60 + p.minuto, duracaoMin: o.duracaoMin, rotulo: rotuloDaOs(o.ordemServico.numero) };
  }), q0.hora * 60 + q0.minuto, r.a.duracaoMin)[0] : null;
  return { ok: true, status: 200, dados: { atividadeId, ...(choque && { aviso: `Visita assumida no mesmo horário da ${choque.rotulo}.` }) } };
}

/** Desfazer: a visita volta para quem estava, enquanto ninguém começou e ela continua como foi assumida */
export async function devolverVisita(q: Quem, atividadeId: string): Promise<Resultado> {
  const { empresaId, tecnicoId } = q;
  const os = tecnicoId ? await prisma.atividadeOs.findFirst({ where: { id: atividadeId, empresaId }, select: { ordemServicoId: true } }) : null;
  const colega = os && (await assumidasPor(prisma, q.usuarioId, [os.ordemServicoId])).get(atividadeId);
  if (!tecnicoId || !colega) return recusa(MSG_DESFAZER_MUDOU);
  let assumida: Assumida | undefined;
  const r = await trocarResponsavel(q, atividadeId, tecnicoId, colega.id, ACAO_DEVOLVIDA, async (tx, a) => {
    if (osFechada(a)) return MSG_ASSUMIR_FECHADA;
    if (a.tecnicoId !== tecnicoId) return MSG_DESFAZER_MUDOU;
    if (jaComecou(a)) return MSG_DESFAZER_INICIADA;
    if (!(await tx.tecnico.count({ where: { id: colega.id, empresaId, ativo: true } }))) return MSG_DESFAZER_MUDOU;
    // Conferido de novo com a visita travada: dois pedidos de desfazer não gravam duas vezes
    assumida = (await assumidasPor(tx, q.usuarioId, [a.ordemServico.id])).get(atividadeId);
    return assumida ? null : MSG_DESFAZER_MUDOU;
  }, async (tx, a) => {
    // Volta o veículo que estava, se ninguém o trocou depois de assumida. Saiu de uso nesse meio tempo: o do colega
    const v = assumida?.veiculo;
    if (!v || a.veiculoId !== v.para) return null;
    const emUso = !v.de || (await tx.veiculo.count({ where: { id: v.de, empresaId, status: "ATIVO" } })) > 0;
    return trocaDeVeiculo(tx, empresaId, a.veiculoId, emUso ? v.de : await veiculoSugerido(tx, empresaId, { responsavel: colega.id, equipeId: a.equipeId }));
  });
  if (!r.a) return recusa(r.erro, r.status);
  await sincronizarStatusOs(r.a.ordemServico.id, empresaId, q.usuarioId);
  agendarPush(() => notificarVisitaAssumida({ empresaId, atividadeId, sai: tecnicoId, entra: colega.id, devolvida: true }));
  return { ok: true, status: 200, dados: { atividadeId } };
}
