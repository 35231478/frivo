/**
 * Nota fiscal da mensalidade do Frivo, automática pelo Asaas: o servidor (banco + Asaas). As regras puras estão em
 * ./nota-regras; a conversa com o Asaas, em ./asaas.
 *
 *  - Nasce desligada e em branco. Só o dono do Frivo configura e liga (Admin › Assinaturas › Nota fiscal), e só com tudo
 *    preenchido e a chave do Asaas no ar. Sem a chave, nada aqui chama o Asaas;
 *  - ligada, cada assinatura do Asaas recebe a emissão automática (depois do pagamento). A falha nunca impede assinar nem
 *    pagar: fica gravada, aparece ao dono e a rotina diária tenta de novo;
 *  - a situação de cada nota vem do Asaas (aviso, conferência diária). O motivo da recusa só aparece ao dono;
 *  - a empresa só vê a nota das próprias faturas (./faturamento).
 */
import { createHash, randomUUID } from "node:crypto";
import { Prisma, type NotaFrivoConfig } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { chaveDiaCivil, hojeDiaCivil } from "@/lib/fuso";
import { ErroAsaas, gatewayAsaas, linkDaSimulacao, modoAsaas, type GatewayAsaas, type ModoAsaas } from "@/lib/assinatura/asaas";
import { registrarEvento } from "@/lib/assinatura/cupons-servidor";
import { ErroAssinatura } from "@/lib/assinatura/erro";
import {
  CONFIG_NOTA_VAZIA, MOTIVO_ESTORNADA, MOTIVO_SEM_DETALHE, MOTIVO_SEM_NOTA, corpoDaConfiguracao, corpoDaCorrecao, corpoDaNotaAvulsa, faltasDaNota,
  lerConfigNota, notaSubstitui, notaValendo, servicoMudou, situacaoDaNota, type CampoNota, type ConfigNota, type NotaLida, type SituacaoNota,
} from "@/lib/assinatura/nota-regras";

/** O SQL da nota (2027-07-13_nota_da_mensalidade) ainda não foi aplicado: tudo segue como antes, sem nota automática. */
const semTabela = (e: unknown) => e instanceof Prisma.PrismaClientKnownRequestError && (e.code === "P2021" || e.code === "P2022");
export const MSG_FALTA_SQL_NOTA = "Falta aplicar o SQL da nota fiscal. Nada foi salvo.";
const MSG_SEM_CHAVE = "Falta a chave do Asaas. A nota automática não liga sem ela.";

const numero = (d: Prisma.Decimal | null) => (d === null ? null : Number(d));
const paraConfig = (c: NotaFrivoConfig | null): ConfigNota => (!c ? CONFIG_NOTA_VAZIA : {
  servicoNome: c.servicoNome, servicoId: c.servicoId, servicoCodigo: c.servicoCodigo, codigoNacional: c.codigoNacional,
  regime: c.regime === "SIMPLES" || c.regime === "NORMAL" ? c.regime : null, aliquotaIss: numero(c.aliquotaIss), issRetido: c.issRetido,
  retencaoPis: numero(c.retencaoPis), retencaoCofins: numero(c.retencaoCofins), retencaoCsll: numero(c.retencaoCsll), retencaoInss: numero(c.retencaoInss), retencaoIr: numero(c.retencaoIr),
  pisCofinsSituacao: c.pisCofinsSituacao, operacaoPis: numero(c.operacaoPis), operacaoCofins: numero(c.operacaoCofins),
  codigoNbs: c.codigoNbs, ibsCbsSituacao: c.ibsCbsSituacao, ibsCbsClassificacao: c.ibsCbsClassificacao, indicadorOperacao: c.indicadorOperacao, observacoes: c.observacoes,
});

interface ConfigLida { config: ConfigNota; ligada: boolean; ligadaEm: Date | null; faltaSql: boolean; atualizadoEm: Date | null; atualizadoPor: string | null }
async function lerConfig(): Promise<ConfigLida> {
  try {
    const c = await prisma.notaFrivoConfig.findUnique({ where: { id: 1 } });
    return { config: paraConfig(c), ligada: c?.ligada ?? false, ligadaEm: c?.ligadaEm ?? null, faltaSql: false, atualizadoEm: c?.atualizadoEm ?? null, atualizadoPor: c?.atualizadoPor ?? null };
  } catch (e) {
    if (!semTabela(e)) throw e;
    return { config: CONFIG_NOTA_VAZIA, ligada: false, ligadaEm: null, faltaSql: true, atualizadoEm: null, atualizadoPor: null };
  }
}

/** A versão da configuração: muda com qualquer campo que vai para o Asaas. */
const versaoDe = (c: ConfigNota) => createHash("sha256").update(JSON.stringify(corpoDaConfiguracao(c))).digest("hex").slice(0, 32);
const textoDoErro = (e: unknown) => (e instanceof ErroAsaas ? e.message : "Não foi possível falar com o Asaas. Tente de novo.").slice(0, 500);
const hojeBR = () => chaveDiaCivil(hojeDiaCivil());

/* ───────────────────────── A emissão automática em cada assinatura ───────────────────────── */

type Alvo = { empresaId: string; asaasAssinaturaId: string };
const alvosAtivos = async (): Promise<Alvo[]> =>
  (await prisma.assinaturaFrivo.findMany({
    where: { asaasAssinaturaId: { not: null }, situacao: { notIn: ["ISENTA", "CANCELADA"] } }, select: { empresaId: true, asaasAssinaturaId: true },
  })).map((a) => ({ empresaId: a.empresaId, asaasAssinaturaId: a.asaasAssinaturaId! }));

const marcar = (a: Alvo, dados: { versao?: string | null; erro: string | null }) => prisma.notaFrivoAssinatura.upsert({
  where: { asaasAssinaturaId: a.asaasAssinaturaId }, create: { ...a, ...dados }, update: dados,
});

/** Liga (ou atualiza) a emissão automática numa assinatura. Devolve se deu certo; a falha fica gravada para o dono. */
async function ligarNa(gw: GatewayAsaas, a: Alvo, c: ConfigNota, versao: string): Promise<boolean> {
  try {
    await gw.configurarNotas(a.asaasAssinaturaId, corpoDaConfiguracao(c));
    await marcar(a, { versao, erro: null });
    return true;
  } catch (e) {
    console.error("[assinatura] nota automática não configurada", a.empresaId, e instanceof Error ? e.message : e);
    await marcar(a, { erro: textoDoErro(e) });
    return false;
  }
}

async function desligarNa(gw: GatewayAsaas, a: Alvo): Promise<boolean> {
  try {
    await gw.removerNotas(a.asaasAssinaturaId);
    await marcar(a, { versao: null, erro: null });
    return true;
  } catch (e) {
    console.error("[assinatura] nota automática não desligada", a.empresaId, e instanceof Error ? e.message : e);
    await marcar(a, { erro: textoDoErro(e) });
    return false;
  }
}

/** De 5 em 5, sem parar na falha de uma. Devolve quantas falharam. */
async function emLotes<T>(itens: T[], fn: (x: T) => Promise<boolean>): Promise<number> {
  let falhas = 0;
  for (let i = 0; i < itens.length; i += 5) falhas += (await Promise.all(itens.slice(i, i + 5).map(fn))).filter((ok) => !ok).length;
  return falhas;
}

/** Deixa as assinaturas como a configuração manda: as que faltam (ou estão com a versão antiga) quando ligada; nenhuma quando desligada. */
async function acertarAssinaturas(gw: GatewayAsaas, lida: Pick<ConfigLida, "config" | "ligada">): Promise<number> {
  const marcas = await prisma.notaFrivoAssinatura.findMany();
  if (!lida.ligada) return emLotes(marcas.filter((m) => m.versao !== null), (m) => desligarNa(gw, m));
  const versao = versaoDe(lida.config);
  const emDia = new Set(marcas.filter((m) => m.versao === versao && !m.erro).map((m) => m.asaasAssinaturaId));
  return emLotes((await alvosAtivos()).filter((a) => !emDia.has(a.asaasAssinaturaId)), (a) => ligarNa(gw, a, lida.config, versao));
}

/** A empresa assinou (ou voltou): a assinatura nova do Asaas nasce com a nota automática. Nunca impede assinar. */
export async function prepararNotaDaAssinatura(empresaId: string, asaasAssinaturaId: string): Promise<void> {
  try {
    const lida = await lerConfig();
    const gw = lida.ligada ? gatewayAsaas() : null;
    if (!gw || faltasDaNota(lida.config).length) return;
    const versao = versaoDe(lida.config);
    const marca = await prisma.notaFrivoAssinatura.findUnique({ where: { asaasAssinaturaId } });
    if (marca?.versao === versao && !marca.erro) return;
    await ligarNa(gw, { empresaId, asaasAssinaturaId }, lida.config, versao);
  } catch (e) {
    console.error("[assinatura] nota automática da assinatura nova", empresaId, e instanceof Error ? e.message : e);
  }
}

/* ───────────────────────── A situação de cada nota ───────────────────────── */

/**
 * Grava a nota de uma fatura como o Asaas diz que ela está. false = a cobrança não é de fatura do Frivo (ou a nota já foi
 * trocada por outra que vale mais).
 */
export async function aplicarNota(n: NotaLida): Promise<boolean> {
  if (!n.cobrancaId) return false;
  const c = await prisma.cobrancaFrivo.findUnique({ where: { asaasCobrancaId: n.cobrancaId }, select: { id: true, empresaId: true, nota: true } });
  if (!c) return false;
  const situacao = situacaoDaNota(n.status);
  if (!notaSubstitui(c.nota, { id: n.id, situacao })) return false;
  const mesma = c.nota?.asaasNotaId === n.id;
  const dados = {
    asaasNotaId: n.id, situacao,
    numero: n.numero ?? (mesma ? c.nota!.numero : null), pdfUrl: n.pdfUrl ?? (mesma ? c.nota!.pdfUrl : null), xmlUrl: n.xmlUrl ?? (mesma ? c.nota!.xmlUrl : null),
    motivo: situacao === "RECUSADA" ? n.motivo ?? MOTIVO_SEM_DETALHE : null,
    emitidaEm: notaValendo(situacao) ? (mesma ? c.nota!.emitidaEm : null) ?? new Date() : null,
  };
  // A que não mudou não é regravada (a conferência diária relê todas)
  if (mesma && c.nota!.situacao === situacao && c.nota!.numero === dados.numero && c.nota!.pdfUrl === dados.pdfUrl && c.nota!.xmlUrl === dados.xmlUrl && c.nota!.motivo === dados.motivo) return true;
  const gravar = () => prisma.notaFrivo.upsert({ where: { cobrancaId: c.id }, create: { empresaId: c.empresaId, cobrancaId: c.id, ...dados }, update: dados });
  try { await gravar(); } catch (e) { // dois avisos da mesma nota ao mesmo tempo
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") await gravar(); else throw e;
  }
  if (!mesma || c.nota!.situacao !== situacao) {
    if (situacao === "EMITIDA") await registrarEvento(prisma, c.empresaId, "NOTA_FISCAL", `Nota fiscal${dados.numero ? ` nº ${dados.numero}` : ""} emitida.`);
    if (situacao === "RECUSADA") await registrarEvento(prisma, c.empresaId, "NOTA_FISCAL", "Nota fiscal recusada.");
    if (situacao === "CANCELADA" && mesma && notaValendo(c.nota!.situacao)) await registrarEvento(prisma, c.empresaId, "NOTA_FISCAL", `Nota fiscal${dados.numero ? ` nº ${dados.numero}` : ""} cancelada.`);
  }
  return true;
}

/** O aviso da nota (INVOICE_*), sem derrubar o webhook enquanto o SQL não foi aplicado. */
export async function aplicarAvisoDeNota(n: NotaLida): Promise<"aplicado" | "desconhecido" | "ignorado"> {
  try {
    return (await aplicarNota(n)) ? "aplicado" : "desconhecido";
  } catch (e) {
    if (semTabela(e)) return "ignorado";
    throw e;
  }
}

/**
 * A conferência diária, só com o Asaas de verdade: acerta a emissão automática nas assinaturas e relê as notas, para o
 * aviso perdido não deixar nota emitida sem aparecer nem recusa sem o dono saber.
 */
export async function conferirNotas(): Promise<{ notasLidas: number; notasFalhas: number }> {
  const gw = gatewayAsaas();
  if (!gw || gw.modo !== "real") return { notasLidas: 0, notasFalhas: 0 };
  const lida = await lerConfig();
  if (lida.faltaSql) return { notasLidas: 0, notasFalhas: 0 };
  let notasLidas = 0;
  let notasFalhas = await acertarAssinaturas(gw, lida);
  const conferir = async (fn: () => Promise<NotaLida[]>) => {
    try {
      for (const n of await fn()) { await aplicarNota(n); notasLidas++; }
      return true;
    } catch (e) {
      console.error("[assinatura] conferência da nota fiscal falhou", e instanceof Error ? e.message : e);
      return false;
    }
  };
  const vistas = new Set<string>();
  if (lida.ligada) notasFalhas += await emLotes(await alvosAtivos(), (a) => conferir(async () => { const l = await gw.notasDaAssinatura(a.asaasAssinaturaId); l.forEach((n) => vistas.add(n.id)); return l; }));
  // As que ainda não terminaram, uma a uma: a assinatura cancelada (ou a nota desligada) não está na lista de cima
  const abertas = await prisma.notaFrivo.findMany({ where: { asaasNotaId: { not: null }, situacao: { in: ["AGENDADA", "PROCESSANDO", "CANCELANDO", "RECUSADA"] } }, select: { asaasNotaId: true } });
  notasFalhas += await emLotes(abertas.filter((n) => !vistas.has(n.asaasNotaId!)), (n) => conferir(async () => { const l = await gw.nota(n.asaasNotaId!); return l ? [l] : []; }));
  return { notasLidas, notasFalhas };
}

/* ───────────────────────── O painel do dono ───────────────────────── */

export interface NotaPendente {
  cobrancaId: string;
  empresaNome: string;
  vencimento: string;
  valorCentavos: number;
  tipo: "RECUSADA" | "SEM_NOTA" | "ESTORNADA";
  motivo: string;
  tentativas: number;
}
export interface PainelNota {
  modo: ModoAsaas;
  faltaSql: boolean;
  ligada: boolean;
  config: ConfigNota;
  faltas: { campo: CampoNota; rotulo: string }[];
  atualizadoEm: string | null;
  atualizadoPor: string | null;
  pendentes: NotaPendente[];
  /** As assinaturas em que o Asaas recusou a emissão automática. */
  assinaturasComErro: { empresaId: string; empresaNome: string; erro: string }[];
  emitidas: number;
}

/** As faturas que pedem atenção: nota recusada, paga sem nota (com a emissão ligada) e estornada com a nota emitida. */
async function pendentes(lida: ConfigLida): Promise<NotaPendente[]> {
  const desde = lida.ligada && lida.ligadaEm ? new Date(`${chaveDiaCivil(lida.ligadaEm)}T00:00:00.000Z`) : null;
  const linhas = await prisma.cobrancaFrivo.findMany({
    where: {
      OR: [
        { nota: { situacao: { in: ["RECUSADA", "SEM_NOTA"] } } },
        { situacao: "ESTORNADA", nota: { situacao: "EMITIDA" } },
        // Paga há mais de um dia e sem nota: o Asaas não agendou (a emissão leva minutos). A cancelada depois de emitida foi decisão de alguém
        ...(desde ? [{ situacao: "PAGA", pagaEm: { gte: desde, lt: hojeDiaCivil() }, OR: [{ nota: null }, { nota: { situacao: "CANCELADA", numero: null } }] }] : []),
      ],
    },
    orderBy: { vencimento: "desc" }, take: 200,
    select: {
      id: true, situacao: true, vencimento: true, valorCentavos: true, nota: { select: { situacao: true, motivo: true, tentativas: true } },
      assinatura: { select: { empresa: { select: { nome: true, nomeFantasia: true } } } },
    },
  });
  return linhas.map((l) => {
    const tipo = l.nota?.situacao === "RECUSADA" ? "RECUSADA" : l.nota?.situacao === "EMITIDA" ? "ESTORNADA" : "SEM_NOTA";
    const e = l.assinatura.empresa;
    return {
      cobrancaId: l.id, empresaNome: e.nomeFantasia || e.nome, vencimento: chaveDiaCivil(l.vencimento), valorCentavos: l.valorCentavos, tipo,
      motivo: tipo === "RECUSADA" ? l.nota!.motivo ?? MOTIVO_SEM_DETALHE : tipo === "ESTORNADA" ? MOTIVO_ESTORNADA : l.nota?.motivo ?? MOTIVO_SEM_NOTA,
      tentativas: l.nota?.tentativas ?? 0,
    };
  });
}

export async function painelDaNota(): Promise<PainelNota> {
  const lida = await lerConfig();
  const base = {
    modo: modoAsaas(), faltaSql: lida.faltaSql, ligada: lida.ligada, config: lida.config, faltas: faltasDaNota(lida.config),
    atualizadoEm: lida.atualizadoEm?.toISOString() ?? null, atualizadoPor: lida.atualizadoPor,
  };
  if (lida.faltaSql) return { ...base, pendentes: [], assinaturasComErro: [], emitidas: 0 };
  const [lista, erros, emitidas] = await Promise.all([
    pendentes(lida),
    prisma.notaFrivoAssinatura.findMany({ where: { erro: { not: null } } }),
    prisma.notaFrivo.count({ where: { situacao: "EMITIDA" } }),
  ]);
  // Só as assinaturas que ainda existem: a cancelada não tem mais o que configurar
  const vivas = new Map((erros.length ? await prisma.assinaturaFrivo.findMany({
    where: { asaasAssinaturaId: { in: erros.map((e) => e.asaasAssinaturaId) } }, select: { asaasAssinaturaId: true, empresa: { select: { nome: true, nomeFantasia: true } } },
  }) : []).map((a) => [a.asaasAssinaturaId, a.empresa.nomeFantasia || a.empresa.nome]));
  return {
    ...base, pendentes: lista, emitidas,
    assinaturasComErro: erros.filter((e) => vivas.has(e.asaasAssinaturaId)).map((e) => ({ empresaId: e.empresaId, empresaNome: vivas.get(e.asaasAssinaturaId)!, erro: e.erro! })),
  };
}

/** Quantas faturas e assinaturas com problema na nota, para o aviso no resumo do painel. */
export async function contarNotasComProblema(): Promise<number> {
  try {
    const p = await painelDaNota();
    return p.pendentes.length + p.assinaturasComErro.length;
  } catch (e) {
    if (semTabela(e)) return 0;
    throw e;
  }
}

/** Grava a configuração. Com a emissão ligada, ela não pode ficar incompleta, e a mudança vai para as assinaturas na hora. */
export async function salvarConfigNota(corpo: unknown, autorNome: string | null) {
  const lido = lerConfigNota(corpo);
  if (!lido.ok) return { ok: false as const, erros: lido.erros };
  const antes = await lerConfig();
  if (antes.faltaSql) throw new ErroAssinatura(MSG_FALTA_SQL_NOTA, 409);
  const faltas = faltasDaNota(lido.dados);
  if (antes.ligada && faltas.length) {
    return { ok: false as const, erros: Object.fromEntries(faltas.map((f) => [f.campo, "Obrigatório com a nota ligada."])) as Partial<Record<CampoNota, string>> };
  }
  const dados = { ...lido.dados, atualizadoPor: autorNome?.slice(0, 120) ?? null };
  await prisma.notaFrivoConfig.upsert({ where: { id: 1 }, create: { id: 1, ...dados }, update: dados });
  const gw = antes.ligada ? gatewayAsaas() : null;
  if (gw) await acertarAssinaturas(gw, { config: lido.dados, ligada: true });
  return { ok: true as const, painel: await painelDaNota() };
}

/** Liga ou desliga a emissão automática. Ligar: só completa e com a chave do Asaas. Desligar: o Asaas cancela as agendadas. */
export async function ligarNota(ligar: boolean, autorNome: string | null): Promise<PainelNota> {
  const lida = await lerConfig();
  if (lida.faltaSql) throw new ErroAssinatura(MSG_FALTA_SQL_NOTA, 409);
  const gw = gatewayAsaas();
  if (ligar) {
    if (!gw) throw new ErroAssinatura(MSG_SEM_CHAVE, 409);
    const faltas = faltasDaNota(lida.config);
    if (faltas.length) throw new ErroAssinatura(`Falta preencher: ${faltas.map((f) => f.rotulo).join(", ")}.`, 409);
  }
  if (ligar !== lida.ligada) {
    await prisma.notaFrivoConfig.update({ where: { id: 1 }, data: { ligada: ligar, ...(ligar ? { ligadaEm: new Date() } : {}), atualizadoPor: autorNome?.slice(0, 120) ?? null } });
  }
  if (gw) await acertarAssinaturas(gw, { config: lida.config, ligada: ligar });
  return painelDaNota();
}

/** Busca na lista de serviços da prefeitura (no Asaas). Só com a chave: sem ela, nada chama o Asaas. */
export async function buscarServicos(texto: string): Promise<{ servicos: { id: string; descricao: string }[] }> {
  const busca = texto.trim().slice(0, 80);
  if (busca.length < 3) throw new ErroAssinatura("Digite ao menos 3 letras do serviço.", 400);
  const gw = gatewayAsaas();
  if (!gw) throw new ErroAssinatura("Falta a chave do Asaas para consultar a lista da prefeitura.", 409);
  try {
    return { servicos: await gw.servicosMunicipais(busca) };
  } catch (e) {
    if (e instanceof ErroAsaas) throw new ErroAssinatura(e.message, e.status);
    throw e;
  }
}

/** Reenvia a configuração às assinaturas em que o Asaas recusou. */
export async function reenviarConfigNota(): Promise<PainelNota> {
  const gw = gatewayAsaas();
  if (!gw) throw new ErroAssinatura(MSG_SEM_CHAVE, 409);
  const lida = await lerConfig();
  if (lida.faltaSql) throw new ErroAssinatura(MSG_FALTA_SQL_NOTA, 409);
  await acertarAssinaturas(gw, lida);
  return painelDaNota();
}

/** A trava do "Tentar de novo": dois cliques (ou duas abas) não pedem duas notas da mesma fatura. */
const TRAVA_MS = 60_000;

/**
 * Tentar de novo, com a configuração de agora: a nota recusada é corrigida e reenviada; a fatura paga que ficou sem nota
 * (ou cuja nota tem o serviço errado, que o Asaas não deixa trocar) ganha uma nova. Antes, relê o Asaas: a nota que saiu
 * nesse meio-tempo só é gravada, nunca emitida em dobro.
 */
export async function tentarNotaDeNovo(cobrancaId: unknown, autorNome: string | null): Promise<PainelNota> {
  if (typeof cobrancaId !== "string" || !cobrancaId) throw new ErroAssinatura("Fatura não encontrada. Atualize a página.", 404);
  const gw = gatewayAsaas();
  if (!gw) throw new ErroAssinatura(MSG_SEM_CHAVE, 409);
  const lida = await lerConfig();
  if (lida.faltaSql) throw new ErroAssinatura(MSG_FALTA_SQL_NOTA, 409);
  const faltas = faltasDaNota(lida.config);
  if (faltas.length) throw new ErroAssinatura(`Falta preencher: ${faltas.map((f) => f.rotulo).join(", ")}.`, 409);
  const c = await prisma.cobrancaFrivo.findUnique({ where: { id: cobrancaId }, include: { nota: true } });
  if (!c) throw new ErroAssinatura("Fatura não encontrada. Atualize a página.", 404);
  if (c.situacao !== "PAGA") throw new ErroAssinatura("A nota só sai de fatura paga.", 409);
  if (c.nota && !["RECUSADA", "SEM_NOTA"].includes(c.nota.situacao) && !(c.nota.situacao === "CANCELADA" && !c.nota.numero)) {
    throw new ErroAssinatura(c.nota.situacao === "EMITIDA" ? "A nota desta fatura já foi emitida." : "A nota desta fatura está em andamento.", 409);
  }

  await prisma.notaFrivo.createMany({ data: [{ empresaId: c.empresaId, cobrancaId: c.id, situacao: "SEM_NOTA" satisfies SituacaoNota }], skipDuplicates: true });
  const agora = new Date();
  const peguei = await prisma.notaFrivo.updateMany({
    where: { cobrancaId: c.id, OR: [{ tentandoEm: null }, { tentandoEm: { lt: new Date(agora.getTime() - TRAVA_MS) } }] },
    data: { tentandoEm: agora, tentativas: { increment: 1 } },
  });
  if (!peguei.count) throw new ErroAssinatura("Já há uma tentativa em andamento. Aguarde um minuto.", 409);
  try {
    await registrarEvento(prisma, c.empresaId, "NOTA_FISCAL", "Nova tentativa de emitir a nota fiscal.", autorNome);
    if (gw.modo === "simulado") await simularNota({ asaasCobrancaId: c.asaasCobrancaId, notaId: c.nota?.asaasNotaId ?? null }, "EMITIDA");
    else await pedirNota(gw, lida.config, c);
  } catch (e) {
    if (!(e instanceof ErroAsaas)) throw e;
    // A recusa na hora fica como motivo, na mesma linha
    await prisma.notaFrivo.updateMany({ where: { cobrancaId: c.id, situacao: { in: ["RECUSADA", "SEM_NOTA", "CANCELADA"] } }, data: { motivo: textoDoErro(e) } });
    throw new ErroAssinatura(e.message, e.status);
  } finally {
    await prisma.notaFrivo.updateMany({ where: { cobrancaId: c.id }, data: { tentandoEm: null } }).catch(() => undefined);
  }
  return painelDaNota();
}

async function pedirNota(gw: GatewayAsaas, config: ConfigNota, c: { asaasCobrancaId: string; valorCentavos: number }) {
  const noAsaas = await gw.notasDaCobranca(c.asaasCobrancaId);
  for (const n of noAsaas) await aplicarNota(n);
  // Já saiu (ou está saindo): o que faltava era o aviso
  if (noAsaas.some((n) => !["RECUSADA", "CANCELADA"].includes(situacaoDaNota(n.status)))) return;
  const recusada = noAsaas.find((n) => situacaoDaNota(n.status) === "RECUSADA");
  if (recusada && !servicoMudou(config, recusada)) {
    await gw.reemitirNota(recusada.id, corpoDaCorrecao(config, hojeBR()));
    const n = await gw.nota(recusada.id);
    if (n) await aplicarNota(n);
    return;
  }
  const criada = await gw.criarNota(corpoDaNotaAvulsa(config, c, hojeBR()));
  if (criada) await aplicarNota((await gw.nota(criada.id).catch(() => null)) ?? { ...criada, cobrancaId: criada.cobrancaId ?? c.asaasCobrancaId });
}

/* ───────────────────────── Só na simulação ───────────────────────── */

/** A nota simulada (sem a chave do Asaas, fora de produção), pelo mesmo caminho da nota de verdade. */
export async function simularNota(c: { asaasCobrancaId: string; notaId?: string | null }, resultado: "EMITIDA" | "RECUSADA") {
  if (modoAsaas() !== "simulado") throw new ErroAssinatura("Registro não encontrado. Atualize a página.", 404);
  const id = c.notaId ?? `sim_inv_${randomUUID().slice(0, 12)}`;
  await aplicarNota({
    id, cobrancaId: c.asaasCobrancaId, status: resultado === "EMITIDA" ? "AUTHORIZED" : "ERROR", numero: resultado === "EMITIDA" ? String(Date.now()).slice(-6) : null,
    pdfUrl: resultado === "EMITIDA" ? linkDaSimulacao(c.asaasCobrancaId) : null, xmlUrl: null,
    motivo: resultado === "RECUSADA" ? "Recusa simulada: código do serviço fora da lista da prefeitura." : null, servicoId: null, servicoCodigo: null, codigoNacional: null,
  });
}

/** Na simulação, o pagamento emite (ou recusa) a nota quando a emissão automática está ligada. */
export async function notaDoPagamentoSimulado(asaasCobrancaId: string, recusar: boolean) {
  const lida = await lerConfig();
  if (lida.ligada && !faltasDaNota(lida.config).length) await simularNota({ asaasCobrancaId }, recusar ? "RECUSADA" : "EMITIDA");
}
export const notaAutomaticaLigada = async () => (await lerConfig()).ligada;
