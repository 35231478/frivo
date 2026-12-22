/**
 * Assinatura do Frivo: o servidor (banco + Asaas). As regras puras estão em ./regras; a conversa com o Asaas, em ./asaas.
 *
 * Isolamento: a empresa só lê e mexe na PRÓPRIA assinatura (o empresaId vem sempre da sessão). O painel do dono do
 * Frivo (SUPER_ADMIN) lê só o mínimo de cada empresa (nome, CNPJ, situação, plano, faturas), nada de dentro dela.
 * Nada aqui apaga dado: o atraso só deixa a empresa em somente leitura (./bloqueio), e voltar a pagar destrava.
 */
import { iaNoTeste, vagasDaEmpresa } from "@/lib/assinatura/plano-da-empresa";
import { randomUUID } from "node:crypto";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { digitos } from "@/lib/documento";
import { chaveDiaCivil, diaCivilDeChave, diasAteDiaCivil, hojeDiaCivil } from "@/lib/fuso";
import { ErroAsaas, gatewayAsaas, linkDaSimulacao, modoAsaas, type ModoAsaas } from "@/lib/assinatura/asaas";
import {
  BILLING_TYPE, EVENTOS_DE_COBRANCA, FORMAS_PAGAMENTO, MAX_PLANOS, emAberto, estadoDoAcesso, formaDoBillingType, lerPlano,
  planoContratavel, proximaSituacao, rotuloDaFase, situacaoDoAviso,
  type AvisoAsaasLido, type CobrancaAsaas, type EstadoDoAcesso, type FormaPagamento, type PlanoTela, type SituacaoCobranca,
} from "@/lib/assinatura/regras";

export class ErroAssinatura extends Error {
  constructor(message: string, public status = 400) { super(message); }
}

export const MSG_DESLIGADA = "A assinatura pelo Frivo ainda não está disponível.";

/* ───────────────────────── Planos ───────────────────────── */

const paraPlano = (p: PlanoTela & Record<string, unknown>): PlanoTela => ({
  id: p.id, ordem: p.ordem, nome: p.nome, valorCentavos: p.valorCentavos, diasTeste: p.diasTeste, ativo: p.ativo, descricao: p.descricao,
  limiteTecnicos: p.limiteTecnicos, limiteUsuariosEscritorio: p.limiteUsuariosEscritorio, frivoIa: p.frivoIa, licitacoes: p.licitacoes, limiteIaTeste: p.limiteIaTeste,
});

export async function listarPlanos(): Promise<PlanoTela[]> {
  const ps = await prisma.planoFrivo.findMany({ orderBy: { ordem: "asc" } });
  return ps.map(paraPlano);
}

/** O dono do Frivo grava o plano da posição `ordem` (1 ou 2). */
export async function salvarPlano(ordem: number, corpo: unknown): Promise<{ ok: true; plano: PlanoTela } | { ok: false; erros: Record<string, string> }> {
  if (!Number.isInteger(ordem) || ordem < 1 || ordem > MAX_PLANOS) throw new ErroAssinatura("Plano não encontrado.", 404);
  const lido = lerPlano(corpo);
  if (!lido.ok) return { ok: false, erros: lido.erros };
  const p = await prisma.planoFrivo.upsert({ where: { ordem }, create: { ordem, ...lido.dados }, update: lido.dados });
  return { ok: true, plano: paraPlano(p) };
}

/* ───────────────────────── A tela da empresa ───────────────────────── */

export interface CobrancaTela {
  id: string;
  valorCentavos: number;
  vencimento: string;
  situacao: SituacaoCobranca;
  forma: FormaPagamento | null;
  link: string | null;
  pagaEm: string | null;
}

export interface TelaAssinatura {
  modo: ModoAsaas;
  estado: EstadoDoAcesso;
  rotulo: string;
  assinatura: {
    situacao: string;
    planoId: string | null;
    planoNome: string | null;
    valorCentavos: number | null;
    formaPagamento: FormaPagamento | null;
    testeAte: string | null;
    assinou: boolean;
  } | null;
  planos: PlanoTela[];
  cobrancas: CobrancaTela[];
  /** As vagas do plano em uso (técnicos e usuários de escritório) e o uso da IA no teste (null = sem limite agora). */
  vagas: { tecnicos: { usados: number; limite: number | null }; usuarios: { usados: number; limite: number | null } };
  iaNoTeste: { usados: number; limite: number } | null;
}

const paraCobranca = (c: { id: string; valorCentavos: number; vencimento: Date; situacao: string; forma: string | null; linkPagamento: string | null; pagaEm: Date | null }): CobrancaTela => ({
  id: c.id, valorCentavos: c.valorCentavos, vencimento: chaveDiaCivil(c.vencimento), situacao: c.situacao as SituacaoCobranca,
  forma: (FORMAS_PAGAMENTO as readonly string[]).includes(c.forma ?? "") ? (c.forma as FormaPagamento) : null,
  link: c.linkPagamento, pagaEm: c.pagaEm ? c.pagaEm.toISOString() : null,
});

function estadoDe(a: { situacao: string; testeAte: Date | null; primeiroPagamentoEm: Date | null } | null, cobrancas: { situacao: string; vencimento: Date }[], agora: Date) {
  if (!a) return estadoDoAcesso(null, [], agora);
  return estadoDoAcesso({ situacao: a.situacao, testeAte: a.testeAte, pagou: !!a.primeiroPagamentoEm },
    cobrancas.filter((c) => emAberto(c.situacao)).map((c) => c.vencimento), agora);
}

/** Estado do acesso da empresa agora (a faixa do topo e a tela). */
export async function estadoDaEmpresa(empresaId: string, agora: Date = new Date()) {
  const a = await prisma.assinaturaFrivo.findUnique({
    where: { empresaId },
    select: { situacao: true, testeAte: true, primeiroPagamentoEm: true, cobrancas: { where: { situacao: { in: ["PENDENTE", "VENCIDA"] } }, select: { situacao: true, vencimento: true } } },
  });
  return { estado: estadoDe(a, a?.cobrancas ?? [], agora), testeAte: a?.testeAte ? chaveDiaCivil(a.testeAte) : null };
}

export async function telaDaAssinatura(empresaId: string, agora: Date = new Date()): Promise<TelaAssinatura> {
  const [a, planos, vagas, ia] = await Promise.all([
    prisma.assinaturaFrivo.findUnique({
      where: { empresaId },
      include: { plano: { select: { nome: true } }, cobrancas: { orderBy: { vencimento: "desc" }, take: 24 } },
    }),
    listarPlanos(),
    vagasDaEmpresa(empresaId),
    iaNoTeste(empresaId),
  ]);
  const abertas = a ? await prisma.cobrancaFrivo.findMany({ where: { assinaturaId: a.id, situacao: { in: ["PENDENTE", "VENCIDA"] } }, select: { situacao: true, vencimento: true } }) : [];
  const estado = estadoDe(a, abertas, agora);
  return {
    modo: modoAsaas(),
    estado,
    rotulo: rotuloDaFase(estado.fase),
    assinatura: a ? {
      situacao: a.situacao, planoId: a.planoId, planoNome: a.plano?.nome ?? null, valorCentavos: a.valorCentavos,
      formaPagamento: (FORMAS_PAGAMENTO as readonly string[]).includes(a.formaPagamento ?? "") ? (a.formaPagamento as FormaPagamento) : null,
      testeAte: a.testeAte ? chaveDiaCivil(a.testeAte) : null, assinou: !!a.asaasAssinaturaId,
    } : null,
    planos: planos.filter((p) => p.ativo),
    cobrancas: (a?.cobrancas ?? []).map(paraCobranca),
    vagas,
    iaNoTeste: ia,
  };
}

async function planoParaContratar(planoId: unknown) {
  const p = typeof planoId === "string" && planoId ? await prisma.planoFrivo.findUnique({ where: { id: planoId } }) : null;
  if (!p) throw new ErroAssinatura("Escolha um dos planos.", 400);
  if (!planoContratavel(p)) throw new ErroAssinatura("Este plano ainda não está disponível.", 409);
  return p;
}

const P2002 = (e: unknown) => e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002";

/** Teste grátis sem cartão: só para a empresa sem assinatura, num plano com dias de teste. */
export async function comecarTeste(empresaId: string, planoId: unknown, agora: Date = new Date()): Promise<TelaAssinatura> {
  if (modoAsaas() === "desligado") throw new ErroAssinatura(MSG_DESLIGADA, 409);
  const plano = await planoParaContratar(planoId);
  if (plano.diasTeste < 1) throw new ErroAssinatura("Este plano não tem teste grátis.", 409);
  try {
    await prisma.assinaturaFrivo.create({
      data: { empresaId, planoId: plano.id, situacao: "TESTE", valorCentavos: plano.valorCentavos, testeAte: hojeDiaCivil(agora, plano.diasTeste - 1) },
    });
  } catch (e) {
    if (P2002(e)) throw new ErroAssinatura("A empresa já tem assinatura.", 409);
    throw e;
  }
  return telaDaAssinatura(empresaId, agora);
}

/** Trava curta contra dois cliques (ou duas abas) criando duas assinaturas no Asaas. */
const TRAVA_MS = 2 * 60_000;

/**
 * Assinar (ou trocar de plano ou de forma de pagamento). Cria o cliente e a assinatura recorrente no Asaas, sem cartão:
 * quem paga usa a página de pagamento do Asaas (o link da fatura). Já assinada: troca valor e forma das faturas em aberto.
 * A 1ª fatura vence no último dia do teste (se ainda estiver no teste) ou hoje.
 */
export async function assinar(empresaId: string, corpo: { planoId?: unknown; forma?: unknown }, agora: Date = new Date()): Promise<TelaAssinatura> {
  const gw = gatewayAsaas();
  if (!gw) throw new ErroAssinatura(MSG_DESLIGADA, 409);
  const plano = await planoParaContratar(corpo.planoId);
  const forma = String(corpo.forma ?? "") as FormaPagamento;
  if (!(FORMAS_PAGAMENTO as readonly string[]).includes(forma)) throw new ErroAssinatura("Escolha a forma de pagamento.", 400);

  const empresa = await prisma.empresa.findUnique({ where: { id: empresaId }, select: { nome: true, cnpj: true, email: true } });
  if (!empresa) throw new ErroAssinatura("Empresa não encontrada.", 404);

  // A trava: cria a linha já travada, ou trava a que existe (se ninguém travou nos últimos 2 minutos)
  let a = await prisma.assinaturaFrivo.findUnique({ where: { empresaId } });
  if (a?.situacao === "ISENTA") throw new ErroAssinatura("A empresa é isenta: não há assinatura a pagar.", 409);
  if (!a) {
    try {
      a = await prisma.assinaturaFrivo.create({ data: { empresaId, planoId: plano.id, situacao: "ATIVA", valorCentavos: plano.valorCentavos, assinandoEm: agora } });
    } catch (e) {
      if (P2002(e)) throw new ErroAssinatura("Já há uma assinatura em andamento. Aguarde um instante.", 409);
      throw e;
    }
  } else {
    const travou = await prisma.assinaturaFrivo.updateMany({
      where: { id: a.id, OR: [{ assinandoEm: null }, { assinandoEm: { lt: new Date(agora.getTime() - TRAVA_MS) } }] },
      data: { assinandoEm: agora },
    });
    if (!travou.count) throw new ErroAssinatura("Já há uma assinatura em andamento. Aguarde um instante.", 409);
  }

  try {
    let clienteId = a.asaasClienteId;
    if (!clienteId) {
      clienteId = (await gw.criarCliente({ nome: empresa.nome, cpfCnpj: digitos(empresa.cnpj), email: empresa.email, empresaId })).id;
      // Grava já: se a assinatura falhar depois, o próximo clique não cria outro cliente no Asaas
      await prisma.assinaturaFrivo.update({ where: { id: a.id }, data: { asaasClienteId: clienteId } });
    }
    // Mudança de preço não alcança quem já assinou: trocar só a forma de pagamento mantém o valor contratado; o preço
    // de agora vale para quem assina ou troca de plano
    const mesmoPlano = !!a.asaasAssinaturaId && a.planoId === plano.id && a.valorCentavos != null;
    const valorCentavos = mesmoPlano ? a.valorCentavos! : plano.valorCentavos!;
    const billingType = BILLING_TYPE[forma];
    const descricao = `Frivo - plano ${plano.nome}`;
    let cobrancas: CobrancaAsaas[];
    let asaasAssinaturaId = a.asaasAssinaturaId;
    if (asaasAssinaturaId) {
      cobrancas = (await gw.atualizarAssinatura(asaasAssinaturaId, { valorCentavos, billingType, descricao })).cobrancas;
      if (gw.modo === "simulado") {
        await prisma.cobrancaFrivo.updateMany({ where: { assinaturaId: a.id, situacao: { in: ["PENDENTE", "VENCIDA"] } }, data: { valorCentavos, forma } });
      }
    } else {
      const noTeste = a.testeAte && (diasAteDiaCivil(a.testeAte, agora) ?? -1) >= 0;
      const primeiroVencimento = noTeste ? chaveDiaCivil(a.testeAte!) : chaveDiaCivil(hojeDiaCivil(agora));
      const criada = await gw.criarAssinatura({ clienteId, valorCentavos, billingType, primeiroVencimento, descricao, empresaId });
      asaasAssinaturaId = criada.id;
      cobrancas = criada.cobrancas;
    }
    a = await prisma.assinaturaFrivo.update({
      where: { id: a.id },
      data: { planoId: plano.id, valorCentavos, formaPagamento: forma, asaasAssinaturaId, situacao: "ATIVA" },
    });
    for (const c of cobrancas) await aplicarCobranca({ id: a.id, empresaId }, c);
  } catch (e) {
    if (e instanceof ErroAsaas) throw new ErroAssinatura(e.message, e.status);
    throw e;
  } finally {
    await prisma.assinaturaFrivo.update({ where: { id: a.id }, data: { assinandoEm: null } }).catch(() => undefined);
  }
  return telaDaAssinatura(empresaId, agora);
}

/* ───────────────────────── As faturas e os avisos ───────────────────────── */

const dataDoAsaas = (s: string | null | undefined) => (s ? diaCivilDeChave(s) : null);

/**
 * Grava a fatura como o Asaas diz que ela está (cria, se ainda não existe). `evento` = o aviso que trouxe (sem evento =
 * a conferência diária, só pelo status). A fatura paga não volta a "a vencer" por um aviso antigo (proximaSituacao).
 */
export async function aplicarCobranca(a: { id: string; empresaId: string }, c: CobrancaAsaas, evento = ""): Promise<SituacaoCobranca | null> {
  const existente = await prisma.cobrancaFrivo.findUnique({ where: { asaasCobrancaId: c.id } });
  // Uma cobrança de outra assinatura nunca muda por aqui (o id do Asaas é a chave; a assinatura confere)
  if (existente && existente.assinaturaId !== a.id) return null;
  const doAviso = situacaoDoAviso(evento, c.status, c.deleted === true);
  const nova = doAviso ? (existente ? proximaSituacao(existente.situacao, doAviso) : doAviso) : ((existente?.situacao as SituacaoCobranca) ?? "PENDENTE");
  const vencimento = dataDoAsaas(c.dueDate) ?? existente?.vencimento ?? hojeDiaCivil();
  const pagaEm = nova === "PAGA" ? (existente?.pagaEm ?? dataDoAsaas(c.paymentDate) ?? dataDoAsaas(c.confirmedDate) ?? new Date()) : null;
  const dados = {
    valorCentavos: Math.round((Number(c.value) || 0) * 100) || existente?.valorCentavos || 0,
    vencimento, situacao: nova, pagaEm,
    forma: formaDoBillingType(c.billingType) ?? existente?.forma ?? null,
    linkPagamento: c.invoiceUrl ?? existente?.linkPagamento ?? null,
  };
  const gravar = () => prisma.cobrancaFrivo.upsert({
    where: { asaasCobrancaId: c.id },
    create: { assinaturaId: a.id, empresaId: a.empresaId, asaasCobrancaId: c.id, ...dados },
    update: dados,
  });
  try { await gravar(); } catch (e) { if (P2002(e)) await gravar(); else throw e; } // dois avisos da mesma cobrança ao mesmo tempo
  if (nova === "PAGA") {
    await prisma.assinaturaFrivo.updateMany({ where: { id: a.id, primeiroPagamentoEm: null }, data: { primeiroPagamentoEm: pagaEm ?? new Date() } });
  }
  return nova;
}

export type ResultadoAviso = "aplicado" | "repetido" | "ignorado" | "desconhecido";

/**
 * Trata um aviso do Asaas (o token já conferido pela rota). O id do evento é único: o aviso repetido (o Asaas reenvia
 * até receber 200) não é aplicado de novo. Um aviso que falhou no meio fica sem `processadoEm` e é refeito no reenvio.
 */
export async function processarAviso(
  aviso: AvisoAsaasLido,
  /** Com o Asaas de verdade: relê a cobrança lá antes de aplicar (o corpo do aviso é um aviso, não a prova do pagamento) */
  conferir?: (id: string) => Promise<CobrancaAsaas | null>,
): Promise<{ resultado: ResultadoAviso; situacao?: SituacaoCobranca | null }> {
  // ON CONFLICT DO NOTHING: o repetido não vira erro (nem no log); 0 linhas = este evento já chegou antes
  const novo = await prisma.avisoAsaas.createMany({ data: [{ eventoId: aviso.id, tipo: aviso.evento, asaasCobrancaId: aviso.cobranca?.id ?? null }], skipDuplicates: true });
  if (!novo.count) {
    const ja = await prisma.avisoAsaas.findUnique({ where: { eventoId: aviso.id }, select: { processadoEm: true } });
    if (ja?.processadoEm) return { resultado: "repetido" };
  }
  const concluir = async (resultado: ResultadoAviso, situacao?: SituacaoCobranca | null) => {
    await prisma.avisoAsaas.update({ where: { eventoId: aviso.id }, data: { processadoEm: new Date(), resultado: situacao ? `${resultado}:${situacao}` : resultado } });
    return { resultado, situacao };
  };
  const c = aviso.cobranca;
  if (!c || !EVENTOS_DE_COBRANCA.has(aviso.evento)) return concluir("ignorado");
  const daCobranca = await prisma.cobrancaFrivo.findUnique({ where: { asaasCobrancaId: c.id }, select: { assinatura: { select: { id: true, empresaId: true } } } });
  const assinatura = daCobranca?.assinatura
    ?? (c.subscription ? await prisma.assinaturaFrivo.findUnique({ where: { asaasAssinaturaId: c.subscription }, select: { id: true, empresaId: true } }) : null);
  // Cobrança que não é de assinatura do Frivo (ex.: avulsa criada no painel do Asaas): registra e não mexe em nada
  if (!assinatura) return concluir("desconhecido");
  // A situação vem da cobrança relida no Asaas, quando há como reler; sumiu de lá = removida
  let atual = c;
  let evento = aviso.evento;
  if (conferir && evento !== "PAYMENT_DELETED") {
    const lida = await conferir(c.id);
    if (lida) { atual = { ...c, ...lida }; evento = ""; } else { atual = { ...c, deleted: true }; }
  }
  const situacao = await aplicarCobranca(assinatura, atual, evento);
  return concluir("aplicado", situacao);
}

/** Só na simulação: o "pagamento" (ou o vencimento) da fatura, pelo mesmo caminho do aviso do Asaas. */
export async function simularAviso(empresaId: string, cobrancaId: string, resultado: "PAGA" | "VENCIDA", agora: Date = new Date()) {
  if (modoAsaas() !== "simulado") throw new ErroAssinatura("Não encontrada.", 404);
  const c = await prisma.cobrancaFrivo.findFirst({ where: { asaasCobrancaId: cobrancaId, empresaId }, include: { assinatura: { select: { asaasAssinaturaId: true } } } });
  if (!c) throw new ErroAssinatura("Fatura não encontrada.", 404);
  const forma = (c.forma as FormaPagamento | null) ?? "PIX";
  return processarAviso({
    id: `sim_evt_${randomUUID()}`,
    evento: resultado === "PAGA" ? "PAYMENT_RECEIVED" : "PAYMENT_OVERDUE",
    cobranca: {
      id: c.asaasCobrancaId, subscription: c.assinatura.asaasAssinaturaId, value: c.valorCentavos / 100, dueDate: chaveDiaCivil(c.vencimento),
      status: resultado === "PAGA" ? "RECEIVED" : "OVERDUE", billingType: BILLING_TYPE[forma], invoiceUrl: c.linkPagamento ?? linkDaSimulacao(c.asaasCobrancaId),
      paymentDate: resultado === "PAGA" ? chaveDiaCivil(hojeDiaCivil(agora)) : null,
    },
  });
}

/** A fatura da simulação, da empresa da sessão (a página de pagamento simulada). */
export async function cobrancaDaSimulacao(empresaId: string, cobrancaId: string) {
  if (modoAsaas() !== "simulado") return null;
  const c = await prisma.cobrancaFrivo.findFirst({ where: { asaasCobrancaId: cobrancaId, empresaId } });
  return c ? { ...paraCobranca(c), asaasCobrancaId: c.asaasCobrancaId } : null;
}

/**
 * A conferência diária (cron), só com o Asaas de verdade: relê as faturas de cada assinatura e corrige o que um aviso
 * perdido deixou para trás (ex.: a fatura paga cujo aviso não chegou, que deixaria a empresa em atraso sem estar).
 */
export async function conferirAssinaturas(): Promise<{ modo: ModoAsaas; assinaturas: number; faturas: number; falhas: number }> {
  const gw = gatewayAsaas();
  const modo = modoAsaas();
  if (!gw || gw.modo !== "real") return { modo, assinaturas: 0, faturas: 0, falhas: 0 };
  const lista = await prisma.assinaturaFrivo.findMany({ where: { asaasAssinaturaId: { not: null }, situacao: { not: "ISENTA" } }, select: { id: true, empresaId: true, asaasAssinaturaId: true } });
  let faturas = 0, falhas = 0;
  for (const a of lista) {
    try {
      for (const c of await gw.cobrancasDaAssinatura(a.asaasAssinaturaId!)) { await aplicarCobranca(a, c); faturas++; }
    } catch (e) {
      falhas++;
      console.error("[assinatura] conferência da assinatura falhou", a.id, e instanceof Error ? e.message : e);
    }
  }
  return { modo, assinaturas: lista.length, faturas, falhas };
}

/* ───────────────────────── O painel do dono do Frivo ───────────────────────── */

export interface LinhaPainel {
  empresaId: string;
  nome: string;
  cnpj: string;
  ativa: boolean;
  fase: EstadoDoAcesso["fase"];
  rotulo: string;
  planoNome: string | null;
  valorCentavos: number | null;
  formaPagamento: string | null;
  testeAte: string | null;
  proximoVencimento: string | null;
  diasAtraso: number;
}

export async function painelDoDono(agora: Date = new Date()) {
  const [empresas, planos] = await Promise.all([
    prisma.empresa.findMany({
      orderBy: { nome: "asc" },
      select: {
        id: true, nome: true, nomeFantasia: true, cnpj: true, ativo: true,
        assinaturaFrivo: {
          select: {
            situacao: true, testeAte: true, primeiroPagamentoEm: true, valorCentavos: true, formaPagamento: true, plano: { select: { nome: true } },
            cobrancas: { where: { situacao: { in: ["PENDENTE", "VENCIDA"] } }, orderBy: { vencimento: "asc" }, select: { situacao: true, vencimento: true } },
          },
        },
      },
    }),
    listarPlanos(),
  ]);
  const linhas: LinhaPainel[] = empresas.map((e) => {
    const a = e.assinaturaFrivo;
    const estado = estadoDe(a, a?.cobrancas ?? [], agora);
    return {
      empresaId: e.id, nome: e.nomeFantasia || e.nome, cnpj: e.cnpj, ativa: e.ativo, fase: estado.fase, rotulo: rotuloDaFase(estado.fase),
      planoNome: a?.plano?.nome ?? null, valorCentavos: a?.valorCentavos ?? null, formaPagamento: a?.formaPagamento ?? null,
      testeAte: a?.testeAte ? chaveDiaCivil(a.testeAte) : null,
      proximoVencimento: a?.cobrancas[0] ? chaveDiaCivil(a.cobrancas[0].vencimento) : null, diasAtraso: estado.diasAtraso,
    };
  });
  // Receita recorrente por mês: as assinaturas pagantes (fora do teste e das isentas), em dia ou em atraso
  // (só quem assinou: o teste que acabou sem assinar fica em atraso, mas não é receita)
  const pagantes = linhas.filter((l) => l.formaPagamento && (l.fase === "EM_DIA" || l.fase === "CARENCIA" || l.fase === "LEITURA"));
  const resumo = {
    mrrCentavos: pagantes.reduce((s, l) => s + (l.valorCentavos ?? 0), 0),
    pagantes: pagantes.length,
    emTeste: linhas.filter((l) => l.fase === "TESTE").length,
    emAtraso: linhas.filter((l) => l.fase === "CARENCIA" || l.fase === "LEITURA").length,
    somenteLeitura: linhas.filter((l) => l.fase === "LEITURA").length,
    isentas: linhas.filter((l) => l.fase === "ISENTA").length,
  };
  return { modo: modoAsaas(), planos, linhas, resumo };
}

export type AcaoDoDono = "isentar" | "tirar-isencao" | "iniciar-teste";

/**
 * O dono do Frivo isenta uma empresa (ex.: a Termofrio), tira a isenção ou dá um teste grátis a quem ainda não assinou.
 * Nenhuma das três apaga nada: as faturas e a assinatura no Asaas ficam como estão.
 */
export async function acaoDoDono(empresaId: string, acao: unknown, planoId: unknown, agora: Date = new Date()) {
  const empresa = await prisma.empresa.findUnique({ where: { id: empresaId }, select: { id: true } });
  if (!empresa) throw new ErroAssinatura("Empresa não encontrada.", 404);
  const a = await prisma.assinaturaFrivo.findUnique({ where: { empresaId } });
  if (acao === "isentar") {
    await prisma.assinaturaFrivo.upsert({ where: { empresaId }, create: { empresaId, situacao: "ISENTA" }, update: { situacao: "ISENTA" } });
  } else if (acao === "tirar-isencao") {
    if (a?.situacao !== "ISENTA") throw new ErroAssinatura("A empresa não é isenta.", 409);
    await prisma.assinaturaFrivo.update({ where: { empresaId }, data: { situacao: "ATIVA" } });
  } else if (acao === "iniciar-teste") {
    if (a?.asaasAssinaturaId) throw new ErroAssinatura("A empresa já assinou.", 409);
    if (a?.situacao === "ISENTA") throw new ErroAssinatura("Tire a isenção antes.", 409);
    const plano = await planoParaContratar(planoId);
    if (plano.diasTeste < 1) throw new ErroAssinatura("Este plano não tem teste grátis.", 409);
    const dados = { planoId: plano.id, situacao: "TESTE", valorCentavos: plano.valorCentavos, testeAte: hojeDiaCivil(agora, plano.diasTeste - 1) };
    await prisma.assinaturaFrivo.upsert({ where: { empresaId }, create: { empresaId, ...dados }, update: dados });
  } else {
    throw new ErroAssinatura("Ação inválida.", 400);
  }
  return painelDoDono(agora);
}
