/**
 * Os dados da conta a receber escolhidos ao faturar a OS, com os nomes e as regras da Nova receita: data de competência,
 * categoria, forma de pagamento e conta de recebimento. Sem escolha, vale o que a fatura já usava (o do orçamento de
 * origem, a previsão dele e os padrões da empresa): é o que `classificacaoSugerida` devolve.
 */
import type { Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { chaveDiaCivil } from "@/lib/fuso";
import { contaPadraoDaEmpresa } from "@/lib/financeiro/conta-padrao";
import { FORMAS_DA_PARCELA, type FormaDaParcela } from "@/lib/financeiro/parcelas";
import { categoriaDaReceitaId } from "@/lib/financeiro/plano-categorias-server";
import { classificacaoDaConta } from "@/lib/orcamentos/venda-server";
import { categoriaParaGravar, contaBancariaParaGravar } from "@/lib/ref-empresa";
import { diaDoCalendario } from "@/lib/validations";

export const classificacaoSchema = z.object({
  dataCompetencia: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(diaDoCalendario, "Data de competência inválida. Confira o dia, o mês e o ano."),
  categoriaId: z.string().min(1).max(100),
  formaPagamento: z.enum(FORMAS_DA_PARCELA as [FormaDaParcela, ...FormaDaParcela[]]).nullable(),
  contaBancariaId: z.string().min(1).max(100).nullable(),
}).strict();
export type ClassificacaoDaFatura = z.infer<typeof classificacaoSchema>;

/** O orçamento de origem e a previsão dele que a fatura adota (a mesma escolha de lib/financeiro-server › previsoesDeOrcamento) */
async function origemDaOs(empresaId: string, osId: string) {
  const os = await prisma.ordemServico.findFirst({
    where: { id: osId, empresaId },
    select: { clienteId: true, orcamentoOrigemId: true, orcamentoOrigem: { select: { dataVenda: true, categoriaId: true, centroCustoId: true, contaBancariaId: true, formaPagamento: true, observacaoPagamento: true } } },
  });
  const previsao = os?.orcamentoOrigemId ? await prisma.contaReceber.findFirst({
    where: {
      empresaId, clienteId: os.clienteId, orcamentoId: os.orcamentoOrigemId, medicaoId: null, contratoId: null, excluidaEm: null, status: "PREVISTO",
      OR: [{ boletoStatus: null }, { boletoStatus: { not: "EMITIDO" } }],
    },
    orderBy: { criadoEm: "asc" }, select: { dataCompetencia: true, categoriaId: true, formaPagamento: true, contaBancariaId: true },
  }) : null;
  return { venda: os?.orcamentoOrigem ? classificacaoDaConta(os.orcamentoOrigem) : {}, previsao };
}

/** O que a conta levaria sem ninguém escolher. A conta de recebimento abre com a padrão, como na Nova receita */
export async function classificacaoSugerida(empresaId: string, osId: string, p: { soProdutos: boolean; hoje: string }) {
  const { venda, previsao } = await origemDaOs(empresaId, osId);
  const [categoria, conta] = await Promise.all([categoriaDaReceitaId(prisma, empresaId, "MEDICAO", p.soProdutos), contaPadraoDaEmpresa(empresaId)]);
  const competencia = (venda.dataCompetencia as Date | undefined) ?? previsao?.dataCompetencia;
  return {
    dataCompetencia: competencia ? chaveDiaCivil(competencia) : p.hoje,
    categoriaId: (venda.categoriaId as string | undefined) ?? previsao?.categoriaId ?? categoria ?? "",
    formaPagamento: ((venda.formaPagamento as FormaDaParcela | undefined) ?? previsao?.formaPagamento ?? null) as FormaDaParcela | null,
    contaBancariaId: (venda.contaBancariaId as string | undefined) ?? previsao?.contaBancariaId ?? conta ?? null,
  };
}

/** Confere (empresa, ativa, de receita) e devolve o que gravar. A que o orçamento ou a previsão já tinha vale mesmo inativa. Lança ErroRefEmpresa */
export async function classificacaoParaGravar(empresaId: string, osId: string, c: ClassificacaoDaFatura): Promise<Prisma.ContaReceberUncheckedUpdateInput> {
  const { venda, previsao } = await origemDaOs(empresaId, osId);
  const manter = (campo: "categoriaId" | "contaBancariaId") => [venda[campo], previsao?.[campo]].find((x) => x === c[campo]) as string | undefined;
  const [categoria, conta] = await Promise.all([
    categoriaParaGravar(c.categoriaId, empresaId, manter("categoriaId"), "RECEITA"),
    contaBancariaParaGravar(c.contaBancariaId, empresaId, manter("contaBancariaId")),
  ]);
  return {
    dataCompetencia: new Date(`${c.dataCompetencia}T00:00:00.000Z`), categoriaId: categoria.categoriaId, categoria: categoria.nome,
    formaPagamento: c.formaPagamento, contaBancariaId: conta.contaBancariaId, banco: conta.banco ?? null,
  };
}
