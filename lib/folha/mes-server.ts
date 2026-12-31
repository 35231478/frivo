/**
 * Folha do mês: os dados da tela única. TODA função recebe o empresaId da sessão e filtra por ele; quem chama já conferiu
 * "Financeiro › Custo de pessoal". O cálculo é o da prévia (financeiro-server); aqui só se junta a conta de cada linha.
 */
import { prisma } from "@/lib/prisma";
import { chaveHojeBR } from "@/lib/fuso";
import { exigeAprovacao, SELECT_APROVACAO, situacaoAprovacao } from "@/lib/financeiro/aprovacao-pagamento-server";
import { valorLancadoPagar } from "@/lib/financeiro/pagamento-pagar";
import { competenciaAnterior } from "@/lib/folha/calculo";
import { BENEFICIOS, CAMPO_BENEFICIO, DEFINICAO, linhaDePessoa } from "@/lib/folha/financeiro";
import { configDaFolha, lerPrevia } from "@/lib/folha/financeiro-server";
import { valorHoraExtraSugerido } from "@/lib/folha/lancamentos";
import { competenciaAtual } from "@/lib/folha/lancamentos-server";
import { aPagarDaLinha, colunasDaPessoa, mesDoAviso, mesQueAbre, situacaoDaLinha, temAGerar, type ContaDoMes, type PessoaDoMes } from "@/lib/folha/mes";

/** As contas a pagar das linhas geradas, com o que as ações da linha e o lote de Contas a pagar pedem */
async function contasDasLinhas(empresaId: string, ids: string[], usuarioId: string) {
  if (!ids.length) return [];
  const [exige, cs] = await Promise.all([
    exigeAprovacao(empresaId),
    prisma.contaPagar.findMany({
      where: { empresaId, id: { in: ids } },
      select: {
        ...SELECT_APROVACAO, id: true, numero: true, descricao: true, valorPago: true, dataVencimento: true, previsaoPagamento: true, agendadoEm: true,
        contaBancariaId: true, recorrenciaId: true, criadoPorId: true,
      },
    }),
  ]);
  const dia = (d: Date | null) => d?.toISOString() ?? null;
  return cs.map((c) => ({
    id: c.id, numero: c.numero, descricao: c.descricao, fornecedor: c.fornecedor ?? "", status: c.status as string,
    valorTotal: Number(c.valorTotal), valorLancado: valorLancadoPagar(c), valorPago: Number(c.valorPago), saldoRestante: Number(c.saldoRestante),
    dataVencimento: dia(c.dataVencimento), previsaoPagamento: dia(c.previsaoPagamento), agendadoEm: dia(c.agendadoEm),
    contaBancariaId: c.contaBancariaId, formaPagamento: c.formaPagamento, recorrenciaId: c.recorrenciaId,
    situacaoAprovacao: situacaoAprovacao(exige, c), lancadaPorMim: c.criadoPorId === usuarioId,
  }));
}
export type ContaDaLista = Awaited<ReturnType<typeof contasDasLinhas>>[number];

/** Algum salário do mês já tem conta a pagar viva */
export const folhaGerada = async (empresaId: string, competencia: string) => (await prisma.folhaFinanceiroItem.count({
  where: { empresaId, folha: { competencia }, item: { in: ["SALARIO", "AUTONOMO", "PJ"] }, contaPagar: { status: { not: "CANCELADO" } } },
})) > 0;

/** O mês da tela sem ?mes= */
export async function mesDaTela(empresaId: string): Promise<string> {
  const atual = competenciaAtual();
  const [{ config }, geradoAnterior] = await Promise.all([configDaFolha(empresaId), folhaGerada(empresaId, competenciaAnterior(atual))]);
  return mesQueAbre({ atual, hoje: chaveHojeBR(), config, geradoAnterior });
}

/** O aviso no sino: o salário vence nos próximos dias e a folha dele ainda não foi gerada */
export async function avisoDaFolha(empresaId: string, agora = new Date()): Promise<{ competencia: string; dias: number } | null> {
  const { config } = await configDaFolha(empresaId), hoje = chaveHojeBR(0, agora);
  const aviso = mesDoAviso(hoje.slice(0, 7), hoje, config);
  if (!aviso || await folhaGerada(empresaId, aviso.competencia)) return null;
  // Sem ninguém com salário, ou com tudo lançado à mão, não falta gerar nada
  const { tela } = await lerPrevia(empresaId, aviso.competencia);
  return temAGerar(tela.previa.linhas, new Set()) ? { competencia: aviso.competencia, dias: aviso.dias } : null;
}

export async function folhaDoMes(empresaId: string, competencia: string, usuarioId: string) {
  const [{ tela, fotos, linhas, vales }, exige] = await Promise.all([lerPrevia(empresaId, competencia), exigeAprovacao(empresaId)]);
  const cobertas = new Set(vales.filter((v) => v.descontos.some((d) => d.competencia === competencia)).map((v) => v.colaboradorId));
  const daPessoa = new Map(tela.previa.linhas.filter(linhaDePessoa).map((l) => [l.colaboradorId!, l]));
  const agora = new Map(linhas?.map((l) => [l.id, l]));
  const fichas = linhas ? null : new Map((await prisma.folhaSnapshot.findMany({ where: { empresaId, competencia }, select: { colaboradorId: true, funcao: true, equipe: true } })).map((f) => [f.colaboradorId, f]));
  const pessoas: PessoaDoMes[] = fotos.map((foto) => {
    const id = foto.colaboradorId, linha = daPessoa.get(id) ?? null, ficha = agora.get(id);
    return {
      id, nome: foto.nome, funcao: ficha?.funcao ?? fichas?.get(id)?.funcao ?? "", equipe: ficha?.equipe ?? fichas?.get(id)?.equipe ?? null,
      semDados: !foto.base && !foto.custoTotal && !foto.contracheque, vales: linha?.vale ?? 0, ...colunasDaPessoa(foto),
      aPagar: aPagarDaLinha(linha), situacao: situacaoDaLinha(linha, cobertas.has(id)), linha, foto,
      itensFixos: (ficha?.itensFixos ?? []).map((i) => ({ id: i.id, nome: i.nome, valor: i.valor, fora: i.fora })),
      beneficios: BENEFICIOS.flatMap((item) => {
        const valor = foto.beneficios[CAMPO_BENEFICIO[item]];
        return valor > 0 ? [{ item, rotulo: DEFINICAO[item].rotulo, valor, pagoEm: foto.diretos?.includes(item) ? "DIRETO" as const : "CARTAO" as const }] : [];
      }),
      valorHoraExtra: ficha ? valorHoraExtraSugerido(ficha.custo) : 0,
    };
  });
  // Quem saiu da folha depois de gerada continua na lista, com a conta dele
  const naFoto = new Set(fotos.map((f) => f.colaboradorId));
  const outras: ContaDoMes[] = tela.previa.linhas.filter((l) => !linhaDePessoa(l) || !naFoto.has(l.colaboradorId!)).map((linha) => ({ linha, aPagar: aPagarDaLinha(linha), situacao: situacaoDaLinha(linha) }));
  const contas = await contasDasLinhas(empresaId, tela.previa.linhas.flatMap((l) => (l.lancada ? [l.lancada.id] : [])), usuarioId);
  return { ...tela, pessoas, outras, contas, exigeAprovacao: exige, aGerar: temAGerar(tela.previa.linhas, cobertas) };
}
export type FolhaDoMes = Awaited<ReturnType<typeof folhaDoMes>>;
