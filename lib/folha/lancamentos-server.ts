import { prisma } from "@/lib/prisma";
import { partesBR } from "@/lib/fuso";
import { competenciaDe, rotuloCompetencia } from "@/lib/folha/calculo";
import { motivoForaDaFolha } from "@/lib/folha/quem-entra";
import { travarMesDaFolha, type DbFolha } from "@/lib/folha/server";
import { TIPO_LANCAMENTO_LABEL, erroDaData, valorDoLancamento, type LancamentoEntrada } from "@/lib/folha/lancamentos";
import { registrarTrilha } from "@/lib/auditoria/trilha-server";
import { diferencas, valorDaTrilha } from "@/lib/auditoria/trilha";

/**
 * Lançamentos do mês — o servidor. TODA função recebe o empresaId da sessão e filtra por ele; quem chama já conferiu
 * "Financeiro › Custo de pessoal" (exigirPermissao("financeiro", "folha")).
 *
 * A competência que aceita lançamento é a do MÊS ATUAL (a mesma que a tela mostra e que o "Fechar mês" fotografa),
 * enquanto ela não foi fechada. Fechada (há a foto em folha_snapshots), tudo fica só leitura — a foto já tem os valores.
 * Gravar espera a mesma trava do "Fechar mês": lançado no mesmo instante, ou entra na foto, ou é recusado.
 */

export class ErroLancamento extends Error {
  constructor(msg: string, readonly status = 400, readonly campo?: string) { super(msg); }
}

export interface Autor { id: string; nome: string }

export const competenciaAtual = () => { const { ano, mes } = partesBR(); return competenciaDe(ano, mes); };

/** A competência está aberta para lançar? (já começou e não tem a foto do mês) */
export async function estadoDaCompetencia(empresaId: string, competencia: string, db: DbFolha = prisma) {
  const atual = competenciaAtual();
  const fechada = (await db.folhaSnapshot.count({ where: { empresaId, competencia } })) > 0;
  const aberta = competencia <= atual && !fechada;
  const motivo = aberta ? null
    : fechada ? `A folha de ${rotuloCompetencia(competencia, true)} já foi fechada: os lançamentos dela não mudam.`
      : `A folha de ${rotuloCompetencia(competencia, true)} ainda não começou.`;
  return { aberta, fechada, motivo };
}

/** Grava com a folha do mês travada e ainda aberta */
export const comFolhaAberta = <T>(empresaId: string, competencia: string, gravar: (tx: DbFolha) => Promise<T>): Promise<T> =>
  prisma.$transaction(async (tx) => {
    await travarMesDaFolha(tx, empresaId, competencia);
    const e = await estadoDaCompetencia(empresaId, competencia, tx);
    if (!e.aberta) throw new ErroLancamento(e.motivo!, 409);
    return gravar(tx);
  }, { timeout: 20_000, maxWait: 10_000 });

export async function exigirColaborador(empresaId: string, colaboradorId: string) {
  const c = await prisma.tecnico.findFirst({ where: { id: colaboradorId, empresaId }, select: { id: true, nome: true, ativo: true, dataAdmissao: true, dataDemissao: true } });
  if (!c) throw new ErroLancamento("Colaborador não encontrado. Atualize a página.", 404);
  return c;
}

const num = (v: unknown) => (v == null ? null : Number(v));

/** Os lançamentos de um colaborador na competência (os excluídos também, marcados: o registro de quem fez fica à vista) */
export async function listarLancamentos(empresaId: string, colaboradorId: string, competencia: string) {
  const pessoa = await exigirColaborador(empresaId, colaboradorId);
  const [ls, estado] = await Promise.all([
    prisma.folhaLancamento.findMany({
      where: { empresaId, colaboradorId, competencia },
      orderBy: [{ data: "asc" }, { criadoEm: "asc" }],
    }),
    estadoDaCompetencia(empresaId, competencia),
  ]);
  // Quem não entra na folha do mês não recebe lançamento: ele ficaria gravado sem contar em lugar nenhum
  const fora = estado.aberta ? motivoForaDaFolha(pessoa, competencia) : null;
  return {
    competencia, ...estado, ...(fora && { aberta: false, motivo: fora }),
    lancamentos: ls.map((l) => ({
      id: l.id, tipo: l.tipo, data: l.data.toISOString().slice(0, 10),
      horas: num(l.horas), valorHora: num(l.valorHora), valor: Number(l.valor), observacao: l.observacao,
      criadoPorNome: l.criadoPorNome, criadoEm: l.criadoEm.toISOString(),
      alteradoPorNome: l.alteradoPorNome, alteradoEm: l.alteradoEm?.toISOString() ?? null,
      excluidoPorNome: l.excluidoPorNome, excluidoEm: l.excluidoEm?.toISOString() ?? null,
    })),
  };
}

function dadosGravados(d: LancamentoEntrada) {
  return {
    tipo: d.tipo,
    data: new Date(`${d.data}T00:00:00.000Z`),
    horas: d.porHoras ? d.horas! : null,
    valorHora: d.porHoras ? d.valorHora! : null,
    valor: valorDoLancamento(d),
    observacao: d.observacao?.trim() || null,
  };
}

/** Sem a competência, é a do mês atual */
export async function criarLancamento(empresaId: string, colaboradorId: string, d: LancamentoEntrada, autor: Autor, competencia = competenciaAtual()) {
  const pessoa = await exigirColaborador(empresaId, colaboradorId);
  const fora = motivoForaDaFolha(pessoa, competencia);
  if (fora) throw new ErroLancamento(fora, 409);
  const erroData = erroDaData(d.data, competencia);
  if (erroData) throw new ErroLancamento(erroData, 400, "data");
  // O demitido no mês entra na folha com o que trabalhou: hora extra depois da saída é engano na data
  if (d.tipo === "HORA_EXTRA" && !pessoa.ativo && pessoa.dataDemissao && d.data > pessoa.dataDemissao.toISOString().slice(0, 10)) {
    throw new ErroLancamento("A data é depois da demissão", 400, "data");
  }
  return comFolhaAberta(empresaId, competencia, (tx) => tx.folhaLancamento.create({
    data: { empresaId, colaboradorId, competencia, ...dadosGravados(d), criadoPorId: autor.id, criadoPorNome: autor.nome, criadoEm: new Date() },
    select: { id: true },
  }));
}

async function lancamentoVivo(empresaId: string, id: string) {
  const l = await prisma.folhaLancamento.findFirst({ where: { id, empresaId }, select: { id: true, competencia: true, excluidoEm: true, tipo: true, data: true, horas: true, valorHora: true, valor: true, observacao: true, colaborador: { select: { nome: true } } } });
  if (!l) throw new ErroLancamento("Lançamento não encontrado. Atualize a página.", 404);
  if (l.excluidoEm) throw new ErroLancamento("Este lançamento já foi excluído. Atualize a página.", 409);
  return l;
}

export async function editarLancamento(empresaId: string, id: string, d: LancamentoEntrada, autor: Autor) {
  const l = await lancamentoVivo(empresaId, id);
  const erroData = erroDaData(d.data, l.competencia);
  if (erroData) throw new ErroLancamento(erroData, 400, "data");
  // Troca atômica: só grava se continua aberto e não excluído (dois cliques ao mesmo tempo não passam por cima)
  const r = await comFolhaAberta(empresaId, l.competencia, (tx) => tx.folhaLancamento.updateMany({
    where: { id, empresaId, excluidoEm: null },
    data: { ...dadosGravados(d), alteradoPorNome: autor.nome, alteradoEm: new Date() },
  }));
  if (r.count === 0) throw new ErroLancamento("Este lançamento já foi excluído. Atualize a página.", 409);
  const depois = { ...dadosGravados(d), rotulo: TIPO_LANCAMENTO_LABEL[d.tipo] };
  const mudancas = diferencas([
    { key: "rotulo", label: "Tipo" }, { key: "data", label: "Data", formato: "data" }, { key: "horas", label: "Horas" },
    { key: "valorHora", label: "Valor da hora", formato: "moeda" }, { key: "valor", label: "Valor", formato: "moeda" }, { key: "observacao", label: "Observação" },
  ], { ...l, rotulo: TIPO_LANCAMENTO_LABEL[l.tipo as LancamentoEntrada["tipo"]] }, depois);
  if (mudancas.length) await registrarTrilha({ empresaId, usuarioId: autor.id, grupo: "FOLHA", acao: "Alterou o lançamento da folha de", nome: l.colaborador.nome, mudancas });
  return { id };
}

/** Excluir = marcar quem e quando (a folha é razão: a linha fica, sai da conta do mês) */
export async function excluirLancamento(empresaId: string, id: string, autor: Autor) {
  const l = await lancamentoVivo(empresaId, id);
  const r = await comFolhaAberta(empresaId, l.competencia, (tx) => tx.folhaLancamento.updateMany({
    where: { id, empresaId, excluidoEm: null },
    data: { excluidoPorNome: autor.nome, excluidoEm: new Date() },
  }));
  if (r.count === 0) throw new ErroLancamento("Este lançamento já foi excluído. Atualize a página.", 409);
  await registrarTrilha({
    empresaId, usuarioId: autor.id, grupo: "FOLHA", acao: "Excluiu o lançamento da folha de", nome: l.colaborador.nome,
    mudancas: [`${TIPO_LANCAMENTO_LABEL[l.tipo as LancamentoEntrada["tipo"]]}: ${valorDaTrilha(l.valor, "moeda")}`],
  });
  return { id };
}
