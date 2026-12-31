/**
 * Frivo IA, tarefas pelo chat, grupo 2 (OS e agenda): o que muda numa OS. Trocar quem vai, marcar mais uma visita,
 * cancelar a visita, mudar a prioridade ou o prazo, comentar e gerar as OS do PMOC. Como em lib/ia/ferramentas-acoes,
 * NADA é gravado aqui: a ferramenta confere as regras da tela e monta o cartão; quem grava é o Confirmar, pela rota da
 * tela (app/api/ia/acoes/executar-os).
 *
 * - O comentário é o da conversa interna da OS (o cliente não vê). A resposta ao cliente não sai pelo chat.
 * - Visita que já começou e OS concluída ou cancelada ficam para a tela: o cartão nem aparece.
 * - A OS sai da empresa da sessão e do escopo "Ver só os próprios"; o técnico não recebe estas ferramentas.
 */
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { diaBR, ehTecnico, nomeCli, t, textoCurto, type ContextoIA, type Ferramenta } from "@/lib/ia/base";
import { citados, type Pendencia } from "@/lib/ia/achar-conta-server";
import { acharOs, escolherVisita, executores, linhaDaOs, nomesDe, quandoVisita, registroDaOs, semOs, type OsAchada } from "@/lib/ia/achar-visita-server";
import { acharTecnico, agendaDoDia, instanteDe, nivelBloqueia, passou, quando, selar, type ResultadoAcao } from "@/lib/ia/ferramentas-acoes";
import { ErroTecnicos, resolverTecnicos, type DefinicaoTecnicos, type VinculosAtuais } from "@/lib/atividade-tecnicos";
import { estagioAutomatico } from "@/lib/os/status";
import { travaDasLinhasDaOs } from "@/lib/os/trava-edicao-server";
import { prazoEfetivo } from "@/lib/os/prazo-execucao";
import { configDoEnvio } from "@/lib/relatorio-envio/server";
import { PRIORIDADES } from "@/lib/atendimento/prazo";
import { TEXTO_MAX } from "@/lib/tecnico/comentarios";
import { chaveDiaBR, chaveDiaCivil } from "@/lib/fuso";
import { LABELS_PRIORIDADE } from "@/lib/utils";
import { prepararOsPmoc } from "@/lib/ia/semana-server";

type Resultado = ResultadoAcao | Pendencia;
const dia = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Data no formato AAAA-MM-DD");
const hora = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Hora no formato HH:MM");
const SO_PELO_APP = "O perfil de técnico muda a OS pelo app.";

/** A OS aberta de que a pessoa fala, ou o motivo de não dar para mexer */
async function osAberta(numero: string, ctx: ContextoIA, concluida: string): Promise<{ os: OsAchada } | { erro: string }> {
  if (ehTecnico(ctx)) return { erro: SO_PELO_APP };
  const os = await acharOs(numero, ctx);
  if (!os) return semOs(numero);
  if (os.status === "CANCELADA") return { erro: `A ${os.numero} está cancelada.` };
  if (os.status === "CONCLUIDA") return { erro: `A ${os.numero} está concluída. ${concluida}` };
  return { os };
}

/** A regra da tela para quem executa (ativo, com competência no tipo da OS): o que a rota recusaria não vira cartão */
async function recusaDosTecnicos(ctx: ContextoIA, def: DefinicaoTecnicos, tipoOsId: string | null, vinculosAtuais?: VinculosAtuais): Promise<string | null> {
  try {
    await resolverTecnicos(ctx.empresaId, def, tipoOsId, { exigir: true, vinculosAtuais });
    return null;
  } catch (e) {
    if (e instanceof ErroTecnicos) return e.message;
    throw e;
  }
}

/* ───────── trocar quem vai ───────── */

const entradaTroca = z.object({ os: textoCurto(30), tecnico: textoCurto(120), sai: textoCurto(120).optional(), dia: dia.optional() }).strict();

async function prepararTroca(i: z.infer<typeof entradaTroca>, ctx: ContextoIA): Promise<Resultado> {
  const r = await osAberta(i.os, ctx, "Reabra pela tela da OS para alterar a visita.");
  if ("erro" in r) return r;
  const { os } = r;
  const v = escolherVisita(os, { dia: i.dia, tecnico: i.sai });
  if (!("visita" in v)) return v;
  const { visita } = v;
  const tc = await acharTecnico(i.tecnico, ctx);
  if (!("tecnico" in tc)) return tc as Pendencia;
  const novo = tc.tecnico!;
  const atuais = executores(visita);
  if (atuais.some((x) => x.id === novo.id)) return { erro: `${novo.nome} já está na visita de ${quandoVisita(visita)}.` };

  let sai = atuais.length === 1 ? atuais[0] : null;
  if (atuais.length > 1) {
    const ditos = i.sai ? citados(i.sai, atuais, (x) => [x.nome]) : [];
    if (ditos.length !== 1) return { faltando: `quem sai da visita (${atuais.map((x) => x.nome).join(" ou ")})` };
    sai = ditos[0];
  }
  const equipes = [visita.equipe, ...visita.equipes.map((x) => x.equipe)].filter((x, n, l): x is { id: string; nome: string } => !!x && l.findIndex((y) => y?.id === x.id) === n);
  const ficam = atuais.filter((x) => x.id !== sai?.id);
  // Uma pessoa só: a composição vira o novo. Mais de uma: os outros e as equipes continuam
  const def: DefinicaoTecnicos = ficam.length
    ? {
      tecnicoIds: atuais.map((x) => (x.id === sai!.id ? novo.id : x.id)), responsavelId: visita.tecnico && visita.tecnico.id !== sai!.id ? visita.tecnico.id : novo.id,
      equipeId: visita.equipeId, equipeIds: equipes.map((x) => x.id),
    }
    : { tecnicoIds: [novo.id], responsavelId: novo.id };
  const recusa = await recusaDosTecnicos(ctx, def, visita.tipoOsId, { tecnicoIds: atuais.map((x) => x.id), equipeId: visita.equipeId, equipeIds: equipes.map((x) => x.id) });
  if (recusa) return { erro: recusa };

  const avisos = visita.dataAgendada ? await agendaDoDia(novo, visita.dataAgendada, ctx, visita.id) : [];
  if (!ficam.length && equipes.length) avisos.push(`A equipe ${equipes.map((x) => x.nome).join(", ")} sai da visita.`);
  if (visita.veiculo) avisos.push(`O veículo da visita continua o ${visita.veiculo.placa}.`);
  return selar(ctx, "trocar_tecnico", {
    ordemServicoId: os.id, atividadeId: visita.id, nome: novo.nome,
    corpo: ficam.length ? def : { tecnicoId: novo.id },
  }, "Trocar técnico da visita", [
    linhaDaOs(os),
    `Visita: ${t(visita.titulo, 80)}, ${quandoVisita(visita)}`,
    ...(ficam.length
      ? [`Entra: ${novo.nome}`, `Sai: ${sai!.nome}`, `Continua: ${ficam.map((x) => x.nome).join(", ")}`]
      : [`Quem executa: ${novo.nome} (antes: ${sai?.nome ?? "sem técnico"})`]),
  ], avisos, registroDaOs(os));
}

/* ───────── mais uma visita ───────── */

const entradaVisita = z.object({ os: textoCurto(30), tecnico: textoCurto(120).optional(), data: dia.optional(), hora: hora.optional(), titulo: textoCurto(120).optional() }).strict();

export async function prepararVisita(i: z.infer<typeof entradaVisita>, ctx: ContextoIA): Promise<Resultado> {
  const r = await osAberta(i.os, ctx, "Para uma visita nova, reabra pela tela da OS.");
  if ("erro" in r) return r;
  const { os } = r;
  if (!i.tecnico) return { faltando: "quem executa (o nome do técnico)" };
  if (!i.data || !i.hora) return { faltando: !i.data ? "o dia e o horário da visita" : "o horário da visita" };
  const tc = await acharTecnico(i.tecnico, ctx);
  if (!("tecnico" in tc)) return tc as Pendencia;
  const tecnico = tc.tecnico!;
  const em = instanteDe(i.data, i.hora);
  if (!em) return { erro: "Data inválida." };
  if (passou(em, ctx)) return { erro: "A data e a hora já passaram." };
  // Sem outro dito: o título e o tipo da última visita da OS, como quem repete a atividade na tela
  const ultima = os.atividades.filter((a) => a.status !== "CANCELADA").at(-1);
  const titulo = i.titulo ?? ultima?.titulo ?? t(os.descricao, 100)!;
  const recusa = await recusaDosTecnicos(ctx, { tecnicoIds: [tecnico.id], responsavelId: tecnico.id }, ultima?.tipoOsId ?? null);
  if (recusa) return { erro: recusa };
  const outras = os.atividades.filter((a) => a.status === "AGENDADA" || a.status === "EM_ANDAMENTO");
  const avisos = [
    ...await agendaDoDia(tecnico, em, ctx),
    ...(outras.length ? [`A OS já tem visita: ${outras.slice(0, 3).map((a) => `${quandoVisita(a)}, ${nomesDe(executores(a))}`).join("; ")}.`] : []),
    "A visita entra sem equipamento marcado. A escolha é na tela da OS.",
  ];
  return selar(ctx, "nova_visita", {
    ordemServicoId: os.id, nome: tecnico.nome,
    corpo: { titulo, ...(ultima?.tipoOsId && { tipoOsId: ultima.tipoOsId }), tecnicoId: tecnico.id, dataAgendada: em.toISOString() },
  }, "Nova visita", [
    linhaDaOs(os),
    `Visita: ${t(titulo, 80)}`,
    ...(ultima?.tipoOs ? [`Tipo: ${ultima.tipoOs.nome}`] : []),
    `Quando: ${quando(em)}`,
    `Quem executa: ${tecnico.nome}`,
  ], avisos, registroDaOs(os));
}

/* ───────── cancelar a visita ───────── */

const entradaCancelar = z.object({ os: textoCurto(30), motivo: textoCurto(300).optional(), dia: dia.optional(), tecnico: textoCurto(120).optional() }).strict();

/** O que acontece com a OS sem esta visita (a mesma regra que a rota aplica ao gravar) */
async function consequencias(os: OsAchada, visitaId: string, empresaId: string): Promise<string[]> {
  const outras = os.atividades.filter((a) => a.id !== visitaId);
  if (!outras.some((a) => a.status !== "CANCELADA")) return ["A OS continua aberta, sem nenhuma visita marcada."];
  if (os.statusManual) return [];
  const fica = estagioAutomatico({ status: os.status, previsaoConclusao: os.previsaoConclusao, atividades: outras, medicoes: os.medicaoItens.map((m) => m.medicao) });
  if (fica !== "CONCLUIDA" && fica !== "FATURADA") return [];
  const automatico = (await configDoEnvio(empresaId)).modo === "AUTOMATICO";
  return ["As outras visitas já terminaram: a OS passa para Concluída.", ...(automatico ? ["O envio automático está ligado: o relatório pode ir ao cliente por e-mail."] : [])];
}

async function prepararCancelamento(i: z.infer<typeof entradaCancelar>, ctx: ContextoIA): Promise<Resultado> {
  const r = await osAberta(i.os, ctx, "Reabra pela tela da OS para alterar a visita.");
  if ("erro" in r) return r;
  const { os } = r;
  const v = escolherVisita(os, { dia: i.dia, tecnico: i.tecnico });
  if (!("visita" in v)) return v;
  const { visita } = v;
  return selar(ctx, "cancelar_visita", { ordemServicoId: os.id, atividadeId: visita.id, quando: quandoVisita(visita), ...(i.motivo && { motivo: i.motivo }) }, "Cancelar visita", [
    linhaDaOs(os),
    `Visita: ${t(visita.titulo, 80)}, ${quandoVisita(visita)}`,
    `Quem iria: ${nomesDe(executores(visita))}`,
    "Situação: Cancelada (antes: Agendada)",
    `Motivo: ${t(i.motivo, 160) ?? "não informado"}`,
  ], await consequencias(os, visita.id, ctx.empresaId), registroDaOs(os));
}

/* ───────── prioridade e prazo ───────── */

const entradaAjuste = z.object({ os: textoCurto(30), prioridade: z.enum(PRIORIDADES).optional(), prazo: dia.optional() }).strict();

async function prepararAjuste(i: z.infer<typeof entradaAjuste>, ctx: ContextoIA): Promise<Resultado> {
  const r = await osAberta(i.os, ctx, "A mudança é pela tela da OS.");
  if ("erro" in r) return r;
  const { os } = r;
  if (!i.prioridade && !i.prazo) return { faltando: "o que mudar na OS: a prioridade ou o prazo" };
  const trava = await travaDasLinhasDaOs(os.id);
  if (trava) return { erro: trava };
  if (i.prazo) {
    if (!instanteDe(i.prazo, "12:00")) return { erro: "Data inválida." };
    if (i.prazo < chaveDiaBR(ctx.agora ?? new Date())) return { erro: "O prazo já passou." };
  }
  const prazoHoje = os.prazoExecucao ? chaveDiaCivil(os.prazoExecucao) : null;
  const mudaPrioridade = !!i.prioridade && i.prioridade !== os.prioridade;
  const mudaPrazo = !!i.prazo && i.prazo !== prazoHoje;
  if (!mudaPrioridade && !mudaPrazo) return { erro: `A ${os.numero} já está assim: nada a mudar.` };
  const atual = prazoEfetivo(os);
  return selar(ctx, "ajustar_os", {
    ordemServicoId: os.id, corpo: { ...(mudaPrioridade && { prioridade: i.prioridade }), ...(mudaPrazo && { prazoExecucao: i.prazo }) },
  }, mudaPrioridade && mudaPrazo ? "Editar prioridade e prazo" : mudaPrioridade ? "Editar prioridade" : "Editar prazo", [
    linhaDaOs(os),
    `Serviço: ${t(os.descricao, 160)}`,
    ...(mudaPrioridade ? [`Prioridade: ${LABELS_PRIORIDADE[i.prioridade!]} (antes: ${LABELS_PRIORIDADE[os.prioridade] ?? os.prioridade})`] : []),
    ...(mudaPrazo ? [`Prazo: ${diaBR(i.prazo!)} (antes: ${atual ? diaBR(atual) : "sem prazo"})`] : []),
  ], mudaPrioridade && os.contratoId ? ["O prazo de atendimento do contrato acompanha a prioridade."] : [], registroDaOs(os));
}

/* ───────── comentário interno ───────── */

const entradaComentario = z.object({ os: textoCurto(30), texto: textoCurto(TEXTO_MAX) }).strict();

async function prepararComentario(i: z.infer<typeof entradaComentario>, ctx: ContextoIA): Promise<Resultado> {
  if (ehTecnico(ctx)) return { erro: SO_PELO_APP };
  const os = await acharOs(i.os, ctx);
  if (!os) return semOs(i.os);
  if (os.status === "CANCELADA") return { erro: `A ${os.numero} está cancelada.` };
  // O id da mensagem nasce com o cartão: confirmar duas vezes não grava dois comentários
  return selar(ctx, "comentar_os", { ordemServicoId: os.id, corpo: { clientId: randomUUID().replace(/-/g, ""), texto: i.texto } }, "Novo comentário na OS", [
    linhaDaOs(os),
    `Comentário: ${t(i.texto, 600)}`,
  ], ["Conversa interna: quem está na OS recebe o aviso e o cliente não vê."], registroDaOs(os));
}

/* ───────── as ferramentas ───────── */

const PROPOSTA = "Só PREPARA: a pessoa confirma no cartão.";
const OS = { type: "string", description: "Número da OS (ex.: OS-107 ou 107)" };
const DIA_DA_VISITA = { type: "string", description: "Dia em que a visita está marcada hoje, AAAA-MM-DD, só se a pessoa disse" };
const objeto = (properties: Record<string, unknown>, required: string[]) => ({ type: "object", properties, required, additionalProperties: false });

export const FERRAMENTAS_OS: Ferramenta[] = [
  {
    nome: "preparar_troca_tecnico",
    descricao: `Prepara a troca de quem vai numa visita marcada, sem mudar o dia ("quem vai é o Bruno"). ${PROPOSTA}`,
    entrada: entradaTroca,
    schema: objeto({
      os: OS, tecnico: { type: "string", description: "Quem passa a ir" }, sai: { type: "string", description: "Quem sai, se a pessoa disse" }, dia: DIA_DA_VISITA,
    }, ["os", "tecnico"]),
    exige: [["ordens", "editar"]],
    executar: async (i, ctx) => (await nivelBloqueia(ctx, "trocar_tecnico")) ?? prepararTroca(i, ctx),
  },
  {
    nome: "preparar_visita",
    descricao: `Prepara MAIS UMA visita numa OS que já existe. Para mudar o dia da visita marcada, use preparar_agendamento. ${PROPOSTA}`,
    entrada: entradaVisita,
    schema: objeto({
      os: OS, tecnico: { type: "string", description: "Quem executa" }, data: { type: "string", description: "Dia, AAAA-MM-DD" }, hora: { type: "string", description: "Hora, HH:MM" },
      titulo: { type: "string", description: "O serviço da visita, só se a pessoa disse" },
    }, ["os"]),
    exige: [["ordens", "editar"]],
    executar: async (i, ctx) => (await nivelBloqueia(ctx, "nova_visita")) ?? prepararVisita(i, ctx),
  },
  {
    nome: "preparar_cancelamento_visita",
    descricao: `Prepara o cancelamento de UMA visita marcada; a OS continua. Não cancela a OS. ${PROPOSTA}`,
    entrada: entradaCancelar,
    schema: objeto({
      os: OS, motivo: { type: "string", description: "O motivo, com as palavras da pessoa" }, dia: DIA_DA_VISITA, tecnico: { type: "string", description: "De quem é a visita, se a pessoa disse" },
    }, ["os"]),
    exige: [["ordens", "editar"]],
    executar: async (i, ctx) => (await nivelBloqueia(ctx, "cancelar_visita")) ?? prepararCancelamento(i, ctx),
  },
  {
    nome: "preparar_ajuste_os",
    descricao: `Prepara a mudança da prioridade ou do prazo para concluir uma OS. ${PROPOSTA}`,
    entrada: entradaAjuste,
    schema: objeto({ os: OS, prioridade: { type: "string", enum: [...PRIORIDADES] }, prazo: { type: "string", description: "Novo prazo para concluir, AAAA-MM-DD" } }, ["os"]),
    exige: [["ordens", "editar"]],
    executar: async (i, ctx) => (await nivelBloqueia(ctx, "ajustar_os")) ?? prepararAjuste(i, ctx),
  },
  {
    nome: "preparar_comentario",
    descricao: `Prepara um comentário na conversa INTERNA da OS ("anota na OS-104 que a peça chega quarta"). O cliente não vê. ${PROPOSTA}`,
    entrada: entradaComentario,
    schema: objeto({ os: OS, texto: { type: "string", description: "O recado, com as palavras da pessoa" } }, ["os", "texto"]),
    exige: [["ordens", "editar"]],
    executar: async (i, ctx) => (await nivelBloqueia(ctx, "comentar_os")) ?? prepararComentario(i, ctx),
  },
  {
    nome: "preparar_os_pmoc",
    descricao: `Prepara a geração das OS que faltam nos cronogramas do PMOC. ${PROPOSTA}`,
    entrada: z.object({}).strict(),
    schema: objeto({}, []),
    exige: [["pmoc", "editar"]],
    executar: async (_i, ctx) => (await nivelBloqueia(ctx, "gerar_os_pmoc")) ?? prepararOsPmoc(ctx),
  },
];
