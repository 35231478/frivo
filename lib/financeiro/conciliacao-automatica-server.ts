/**
 * Conciliação automática no servidor (regras em lib/financeiro/conciliacao-automatica), sempre só da empresa de quem
 * importa e com o poder de lançar de quem importa: conciliar sozinho não dá poder de lançar.
 *
 *  - Ao importar: os pares sem dúvida e, no que sobrou sem nada parecido, a primeira automação que casa e tem "criar e
 *    conciliar sozinha". Só nas linhas que entraram agora, cada uma na sua transação, pelo mesmo caminho do Conciliar.
 *  - Desfazer em um clique: todas as da importação, cada lançamento volta a como estava (a baixa é estornada, o que a
 *    regra criou é excluído, o que já estava baixado só se desliga).
 */
import { prisma } from "@/lib/prisma";
import type { Db } from "@/lib/financeiro/movimentos-server";
import {
  automacoesDaEmpresa, candidatosDaConta, conciliar, ITEM_PENDENTE, LIGACAO_VALENDO, novoLancamento, preferenciasDaEmpresa, type Resultado,
  pessoasDoBanco,
} from "@/lib/financeiro/conciliacao-server";
import { desfazerComModo } from "@/lib/financeiro/conciliacao-desfazer-server";
import type { ModoDesfazer } from "@/lib/financeiro/conciliacao-desfazer";
import { debitosComJuros } from "@/lib/financeiro/conciliacao-juros-server";
import { automacaoDaLinha, DIAS_APROXIMADA, linhaDaTela, somarDias } from "@/lib/financeiro/conciliacao";
import { MSG_AUTOMATICA, paresAutomaticos, semParecido } from "@/lib/financeiro/conciliacao-automatica";
import { linhasComDevolucao } from "@/lib/financeiro/conciliacao-devolucao";

const cent = (v: number) => Math.round(v * 100);
/** Quanto a importação espera pela conciliação sozinha: o que não deu tempo fica pendente, com o par sugerido */
const TETO_MS = 40_000;

export interface QuemImporta {
  empresaId: string; usuarioId: string | null; podeReceber: boolean; podePagar: boolean;
  /** Sem a permissão Folha: o lançamento de folha não entra sozinho */
  semFolha: boolean;
  /** A categoria da regra é de folha e a pessoa não a vê: a regra não cria */
  recusaCategoria?: (categoriaId: string) => Promise<boolean>;
}

/** Concilia o que der das linhas que acabaram de entrar. Devolve quantas */
export async function conciliarSozinho(p: QuemImporta & { importacaoId: string }, agora = new Date(), db: typeof prisma = prisma): Promise<number> {
  const ate = Date.now() + TETO_MS;
  const [prefs, automacoes, importacao] = await Promise.all([
    preferenciasDaEmpresa(p.empresaId, db), automacoesDaEmpresa(p.empresaId, db),
    db.extratoImportacao.findFirst({ where: { id: p.importacaoId, empresaId: p.empresaId }, select: { contaBancariaId: true } }),
  ]);
  const regras = automacoes.some((a) => a.ativo && a.conciliar);
  if (!importacao || (!prefs.conciliarExata && !prefs.conciliarAproximada && !regras)) return 0;
  const conta = importacao.contaBancariaId;
  const itens = await db.extratoItem.findMany({
    where: { empresaId: p.empresaId, contaBancariaId: conta, ...ITEM_PENDENTE },
    select: { id: true, data: true, valor: true, descricao: true, documento: true, importacaoId: true }, orderBy: [{ data: "asc" }, { criadoEm: "asc" }],
  });
  const todas = itens.map(linhaDaTela);
  const daImportacao = new Set(itens.filter((i) => i.importacaoId === p.importacaoId).map((i) => i.id));
  // O PIX devolvido e o pagamento estornado: nenhum dos dois lados entra sozinho
  const voltaram = linhasComDevolucao(todas);
  const linhas = todas.filter((l) => daImportacao.has(l.id) && !voltaram.has(l.id));
  if (!linhas.length) return 0;
  const dias = linhas.map((l) => l.dia).sort();
  const candidatos = await candidatosDaConta(
    p.empresaId, conta, somarDias(dias[0], -DIAS_APROXIMADA), somarDias(dias.at(-1)!, DIAS_APROXIMADA),
    [...new Set(linhas.map((l) => Math.abs(cent(l.valor))))], db, p.semFolha, dias[0],
  );
  const quem = { empresaId: p.empresaId, usuarioId: p.usuarioId, podeReceber: p.podeReceber, podePagar: p.podePagar, automatica: true };
  const pessoas = await pessoasDoBanco(p.empresaId, db);
  let feitos = 0;
  for (const { linha, par } of paresAutomaticos(linhas, todas, candidatos, prefs, p, pessoas)) {
    if (Date.now() > ate) return feitos;
    if ((await conciliar({ ...quem, itemId: linha.id, chave: par.chave }, agora, db)).ok) feitos++;
  }
  if (!regras) return feitos;
  const folha = new Map<string, boolean>();
  // O débito que parece uma conta vencida paga com juros também espera a pessoa: a regra lançaria a despesa de novo
  const livres = semParecido(linhas, candidatos);
  const comJuros = await debitosComJuros(p.empresaId, conta, livres, new Set(), db, false, pessoas);
  for (const linha of livres.filter((l) => !comJuros.has(l.id))) {
    if (Date.now() > ate) return feitos;
    // A primeira que casa manda: se ela só preenche, a linha fica pendente com a sugestão dela
    const a = automacaoDaLinha(automacoes, linha);
    if (!a?.conciliar || !a.categoriaId || !(linha.valor > 0 ? p.podeReceber : p.podePagar)) continue;
    if (!folha.has(a.categoriaId)) folha.set(a.categoriaId, (await p.recusaCategoria?.(a.categoriaId)) ?? false);
    if (folha.get(a.categoriaId)) continue;
    const r = await novoLancamento({
      ...quem, itemId: linha.id,
      dados: { descricao: a.descricao || linha.descricao, categoriaId: a.categoriaId, contraparteId: a.contraparteId, centroCustoId: a.centroCustoId },
    }, agora, db);
    if (r.ok) feitos++;
  }
  return feitos;
}

const AUTOMATICA_VALENDO = { AND: [LIGACAO_VALENDO, { automatica: true }] };

/** As conciliações automáticas da última importação da conta que ainda valem (o aviso com o Desfazer); null = nenhuma */
export async function automaticasDaUltimaImportacao(empresaId: string, contaId: string, db: Db = prisma): Promise<{ importacaoId: string; quantidade: number } | null> {
  const ultima = await db.extratoImportacao.findFirst({ where: { empresaId, contaBancariaId: contaId }, orderBy: { criadoEm: "desc" }, select: { id: true } });
  if (!ultima) return null;
  const quantidade = await db.extratoItem.count({ where: { empresaId, importacaoId: ultima.id, situacao: "CONCILIADO", conciliacoes: { some: AUTOMATICA_VALENDO } } });
  return quantidade ? { importacaoId: ultima.id, quantidade } : null;
}

const MODO: Record<string, ModoDesfazer> = { BAIXA: "ESTORNAR", LANCAMENTO: "EXCLUIR" };

/**
 * Desfaz as conciliações automáticas de uma importação, cada linha na sua transação: a que não der (a conta foi
 * renegociada depois, por exemplo) fica como está e volta com o motivo.
 */
export async function desfazerAutomaticas(
  p: { empresaId: string; usuarioId: string | null; importacaoId: string; podeReceber: boolean; recusa?: (itemId: string) => Promise<string | null> },
  agora = new Date(), db: typeof prisma = prisma,
): Promise<Resultado<{ desfeitas: number; falhas: { itemId: string; erro: string }[] }>> {
  const itens = await db.extratoItem.findMany({
    where: { empresaId: p.empresaId, importacaoId: p.importacaoId, conciliacoes: { some: AUTOMATICA_VALENDO } },
    select: { id: true, conciliacoes: { where: AUTOMATICA_VALENDO, select: { criou: true } } }, orderBy: { data: "asc" },
  });
  if (!itens.length) return { ok: false, status: 409, erro: MSG_AUTOMATICA.nadaParaDesfazer };
  let desfeitas = 0;
  const falhas: { itemId: string; erro: string }[] = [];
  for (const i of itens) {
    const recusa = await p.recusa?.(i.id);
    if (recusa) { falhas.push({ itemId: i.id, erro: recusa }); continue; }
    const r = await desfazerComModo({
      empresaId: p.empresaId, usuarioId: p.usuarioId, itemId: i.id, modo: MODO[i.conciliacoes[0]?.criou ?? ""] ?? "MANTER",
      motivo: MSG_AUTOMATICA.motivoDesfazer, podeReceber: p.podeReceber,
    }, agora, db);
    if (r.ok) desfeitas++; else falhas.push({ itemId: i.id, erro: r.erro });
  }
  return { ok: true, desfeitas, falhas };
}
