/**
 * Cupons da assinatura do Frivo: o servidor (banco). As regras puras estão em ./cupons.
 *
 * O dono do Frivo cria, edita, pausa e exclui (só sem uso). A empresa confere (a prévia com o preço cheio, o desconto e
 * até quando vale) e usa no teste, na assinatura ou depois. O uso é contado no próprio UPDATE do cupom, com o limite na
 * condição: dois cadastros ao mesmo tempo esperam um pelo outro no banco e o segundo vê o limite já atingido.
 * Uma vez por CNPJ (índice único cupom + CNPJ). Um cupom por empresa. Também guarda o histórico da assinatura.
 */
import { Prisma, type AssinaturaFrivo } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { digitos } from "@/lib/documento";
import { chaveDiaCivil, diaCivilDeChave, hojeDiaCivil } from "@/lib/fuso";
import { ErroAssinatura } from "@/lib/assinatura/erro";
import { planoContratavel } from "@/lib/assinatura/regras";
import {
  MSG_CUPOM_NAO_ENCONTRADO, MSG_FATURA_MINIMA, VALOR_MINIMO_FATURA_CENTAVOS, lerCupom, motivoDoCupom, msgCupomJaUsadoCnpj,
  msgCupomOutroPlano, msgCupomPrimeiraContratacao, msgJaTemCupom, normalizarCodigo, previaDoPlano, resumoDoCupom, somarDias,
  temDescontoNaFatura, valorComDesconto,
  type CupomTela, type PreviaPlano, type TermosCupom, type TipoDesconto,
} from "@/lib/assinatura/cupons";

type Db = Prisma.TransactionClient | typeof prisma;

const P2002 = (e: unknown) => e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002";
const P2003 = (e: unknown) => e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2003";

/* ───────────────────────── O histórico da assinatura ───────────────────────── */

export type TipoEvento = "TESTE" | "ASSINATURA" | "TROCA_PLANO" | "FORMA" | "CUPOM" | "PRORROGACAO" | "ISENCAO" | "DESCONTO_FIM" | "REAJUSTE" | "CANCELAMENTO" | "FATURAMENTO" | "NOTA_FISCAL" | "LIMITE_IA";

export async function registrarEvento(db: Db, empresaId: string, tipo: TipoEvento, descricao: string, autorNome: string | null = null) {
  await db.assinaturaFrivoEvento.create({ data: { empresaId, tipo, descricao: descricao.slice(0, 500), autorNome: autorNome?.slice(0, 120) ?? null } });
}

export interface EventoTela { id: string; tipo: string; descricao: string; autorNome: string | null; criadoEm: string }

export async function historicoDaEmpresa(empresaId: string): Promise<EventoTela[]> {
  const ev = await prisma.assinaturaFrivoEvento.findMany({ where: { empresaId }, orderBy: [{ criadoEm: "desc" }, { id: "desc" }], take: 100 });
  return ev.map((e) => ({ id: e.id, tipo: e.tipo, descricao: e.descricao, autorNome: e.autorNome, criadoEm: e.criadoEm.toISOString() }));
}

/* ───────────────────────── O cadastro (painel do dono) ───────────────────────── */

const comPlano = { plano: { select: { nome: true } } } as const;
type CupomDoBanco = Prisma.CupomFrivoGetPayload<{ include: typeof comPlano }>;

export const paraCupom = (c: CupomDoBanco): CupomTela => ({
  id: c.id, codigo: c.codigo, diasTeste: c.diasTeste, tipoDesconto: c.tipoDesconto as TipoDesconto | null, valorDesconto: c.valorDesconto,
  meses: c.meses, planoId: c.planoId, planoNome: c.plano?.nome ?? null, validoAte: c.validoAte ? chaveDiaCivil(c.validoAte) : null,
  limiteUsos: c.limiteUsos, usos: c.usos, primeiraContratacao: c.primeiraContratacao, pausado: c.pausado,
});

export async function listarCupons(): Promise<CupomTela[]> {
  const cs = await prisma.cupomFrivo.findMany({ orderBy: { criadoEm: "desc" }, include: comPlano });
  return cs.map(paraCupom);
}

/** Cria (id null) ou edita um cupom. O cupom já usado não muda de código nem fica com limite abaixo dos usos. */
export async function salvarCupom(id: string | null, corpo: unknown): Promise<{ ok: true; cupom: CupomTela } | { ok: false; erros: Record<string, string> }> {
  const planos = (await prisma.planoFrivo.findMany({ select: { id: true } })).map((p) => p.id);
  const lido = lerCupom(corpo, planos);
  if (!lido.ok) return { ok: false, erros: lido.erros };
  const { validoAte, ...resto } = lido.dados;
  const data = { ...resto, validoAte: validoAte ? diaCivilDeChave(validoAte) : null };
  try {
    if (!id) {
      const c = await prisma.cupomFrivo.create({ data, include: comPlano });
      return { ok: true, cupom: paraCupom(c) };
    }
    const atual = await prisma.cupomFrivo.findUnique({ where: { id } });
    if (!atual) throw new ErroAssinatura("Cupom não encontrado. Atualize a página.", 404);
    if (atual.usos > 0 && data.codigo !== atual.codigo) return { ok: false, erros: { codigo: "O cupom já foi usado: o código não muda." } };
    // O limite novo é conferido no próprio UPDATE (um uso pode entrar enquanto o dono edita)
    const feito = await prisma.cupomFrivo.updateMany({ where: { id, ...(data.limiteUsos !== null ? { usos: { lte: data.limiteUsos } } : {}) }, data });
    if (!feito.count) {
      const agora = await prisma.cupomFrivo.findUnique({ where: { id }, select: { usos: true } });
      return { ok: false, erros: { limiteUsos: `Já são ${agora?.usos ?? 0} usos: o limite não pode ficar abaixo disso.` } };
    }
    return { ok: true, cupom: paraCupom((await prisma.cupomFrivo.findUnique({ where: { id }, include: comPlano }))!) };
  } catch (e) {
    if (P2002(e)) return { ok: false, erros: { codigo: "Já existe um cupom com este código." } };
    throw e;
  }
}

export async function pausarCupom(id: string, pausado: boolean): Promise<CupomTela> {
  try {
    return paraCupom(await prisma.cupomFrivo.update({ where: { id }, data: { pausado }, include: comPlano }));
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2025") throw new ErroAssinatura("Cupom não encontrado. Atualize a página.", 404);
    throw e;
  }
}

export const MSG_CUPOM_COM_USO = "O cupom já foi usado: pause em vez de excluir.";

/** Exclui só o cupom sem uso (o uso guarda quem usou; a chave do banco também impede). */
export async function excluirCupom(id: string): Promise<void> {
  const c = await prisma.cupomFrivo.findUnique({ where: { id }, select: { usos: true } });
  if (!c) throw new ErroAssinatura("Cupom não encontrado. Atualize a página.", 404);
  if (c.usos > 0) throw new ErroAssinatura(MSG_CUPOM_COM_USO, 409);
  try {
    const feito = await prisma.cupomFrivo.deleteMany({ where: { id, usos: 0 } });
    if (!feito.count) throw new ErroAssinatura(MSG_CUPOM_COM_USO, 409);
  } catch (e) {
    if (P2003(e)) throw new ErroAssinatura(MSG_CUPOM_COM_USO, 409);
    throw e;
  }
}

export interface UsoTela { id: string; empresaId: string; empresa: string; cnpj: string; criadoEm: string; origem: string; resumo: string }

/** Quem usou o cupom, com os termos do dia em que usou. */
export async function usosDoCupom(id: string): Promise<{ cupom: CupomTela; usos: UsoTela[] }> {
  const c = await prisma.cupomFrivo.findUnique({ where: { id }, include: comPlano });
  if (!c) throw new ErroAssinatura("Cupom não encontrado. Atualize a página.", 404);
  const us = await prisma.cupomFrivoUso.findMany({
    where: { cupomId: id }, orderBy: { criadoEm: "desc" },
    include: { empresa: { select: { nome: true, nomeFantasia: true, cnpj: true } } },
  });
  return {
    cupom: paraCupom(c),
    usos: us.map((u) => ({
      id: u.id, empresaId: u.empresaId, empresa: u.empresa.nomeFantasia || u.empresa.nome, cnpj: u.empresa.cnpj, criadoEm: u.criadoEm.toISOString(),
      origem: u.origem, resumo: resumoDoCupom(termosDoUso(u)),
    })),
  };
}

/* ───────────────────────── O cupom da empresa ───────────────────────── */

const termosDoUso = (u: { diasTeste: number | null; tipoDesconto: string | null; valorDesconto: number | null; meses: number | null; planoId: string | null }): TermosCupom => ({
  diasTeste: u.diasTeste, tipoDesconto: u.tipoDesconto as TipoDesconto | null, valorDesconto: u.valorDesconto, meses: u.meses, planoId: u.planoId,
});

export type TermosDaAssinatura = TermosCupom & { codigo: string; precoTravadoCentavos: number | null };

/** Os termos do cupom que a assinatura usa (do uso gravado, não do cupom de hoje). */
export async function termosDaAssinatura(db: Db, a: { cupomId: string | null; empresaId: string }): Promise<TermosDaAssinatura | null> {
  if (!a.cupomId) return null;
  const u = await db.cupomFrivoUso.findFirst({ where: { cupomId: a.cupomId, empresaId: a.empresaId }, include: { cupom: { select: { codigo: true } } } });
  return u ? { ...termosDoUso(u), codigo: u.cupom.codigo, precoTravadoCentavos: u.precoTravadoCentavos } : null;
}

export const MSG_CNPJ_JA_TESTOU = "Este CNPJ já fez o teste grátis do Frivo. Para continuar, assine um plano.";

/** O mesmo CNPJ (só os dígitos) já teve teste grátis em outra empresa do Frivo? */
export async function cnpjJaTestou(empresaId: string, db: Db = prisma): Promise<boolean> {
  const e = await db.empresa.findUnique({ where: { id: empresaId }, select: { cnpj: true } });
  const d = digitos(e?.cnpj ?? "");
  if (!d) return false;
  const r = await db.$queryRaw<{ n: bigint }[]>`
    SELECT count(*)::bigint AS n FROM "assinaturas_frivo" a JOIN "empresas" e ON e."id" = a."empresa_id"
    WHERE e."id" <> ${empresaId} AND regexp_replace(e."cnpj", '[^0-9]', '', 'g') = ${d} AND a."teste_ate" IS NOT NULL`;
  return Number(r[0]?.n ?? 0) > 0;
}

type Assinatura = AssinaturaFrivo;

/** O fim do teste com os dias do cupom: N dias no total desde o 1º dia do teste (ou desde hoje, sem teste). */
export function fimDoTesteComCupom(a: Pick<Assinatura, "situacao" | "testeAte" | "testeDesde" | "criadoEm"> | null, dias: number, agora: Date): { desde: string; ate: string } {
  const hoje = chaveDiaCivil(hojeDiaCivil(agora));
  const desde = a?.situacao === "TESTE" ? (a.testeDesde ? chaveDiaCivil(a.testeDesde) : chaveDiaCivil(hojeDiaCivil(a.criadoEm))) : hoje;
  const ate = somarDias(desde, dias - 1);
  const atual = a?.situacao === "TESTE" && a.testeAte ? chaveDiaCivil(a.testeAte) : null;
  return { desde, ate: atual && atual > ate ? atual : ate };
}

/** Os dias de teste do cupom valem aqui? Não depois de escolher a forma de pagamento, nem para o CNPJ que já testou. */
async function diasDoCupomValem(a: Assinatura | null, empresaId: string): Promise<string | null> {
  if (a?.asaasAssinaturaId) return "Os dias de teste do cupom não valem: a forma de pagamento já foi escolhida.";
  if (!a?.testeAte && (await cnpjJaTestou(empresaId))) return "Os dias de teste do cupom não valem: este CNPJ já fez o teste grátis.";
  return null;
}

/** Confere o cupom para a empresa (sem usar). Erro = o motivo, para a pessoa. */
async function cupomParaEmpresa(codigoTexto: unknown, empresaId: string, agora: Date) {
  const codigo = normalizarCodigo(codigoTexto);
  if (!codigo) throw new ErroAssinatura("Informe o código do cupom.", 400);
  const c = await prisma.cupomFrivo.findUnique({ where: { codigo }, include: comPlano });
  if (!c) throw new ErroAssinatura(MSG_CUPOM_NAO_ENCONTRADO, 404);
  const cupom = paraCupom(c);
  const motivo = motivoDoCupom(cupom, chaveDiaCivil(hojeDiaCivil(agora)));
  if (motivo) throw new ErroAssinatura(motivo, 409);
  const empresa = await prisma.empresa.findUnique({ where: { id: empresaId }, select: { cnpj: true } });
  if (!empresa) throw new ErroAssinatura("Empresa não encontrada. Atualize a página.", 404);
  const cnpj = digitos(empresa.cnpj);
  const a = await prisma.assinaturaFrivo.findUnique({ where: { empresaId }, include: { cupom: { select: { codigo: true } } } });
  if (a?.cupom) throw new ErroAssinatura(msgJaTemCupom(a.cupom.codigo), 409);
  if (await prisma.cupomFrivoUso.findUnique({ where: { cupomId_cnpj: { cupomId: c.id, cnpj } }, select: { id: true } })) {
    throw new ErroAssinatura(msgCupomJaUsadoCnpj(cupom.codigo), 409);
  }
  if (a?.situacao === "ISENTA") throw new ErroAssinatura("A empresa é isenta: não há assinatura a pagar.", 409);
  if (cupom.primeiraContratacao && a?.primeiroPagamentoEm) throw new ErroAssinatura(msgCupomPrimeiraContratacao(cupom.codigo), 409);
  // O cupom que só dá dias de teste, quando os dias não valem, não daria nada: gastaria a vaga e o único cupom da empresa
  if (cupom.diasTeste && !cupom.tipoDesconto) {
    const semEfeito = await diasDoCupomValem(a, empresaId);
    if (semEfeito) throw new ErroAssinatura(semEfeito, 409);
  }
  return { cupom, cnpj, assinatura: a as Assinatura | null };
}

export interface PreviaCupom {
  codigo: string;
  resumo: string;
  /** Algo do cupom que não vale aqui (ex.: os dias de teste depois de assinar); null = vale tudo. */
  aviso: string | null;
  planos: PreviaPlano[];
}

/** A prévia que a empresa vê antes de confirmar: para cada plano, o preço cheio, o desconto, o valor e até quando. */
export async function previaDoCupom(empresaId: string, codigoTexto: unknown, agora: Date = new Date()): Promise<PreviaCupom> {
  const { cupom, assinatura: a } = await cupomParaEmpresa(codigoTexto, empresaId, agora);
  const hoje = chaveDiaCivil(hojeDiaCivil(agora));
  const avisoDias = cupom.diasTeste ? await diasDoCupomValem(a, empresaId) : null;
  const teste = cupom.diasTeste && !avisoDias ? fimDoTesteComCupom(a, cupom.diasTeste, agora) : null;
  const proxima = a?.asaasAssinaturaId
    ? await prisma.cobrancaFrivo.findFirst({ where: { assinaturaId: a.id, situacao: { in: ["PENDENTE", "VENCIDA"] } }, orderBy: { vencimento: "asc" }, select: { vencimento: true } })
    : null;
  const testeAtual = a?.situacao === "TESTE" && a.testeAte && chaveDiaCivil(a.testeAte) >= hoje ? chaveDiaCivil(a.testeAte) : null;
  const primeiraFatura = a?.asaasAssinaturaId ? (proxima ? chaveDiaCivil(proxima.vencimento) : hoje) : (teste?.ate ?? testeAtual ?? hoje);
  const planos = (await prisma.planoFrivo.findMany({ where: { ativo: true }, orderBy: { ordem: "asc" } })).filter(planoContratavel);
  return {
    codigo: cupom.codigo,
    resumo: resumoDoCupom(cupom),
    aviso: avisoDias,
    planos: planos.map((p) => {
      const vazio = { planoId: p.id, planoNome: p.nome, precoCheioCentavos: null, valorCentavos: null, desconto: null, descontoAte: null, testeAte: null };
      if (cupom.planoId && cupom.planoId !== p.id) return { ...vazio, motivo: msgCupomOutroPlano(cupom.codigo, cupom.planoNome ?? "") };
      const mesmoPlano = !!a?.asaasAssinaturaId && a.planoId === p.id;
      const base = mesmoPlano ? (a!.valorCheioCentavos ?? a!.valorCentavos ?? p.valorCentavos!) : p.valorCentavos!;
      const previa = previaDoPlano(cupom, base, primeiraFatura);
      const motivo = temDescontoNaFatura(cupom) && (previa.valorCentavos ?? 0) < VALOR_MINIMO_FATURA_CENTAVOS ? MSG_FATURA_MINIMA : null;
      return { ...vazio, ...previa, motivo, testeAte: teste?.ate ?? null };
    }),
  };
}

/**
 * Usa o cupom: conta o uso (o limite conferido no UPDATE), grava quem usou com os termos do dia e liga o cupom à
 * assinatura; com dias de teste, o teste vai até N dias no total. Sem assinatura, cria o teste (com os dias do cupom ou,
 * com `criarTeste`, os do plano). Tudo numa transação: se algo falha, o uso não conta.
 */
export async function usarCupom(
  empresaId: string,
  codigoTexto: unknown,
  opcoes: { planoId?: string | null; origem: "EMPRESA" | "DONO"; autorNome?: string | null; criarTeste?: boolean },
  agora: Date = new Date(),
): Promise<{ codigo: string; resumo: string }> {
  const { cupom, cnpj, assinatura: a } = await cupomParaEmpresa(codigoTexto, empresaId, agora);
  let planoId = opcoes.planoId ?? a?.planoId ?? null;
  if (cupom.planoId && planoId && cupom.planoId !== planoId) throw new ErroAssinatura(msgCupomOutroPlano(cupom.codigo, cupom.planoNome ?? ""), 409);
  planoId = planoId ?? cupom.planoId;
  const plano = planoId ? await prisma.planoFrivo.findUnique({ where: { id: planoId } }) : null;
  if (temDescontoNaFatura(cupom) && plano?.valorCentavos != null && valorComDesconto(plano.valorCentavos, cupom) < VALOR_MINIMO_FATURA_CENTAVOS) {
    throw new ErroAssinatura(MSG_FATURA_MINIMA, 409);
  }
  const diasValem = !!cupom.diasTeste && !(await diasDoCupomValem(a, empresaId));
  let teste = diasValem ? fimDoTesteComCupom(a, cupom.diasTeste!, agora) : null;
  if (!a && !teste) {
    if (!opcoes.criarTeste || !plano) throw new ErroAssinatura("Comece o teste ou assine um plano para usar o cupom.", 409);
    if (plano.diasTeste < 1) throw new ErroAssinatura("Este plano não tem teste grátis.", 409);
    if (await cnpjJaTestou(empresaId)) throw new ErroAssinatura(MSG_CNPJ_JA_TESTOU, 409);
    const hoje = chaveDiaCivil(hojeDiaCivil(agora));
    teste = { desde: hoje, ate: somarDias(hoje, plano.diasTeste - 1) };
  }
  const hoje = hojeDiaCivil(agora);
  const resumo = resumoDoCupom(cupom);

  await prisma.$transaction(async (tx) => {
    // O limite e a validade no próprio UPDATE: o segundo de dois usos ao mesmo tempo espera o primeiro e reconfere
    const contou = await tx.$executeRaw`
      UPDATE "cupons_frivo" SET "usos" = "usos" + 1, "atualizado_em" = CURRENT_TIMESTAMP
      WHERE "id" = ${cupom.id} AND NOT "pausado" AND ("limite_usos" IS NULL OR "usos" < "limite_usos")
        AND ("valido_ate" IS NULL OR "valido_ate" >= ${hoje}::date)`;
    if (!contou) {
      const agoraCupom = await tx.cupomFrivo.findUnique({ where: { id: cupom.id }, include: comPlano });
      throw new ErroAssinatura((agoraCupom && motivoDoCupom(paraCupom(agoraCupom), chaveDiaCivil(hoje))) || "O cupom não pode ser usado agora.", 409);
    }
    try {
      await tx.cupomFrivoUso.create({
        data: {
          cupomId: cupom.id, empresaId, cnpj, diasTeste: cupom.diasTeste, tipoDesconto: cupom.tipoDesconto, valorDesconto: cupom.valorDesconto,
          // O preço garantido vale para o plano em que foi travado: trocar de plano não leva o preço junto
          meses: cupom.meses, planoId: cupom.planoId ?? (cupom.tipoDesconto === "PRECO_GARANTIDO" && plano?.valorCentavos != null ? plano.id : null),
          precoTravadoCentavos: cupom.tipoDesconto === "PRECO_GARANTIDO" ? (plano?.valorCentavos ?? null) : null,
          origem: opcoes.origem,
        },
      });
    } catch (e) {
      if (P2002(e)) throw new ErroAssinatura(msgCupomJaUsadoCnpj(cupom.codigo), 409);
      throw e;
    }
    const dadosTeste = teste ? { situacao: "TESTE", testeDesde: diaCivilDeChave(teste.desde), testeAte: diaCivilDeChave(teste.ate), avisosTeste: [] } : {};
    if (a) {
      // Um cupom por empresa, conferido de novo aqui (dois cupons ao mesmo tempo: só um liga)
      const ligou = await tx.assinaturaFrivo.updateMany({
        where: { id: a.id, cupomId: null },
        data: { cupomId: cupom.id, ...(plano && !a.planoId ? { planoId: plano.id, valorCentavos: plano.valorCentavos } : {}), ...dadosTeste },
      });
      if (!ligou.count) throw new ErroAssinatura("A empresa já usa um cupom. Vale um cupom por empresa.", 409);
    } else {
      try {
        await tx.assinaturaFrivo.create({ data: { empresaId, cupomId: cupom.id, planoId: plano?.id ?? null, valorCentavos: plano?.valorCentavos ?? null, ...dadosTeste } });
      } catch (e) {
        if (P2002(e)) throw new ErroAssinatura("A empresa já tem assinatura.", 409);
        throw e;
      }
      await registrarEvento(tx, empresaId, "TESTE", `Teste grátis${plano ? ` do plano ${plano.nome}` : ""} até ${teste!.ate.split("-").reverse().join("/")}.`, opcoes.autorNome ?? null);
    }
    const quem = opcoes.origem === "DONO" ? "pelo Frivo" : "pela empresa";
    const fimTeste = teste && a ? ` Teste até ${teste.ate.split("-").reverse().join("/")}.` : "";
    await registrarEvento(tx, empresaId, "CUPOM", `Cupom ${cupom.codigo} aplicado ${quem}: ${resumo}.${fimTeste}`, opcoes.autorNome ?? null);
  });
  return { codigo: cupom.codigo, resumo };
}
