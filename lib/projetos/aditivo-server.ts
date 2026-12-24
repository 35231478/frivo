/**
 * PROJETOS / OBRAS (O-6, PR A) — os aditivos do contrato no banco. O rascunho guarda os itens novos, as alterações de
 * quantidade dos itens existentes da planilha do contrato e o novo prazo; vai ao cliente pelo link (aprova com nome e
 * assinatura, ou recusa) ou o escritório marca como aprovado com o documento do cliente. SÓ O APROVADO ENTRA:
 *  - os itens novos passam a valer na planilha do contrato (origem ADITIVO, no capítulo de mesmo nome ou num novo) e as
 *    alterações mudam a quantidade dos itens (nunca abaixo do já medido) — as medições enxergam os novos limites;
 *  - o valor vigente da obra passa a ser o valor fechado + os aditivos aprovados (o lucro previsto e o plano de
 *    recebimento usam o vigente);
 *  - o prazo final muda;
 *  - o custo informado entra na planilha de custo, num capítulo "Aditivo N".
 * Cancelar o aprovado desfaz tudo isso, só se nada dele foi medido e nenhum aditivo aprovado depois mexe no mesmo item
 * ou no prazo. Tudo filtrado pela empresa, em transação com trava por obra; a trilha do aditivo e a da obra registram.
 */
import { round2 as r2 } from "@/lib/arredondar";
import { MSG_LINK_VENCIDO } from "@/lib/publico/validade";
import { aditivoVencidoNoLink } from "@/lib/publico/validade-server";
import { documentoDoCliente, empresaDaObra, SELECT_EMPRESA_OBRA } from "@/lib/projetos/cabecalho-documento";
import { randomBytes } from "node:crypto";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { chaveDiaBR } from "@/lib/fuso";
import { nomeDaEmpresa } from "@/lib/empresa/nome";
import { nomeExibido } from "@/lib/clientes/nome-exibido";
import { emailConfigAtiva, enviarEmail } from "@/lib/email";
import { emailContatoPrincipal, whatsappContatoPrincipal } from "@/lib/cliente/cobranca-destino";
import { whatsappLink } from "@/lib/utils";
import { reais, textoNumero } from "@/lib/projetos/planilha";
import { dataISO } from "@/lib/projetos/regras";
import {
  caminhoPublicoAditivo, erroDaAlteracao, LABEL_SITUACAO_ADITIVO, mensagemAditivo, MSG_PRAZO_ANTES_INICIO, MSG_PRAZO_IGUAL, podeAprovarAditivo, podeCancelarAditivo,
  podeEditarAditivo, podeEnviarAditivo, podeExcluirAditivo, podeReabrirAditivo, podeRecusarAditivo, resumoAditivo, textoTipos, tiposDe, tituloAditivo, tokenAditivoValido,
  valorDoAditivo, valorLinhaAditivo, valorVigente, type AditivoInput, type CanalEnvioAditivo, type SituacaoAditivo, type TipoAditivo, type TipoLinha,
} from "@/lib/projetos/aditivo";
import { ErroProjeto, MSG_PROJETO_INATIVO, MSG_PROJETO_NAO_ENCONTRADO, enviarDocumento, registrar, type Autor, type QuemFez } from "@/lib/projetos/servidor";
import { ErroLinhas, atualizarRascunhos, sincronizarRascunhoComPlanilha } from "@/lib/projetos/medicao-server";

type Tx = Prisma.TransactionClient;
type Db = Tx | typeof prisma;
const num = (d: { toString(): string } | number | null | undefined) => (d === null || d === undefined ? null : Number(d));
const r4 = (n: number) => Math.round((n + Number.EPSILON) * 10000) / 10000;
const EPS = 0.00005;
const paraData = (s: string) => new Date(`${s}T00:00:00.000Z`);
const dataBR = (iso: string | null) => (iso ? iso.split("-").reverse().join("/") : "—");
const novoToken = () => randomBytes(24).toString("base64url");

export const MSG_ADITIVO_NAO_ENCONTRADO = "Aditivo não encontrado. Atualize a página.";
export const MSG_SO_RASCUNHO_ADITIVO = "Só o aditivo em rascunho pode ser alterado.";
export const MSG_SO_RASCUNHO_EXCLUI_ADITIVO = "Só o aditivo em rascunho pode ser excluído. Cancele o aditivo.";
export const MSG_ADITIVO_MUDOU = "O aditivo foi alterado enquanto estava aberto. Recarregue para ver a versão atual.";
export const MSG_NAO_ENVIA_ADITIVO = "Este aditivo não pode ser enviado.";
export const MSG_NAO_APROVA_ADITIVO = "Este aditivo não pode ser aprovado.";
export const MSG_NAO_RECUSA_ADITIVO = "Só o aditivo enviado ao cliente pode ser recusado.";
export const MSG_NAO_REABRE_ADITIVO = "Só o aditivo enviado ou recusado volta a rascunho.";
export const MSG_NAO_CANCELA_ADITIVO = "Este aditivo não pode ser cancelado.";
export const MSG_LINK_ADITIVO_INDISPONIVEL = "Este aditivo não está disponível para aprovação.";
export const MSG_OBRA_POR_ETAPAS = "A obra mede pelas etapas com valor. Cadastre a planilha do contrato para lançar itens no aditivo.";
export const MSG_ITEM_NAO_ENCONTRADO = "Item não encontrado na planilha do contrato. Atualize a página.";
export const ACAO_ENVIO_ADITIVO: Record<CanalEnvioAditivo, string> = { WHATSAPP: "Enviou por WhatsApp", EMAIL: "Enviou por e-mail", LINK: "Copiou o link" };

/** A trava do aditivo na obra (a mesma ordem sempre: aditivo → medição → planilha do contrato → planilha de custo) */
async function travar(tx: Tx, projetoId: string, tudo = false) {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`projeto-aditivo:${projetoId}`}))`;
  if (!tudo) return;
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`projeto-medicao:${projetoId}`}))`;
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`projeto-planilha:${projetoId}:CONTRATO`}))`;
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`projeto-planilha:${projetoId}:CUSTO`}))`;
}

async function evento(db: Db, empresaId: string, aditivoId: string, quem: Autor, acao: string, detalhes?: string | null) {
  await db.projetoAditivoEvento.create({ data: { empresaId, aditivoId, usuarioId: quem.usuarioId, usuarioNome: quem.usuarioNome, acao, detalhes: detalhes || null } });
}

/* ───────── os números que outras partes da obra usam ───────── */

/** A soma dos aditivos APROVADOS de cada obra (em lote; a obra sem aditivo fica fora do mapa) */
export async function aditivosAprovadosDasObras(db: Db, empresaId: string, ids: string[]): Promise<Map<string, number>> {
  if (!ids.length) return new Map();
  const g = await db.projetoAditivo.groupBy({ by: ["projetoId"], where: { empresaId, projetoId: { in: ids }, situacao: "APROVADO" }, _sum: { valor: true } });
  return new Map(g.map((x) => [x.projetoId, r2(Number(x._sum.valor ?? 0))]));
}

/** O valor vigente de uma obra (o valor fechado + os aditivos aprovados) e o que veio dos aditivos */
export async function valorVigenteDaObra(db: Db, empresaId: string, projetoId: string, valorFechado: number | null) {
  const aditivos = (await aditivosAprovadosDasObras(db, empresaId, [projetoId])).get(projetoId) ?? 0;
  return { aditivos, vigente: valorVigente(valorFechado, aditivos) };
}

/**
 * Os itens da planilha do contrato que um aditivo APROVADO definiu (o item novo e o item com a quantidade alterada): a
 * grade não muda a quantidade nem o preço deles e não os exclui — muda-se por outro aditivo. Valor: "Aditivo N".
 */
export async function itensTravadosPorAditivo(db: Db, empresaId: string, projetoId: string): Promise<{ origem: Map<string, string>; alterados: Map<string, string> }> {
  const aditivos = await db.projetoAditivo.findMany({
    where: { projetoId, empresaId, situacao: "APROVADO" }, orderBy: { numero: "asc" },
    select: { numero: true, itens: { where: { itemId: { not: null } }, select: { tipo: true, itemId: true } } },
  });
  const origem = new Map<string, string>(), alterados = new Map<string, string>();
  for (const a of aditivos) for (const l of a.itens) (l.tipo === "NOVO" ? origem : alterados).set(l.itemId!, tituloAditivo(a.numero));
  return { origem, alterados };
}

/* ───────── apoio: a obra, a planilha e o medido ───────── */

async function obraDoAditivo(db: Db, empresaId: string, projetoId: string) {
  const p = await db.projeto.findFirst({
    where: { id: projetoId, empresaId },
    select: { id: true, numero: true, titulo: true, ativo: true, valorFechado: true, dataInicio: true, dataFim: true, clienteId: true, cliente: { select: { nome: true, nomeFantasia: true, email: true, celular: true } } },
  });
  if (!p) throw new ErroProjeto(null, MSG_PROJETO_NAO_ENCONTRADO, 404);
  return { ...p, valorFechado: num(p.valorFechado), dataInicio: dataISO(p.dataInicio), dataFim: dataISO(p.dataFim) };
}

/** O que as medições que contam (todas, menos as canceladas; o rascunho também) já mediram de cada item */
async function medidoPorItem(db: Db, empresaId: string, ids: string[]): Promise<Map<string, number>> {
  if (!ids.length) return new Map();
  const g = await db.projetoMedicaoItem.groupBy({ by: ["itemId"], where: { empresaId, itemId: { in: ids }, medicao: { situacao: { not: "CANCELADA" } } }, _sum: { quantidadePeriodo: true } });
  return new Map(g.map((x) => [x.itemId!, r4(Number(x._sum.quantidadePeriodo ?? 0))]));
}

/** A obra que mede pelas etapas com valor (sem planilha do contrato) não recebe itens de aditivo */
async function medePorEtapas(db: Db, projetoId: string): Promise<boolean> {
  const [itens, etapas, porEtapa] = await Promise.all([
    db.projetoItem.count({ where: { projetoId, planilha: "CONTRATO" } }),
    db.projetoEtapa.count({ where: { projetoId, valor: { gt: 0 } } }),
    db.projetoMedicao.count({ where: { projetoId, base: "ETAPAS", situacao: { not: "CANCELADA" } } }),
  ]);
  return itens === 0 && (etapas > 0 || porEtapa > 0);
}

interface LinhaResolvida {
  tipo: TipoLinha; itemId: string | null; capitulo: string | null; codigo: string | null; descricao: string; unidade: string | null;
  quantidadeAnterior: number; quantidade: number; valorUnitario: number; custoUnitario: number | null; etapaId: string | null; valor: number;
}

/**
 * Confere e completa as linhas: a alteração aponta um item da planilha do contrato desta obra (a descrição, a unidade, o
 * preço e a quantidade de agora vêm do item) e nunca deixa o item abaixo do medido; a etapa do item novo é desta obra.
 * Os erros voltam cada um no seu campo (`linhas.N.campo`).
 */
async function resolverLinhas(db: Db, empresaId: string, projetoId: string, linhas: AditivoInput["linhas"], verCusto: boolean, custoAntes: (l: AditivoInput["linhas"][number], i: number) => number | null = () => null): Promise<LinhaResolvida[]> {
  if (linhas.length && (await medePorEtapas(db, projetoId))) throw new ErroProjeto("linhas", MSG_OBRA_POR_ETAPAS);
  const ids = [...new Set(linhas.filter((l) => l.tipo === "ALTERACAO" && l.itemId).map((l) => l.itemId!))];
  const [itens, etapas, medido] = await Promise.all([
    ids.length ? db.projetoItem.findMany({ where: { id: { in: ids }, projetoId, empresaId, planilha: "CONTRATO" }, select: { id: true, codigo: true, descricao: true, unidade: true, quantidade: true, valorUnitario: true, capitulo: { select: { nome: true } } } }) : [],
    db.projetoEtapa.findMany({ where: { projetoId, empresaId }, select: { id: true } }),
    medidoPorItem(db, empresaId, ids),
  ]);
  const porId = new Map(itens.map((i) => [i.id, i]));
  const etapaOk = new Set(etapas.map((e) => e.id));
  const erros: Record<string, string> = {};
  const r = linhas.map((l, i): LinhaResolvida => {
    // Sem Ver custo e margem, o custo que já estava gravado fica (a tela nem mostra a coluna)
    const custoUnitario = verCusto ? l.custoUnitario : custoAntes(l, i);
    if (l.tipo === "NOVO") {
      if (l.etapaId && !etapaOk.has(l.etapaId)) erros[`linhas.${i}.etapaId`] = "Etapa não encontrada. Atualize a página.";
      const linha = { tipo: "NOVO" as const, itemId: null, capitulo: l.capitulo, codigo: l.codigo, descricao: l.descricao ?? "", unidade: l.unidade, quantidadeAnterior: 0, quantidade: l.quantidade, valorUnitario: l.valorUnitario, custoUnitario, etapaId: l.etapaId };
      return { ...linha, valor: valorLinhaAditivo(linha) };
    }
    const it = l.itemId ? porId.get(l.itemId) : undefined;
    if (!it) {
      erros[`linhas.${i}.itemId`] = MSG_ITEM_NAO_ENCONTRADO;
      return { tipo: "ALTERACAO", itemId: null, capitulo: null, codigo: null, descricao: l.descricao ?? "", unidade: null, quantidadeAnterior: 0, quantidade: l.quantidade, valorUnitario: 0, custoUnitario: null, etapaId: null, valor: 0 };
    }
    const anterior = Number(it.quantidade);
    const e = erroDaAlteracao({ quantidadeAnterior: anterior, quantidade: l.quantidade, medido: medido.get(it.id) ?? 0, unidade: it.unidade });
    if (e) erros[`linhas.${i}.quantidade`] = e;
    // O custo só vale no acréscimo (a supressão não tira custo da planilha de custo sozinha)
    const linha = {
      tipo: "ALTERACAO" as const, itemId: it.id, capitulo: it.capitulo.nome, codigo: it.codigo, descricao: it.descricao, unidade: it.unidade,
      quantidadeAnterior: anterior, quantidade: l.quantidade, valorUnitario: Number(it.valorUnitario), custoUnitario: l.quantidade > 0 ? custoUnitario : null, etapaId: null,
    };
    return { ...linha, valor: valorLinhaAditivo(linha) };
  });
  const n = Object.keys(erros).length;
  if (n) throw new ErroLinhas(erros, n === 1 ? Object.values(erros)[0] : `${n} linhas do aditivo para corrigir.`);
  return r;
}

/**
 * O custo gravado de cada linha para quem salva sem Ver custo e margem: pela linha (o item alterado; o item novo pelo
 * código e a descrição), não pela posição. Caçada 28ª volta: tirar a primeira linha passava o custo dela para a segunda.
 * Quando nenhuma linha saiu nem entrou, a que mudou de nome continua com o custo da mesma posição.
 */
function custosDeAntes(antes: { tipo: string; itemId: string | null; codigo: string | null; descricao: string; custoUnitario: Prisma.Decimal | null }[], agora: AditivoInput["linhas"]) {
  const chave = (l: { tipo: string; itemId: string | null; codigo: string | null; descricao: string | null }) =>
    (l.tipo === "ALTERACAO" ? `a:${l.itemId}` : `n:${l.codigo ?? ""}:${(l.descricao ?? "").trim().toLowerCase()}`);
  const livres = new Set(antes.keys());
  const custos = agora.map((l, i): number | null | undefined => {
    // A mesma posição primeiro: duas linhas iguais não trocam de custo
    const k = [i, ...livres].find((x) => livres.has(x) && chave(antes[x]) === chave(l));
    if (k === undefined) return undefined;
    livres.delete(k);
    return num(antes[k].custoUnitario);
  });
  return (l: AditivoInput["linhas"][number], i: number) =>
    custos[i] !== undefined ? custos[i]! : antes.length === agora.length && livres.has(i) && antes[i].tipo === l.tipo && l.tipo === "NOVO" ? num(antes[i].custoUnitario) : null;
}

function conferirPrazo(d: Pick<AditivoInput, "tipos" | "prazoNovo">, obra: { dataInicio: string | null; dataFim: string | null }) {
  if (!d.tipos.includes("PRAZO") || !d.prazoNovo) return;
  if (obra.dataFim && d.prazoNovo === obra.dataFim) throw new ErroProjeto("prazoNovo", MSG_PRAZO_IGUAL);
  if (obra.dataInicio && d.prazoNovo < obra.dataInicio) throw new ErroProjeto("prazoNovo", MSG_PRAZO_ANTES_INICIO);
}

const dadosDasLinhas = (empresaId: string, linhas: LinhaResolvida[]) => linhas.map((l, ordem) => ({
  empresaId, ordem, tipo: l.tipo, itemId: l.itemId, capitulo: l.capitulo, codigo: l.codigo, descricao: l.descricao, unidade: l.unidade,
  quantidadeAnterior: l.quantidadeAnterior, quantidade: l.quantidade, valorUnitario: l.valorUnitario, custoUnitario: l.custoUnitario, etapaId: l.etapaId, valor: l.valor,
}));

/* ───────── ler ───────── */

const SELECT_LISTA = { id: true, numero: true, data: true, tipos: true, situacao: true, valor: true, prazoNovo: true, motivo: true } as const;

/**
 * A aba Aditivos: o valor original e o vigente, o prazo original e o vigente, a lista e o que o editor precisa (os itens
 * da planilha do contrato com o medido, os capítulos e se a obra aceita itens).
 */
export async function carregarAditivos(empresaId: string, projetoId: string) {
  const obra = await obraDoAditivo(prisma, empresaId, projetoId);
  const [aditivos, itens, caps] = await Promise.all([
    prisma.projetoAditivo.findMany({ where: { projetoId, empresaId }, orderBy: { numero: "desc" }, select: { ...SELECT_LISTA, prazoAnterior: true, aprovadoEm: true } }),
    prisma.projetoItem.findMany({
      where: { projetoId, empresaId, planilha: "CONTRATO" }, orderBy: [{ capitulo: { ordem: "asc" } }, { ordem: "asc" }],
      select: { id: true, codigo: true, descricao: true, unidade: true, quantidade: true, valorUnitario: true, capitulo: { select: { nome: true, codigo: true } } },
    }),
    prisma.projetoCapitulo.findMany({ where: { projetoId, empresaId, planilha: "CONTRATO" }, orderBy: { ordem: "asc" }, select: { nome: true } }),
  ]);
  const medido = await medidoPorItem(prisma, empresaId, itens.map((i) => i.id));
  const aprovados = aditivos.filter((a) => a.situacao === "APROVADO");
  const somaAprovados = r2(aprovados.reduce((s, a) => s + Number(a.valor), 0));
  // O prazo original: o que valia antes do primeiro aditivo aprovado de prazo
  // (pela ordem da aprovação: o Aditivo 2 pode ser aprovado antes do 1)
  const primeiroPrazo = [...aprovados].filter((a) => a.prazoNovo).sort((a, b) => (a.aprovadoEm?.getTime() ?? 0) - (b.aprovadoEm?.getTime() ?? 0) || a.numero - b.numero)[0];
  return {
    resumo: {
      valorOriginal: obra.valorFechado, aditivos: somaAprovados, valorVigente: valorVigente(obra.valorFechado, somaAprovados),
      prazoOriginal: primeiroPrazo ? dataISO(primeiroPrazo.prazoAnterior) : obra.dataFim, prazoVigente: obra.dataFim,
      aprovados: aprovados.length,
    },
    aditivos: aditivos.map((a) => ({
      id: a.id, numero: a.numero, titulo: tituloAditivo(a.numero), data: dataISO(a.data)!, tipos: tiposDe(a.tipos), situacao: a.situacao as SituacaoAditivo,
      valor: Number(a.valor), prazoNovo: dataISO(a.prazoNovo), motivo: a.motivo,
    })),
    itens: itens.map((i) => ({
      id: i.id, capitulo: [i.capitulo.codigo, i.capitulo.nome].filter(Boolean).join(" "), codigo: i.codigo, descricao: i.descricao, unidade: i.unidade,
      quantidade: Number(i.quantidade), valorUnitario: Number(i.valorUnitario), medido: medido.get(i.id) ?? 0,
    })),
    capitulos: caps.map((c) => c.nome),
    /** Por que a obra não aceita itens no aditivo (null = aceita) */
    bloqueioItens: (await medePorEtapas(prisma, projetoId)) ? MSG_OBRA_POR_ETAPAS : null,
    proximoNumero: (aditivos[0]?.numero ?? 0) + 1,
    dataFim: obra.dataFim,
    ativo: obra.ativo,
  };
}
export type AditivosTela = Awaited<ReturnType<typeof carregarAditivos>>;

/** Um aditivo inteiro para a tela: as linhas (com a quantidade de agora e o medido de cada item alterado) e a trilha */
export async function carregarAditivo(empresaId: string, projetoId: string, aditivoId: string, opcoes: { verCusto?: boolean } = {}) {
  const obra = await obraDoAditivo(prisma, empresaId, projetoId);
  const a = await prisma.projetoAditivo.findFirst({
    where: { id: aditivoId, projetoId, empresaId },
    select: {
      ...SELECT_LISTA, observacao: true, prazoAnterior: true, enviadoEm: true, aprovadoEm: true, aprovacaoOrigem: true, aprovadoPorNome: true, aprovadoPorDocumento: true,
      recusadoEm: true, recusaMotivo: true, canceladoEm: true, cancelamentoMotivo: true, atualizadoEm: true, tokenPublico: true,
      itens: { orderBy: { ordem: "asc" }, select: { id: true, tipo: true, itemId: true, capitulo: true, codigo: true, descricao: true, unidade: true, quantidadeAnterior: true, quantidade: true, valorUnitario: true, custoUnitario: true, etapaId: true, valor: true, item: { select: { quantidade: true } } } },
      eventos: { orderBy: [{ criadoEm: "desc" }, { id: "desc" }], select: { id: true, acao: true, usuarioNome: true, detalhes: true, criadoEm: true } },
    },
  });
  if (!a) throw new ErroProjeto(null, MSG_ADITIVO_NAO_ENCONTRADO, 404);
  const medido = await medidoPorItem(prisma, empresaId, a.itens.filter((l) => l.itemId).map((l) => l.itemId!));
  const rascunho = podeEditarAditivo(a.situacao);
  const linhas = a.itens.map((l) => {
    // No rascunho, a alteração mostra a quantidade de agora (e o valor refeito por ela)
    const anterior = rascunho && l.tipo === "ALTERACAO" && l.item ? Number(l.item.quantidade) : Number(l.quantidadeAnterior);
    const base = { tipo: l.tipo as TipoLinha, quantidade: Number(l.quantidade), valorUnitario: Number(l.valorUnitario), quantidadeAnterior: anterior };
    return {
      id: l.id, tipo: base.tipo, itemId: l.itemId, capitulo: l.capitulo, codigo: l.codigo, descricao: l.descricao, unidade: l.unidade,
      quantidadeAnterior: anterior, quantidade: base.quantidade, valorUnitario: base.valorUnitario,
      custoUnitario: opcoes.verCusto ? num(l.custoUnitario) : null, etapaId: l.etapaId,
      valor: rascunho ? valorLinhaAditivo(base) : Number(l.valor), medido: l.itemId ? medido.get(l.itemId) ?? 0 : 0,
    };
  });
  const tipos = tiposDe(a.tipos);
  return {
    id: a.id, numero: a.numero, titulo: tituloAditivo(a.numero), data: dataISO(a.data)!, motivo: a.motivo, tipos, situacao: a.situacao as SituacaoAditivo,
    prazoNovo: dataISO(a.prazoNovo), prazoAnterior: dataISO(a.prazoAnterior), prazoAtual: obra.dataFim, observacao: a.observacao,
    valor: rascunho ? valorDoAditivo(linhas) : Number(a.valor), linhas,
    enviadoEm: a.enviadoEm?.toISOString() ?? null, aprovadoEm: a.aprovadoEm?.toISOString() ?? null, aprovacaoOrigem: a.aprovacaoOrigem, aprovadoPorNome: a.aprovadoPorNome,
    recusadoEm: a.recusadoEm?.toISOString() ?? null, recusaMotivo: a.recusaMotivo, canceladoEm: a.canceladoEm?.toISOString() ?? null, cancelamentoMotivo: a.cancelamentoMotivo,
    podeEditar: rascunho && obra.ativo, podeExcluir: podeExcluirAditivo(a.situacao) && obra.ativo, podeCancelar: podeCancelarAditivo(a.situacao) && obra.ativo,
    podeReabrir: podeReabrirAditivo(a.situacao) && obra.ativo, podeEnviar: podeEnviarAditivo(a.situacao) && obra.ativo, podeAprovar: podeAprovarAditivo(a.situacao) && obra.ativo,
    podeRecusar: podeRecusarAditivo(a.situacao) && obra.ativo,
    caminhoPublico: caminhoPublicoAditivo(a.tokenPublico),
    versao: a.atualizadoEm.toISOString(),
    eventos: a.eventos.map((e) => ({ ...e, criadoEm: e.criadoEm.toISOString() })),
  };
}
export type AditivoTela = Awaited<ReturnType<typeof carregarAditivo>>;

/* ───────── criar, salvar, excluir ───────── */

export async function criarAditivo(empresaId: string, projetoId: string, d: AditivoInput, quem: QuemFez, opcoes: { verCusto?: boolean } = {}) {
  return prisma.$transaction(async (tx) => {
    await travar(tx, projetoId);
    const obra = await obraDoAditivo(tx, empresaId, projetoId);
    if (!obra.ativo) throw new ErroProjeto(null, MSG_PROJETO_INATIVO);
    conferirPrazo(d, obra);
    const linhas = await resolverLinhas(tx, empresaId, projetoId, d.linhas, !!opcoes.verCusto);
    const ultimo = await tx.projetoAditivo.aggregate({ where: { projetoId }, _max: { numero: true } });
    const numero = (ultimo._max.numero ?? 0) + 1;
    const valor = valorDoAditivo(linhas);
    const prazoNovo = d.tipos.includes("PRAZO") ? d.prazoNovo : null;
    const a = await tx.projetoAditivo.create({
      data: {
        empresaId, projetoId, numero, data: paraData(d.data), motivo: d.motivo, tipos: d.tipos.join(","), prazoNovo: prazoNovo ? paraData(prazoNovo) : null,
        valor, observacao: d.observacao, tokenPublico: novoToken(), criadoPorId: quem.usuarioId,
        itens: { create: dadosDasLinhas(empresaId, linhas) },
      },
      select: { id: true },
    });
    const resumo = resumoAditivo({ valor, prazoNovo, linhas: linhas.length });
    await evento(tx, empresaId, a.id, quem, "Criou", `${textoTipos(d.tipos)}. ${resumo}.`);
    await registrar(tx, empresaId, projetoId, quem, "ADITIVO", `${tituloAditivo(numero)} criado (${textoTipos(d.tipos).toLowerCase()}): ${resumo}.`);
    return { id: a.id, numero };
  }, { timeout: 60_000 });
}

export async function salvarAditivo(empresaId: string, projetoId: string, aditivoId: string, d: AditivoInput, quem: QuemFez, versao: string | null, opcoes: { verCusto?: boolean } = {}) {
  return prisma.$transaction(async (tx) => {
    await travar(tx, projetoId);
    const obra = await obraDoAditivo(tx, empresaId, projetoId);
    if (!obra.ativo) throw new ErroProjeto(null, MSG_PROJETO_INATIVO);
    const a = await tx.projetoAditivo.findFirst({ where: { id: aditivoId, projetoId, empresaId }, select: { id: true, numero: true, situacao: true, atualizadoEm: true, itens: { orderBy: { ordem: "asc" }, select: { tipo: true, itemId: true, codigo: true, descricao: true, custoUnitario: true } } } });
    if (!a) throw new ErroProjeto(null, MSG_ADITIVO_NAO_ENCONTRADO, 404);
    if (!podeEditarAditivo(a.situacao)) throw new ErroProjeto(null, MSG_SO_RASCUNHO_ADITIVO, 409);
    if (versao && a.atualizadoEm.toISOString() !== versao) throw new ErroProjeto(null, MSG_ADITIVO_MUDOU, 409);
    conferirPrazo(d, obra);
    const linhas = await resolverLinhas(tx, empresaId, projetoId, d.linhas, !!opcoes.verCusto, custosDeAntes(a.itens, d.linhas));
    const valor = valorDoAditivo(linhas);
    const prazoNovo = d.tipos.includes("PRAZO") ? d.prazoNovo : null;
    await tx.projetoAditivoItem.deleteMany({ where: { aditivoId: a.id } });
    await tx.projetoAditivo.update({
      where: { id: a.id },
      data: {
        data: paraData(d.data), motivo: d.motivo, tipos: d.tipos.join(","), prazoNovo: prazoNovo ? paraData(prazoNovo) : null, valor, observacao: d.observacao,
        itens: { create: dadosDasLinhas(empresaId, linhas) },
      },
    });
    await evento(tx, empresaId, a.id, quem, "Alterou", `${textoTipos(d.tipos)}. ${resumoAditivo({ valor, prazoNovo, linhas: linhas.length })}.`);
    return { ok: true, valor };
  }, { timeout: 60_000 });
}

export async function excluirAditivo(empresaId: string, projetoId: string, aditivoId: string, quem: QuemFez) {
  return prisma.$transaction(async (tx) => {
    await travar(tx, projetoId);
    const obra = await obraDoAditivo(tx, empresaId, projetoId);
    if (!obra.ativo) throw new ErroProjeto(null, MSG_PROJETO_INATIVO);
    const a = await tx.projetoAditivo.findFirst({ where: { id: aditivoId, projetoId, empresaId }, select: { id: true, numero: true, situacao: true, valor: true } });
    if (!a) throw new ErroProjeto(null, MSG_ADITIVO_NAO_ENCONTRADO, 404);
    if (!podeExcluirAditivo(a.situacao)) throw new ErroProjeto(null, MSG_SO_RASCUNHO_EXCLUI_ADITIVO, 409);
    await tx.projetoAditivo.delete({ where: { id: a.id } });
    await registrar(tx, empresaId, projetoId, quem, "ADITIVO", `${tituloAditivo(a.numero)} excluído (rascunho de ${reais(Number(a.valor))}).`);
    return { ok: true };
  });
}

/* ───────── aplicar e desfazer (só o aprovado entra) ───────── */

const chaveCap = (s: string) => s.trim().toLowerCase();

/**
 * Aplica o aditivo na obra, na transação da aprovação: refaz as alterações pela quantidade de agora (e confere o medido de
 * novo), põe os itens novos na planilha do contrato, muda as quantidades, põe o custo informado na planilha de custo
 * ("Aditivo N"), muda o prazo final e acerta a medição em rascunho. Devolve o resumo para a trilha.
 */
async function aplicar(tx: Tx, empresaId: string, projetoId: string, aditivoId: string): Promise<{ numero: number; valor: number; prazo: string | null }> {
  const a = await tx.projetoAditivo.findFirst({
    where: { id: aditivoId, projetoId, empresaId },
    select: {
      id: true, numero: true, tipos: true, prazoNovo: true,
      itens: { orderBy: { ordem: "asc" }, select: { id: true, tipo: true, itemId: true, capitulo: true, codigo: true, descricao: true, unidade: true, quantidade: true, valorUnitario: true, custoUnitario: true, etapaId: true } },
    },
  });
  if (!a) throw new ErroProjeto(null, MSG_ADITIVO_NAO_ENCONTRADO, 404);
  const obra = await obraDoAditivo(tx, empresaId, projetoId);
  // As linhas pela planilha de AGORA (outra pessoa pode ter mudado a quantidade ou medido no meio)
  const entrada = a.itens.map((l) => ({
    tipo: l.tipo as TipoLinha, itemId: l.itemId, capitulo: l.capitulo, codigo: l.codigo, descricao: l.descricao, unidade: l.unidade,
    quantidade: Number(l.quantidade), valorUnitario: Number(l.valorUnitario), custoUnitario: num(l.custoUnitario), etapaId: l.etapaId,
  }));
  const linhas = await resolverLinhas(tx, empresaId, projetoId, entrada, true);
  const prazoNovo = dataISO(a.prazoNovo);
  if (prazoNovo) conferirPrazo({ tipos: ["PRAZO"], prazoNovo }, obra);

  // Os itens novos: no capítulo de mesmo nome da planilha do contrato, ou num capítulo novo no fim
  const caps = await tx.projetoCapitulo.findMany({ where: { projetoId, empresaId, planilha: "CONTRATO" }, select: { id: true, nome: true, ordem: true } });
  const capPorNome = new Map(caps.map((c) => [chaveCap(c.nome), c.id]));
  let ordemCap = caps.reduce((m, c) => Math.max(m, c.ordem), 0);
  for (const [i, l] of linhas.entries()) {
    const idLinha = a.itens[i].id;
    if (l.tipo === "NOVO") {
      const nomeCap = l.capitulo ?? tituloAditivo(a.numero);
      let capId = capPorNome.get(chaveCap(nomeCap));
      if (!capId) {
        capId = (await tx.projetoCapitulo.create({ data: { empresaId, projetoId, planilha: "CONTRATO", ordem: ++ordemCap, nome: nomeCap }, select: { id: true } })).id;
        capPorNome.set(chaveCap(nomeCap), capId);
      }
      const ultimo = await tx.projetoItem.aggregate({ where: { capituloId: capId }, _max: { ordem: true } });
      const item = await tx.projetoItem.create({
        data: {
          empresaId, projetoId, capituloId: capId, planilha: "CONTRATO", ordem: (ultimo._max.ordem ?? 0) + 1, codigo: l.codigo, descricao: l.descricao, unidade: l.unidade,
          quantidade: l.quantidade, valorUnitario: l.valorUnitario, etapaId: l.etapaId, origem: "ADITIVO", aditivoId: a.id,
        },
        select: { id: true },
      });
      await tx.projetoAditivoItem.update({ where: { id: idLinha }, data: { itemId: item.id, valor: l.valor } });
    } else {
      await tx.projetoItem.update({ where: { id: l.itemId! }, data: { quantidade: r4(l.quantidadeAnterior + l.quantidade) } });
      await tx.projetoAditivoItem.update({ where: { id: idLinha }, data: { quantidadeAnterior: l.quantidadeAnterior, valorUnitario: l.valorUnitario, valor: l.valor } });
    }
  }

  // O custo informado: um capítulo "Aditivo N" na planilha de custo (material; o grupo muda na planilha de custo)
  const comCusto = linhas.filter((l) => l.custoUnitario !== null && l.quantidade > 0);
  if (comCusto.length) {
    const ultimoCusto = await tx.projetoCapitulo.aggregate({ where: { projetoId, planilha: "CUSTO" }, _max: { ordem: true } });
    const cap = await tx.projetoCapitulo.create({ data: { empresaId, projetoId, planilha: "CUSTO", ordem: (ultimoCusto._max.ordem ?? 0) + 1, nome: tituloAditivo(a.numero), grupo: "MATERIAL" }, select: { id: true } });
    await tx.projetoItem.createMany({
      data: comCusto.map((l, ordem) => ({
        empresaId, projetoId, capituloId: cap.id, planilha: "CUSTO", ordem: ordem + 1, codigo: l.codigo, descricao: l.tipo === "ALTERACAO" ? `${l.descricao} (acréscimo)` : l.descricao,
        unidade: l.unidade, quantidade: l.quantidade, valorUnitario: l.custoUnitario!, origem: "ADITIVO", aditivoId: a.id,
      })),
    });
  }

  // O prazo final
  if (prazoNovo) await tx.projeto.update({ where: { id: projetoId }, data: { dataFim: paraData(prazoNovo) } });
  const valor = valorDoAditivo(linhas);
  await tx.projetoAditivo.update({ where: { id: a.id }, data: { valor, prazoAnterior: prazoNovo && obra.dataFim ? paraData(obra.dataFim) : null } });
  // A medição em rascunho passa a enxergar os itens novos e os novos limites
  await sincronizarRascunhoComPlanilha(tx, empresaId, projetoId);
  return { numero: a.numero, valor, prazo: prazoNovo ? `prazo final ${dataBR(obra.dataFim)} → ${dataBR(prazoNovo)}` : null };
}

/** O motivo pelo qual o aditivo aprovado não pode ser desfeito (null = pode) */
async function motivoNaoDesfaz(db: Db, empresaId: string, projetoId: string, a: { id: string; aprovadoEm: Date | null; prazoNovo: Date | null; itens: { tipo: string; itemId: string | null; quantidade: Prisma.Decimal; descricao: string }[] }): Promise<string | null> {
  const ids = a.itens.filter((l) => l.itemId).map((l) => l.itemId!);
  // Um aditivo aprovado DEPOIS que mexe no mesmo item ou no prazo: cancele aquele antes. Caçada 28ª volta: "depois" é a
  // data da aprovação, não o número (o Aditivo 2 aprovado antes do 1 era cancelado e levava junto o que o 1 mudou)
  const depois = await db.projetoAditivo.findMany({
    where: { projetoId, empresaId, situacao: "APROVADO", id: { not: a.id }, ...(a.aprovadoEm ? { aprovadoEm: { gt: a.aprovadoEm } } : {}) }, orderBy: { aprovadoEm: "desc" },
    select: { numero: true, prazoNovo: true, itens: { where: { itemId: { in: ids } }, select: { id: true } } },
  });
  const conflito = depois.find((x) => x.itens.length || (a.prazoNovo && x.prazoNovo));
  if (conflito) return `Cancele antes o ${tituloAditivo(conflito.numero)}, aprovado depois e que altera ${conflito.itens.length ? "os mesmos itens" : "o prazo"}.`;
  const [medido, itens] = await Promise.all([
    medidoPorItem(db, empresaId, ids),
    db.projetoItem.findMany({ where: { id: { in: ids } }, select: { id: true, quantidade: true } }),
  ]);
  const qtd = new Map(itens.map((i) => [i.id, Number(i.quantidade)]));
  for (const l of a.itens) {
    if (!l.itemId) continue;
    const m = medido.get(l.itemId) ?? 0;
    if (l.tipo === "NOVO" && m > EPS) return `O item "${l.descricao}" já foi medido (${textoNumero(m)}).`;
    const delta = Number(l.quantidade);
    if (l.tipo === "ALTERACAO" && delta > 0 && m > r4((qtd.get(l.itemId) ?? 0) - delta) + EPS) return `O acréscimo do item "${l.descricao}" já foi medido.`;
  }
  return null;
}

/** Desfaz o aditivo aprovado (na transação do cancelamento) */
async function desfazer(tx: Tx, empresaId: string, projetoId: string, aditivoId: string) {
  const a = await tx.projetoAditivo.findFirst({
    where: { id: aditivoId, projetoId, empresaId },
    select: { id: true, aprovadoEm: true, prazoNovo: true, prazoAnterior: true, itens: { select: { tipo: true, itemId: true, quantidade: true, descricao: true } } },
  });
  if (!a) throw new ErroProjeto(null, MSG_ADITIVO_NAO_ENCONTRADO, 404);
  const motivo = await motivoNaoDesfaz(tx, empresaId, projetoId, a);
  if (motivo) throw new ErroProjeto(null, motivo, 409);
  // Os itens que o aditivo criou (no contrato e no custo): as linhas zeradas da medição em rascunho saem antes
  const criados = await tx.projetoItem.findMany({ where: { projetoId, empresaId, aditivoId: a.id }, select: { id: true, capituloId: true } });
  const ids = criados.map((i) => i.id);
  if (ids.length) {
    await tx.projetoMedicaoItem.deleteMany({ where: { itemId: { in: ids }, medicao: { situacao: "RASCUNHO" } } });
    await tx.projetoItem.deleteMany({ where: { id: { in: ids } } });
    // O capítulo que ficou vazio por isso sai também
    for (const capId of new Set(criados.map((i) => i.capituloId))) {
      if (!(await tx.projetoItem.count({ where: { capituloId: capId } }))) await tx.projetoCapitulo.delete({ where: { id: capId } });
    }
  }
  for (const l of a.itens) {
    if (l.tipo !== "ALTERACAO" || !l.itemId) continue;
    const it = await tx.projetoItem.findUnique({ where: { id: l.itemId }, select: { quantidade: true } });
    if (it) await tx.projetoItem.update({ where: { id: l.itemId }, data: { quantidade: r4(Number(it.quantidade) - Number(l.quantidade)) } });
  }
  if (a.prazoNovo) await tx.projeto.update({ where: { id: projetoId }, data: { dataFim: a.prazoAnterior } });
  await sincronizarRascunhoComPlanilha(tx, empresaId, projetoId);
  return a.prazoNovo ? `prazo final volta a ${dataBR(dataISO(a.prazoAnterior))}` : null;
}

/* ───────── enviar ───────── */

async function aditivoDaObra(db: Db, empresaId: string, projetoId: string, aditivoId: string) {
  const a = await db.projetoAditivo.findFirst({
    where: { id: aditivoId, projetoId, empresaId },
    select: { id: true, numero: true, situacao: true, valor: true, prazoNovo: true, tokenPublico: true, _count: { select: { itens: true } } },
  });
  if (!a) throw new ErroProjeto(null, MSG_ADITIVO_NAO_ENCONTRADO, 404);
  return a;
}

/** Envia ao cliente o link do aditivo (WhatsApp, e-mail ou copiado): o rascunho vira "Enviado ao cliente" */
export async function enviarAditivo(empresaId: string, projetoId: string, aditivoId: string, canal: CanalEnvioAditivo, origem: string, quem: QuemFez, agora = new Date()) {
  const obra = await obraDoAditivo(prisma, empresaId, projetoId);
  if (!obra.ativo) throw new ErroProjeto(null, MSG_PROJETO_INATIVO);
  const a = await aditivoDaObra(prisma, empresaId, projetoId, aditivoId);
  if (!podeEnviarAditivo(a.situacao)) throw new ErroProjeto(null, MSG_NAO_ENVIA_ADITIVO, 409);
  const empresa = await nomeDaEmpresa(empresaId);
  const nomeObra = `${obra.numero} ${obra.titulo}`;
  const publicUrl = `${origem}${caminhoPublicoAditivo(a.tokenPublico)}`;
  const mensagem = mensagemAditivo({ obra: nomeObra, numero: a.numero, valor: Number(a.valor), prazoNovo: dataISO(a.prazoNovo), url: publicUrl, empresa });
  const [telefone, email] = await Promise.all([whatsappContatoPrincipal(obra.clienteId, obra.cliente.celular), emailContatoPrincipal(obra.clienteId, obra.cliente.email)]);
  let emailEnviado = false, erroEmail: string | null = null, detalhe: string | null = null;
  if (canal === "WHATSAPP") detalhe = telefone ?? "Sem WhatsApp no cadastro: o contato é escolhido na conversa.";
  if (canal === "EMAIL") {
    if (await emailConfigAtiva(empresaId)) {
      if (!email) throw new ErroProjeto(null, "O cliente não tem e-mail no cadastro. Cadastre o e-mail ou envie por WhatsApp.", 422);
      const r = await enviarEmail(empresaId, {
        tipo: "PROJETO_ADITIVO", para: email, referenciaId: a.id, referenciaTipo: "ProjetoAditivo",
        variaveis: { cliente_nome: nomeExibido(obra.cliente), aditivo: tituloAditivo(a.numero), obra: nomeObra, valor: reais(Number(a.valor)), link_documento: publicUrl },
      }).catch(() => ({ ok: false, erro: "Não foi possível enviar. Tente de novo." }));
      emailEnviado = r.ok;
      if (!r.ok) erroEmail = r.erro ?? "Não foi possível enviar o e-mail. Tente de novo.";
      detalhe = email;
    } else detalhe = email ? `pelo e-mail de quem enviou, para ${email}` : "pelo e-mail de quem enviou";
  }
  if (!erroEmail) {
    await prisma.$transaction(async (tx) => {
      if (a.situacao === "RASCUNHO") {
        await tx.projetoAditivo.update({ where: { id: a.id }, data: { situacao: "ENVIADO", enviadoEm: agora } });
        await registrar(tx, empresaId, projetoId, quem, "ADITIVO", `${tituloAditivo(a.numero)} enviado ao cliente: ${reais(Number(a.valor))}.`);
      }
      await evento(tx, empresaId, a.id, quem, ACAO_ENVIO_ADITIVO[canal], detalhe);
    });
  }
  return {
    canal, publicUrl, emailEnviado, erroEmail, para: canal === "EMAIL" ? email : canal === "WHATSAPP" ? telefone : null,
    whatsappUrl: telefone ? whatsappLink(telefone, mensagem) : `https://wa.me/?text=${encodeURIComponent(mensagem)}`,
    mailtoUrl: `mailto:${encodeURIComponent(email ?? "")}?subject=${encodeURIComponent(`${tituloAditivo(a.numero)} da obra ${nomeObra}`)}&body=${encodeURIComponent(mensagem)}`,
  };
}

/* ───────── aprovar, recusar, reabrir, cancelar ───────── */

/** O texto da trilha da obra na aprovação: o valor, o vigente e o prazo */
async function textoAprovado(tx: Tx, empresaId: string, projetoId: string, r: { numero: number; valor: number; prazo: string | null }, quem: string) {
  const obra = await obraDoAditivo(tx, empresaId, projetoId);
  const { vigente } = await valorVigenteDaObra(tx, empresaId, projetoId, obra.valorFechado);
  const valor = r.valor !== 0 ? `${r.valor < 0 ? "−" : "+"}${reais(Math.abs(r.valor))}${vigente !== null ? ` (valor vigente ${reais(vigente)})` : ""}` : null;
  return `${tituloAditivo(r.numero)} aprovado ${quem}: ${[valor, r.prazo].filter(Boolean).join("; ")}.`;
}

/** O escritório marca como aprovado, anexando o documento do cliente (vira documento da obra, tipo Aditivo) */
export async function aprovarAditivoNoEscritorio(empresaId: string, projetoId: string, aditivoId: string, d: { nome: string }, arquivo: { nome: string; tipo: string; tamanho: number; conteudo: string }, quem: QuemFez, agora = new Date()) {
  const obra = await obraDoAditivo(prisma, empresaId, projetoId);
  if (!obra.ativo) throw new ErroProjeto(null, MSG_PROJETO_INATIVO);
  const a0 = await aditivoDaObra(prisma, empresaId, projetoId, aditivoId);
  if (!podeAprovarAditivo(a0.situacao)) throw new ErroProjeto(null, MSG_NAO_APROVA_ADITIVO, 409);
  const doc = await enviarDocumento(empresaId, projetoId, { tipo: "ADITIVO", descricao: `Aprovação do ${tituloAditivo(a0.numero).toLowerCase()}` }, arquivo, quem);
  return prisma.$transaction(async (tx) => {
    await travar(tx, projetoId, true);
    // Atômico: só aprova se ainda está como estava (dois cliques ou outra aba não aprovam duas vezes)
    const n = await tx.projetoAditivo.updateMany({
      where: { id: a0.id, situacao: a0.situacao },
      data: { situacao: "APROVADO", aprovadoEm: agora, aprovacaoOrigem: "ESCRITORIO", aprovadoPorNome: d.nome, aprovacaoDocumentoId: doc.id },
    });
    if (!n.count) throw new ErroProjeto(null, MSG_NAO_APROVA_ADITIVO, 409);
    const r = await aplicar(tx, empresaId, projetoId, a0.id);
    await evento(tx, empresaId, a0.id, quem, "Marcou como aprovado", `Aprovado por ${d.nome}, com o documento ${arquivo.nome}. ${resumoAditivo({ valor: r.valor, prazoNovo: null, linhas: a0._count.itens })}${r.prazo ? `; ${r.prazo}` : ""}.`);
    await registrar(tx, empresaId, projetoId, quem, "ADITIVO", await textoAprovado(tx, empresaId, projetoId, r, `(documento do cliente: ${arquivo.nome})`));
    return { ok: true, documentoId: doc.id, valor: r.valor };
  }, { timeout: 60_000 });
}

/** O aditivo do link (pelo token) */
async function aditivoDoLink(token: string) {
  if (!tokenAditivoValido(token)) return null;
  return prisma.projetoAditivo.findUnique({
    where: { tokenPublico: token },
    select: { id: true, empresaId: true, projetoId: true, numero: true, situacao: true, _count: { select: { itens: true } }, projeto: { select: { ativo: true } } },
  });
}

/** O cliente aprova pelo link: nome, documento opcional e a assinatura (sempre pedida no aditivo) */
export async function aprovarAditivoPeloLink(token: string, d: { nome: string; documento: string | null; assinaturaUrl: string | null; ip?: string | null }, agora = new Date()) {
  const a = await aditivoDoLink(token);
  if (!a || !a.projeto.ativo) throw new ErroProjeto(null, MSG_LINK_ADITIVO_INDISPONIVEL, 404);
  if (await aditivoVencidoNoLink(token)) throw new ErroProjeto(null, MSG_LINK_VENCIDO, 410);
  if (a.situacao !== "ENVIADO") throw new ErroProjeto(null, MSG_LINK_ADITIVO_INDISPONIVEL, 409);
  if (!d.assinaturaUrl) throw new ErroProjeto("assinaturaUrl", "Assine no quadro.");
  return prisma.$transaction(async (tx) => {
    await travar(tx, a.projetoId, true);
    const n = await tx.projetoAditivo.updateMany({
      where: { id: a.id, situacao: "ENVIADO" },
      data: { situacao: "APROVADO", aprovadoEm: agora, aprovacaoOrigem: "LINK", aprovadoPorNome: d.nome, aprovadoPorDocumento: d.documento, assinaturaUrl: d.assinaturaUrl },
    });
    if (!n.count) throw new ErroProjeto(null, MSG_LINK_ADITIVO_INDISPONIVEL, 409);
    const r = await aplicar(tx, a.empresaId, a.projetoId, a.id);
    const quem = { usuarioId: null, usuarioNome: d.nome };
    await evento(tx, a.empresaId, a.id, quem, "Aprovou pelo link", [d.documento ? `Documento ${d.documento}` : null, "Com assinatura", d.ip ? `IP ${d.ip}` : null].filter(Boolean).join(". ") + ".");
    await registrar(tx, a.empresaId, a.projetoId, quem, "ADITIVO", await textoAprovado(tx, a.empresaId, a.projetoId, r, `pelo cliente no link (${d.nome})`));
    return { ok: true };
  }, { timeout: 60_000 });
}

/** O cliente recusa pelo link, com o motivo: o aditivo fica Recusado (o escritório reabre para ajustar ou cancela) */
export async function recusarAditivoPeloLink(token: string, d: { nome: string | null; motivo: string; ip?: string | null }, agora = new Date()) {
  const a = await aditivoDoLink(token);
  if (!a || !a.projeto.ativo) throw new ErroProjeto(null, MSG_LINK_ADITIVO_INDISPONIVEL, 404);
  if (await aditivoVencidoNoLink(token)) throw new ErroProjeto(null, MSG_LINK_VENCIDO, 410);
  return prisma.$transaction(async (tx) => {
    const n = await tx.projetoAditivo.updateMany({ where: { id: a.id, situacao: "ENVIADO" }, data: { situacao: "RECUSADO", recusadoEm: agora, recusaMotivo: d.motivo } });
    if (!n.count) throw new ErroProjeto(null, MSG_LINK_ADITIVO_INDISPONIVEL, 409);
    const quem = { usuarioId: null, usuarioNome: d.nome ?? "Cliente" };
    await evento(tx, a.empresaId, a.id, quem, "Recusou pelo link", `Motivo: ${d.motivo}${d.ip ? ` IP ${d.ip}.` : ""}`);
    await registrar(tx, a.empresaId, a.projetoId, quem, "ADITIVO", `${tituloAditivo(a.numero)} recusado pelo cliente no link. Motivo: ${d.motivo}`);
    return { ok: true };
  });
}

/** O escritório registra a recusa do cliente */
export async function recusarAditivoNoEscritorio(empresaId: string, projetoId: string, aditivoId: string, motivo: string, quem: QuemFez, agora = new Date()) {
  const a = await aditivoDaObra(prisma, empresaId, projetoId, aditivoId);
  if (!podeRecusarAditivo(a.situacao)) throw new ErroProjeto(null, MSG_NAO_RECUSA_ADITIVO, 409);
  return prisma.$transaction(async (tx) => {
    const n = await tx.projetoAditivo.updateMany({ where: { id: a.id, situacao: "ENVIADO" }, data: { situacao: "RECUSADO", recusadoEm: agora, recusaMotivo: motivo } });
    if (!n.count) throw new ErroProjeto(null, MSG_NAO_RECUSA_ADITIVO, 409);
    await evento(tx, empresaId, a.id, quem, "Registrou a recusa do cliente", `Motivo: ${motivo}`);
    await registrar(tx, empresaId, projetoId, quem, "ADITIVO", `${tituloAditivo(a.numero)} recusado pelo cliente. Motivo: ${motivo}`);
    return { ok: true };
  });
}

/** Enviado ou recusado volta a rascunho, para ajustar e enviar de novo (o link deixa de aceitar resposta) */
export async function reabrirAditivo(empresaId: string, projetoId: string, aditivoId: string, quem: QuemFez) {
  const obra = await obraDoAditivo(prisma, empresaId, projetoId);
  if (!obra.ativo) throw new ErroProjeto(null, MSG_PROJETO_INATIVO);
  const a = await aditivoDaObra(prisma, empresaId, projetoId, aditivoId);
  if (!podeReabrirAditivo(a.situacao)) throw new ErroProjeto(null, MSG_NAO_REABRE_ADITIVO, 409);
  return prisma.$transaction(async (tx) => {
    const n = await tx.projetoAditivo.updateMany({ where: { id: a.id, situacao: a.situacao }, data: { situacao: "RASCUNHO" } });
    if (!n.count) throw new ErroProjeto(null, MSG_NAO_REABRE_ADITIVO, 409);
    await evento(tx, empresaId, a.id, quem, "Voltou a rascunho", `De ${LABEL_SITUACAO_ADITIVO[a.situacao as SituacaoAditivo]}.`);
    return { ok: true };
  });
}

/**
 * Cancela o aditivo com o motivo. O aprovado é desfeito (itens, quantidades, custo e prazo voltam), só se nada dele foi
 * medido e nenhum aditivo aprovado depois mexe nos mesmos itens ou no prazo.
 */
export async function cancelarAditivo(empresaId: string, projetoId: string, aditivoId: string, motivo: string, quem: QuemFez, agora = new Date()) {
  return prisma.$transaction(async (tx) => {
    await travar(tx, projetoId, true);
    const obra = await obraDoAditivo(tx, empresaId, projetoId);
    if (!obra.ativo) throw new ErroProjeto(null, MSG_PROJETO_INATIVO);
    const a = await aditivoDaObra(tx, empresaId, projetoId, aditivoId);
    if (!podeCancelarAditivo(a.situacao)) throw new ErroProjeto(null, MSG_NAO_CANCELA_ADITIVO, 409);
    const prazo = a.situacao === "APROVADO" ? await desfazer(tx, empresaId, projetoId, a.id) : null;
    await tx.projetoAditivo.update({ where: { id: a.id }, data: { situacao: "CANCELADO", canceladoEm: agora, cancelamentoMotivo: motivo } });
    // Com o aditivo já cancelado: o desconto da entrada do rascunho volta ao valor vigente de agora
    if (a.situacao === "APROVADO") await atualizarRascunhos(tx, empresaId, projetoId);
    const desfeito = a.situacao === "APROVADO" ? ` Desfeito: ${reais(Number(a.valor))} sai do valor vigente${prazo ? `; ${prazo}` : ""}.` : "";
    await evento(tx, empresaId, a.id, quem, "Cancelou", `De ${LABEL_SITUACAO_ADITIVO[a.situacao as SituacaoAditivo]}. Motivo: ${motivo}.${desfeito}`);
    await registrar(tx, empresaId, projetoId, quem, "ADITIVO", `${tituloAditivo(a.numero)} cancelado. Motivo: ${motivo}.${desfeito}`);
    return { ok: true };
  }, { timeout: 60_000 });
}

/* ───────── o documento (PDF e link) ───────── */

export type ReferenciaAditivo = { token: string } | { empresaId: string; projetoId: string; aditivoId: string };

/**
 * Os dados do documento do aditivo (o PDF e a página do link): a empresa, a obra, o motivo, os itens novos (por
 * capítulo), as alterações de quantidade, o valor do contrato antes e depois e o prazo. Nunca custos.
 */
export async function carregarDocumentoAditivo(ref: ReferenciaAditivo, agora = new Date()) {
  if ("token" in ref && !tokenAditivoValido(ref.token)) return null;
  const where = "token" in ref ? { tokenPublico: ref.token } : { id: ref.aditivoId, projetoId: ref.projetoId, empresaId: ref.empresaId };
  const a = await prisma.projetoAditivo.findFirst({
    where,
    select: {
      id: true, empresaId: true, projetoId: true, numero: true, data: true, motivo: true, tipos: true, situacao: true, valor: true, prazoNovo: true, prazoAnterior: true, observacao: true,
      aprovadoEm: true, aprovacaoOrigem: true, aprovadoPorNome: true, aprovadoPorDocumento: true, assinaturaUrl: true, recusaMotivo: true, tokenPublico: true,
      itens: { orderBy: { ordem: "asc" }, select: { tipo: true, itemId: true, capitulo: true, codigo: true, descricao: true, unidade: true, quantidadeAnterior: true, quantidade: true, valorUnitario: true, valor: true, item: { select: { quantidade: true } } } },
      projeto: {
        select: {
          ativo: true, numero: true, titulo: true, valorFechado: true, dataFim: true,
          cliente: { select: { nome: true, nomeFantasia: true, cpfCnpj: true } },
          unidade: { select: { nome: true, logradouro: true, numero: true, bairro: true, cidade: true, estado: true } },
          empresa: { select: SELECT_EMPRESA_OBRA },
        },
      },
    },
  });
  if (!a) return null;
  // O link do aditivo cancelado ou de obra inativa não abre
  if ("token" in ref && (!a.projeto.ativo || a.situacao === "CANCELADO")) return null;
  const rascunho = podeEditarAditivo(a.situacao) || a.situacao === "ENVIADO" || a.situacao === "RECUSADO";
  const linhas = a.itens.map((l) => {
    // Antes de aprovado, a alteração conta pela quantidade de agora
    const anterior = rascunho && l.tipo === "ALTERACAO" && l.item ? Number(l.item.quantidade) : Number(l.quantidadeAnterior);
    const base = { tipo: l.tipo as TipoLinha, quantidade: Number(l.quantidade), valorUnitario: Number(l.valorUnitario), quantidadeAnterior: anterior };
    return { tipo: base.tipo, capitulo: l.capitulo, codigo: l.codigo, descricao: l.descricao, unidade: l.unidade, quantidadeAnterior: anterior, quantidade: base.quantidade, quantidadeNova: r4(anterior + base.quantidade), valorUnitario: base.valorUnitario, valor: rascunho ? valorLinhaAditivo(base) : Number(l.valor) };
  });
  const valor = rascunho ? valorDoAditivo(linhas) : Number(a.valor);
  // O contrato antes deste aditivo: o valor fechado + os aprovados antes dele (o que ainda não foi aprovado: todos os
  // aprovados até agora, seja qual for o número)
  const anteriores = await prisma.projetoAditivo.aggregate({ where: { projetoId: a.projetoId, situacao: "APROVADO", id: { not: a.id }, ...(a.aprovadoEm ? { aprovadoEm: { lt: a.aprovadoEm } } : {}) }, _sum: { valor: true } });
  const valorFechado = num(a.projeto.valorFechado);
  const antes = valorVigente(valorFechado, r2(Number(anteriores._sum.valor ?? 0)));
  const e = a.projeto.empresa, u = a.projeto.unidade;
  const prazoNovo = dataISO(a.prazoNovo);
  return {
    id: a.id, empresaId: a.empresaId, projetoId: a.projetoId, situacao: a.situacao as SituacaoAditivo, situacaoRotulo: LABEL_SITUACAO_ADITIVO[a.situacao as SituacaoAditivo] ?? a.situacao,
    tokenPublico: a.tokenPublico, podeResponder: a.projeto.ativo && a.situacao === "ENVIADO",
    empresa: empresaDaObra(e),
    obra: {
      numero: a.projeto.numero, titulo: a.projeto.titulo, cliente: a.projeto.cliente.nomeFantasia || a.projeto.cliente.nome, cpfCnpj: documentoDoCliente(a.projeto.cliente.cpfCnpj),
      local: u ? [u.nome, [[u.logradouro, u.numero].filter(Boolean).join(", "), u.bairro, [u.cidade, u.estado].filter(Boolean).join("/")].filter(Boolean).join(" — ")].filter(Boolean).join(" · ") : null,
    },
    aditivo: { numero: a.numero, titulo: tituloAditivo(a.numero), data: dataISO(a.data)!, motivo: a.motivo, tipos: tiposDe(a.tipos) as TipoAditivo[], observacao: a.observacao },
    novos: linhas.filter((l) => l.tipo === "NOVO"),
    alteracoes: linhas.filter((l) => l.tipo === "ALTERACAO"),
    valores: { contratoAntes: antes, aditivo: valor, contratoDepois: antes === null ? null : r2(antes + valor), valorOriginal: valorFechado },
    prazo: prazoNovo ? { anterior: a.situacao === "APROVADO" || a.situacao === "CANCELADO" ? dataISO(a.prazoAnterior) : dataISO(a.projeto.dataFim), novo: prazoNovo } : null,
    aprovacao: a.aprovadoEm ? { em: a.aprovadoEm.toISOString(), origem: a.aprovacaoOrigem, nome: a.aprovadoPorNome, documento: a.aprovadoPorDocumento, assinaturaUrl: a.assinaturaUrl } : null,
    recusaMotivo: a.situacao === "RECUSADO" ? a.recusaMotivo : null,
    emitidoEm: chaveDiaBR(agora),
    nomeArquivo: `${a.projeto.numero} - ${tituloAditivo(a.numero)}.pdf`,
  };
}
export type DocumentoAditivo = NonNullable<Awaited<ReturnType<typeof carregarDocumentoAditivo>>>;
