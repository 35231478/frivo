/**
 * O vale do colaborador: o servidor (as regras em vales.ts). TODA função recebe o empresaId da sessão e filtra por ele;
 * quem chama já conferiu "Financeiro › Custo de pessoal".
 *
 * O vale é a conta a pagar dele: o valor é o da conta, e cancelar a conta desfaz o desconto. O que cada folha gerada
 * descontou fica em folha_vale_descontos; a conta que já entrou em uma folha só muda depois de reabrir o mês.
 */
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { registrarTrilha } from "@/lib/auditoria/trilha-server";
import { MSG_APROVACAO } from "@/lib/financeiro/aprovacao-pagamento";
import { exigeAprovacao } from "@/lib/financeiro/aprovacao-pagamento-server";
import { motivoBaixaAoLancar } from "@/lib/financeiro/baixa-ao-lancar";
import { ErroConta } from "@/lib/financeiro/erro-conta";
import { criarDespesa } from "@/lib/financeiro/nova-despesa-server";
import { PAGAMENTOS_COM_ENCARGO, valorLancadoPagar } from "@/lib/financeiro/pagamento-pagar";
import { registrarPagamentoPagar } from "@/lib/financeiro/pagamento-pagar-server";
import { chaveCategoria } from "@/lib/financeiro/plano-categorias";
import { rotuloMes } from "@/lib/financeiro/relacao-contas";
import { competenciaAnterior, type Regime } from "@/lib/folha/calculo";
import { itemDoRegime } from "@/lib/folha/financeiro";
import { configDaFolha } from "@/lib/folha/financeiro-server";
import { motivoForaDaFolha } from "@/lib/folha/quem-entra";
import { travarMesDaFolha } from "@/lib/folha/server";
import { CATEGORIA_VALE, competenciaDaConta, type ValeVivo } from "@/lib/folha/vales";
import { contaBancariaParaGravar, ErroRefEmpresa } from "@/lib/ref-empresa";
import { formatarData, formatarMoeda } from "@/lib/utils";

type Tx = Prisma.TransactionClient;
type Db = Tx | typeof prisma;

const cent = (v: unknown) => Math.round(Number(v ?? 0) * 100);
const SELECT_VALE = {
  id: true, colaboradorId: true, data: true, competencia: true, meses: true, criadoPorNome: true,
  descontos: { select: { competencia: true, valor: true }, orderBy: { competencia: "asc" } },
  contaPagar: { select: { id: true, numero: true, status: true, valorTotal: true, valorPago: true, pagamentos: PAGAMENTOS_COM_ENCARGO } },
} satisfies Prisma.FolhaValeSelect;
type Lido = Prisma.FolhaValeGetPayload<{ select: typeof SELECT_VALE }>;
export interface ValeDaPessoa extends ValeVivo { criadoPorNome: string; conta: { id: string; numero: string; status: string } }

const vivo = (v: Lido): ValeDaPessoa => ({
  id: v.id, colaboradorId: v.colaboradorId, data: v.data.toISOString().slice(0, 10), valor: valorLancadoPagar(v.contaPagar), competencia: v.competencia, meses: v.meses,
  descontos: v.descontos.map((d) => ({ competencia: d.competencia, valor: Number(d.valor) })), criadoPorNome: v.criadoPorNome,
  conta: { id: v.contaPagar.id, numero: v.contaPagar.numero, status: v.contaPagar.status },
});

/** Os vales não cancelados que a folha do mês pode descontar */
export async function valesAte(empresaId: string, competencia: string, db: Db = prisma): Promise<ValeDaPessoa[]> {
  const vs = await db.folhaVale.findMany({
    where: { empresaId, competencia: { lte: competencia }, contaPagar: { status: { not: "CANCELADO" } } }, select: SELECT_VALE, orderBy: [{ data: "asc" }, { id: "asc" }],
  });
  return vs.map(vivo);
}

/** Todos os vales não cancelados da pessoa, do mais novo ao mais antigo */
export async function valesDaPessoa(empresaId: string, colaboradorId: string): Promise<ValeDaPessoa[]> {
  const vs = await prisma.folhaVale.findMany({
    where: { empresaId, colaboradorId, contaPagar: { status: { not: "CANCELADO" } } }, select: SELECT_VALE, orderBy: [{ data: "desc" }, { id: "desc" }],
  });
  return vs.map(vivo);
}

/** Segura as contas dos vales até o fim da gravação: cancelar um deles espera a folha, e a folha espera o cancelamento */
export const travarVales = (tx: Tx, empresaId: string, competencia: string) => tx.$queryRaw`
  SELECT c."id" FROM "contas_pagar" c JOIN "folha_vales" v ON v."conta_pagar_id" = c."id"
  WHERE v."empresa_id" = ${empresaId} AND v."competencia" <= ${competencia} ORDER BY c."id" FOR UPDATE OF c`;

/* ───────── Novo vale ───────── */

export interface NovoVale {
  colaboradorId: string;
  valor: number;
  /** "AAAA-MM-DD" */
  data: string;
  contaBancariaId: string | null;
  pago: boolean;
  /** O mês da folha que está na tela, e em quantos meses desconta */
  competencia: string;
  meses: number;
}

/** O primeiro mês, a partir do pedido, em que a folha da pessoa ainda não foi gerada */
async function mesDoVale(tx: Tx, empresaId: string, colaboradorId: string, desde: string): Promise<string> {
  for (let mes = desde; ; mes = competenciaAnterior(mes, -1)) {
    await travarMesDaFolha(tx, empresaId, mes);
    const gerada = await tx.folhaFinanceiroItem.count({
      where: { empresaId, folha: { competencia: mes }, chave: { in: ["SALARIO", "AUTONOMO", "PJ"].map((i) => `${i}:${colaboradorId}`) }, contaPagar: { status: { not: "CANCELADO" } } },
    });
    if (!gerada) return mes;
  }
}

/** O centro de custo do salário da pessoa na configuração da folha: o vale é parte do salário e soma no mesmo centro */
async function centroDoSalario(empresaId: string, regime: Regime): Promise<string | null> {
  const id = (await configDaFolha(empresaId)).config.itens[itemDoRegime(regime)].centroCustoId;
  return id && (await prisma.centroCusto.count({ where: { id, empresaId, ativo: true } })) ? id : null;
}

/** Cria a conta a pagar do vale (paga ou não) e o desconto na folha, na mesma gravação */
export async function criarVale(empresaId: string, v: NovoVale, quem: { id: string; nome: string }) {
  const pessoa = await prisma.tecnico.findFirst({ where: { id: v.colaboradorId, empresaId }, select: { id: true, nome: true, ativo: true, dataAdmissao: true, dataDemissao: true, folha: { select: { regime: true } } } });
  const recusa = (campo: string, erro: string, status = 400) => new ErroConta(status, erro, { campo, campos: { [campo]: erro } });
  if (!pessoa) throw recusa("colaboradorId", "Colaborador não encontrado. Atualize a página.");
  const fora = motivoForaDaFolha(pessoa, v.competencia);
  if (fora) throw recusa("colaboradorId", fora, 409);
  let conta: Awaited<ReturnType<typeof contaBancariaParaGravar>>;
  try { conta = await contaBancariaParaGravar(v.contaBancariaId, empresaId); } catch (e) {
    if (e instanceof ErroRefEmpresa) throw recusa("contaBancariaId", e.message);
    throw e;
  }
  if (v.pago) {
    const m = motivoBaixaAoLancar("pagar", { dia: v.data, contaBancariaId: conta.contaBancariaId, parcelado: false, repetindo: false });
    if (m) throw recusa(m.campo === "baixaEm" ? "data" : m.campo, m.erro);
    if (await exigeAprovacao(empresaId)) throw recusa("pago", MSG_APROVACAO.criarPaga, 409);
  }
  const categorias = await prisma.categoriaFinanceira.findMany({ where: { empresaId, ativo: true, grupo: false, tipo: { not: "RECEITA" } }, select: { id: true, nome: true } });
  const categoriaId = categorias.find((c) => chaveCategoria(c.nome) === chaveCategoria(CATEGORIA_VALE))?.id ?? null;
  const centroCustoId = await centroDoSalario(empresaId, pessoa.folha?.regime ?? "CLT");
  return prisma.$transaction(async (tx) => {
    const competencia = await mesDoVale(tx, empresaId, pessoa.id, v.competencia);
    const c = await criarDespesa(tx, {
      empresaId,
      entrada: {
        favorecido: pessoa.nome, tecnicoId: pessoa.id, descricao: `Adiantamento de salário de ${formatarData(new Date(`${v.data}T12:00:00Z`))}`, valor: v.valor,
        dataVencimento: v.data, dataCompetencia: competenciaDaConta(v.data, competencia),
        contaBancariaId: conta.contaBancariaId ?? null, categoriaId, centroCustoId, criadoPorId: quem.id,
      },
    });
    const vale = await tx.folhaVale.create({
      data: { empresaId, colaboradorId: pessoa.id, contaPagarId: c.id, data: new Date(`${v.data}T00:00:00.000Z`), competencia, meses: v.meses, criadoPorNome: quem.nome },
      select: { id: true },
    });
    if (v.pago) {
      await registrarPagamentoPagar(tx, {
        empresaId, contaId: c.id,
        pagamento: { valor: v.valor, dataPagamento: new Date(v.data), contaBancariaId: conta.contaBancariaId ?? null, banco: conta.banco ?? null, usuarioId: quem.id },
      });
    }
    await registrarTrilha({
      empresaId, usuarioId: quem.id, grupo: "FOLHA", acao: "Lançou um adiantamento de salário de", nome: pessoa.nome,
      mudancas: [`${formatarMoeda(v.valor)}, conta ${c.numero}, desconta em ${rotuloMes(competencia).toLowerCase()}${v.meses > 1 ? ` e mais ${v.meses - 1}` : ""}`],
    }, tx);
    return { id: vale.id, conta: { id: c.id, numero: c.numero }, competencia, meses: v.meses };
  }, { timeout: 20_000, maxWait: 10_000 });
}

/* ───────── A conta do vale que já entrou em uma folha ───────── */

/**
 * Por que a conta do vale não pode ser cancelada, nem o valor dela baixar: a folha gerada já descontou. A conta já vem
 * travada por quem chama. Conta que não é vale fica de fora.
 */
export async function motivosDoVale(tx: Db, empresaId: string, contaIds: readonly string[], mudanca: { cancelar: true } | { valor: number }): Promise<Map<string, string>> {
  if (!contaIds.length) return new Map();
  const vales = await tx.folhaVale.findMany({
    where: { empresaId, contaPagarId: { in: [...contaIds] }, descontos: { some: {} } },
    select: { contaPagarId: true, descontos: { select: { competencia: true, valor: true }, orderBy: { competencia: "asc" } } },
  });
  return new Map(vales.flatMap((v) => {
    const descontado = v.descontos.reduce((s, d) => s + cent(d.valor), 0);
    if (!descontado || ("valor" in mudanca && cent(mudanca.valor) >= descontado)) return [];
    const meses = v.descontos.map((d) => rotuloMes(d.competencia).toLowerCase()).join(", ");
    return [[v.contaPagarId, "cancelar" in mudanca
      ? `Adiantamento de salário já descontado na folha de ${meses}. Reabra o mês para cancelar.`
      : `Adiantamento de salário com ${formatarMoeda(descontado / 100)} já descontados na folha de ${meses}. Reabra o mês para baixar o valor.`] as const];
  }));
}
export async function exigirValeLivre(tx: Tx, empresaId: string, contaId: string, mudanca: { cancelar: true } | { valor: number }) {
  await tx.$executeRaw`SELECT id FROM contas_pagar WHERE id = ${contaId} FOR UPDATE`;
  const motivo = (await motivosDoVale(tx, empresaId, [contaId], mudanca)).get(contaId);
  if (motivo) throw new ErroConta(409, motivo, "valor" in mudanca ? { campos: { valorTotal: motivo } } : undefined);
}
export const MSG_VALE_OUTRA_PESSOA = "Esta conta é um adiantamento de salário. Para outra pessoa, cancele esta e lance um adiantamento novo.";
