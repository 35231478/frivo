/**
 * O PREPARO do reajuste, antes de aplicar (um por contrato × aniversário, tabela reajustes_preparo): o índice e o
 * percentual informados (um ou vários contratos), a carta ao cliente (PDF e e-mail) e o aceite de quem precisa aceitar.
 * Nada aqui muda o valor do contrato nem cobra: aplicar continua sendo a decisão de cada contrato (reajuste-server).
 */
import { SELECT_EMPRESA_TIMBRE } from "@/lib/pdf/timbre";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { chaveDiaCivil, diaCivilDeChave, hojeDiaCivil } from "@/lib/fuso";
import { destinoFinanceiro } from "@/lib/cliente/contato-marcado";
import { enviarEmail } from "@/lib/email";
import { enderecoEmLinha } from "@/lib/orcamentos/proposta";
import { vencimentoDaCompetencia } from "@/lib/financeiro/contrato-previsao";
import { itensDaCobranca, reajustarItens, subtotalDoItem } from "@/lib/contratos/itens";
import { itensDoContrato } from "@/lib/contratos/itens-server";
import { MSG_PERCENTUAL, percentualVale, textoCompetencia, textoIndice, textoPercentual, valorReajustado } from "@/lib/contratos/reajuste";
import { ErroReajuste, listarReajustes, sugestaoTrancada, type LinhaReajuste } from "@/lib/contratos/reajuste-server";
import { cartasDeReajustePdf, type CartaReajuste } from "@/lib/contratos/carta-reajuste-pdf";
import type { ArquivoGerado } from "@/lib/pdf/resposta";
import { formatarMoeda } from "@/lib/utils";

/** Quantos contratos de uma vez (o mesmo limite do lote do CA) */
export const MAX_LOTE = 100;
const ano = z.number().int().min(2000).max(2200);

export const percentualSchema = z.object({
  contratos: z.array(z.object({ id: z.string().min(1), ano })).min(1).max(MAX_LOTE),
  indice: z.enum(["IPCA", "IGPM", "INPC", "PERCENTUAL_FIXO"]),
  percentual: z.number().refine(percentualVale, MSG_PERCENTUAL),
  /** Ligar o reajuste anual, com este índice, nos contratos que estão sem (para os próximos anos) */
  ligar: z.boolean().default(false),
}).strict();
export const aceiteSchema = z.object({
  ano,
  /** null desfaz o aceite registrado */
  aceite: z.object({ nome: z.string().trim().min(2, "Informe quem aceitou.").max(120), em: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Informe a data do aceite.") }).nullable(),
}).strict();

export type ResultadoLote = { feitos: number; falhas: { numero: string; erro: string }[] };

/** Cada contrato na sua transação: um que falha não segura os outros */
async function porContrato(empresaId: string, ids: readonly string[], fazer: (id: string) => Promise<void>): Promise<ResultadoLote> {
  const numeros = new Map((await prisma.contrato.findMany({ where: { empresaId, id: { in: [...ids] } }, select: { id: true, numero: true } })).map((c) => [c.id, c.numero]));
  const r: ResultadoLote = { feitos: 0, falhas: [] };
  for (const id of new Set(ids)) {
    try { await fazer(id); r.feitos++; } catch (e) {
      if (!(e instanceof ErroReajuste)) console.error("[reajuste] preparo", id, e);
      r.falhas.push({ numero: numeros.get(id) ?? "Contrato", erro: e instanceof ErroReajuste ? e.message : "Não foi possível concluir. Tente de novo." });
    }
  }
  return r;
}

/** O percentual do aniversário para um ou vários contratos. Não aplica: a prévia passa a mostrar o valor novo */
export function informarPercentual(empresaId: string, e: z.infer<typeof percentualSchema>, agora = new Date()): Promise<ResultadoLote> {
  const anos = new Map(e.contratos.map((c) => [c.id, c.ano]));
  return porContrato(empresaId, [...anos.keys()], (id) => prisma.$transaction(async (tx) => {
    const { c, s } = await sugestaoTrancada(tx, empresaId, id, anos.get(id)!, agora);
    const chave = { contratoId_anoReferencia: { contratoId: id, anoReferencia: s.aniversario.ano } };
    const dados = { indice: e.indice, percentual: e.percentual };
    await tx.reajustePreparo.upsert({ where: chave, create: { id: randomUUID(), empresaId, contratoId: id, anoReferencia: s.aniversario.ano, ...dados }, update: dados });
    if (e.ligar && !c.reajusteAtivo) {
      await tx.contrato.update({ where: { id }, data: { reajusteAtivo: true, reajusteIndice: e.indice, reajustePercentual: e.indice === "PERCENTUAL_FIXO" && e.percentual > 0 ? e.percentual : null } });
    }
  }));
}

/** O aceite do cliente (quem e quando), para o valor novo de agora; null desfaz o registro */
export async function registrarAceite(empresaId: string, contratoId: string, e: z.infer<typeof aceiteSchema>, usuario: { nome: string | null }, agora = new Date()) {
  const em = e.aceite ? diaCivilDeChave(e.aceite.em) : null;
  if (e.aceite && !em) throw new ErroReajuste("Informe a data do aceite.", 400);
  if (em && em > hojeDiaCivil(agora)) throw new ErroReajuste("A data do aceite não pode ser depois de hoje. Informe hoje ou um dia anterior.", 400);
  return prisma.$transaction(async (tx) => {
    const { s } = await sugestaoTrancada(tx, empresaId, contratoId, e.ano, agora);
    if (!s.exigeAceite) throw new ErroReajuste("Este contrato não pede o aceite do cliente.");
    if (s.falta === "PERCENTUAL") throw new ErroReajuste("Informe o percentual antes: o aceite vale para o valor novo.");
    const dados = { aceiteEm: em, aceiteNome: e.aceite?.nome ?? null, aceitePorNome: e.aceite ? usuario.nome : null, aceiteValorNovo: e.aceite ? s.valorNovo : null };
    await tx.reajustePreparo.upsert({
      where: { contratoId_anoReferencia: { contratoId, anoReferencia: e.ano } },
      create: { id: randomUUID(), empresaId, contratoId, anoReferencia: e.ano, ...dados }, update: dados,
    });
    return { texto: e.aceite ? `Aceite registrado para ${formatarMoeda(s.valorNovo)}.` : "Registro do aceite desfeito." };
  });
}

// ───────────────────────── Carta ao cliente ─────────────────────────

/** Os dados da carta de cada contrato, na ordem da tela (só os que têm percentual e ainda não foram decididos) */
async function dadosDasCartas(empresaId: string, ids: string[], agora: Date): Promise<{ linhas: LinhaReajuste[]; cartas: CartaReajuste[] }> {
  const linhas = (await listarReajustes(empresaId, agora, ids)).filter((l) => l.percentual !== 0 && l.valeDesde);
  if (!linhas.length) throw new ErroReajuste("Nenhum dos contratos marcados tem o valor novo para a carta: informe o percentual antes.");
  const contratos = new Map((await prisma.contrato.findMany({
    where: { empresaId, id: { in: linhas.map((l) => l.contratoId) } }, include: { cliente: true },
  })).map((c) => [c.id, c]));
  const cartas: CartaReajuste[] = [];
  for (const l of linhas) {
    const c = contratos.get(l.contratoId)!;
    const antes = itensDaCobranca({ ...c, itens: await itensDoContrato(prisma, c.id) });
    const depois = reajustarItens(antes, { tipo: c.descontoTipo, valor: c.desconto != null ? Number(c.desconto) : null }, valorReajustado(l.valorAtual, l.percentual)).itens;
    cartas.push({
      numero: l.numero, cliente: c.cliente.nome, documento: c.cliente.cpfCnpj, endereco: enderecoEmLinha(c.cliente),
      indice: textoIndice(l.indice) ?? "Percentual fixo", percentual: l.percentual, aniversario: l.aniversario, inicioContrato: chaveDiaCivil(c.dataInicio),
      valorAtual: l.valorAtual, valorNovo: l.valorNovo, valeDesde: l.valeDesde!, periodicidade: c.periodicidade, intervaloMeses: c.intervaloMeses,
      primeiroVencimento: chaveDiaCivil(vencimentoDaCompetencia(c, l.valeDesde!.ano, l.valeDesde!.mes, c.cliente.diaFaturamento)),
      itens: antes.length > 1 ? antes.map((i, n) => ({ descricao: i.descricao, de: subtotalDoItem(i), para: subtotalDoItem(depois[n]) })) : [],
      pedeAceite: l.exigeAceite,
    });
  }
  return { linhas, cartas };
}

const empresaDaCarta = (id: string) => prisma.empresa.findUniqueOrThrow({ where: { id }, select: SELECT_EMPRESA_TIMBRE });

function registrarCarta(empresaId: string, l: LinhaReajuste, usuario: { nome: string | null }, email: string | null, agora: Date) {
  const dados = { cartaEm: agora, cartaPorNome: usuario.nome, cartaValorNovo: l.valorNovo, ...(email ? { cartaEmail: email } : l.carta?.email ? {} : { cartaEmail: null }) };
  return prisma.reajustePreparo.upsert({
    where: { contratoId_anoReferencia: { contratoId: l.contratoId, anoReferencia: l.aniversario.ano } },
    create: { id: randomUUID(), empresaId, contratoId: l.contratoId, anoReferencia: l.aniversario.ano, ...dados }, update: dados,
  });
}

/** Um PDF com a carta de cada contrato (uma por folha), para imprimir ou mandar por fora. Fica registrado quem gerou */
export async function gerarCartas(empresaId: string, ids: string[], usuario: { nome: string | null }, agora = new Date()): Promise<ArquivoGerado> {
  const { linhas, cartas } = await dadosDasCartas(empresaId, ids, agora);
  const bytes = await cartasDeReajustePdf(await empresaDaCarta(empresaId), cartas, agora);
  for (const l of linhas) await registrarCarta(empresaId, l, usuario, null, agora);
  return { bytes, nomeArquivo: cartas.length === 1 ? `Carta de reajuste ${cartas[0].numero}.pdf` : `Cartas de reajuste (${cartas.length}).pdf` };
}

/** A carta por e-mail, uma por contrato, com o PDF anexo, para o e-mail de cobrança do cliente (sem ele, os marcados no Financeiro, o principal e o cadastro) */
export async function enviarCartas(empresaId: string, ids: string[], usuario: { nome: string | null }, agora = new Date()): Promise<ResultadoLote> {
  const { linhas, cartas } = await dadosDasCartas(empresaId, ids, agora);
  const empresa = await empresaDaCarta(empresaId);
  const porId = new Map(linhas.map((l, i) => [l.contratoId, { l, carta: cartas[i] }]));
  return porContrato(empresaId, ids, async (id) => {
    const x = porId.get(id);
    if (!x) throw new ErroReajuste("Sem o valor novo para a carta: informe o percentual antes.");
    const { cliente } = await prisma.contrato.findFirstOrThrow({ where: { id, empresaId }, select: { cliente: { select: { id: true, nome: true, email: true, emailsFaturamento: true } } } });
    const { emails } = await destinoFinanceiro(cliente);
    if (!emails.length) throw new ErroReajuste("O cliente está sem e-mail no cadastro.");
    const r = await enviarEmail(empresaId, {
      tipo: "CARTA_REAJUSTE", para: emails, referenciaId: id, referenciaTipo: "Contrato",
      variaveis: {
        cliente_nome: cliente.nome, numero_contrato: x.carta.numero, indice_reajuste: x.carta.indice, percentual_reajuste: textoPercentual(x.carta.percentual),
        valor_atual: formatarMoeda(x.carta.valorAtual), valor_novo: formatarMoeda(x.carta.valorNovo), mes_referencia: textoCompetencia(x.carta.valeDesde),
      },
      anexos: [{ nome: `Carta de reajuste ${x.carta.numero}.pdf`, conteudo: await cartasDeReajustePdf(empresa, [x.carta], agora) }],
    });
    if (!r.ok) throw new ErroReajuste(r.erro ?? "O e-mail não saiu. Tente de novo.");
    await registrarCarta(empresaId, x.l, usuario, emails.join(", "), agora);
  });
}
