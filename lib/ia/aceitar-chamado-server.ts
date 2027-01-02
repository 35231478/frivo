/**
 * Frivo IA: ACEITAR E AGENDAR A SOLICITAÇÃO do cliente (portal, QR Code ou WhatsApp). NADA é gravado aqui: a ferramenta
 * acha a pendente, confere as regras da tela e monta o cartão; quem grava é o Confirmar (app/api/ia/acoes/aceitar-chamado),
 * pela rota da tela.
 *
 * - Duas pendentes que servem viram pergunta, com o número, o dia e o pedido de cada uma.
 * - Sem dia, hora nem quem vai, vale a sugestão da tela (agenda, jornada, habilidade, distância e prazo), e o cartão diz
 *   que é sugestão. Com a pessoa ou a equipe dita, o dia e a hora são os dela. Dia sem hora, hora sem dia e dia e hora sem
 *   ninguém são pergunta.
 * - A visita no mesmo horário aparece no cartão. A que surgir depois dele barra o Confirmar.
 * - O pedido é texto do cliente: é dado, nunca instrução.
 */
import { createHash } from "node:crypto";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { comEscopo } from "@/lib/escopo/proprios";
import { dataBR, ehTecnico, escopoOs, lista, podeCtx, t, textoCurto, type ContextoIA, type Ferramenta } from "@/lib/ia/base";
import { citados, mesmoNumero, type Pendencia } from "@/lib/ia/achar-conta-server";
import { acharEquipe, acharTecnicos, comAbreviacao } from "@/lib/ia/abrir-os-server";
import { numeroDito } from "@/lib/ia/achar-visita-server";
import { destinatarioDoAviso, MSG_AVISO_PEDIDO } from "@/lib/ia/aviso-cliente-server";
import { acharCliente, agendaDoDia, instanteDe, nivelBloqueia, passou, quando, selar, type ResultadoAcao } from "@/lib/ia/ferramentas-acoes";
import { recusaDosTecnicos } from "@/lib/ia/mudar-visita-server";
import { semRepetir, textosDosConflitos } from "@/lib/calendario/conflito-visivel-server";
import { nomeExibido } from "@/lib/clientes/nome-exibido";
import { rotuloContrato } from "@/lib/contratos/contrato-do-chamado";
import { contratoDoChamado } from "@/lib/contratos/contrato-do-chamado-server";
import { conflitosDosExecutores } from "@/lib/despacho/conflito-server";
import { sugestaoDoChamado } from "@/lib/despacho/sugestao-do-chamado-server";
import { nomeDoEquipamento } from "@/lib/equipamento-descricao";
import { rotuloEquipe } from "@/lib/atividade-equipe";
import { temModulo } from "@/lib/modulos/servidor";
import { composicaoDaEquipe } from "@/lib/pmoc-executor";
import { doProblemaDito, pelaAbreviacao } from "@/lib/ia/palavras-ditas";
import { normalizarFala } from "@/lib/ia/contar";
import { textoUrgenciaCliente } from "@/lib/portal/chamado-urgencia";
import { hrefAceitarSolicitacao, separarDescricao, SOLICITACAO_PENDENTE, URL_SOLICITACOES } from "@/lib/solicitacoes";
import { LABELS_PRIORIDADE } from "@/lib/utils";

const DIA = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Data no formato AAAA-MM-DD");
const HORA = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Hora no formato HH:MM");
const entradaChamado = z.object({
  chamado: textoCurto(30).optional(), cliente: textoCurto(120).optional(), problema: textoCurto(160).optional(), data: DIA.optional(), hora: HORA.optional(),
  tecnicos: z.array(textoCurto(120)).max(6).optional(), equipe: textoCurto(120).optional(), contrato: textoCurto(60).optional(), avisarCliente: z.boolean().optional(),
}).strict();
type Entrada = z.infer<typeof entradaChamado>;

/* ───────── a solicitação pendente ───────── */

const SELECT_PENDENTE = {
  id: true, numero: true, chamadoNumero: true, origem: true, prioridade: true, descricao: true, observacoes: true, chamadoAbertoEm: true, criadoEm: true,
  clienteId: true, unidadeId: true, equipamentoId: true, urgenciaCliente: true, motivoUrgenciaCliente: true,
  cliente: { select: { nome: true, nomeFantasia: true } }, unidade: { select: { nome: true } }, tipoOs: { select: { id: true, nome: true, ativo: true } },
  tipoProblema: { select: { nome: true, tipoOs: { select: { id: true, nome: true, ativo: true } } } },
  equipamento: { select: { nome: true, tipo: true, marca: true, modelo: true, capacidade: true, tipoEquipamento: { select: { nome: true } } } },
} as const;

const lerPendentes = (ctx: ContextoIA, id?: string) => prisma.ordemServico.findMany({
  where: comEscopo({ empresaId: ctx.empresaId, ...SOLICITACAO_PENDENTE, ...(id && { id }) }, escopoOs(ctx)),
  orderBy: [{ chamadoAbertoEm: "asc" }, { criadoEm: "asc" }], select: SELECT_PENDENTE,
});
type Pendente = Awaited<ReturnType<typeof lerPendentes>>[number];

/** O que o aceite leva da solicitação: o tipo e o contrato pela regra da tela. A marca diz se algo mudou depois do cartão */
async function lerAceite(s: Pendente, empresaId: string) {
  const daOs = s.tipoOs?.ativo ? s.tipoOs : null, doProblema = s.tipoProblema?.tipoOs?.ativo ? s.tipoProblema.tipoOs : null;
  const tipo = daOs ?? doProblema, contrato = await temModulo(empresaId, "contratos") ? await contratoDoChamado(empresaId, s.clienteId, s.unidadeId) : null;
  const marca = createHash("sha256").update(JSON.stringify([
    s.clienteId, s.descricao, s.observacoes, s.prioridade, s.unidadeId, s.equipamentoId, tipo?.id ?? null, contrato?.opcoes.map((c) => c.id) ?? [], contrato?.contratoId ?? null,
  ])).digest("base64url").slice(0, 22);
  return { tipo, contrato, marca };
}

/** O Confirmar lê de novo: o texto do cliente não vai no selo, e a marca diz se ele ainda é o do cartão. null: não está mais pendente */
export async function aceiteDoConfirmar(osId: string, ctx: ContextoIA) {
  const [s] = await lerPendentes(ctx, osId);
  return s ? { s, ...await lerAceite(s, ctx.empresaId) } : null;
}

const numeroDe = (s: Pick<Pendente, "numero" | "chamadoNumero">) => s.chamadoNumero ?? s.numero;
const pedidoDe = (s: Pick<Pendente, "descricao">, n: number) => t(separarDescricao(s.descricao).texto.replace(/\s+/g, " "), n);
const abertaEm = (s: Pick<Pendente, "chamadoAbertoEm" | "criadoEm">) => dataBR(s.chamadoAbertoEm ?? s.criadoEm);

const listaDe = (l: Pendente[]) => lista("Solicitações pendentes", URL_SOLICITACOES, l.length, l.map((s) => ({
  rotulo: `${numeroDe(s)} · ${nomeExibido(s.cliente)}`, detalhe: `${abertaEm(s)} · ${pedidoDe(s, 80)}`, href: hrefAceitarSolicitacao(s.id),
})), 10, undefined, ["solicitação", "solicitações"]);

function perguntarQual(l: Pendente[]): Pendencia {
  return {
    escolher: "solicitação", opcoes: l.slice(0, 5).map((s) => `${numeroDe(s)}, ${nomeExibido(s.cliente)}, ${abertaEm(s)}, ${pedidoDe(s, 60)}`),
    listas: [listaDe(l)],
  };
}

const textoDe = (x: Pendente) => [separarDescricao(x.descricao).texto, nomeExibido(x.cliente), x.unidade?.nome, x.equipamento && nomeDoEquipamento(x.equipamento), x.tipoProblema?.nome].filter(Boolean).join(" ");

/** A pendente de que a pessoa fala: pelo número, pelo cliente ou pelo problema. Duas que servem: pergunta */
async function acharPendente(i: Entrada, ctx: ContextoIA): Promise<{ s: Pendente; avisos: string[] } | Pendencia> {
  const todas = await lerPendentes(ctx), avisos: string[] = [];
  if (i.chamado) {
    const dito = numeroDito(i.chamado), s = todas.find((x) => [x.numero, x.chamadoNumero].some((n) => n && mesmoNumero(dito, n)));
    if (!s) {
      const outra = await prisma.ordemServico.findMany({
        where: comEscopo({ empresaId: ctx.empresaId, OR: [{ numero: { endsWith: dito.replace(/\D/g, "") } }, { chamadoNumero: { endsWith: dito.replace(/\D/g, "") } }] }, escopoOs(ctx)), take: 20, select: { numero: true, chamadoNumero: true },
      });
      const achada = outra.find((x) => [x.numero, x.chamadoNumero].some((n) => n && mesmoNumero(dito, n)));
      return { erro: achada ? `A ${numeroDe(achada)} não é uma solicitação pendente.` : `Solicitação ${t(i.chamado, 30)} não encontrada.` };
    }
    // O número de uma com o nome de outro cliente: um dos dois está errado, e quem sabe é a pessoa
    if (i.cliente && !citados(i.cliente, [s.cliente], (c) => [c.nome, nomeExibido(c)]).length) return { erro: `A ${numeroDe(s)} é de ${nomeExibido(s.cliente)}, e não de "${t(i.cliente, 60)}".` };
    return { s, avisos };
  }
  if (!todas.length) return { erro: "Nenhuma solicitação pendente." };
  let achadas = todas;
  if (i.cliente) {
    const c = await comAbreviacao(i.cliente, (dito) => acharCliente(dito, ctx)), nomes = (x: Pendente) => [x.cliente.nome, nomeExibido(x.cliente)];
    if ("cliente" in c && c.cliente) {
      achadas = todas.filter((x) => x.clienteId === c.cliente!.id);
      if (!achadas.length) return { erro: `${nomeExibido(c.cliente)} não tem solicitação pendente.` };
    } else {
      // "merc", "bom preço fil.": a abreviação vale entre os clientes com solicitação. Mais de um cliente: só o problema dito decide
      const citadas = citados(i.cliente, todas, nomes);
      achadas = citadas.length ? citadas : pelaAbreviacao(i.cliente, todas, nomes);
      const clientes = (l: Pendente[]) => new Set(l.map((x) => x.clienteId)).size;
      if (clientes(achadas) > 1 && i.problema) achadas = doProblemaDito(i.problema, achadas, textoDe).achadas;
      if (clientes(achadas) !== 1) return c as Pendencia;
    }
  }
  if (i.problema) {
    const r = doProblemaDito(i.problema, achadas, textoDe);
    if (r.achadas.length) achadas = r.achadas;
    else if (!i.cliente) return { erro: `Nenhuma solicitação pendente fala de "${t(i.problema, 60)}".`, listas: [listaDe(todas)] };
    // Só "o split" e um só que serve, sem o cliente: pouco para escolher por conta própria
    if (r.soGenerica && !i.cliente) return perguntarQual(achadas);
    if (achadas.length === 1 && !r.inteiro) avisos.push("O problema dito não confere por inteiro com o pedido do cliente.");
  }
  if (achadas.length > 1) return perguntarQual(achadas);
  return { s: achadas[0], avisos };
}

/* ───────── quem vai ───────── */

interface Quem { tipo: "tecnico" | "equipe"; id: string; nome: string; tecnicoIds: string[]; nomes: string[]; equipeId: string | null }

async function quemFoiDito(i: Entrada, ctx: ContextoIA): Promise<Quem | null | Pendencia> {
  let dita = i.equipe;
  const ditos = i.tecnicos ?? [], direto = await acharTecnicos(ditos, ctx);
  // "anna", "brunno": sem ninguém com o nome como foi dito, vale o nome sem a letra dobrada
  const simples = ditos.map((x) => x.replace(/(\p{L})\1/giu, "$1")), tc = "erro" in direto && simples.join() !== ditos.join() ? await acharTecnicos(simples, ctx) : direto;
  let pessoas: { id: string; nome: string }[] = [];
  if ("tecnicos" in tc) pessoas = tc.tecnicos;
  else if ("erro" in tc && !dita && ditos.length === 1) dita = ditos[0]; // nome dito como técnico que só existe como equipe é a equipe
  else return tc;
  if (!dita) return pessoas.length ? { tipo: "tecnico", id: pessoas[0].id, nome: pessoas[0].nome, tecnicoIds: pessoas.map((x) => x.id), nomes: pessoas.map((x) => x.nome), equipeId: null } : null;
  const e = await acharEquipe(dita, ctx, !i.equipe);
  if (!("equipe" in e) || !e.equipe) return "erro" in e && !i.equipe ? tc as Pendencia : e as Pendencia;
  const { equipe } = e;
  const membros = await prisma.tecnico.findMany({
    where: { empresaId: ctx.empresaId, ativo: true, OR: [{ equipesMembro: { some: { id: equipe.id } } }, ...(equipe.liderId ? [{ id: equipe.liderId }] : [])] }, select: { id: true, nome: true },
  });
  const comp = composicaoDaEquipe({ liderId: equipe.liderId, membros: membros.map((m) => ({ ...m, ativo: true, competente: true })) });
  if (!comp) return { erro: `A ${rotuloEquipe(equipe.nome)} não tem colaborador ativo. Escolha outra equipe ou outro técnico.` };
  const ids = [...new Set([...pessoas.map((x) => x.id), comp.responsavel, ...comp.outros])];
  const nomeDe = (id: string) => [...pessoas, ...membros].find((x) => x.id === id)!.nome;
  return { tipo: "equipe", id: equipe.id, nome: rotuloEquipe(equipe.nome), tecnicoIds: ids, nomes: ids.map(nomeDe), equipeId: equipe.id };
}

/* ───────── o cartão ───────── */

const SEM_DIA_CERTO = /\b(?:(?:semana|mes) que vem|proxim[ao] (?:semana|mes)|outra semana)\b/;
const ddmm = (chave: string) => chave.split("-").slice(1).reverse().join("/");

async function prepararAceite(i: Entrada, ctx: ContextoIA): Promise<ResultadoAcao | Pendencia> {
  const achada = await acharPendente(i, ctx);
  if (!("s" in achada)) return achada;
  const { s } = achada, avisos = [...achada.avisos], { empresaId } = ctx;
  const { tipo, contrato, marca } = await lerAceite(s, empresaId);

  // Mais de um contrato e nenhum sugerido pela regra da tela: quem escolhe é a pessoa
  let contratoId = contrato?.contratoId ?? null;
  if (contrato?.modo === "escolher" && (i.contrato || !contratoId)) {
    const ditos = i.contrato ? citados(i.contrato, contrato.opcoes, (c) => [c.numero, c.nome ?? "", rotuloContrato(c)].filter(Boolean)) : [];
    if (ditos.length !== 1) return { escolher: "contrato", opcoes: contrato.opcoes.slice(0, 5).map(rotuloContrato) };
    contratoId = ditos[0].id;
  }

  const dito = await quemFoiDito(i, ctx);
  if (dito && !("tecnicoIds" in dito)) return dito;
  // "Semana que vem" não é dia, e a sugestão poderia cair nesta
  if (!i.data && SEM_DIA_CERTO.test(normalizarFala(ctx.falas?.[0] ?? ""))) return { faltando: "o dia e a hora da visita" };
  if (i.data && !i.hora) return { faltando: `o horário da visita em ${ddmm(i.data)}` };
  if (i.hora && !i.data) return { faltando: `o dia da visita das ${i.hora}` };
  let quem = dito, em: Date | null = null, sugestao: { motivo: string; outras: string[]; noPrazo: boolean | null; prazo: string | null } | null = null;
  if (i.data && i.hora) {
    em = instanteDe(i.data, i.hora);
    if (!em) return { erro: "Data inválida." };
    if (passou(em, ctx)) return { erro: "A data e a hora já passaram." };
    if (!quem) return { faltando: `quem executa a visita de ${quando(em)} (o técnico ou a equipe)` };
  } else {
    const r = await sugestaoDoChamado({
      empresaId, os: s, tipoOs: tipo, contratoId, verPosicao: podeCtx(ctx, "equipes", "gerenciar"), agora: ctx.agora,
      ...(quem && { so: { executor: { tipo: quem.tipo, id: quem.id, nome: quem.nome }, tecnicoIds: quem.tecnicoIds } }),
    });
    const [o, ...outras] = r.opcoes;
    if (!o) return { faltando: quem ? `o dia e a hora da visita (sem horário livre para ${quem.nome})` : "o dia, a hora e quem executa (sem técnico livre para sugerir)" };
    em = instanteDe(o.dia, o.hora)!;
    if (!quem) {
      const nomes = new Map((await prisma.tecnico.findMany({ where: { empresaId, id: { in: o.tecnicoIds } }, select: { id: true, nome: true } })).map((x) => [x.id, x.nome]));
      quem = { ...o.executor, tecnicoIds: o.tecnicoIds, nomes: o.tecnicoIds.map((id) => nomes.get(id) ?? o.executor.nome), equipeId: o.executor.tipo === "equipe" ? o.executor.id : null };
    }
    sugestao = { motivo: o.motivo, noPrazo: o.noPrazo, prazo: r.prazo, outras: outras.map((x) => `${x.executor.nome}, ${ddmm(x.dia)} às ${x.hora}`) };
  }

  const def = { tecnicoIds: quem.tecnicoIds, responsavelId: quem.tecnicoIds[0], equipeId: quem.equipeId };
  const recusa = await recusaDosTecnicos(ctx, def, null);
  if (recusa) return { erro: recusa };
  if (tipo) {
    const sem = await prisma.tecnico.findMany({ where: { empresaId, id: { in: quem.tecnicoIds }, competencias: { none: { id: tipo.id } } }, select: { nome: true }, orderBy: { nome: "asc" } });
    if (sem.length) avisos.push(`Sem competência em ${tipo.nome} no cadastro: ${sem.map((x) => x.nome).join(", ")}.`);
  }
  const conflitos = await conflitosDosExecutores(prisma, empresaId, { executores: quem.tecnicoIds, quando: em, duracaoMin: null });
  if (conflitos.length) avisos.push(`Conflito de horário: ${semRepetir(await textosDosConflitos(empresaId, conflitos)).join(", ")}.`);
  else if (!sugestao) avisos.push(...(await Promise.all(quem.tecnicoIds.slice(0, 2).map((id, k) => agendaDoDia({ id, nome: quem!.nomes[k] }, em!, ctx)))).flat());
  if (sugestao?.noPrazo === false && sugestao.prazo) avisos.push(`Fora do prazo do contrato: ${sugestao.prazo}.`);
  if (sugestao?.outras.length) avisos.push(`Outras opções: ${sugestao.outras.join("; ")}.`);

  const aviso = await destinatarioDoAviso(s.id, ctx);
  if (i.avisarCliente) avisos.push("para" in aviso ? MSG_AVISO_PEDIDO : `Aviso ao cliente pedido, mas não sai: ${aviso.motivo}.`);
  const noContrato = contratoId && contrato?.opcoes.find((c) => c.id === contratoId), urgencia = textoUrgenciaCliente(s.urgenciaCliente, s.motivoUrgenciaCliente);
  const r = selar(ctx, "aceitar_chamado", {
    ordemServicoId: s.id, numero: numeroDe(s), marca, quando: em.toISOString(), contratoId, ...def, conflitosVistos: conflitos.map((c) => c.id), quem: quem.equipeId ? quem.nome : quem.nomes.join(", "),
    ...("para" in aviso && { avisar: aviso.para }),
  }, "Aceitar solicitação", [
    `Solicitação: ${numeroDe(s)}, ${nomeExibido(s.cliente)}`,
    ...(s.unidade ? [`Local: ${t(s.unidade.nome, 80)}`] : []),
    `Pedido do cliente: ${pedidoDe(s, 200)}`,
    `Aberta em: ${abertaEm(s)}`,
    `Prioridade: ${LABELS_PRIORIDADE[s.prioridade] ?? s.prioridade}${urgencia ? `. Cliente informou ${t(urgencia, 80)}` : ""}`,
    ...(tipo ? [`Tipo de OS: ${tipo.nome}`] : []),
    ...(s.equipamento ? [`Equipamento: ${t(nomeDoEquipamento(s.equipamento), 80)}`] : []),
    ...(noContrato ? [`Contrato: ${rotuloContrato(noContrato)}`] : []),
    `Quando: ${quando(em)}`,
    `Quem executa: ${quem.equipeId ? `${quem.nome} (${quem.nomes.join(", ")})` : quem.nomes.join(", ")}`,
    ...(sugestao ? [`Sugestão do sistema: ${t(sugestao.motivo, 160)}`] : []),
  ], avisos.slice(0, 5), [{ rotulo: numeroDe(s), href: hrefAceitarSolicitacao(s.id) }]);
  if (!("proposta" in r)) return r;
  const rotulo = "Avisar o cliente por e-mail";
  return { proposta: { ...r.proposta, caixa: "para" in aviso ? { rotulo, detalhe: aviso.para } : { rotulo, motivo: `${aviso.motivo.charAt(0).toUpperCase()}${aviso.motivo.slice(1)}.` } } };
}

// Textos curtos de propósito: vão em todo pedido ao modelo, e contam no custo da pergunta
const texto = (description: string) => ({ type: "string", description });
export const FERRAMENTAS_CHAMADO: Ferramenta[] = [{
  nome: "preparar_aceite_chamado",
  descricao: "Prepara o aceite do chamado que o cliente abriu e ainda está pendente, com a visita. Sem dia, hora ou técnico, o sistema sugere: não pergunte antes. OS nova é preparar_os.",
  entrada: entradaChamado,
  schema: {
    type: "object",
    properties: {
      chamado: texto("Número, se dito"), cliente: texto("Se dito"), problema: texto("O defeito, se dito"), data: texto("AAAA-MM-DD, se dita"), hora: texto("HH:MM, se dita"),
      tecnicos: { type: "array", items: { type: "string" }, description: "Quem vai, se dito" }, equipe: texto("Se dita"), contrato: texto("Se dito"), avisarCliente: { type: "boolean" },
    },
    required: [],
  },
  exige: [["ordens", "editar"]],
  executar: async (i, ctx) => (await nivelBloqueia(ctx, "aceitar_chamado")) ?? (ehTecnico(ctx) ? { erro: "As solicitações são do escritório." } : prepararAceite(i, ctx)),
}];
