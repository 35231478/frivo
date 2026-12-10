import type { Metadata } from "next";
import { ProtegerSaida } from "@/components/ui/proteger-saida";
import { notFound } from "next/navigation";
import { redirect } from "next/navigation";
import { pode } from "@/lib/permissoes";
import { prisma } from "@/lib/prisma";
import { chaveDiaCivil } from "@/lib/fuso";
import { PageHeader } from "@/components/ui/page-header";
import { EditarDespesa, type ContaDoEditar } from "@/components/financeiro/lancamento/editar-despesa";
import { motivoNaoEditarContaPagar } from "@/lib/cadastros/regras-arquivar";
import { lerRateioPagar } from "@/lib/financeiro/rateio-pagar-server";
import { regraSemFim } from "@/lib/financeiro/conta-pagar-recorrencia";
import { aceitaObraNoEditar, contraparteDaConta, motivoContraparteTravada } from "@/lib/financeiro/lancamento";
import { temModulo } from "@/lib/modulos/servidor";
import { exigirModuloNaPagina } from "@/lib/modulos/pagina";

export const metadata: Metadata = { title: "Editar despesa" };

const AJUDA = "Dá para corrigir dados, classificação e boleto enquanto a conta não está paga ou cancelada. O que já foi pago não muda por aqui: pagamento é registrado na ficha da conta. Numa conta de despesa recorrente, o alcance do ajuste é uma escolha: só este mês, ou este e os próximos que ainda estão em aberto.";

/** A data civil (AAAA-MM-DD) ou null */
const dia = (d: Date | null) => (d ? chaveDiaCivil(d) : null);

/**
 * Editar despesa: o formulário comum da Nova despesa, aberto com a conta (docs/contas-pagar/p9-editar.md).
 * Editar conta é mexer em dinheiro: Financeiro › fluxo de caixa (a mesma permissão da rota).
 */
export default async function EditarContaPagarPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const u = (await exigirModuloNaPagina("financeiro"))!.user!;
  if (!pode(u.permissoes, "financeiro", "fluxoCaixa", u.role)) redirect("/sem-permissao");
  const empresaId = u.empresaId;

  const conta = await prisma.contaPagar.findFirst({
    where: { id, empresaId },
    include: {
      tecnico: { select: { id: true, nome: true } },
      despesaCampo: { select: { id: true } },
      _count: { select: { despesasReembolso: true, fechamentoLinhas: true } },
    },
  });
  if (!conta) notFound();
  // Paga ou cancelada está encerrada (a rota recusa a gravação): volta para a ficha da conta
  if (motivoNaoEditarContaPagar(conta)) redirect(`/financeiro/contas-pagar/${id}`);

  // A regra antiga sem fim pede o término no "esta e as próximas" (P4, sempre com fim)
  const [regra, rateio, comProjetos] = await Promise.all([
    conta.recorrenciaId
      ? prisma.contaPagarRecorrencia.findFirst({ where: { id: conta.recorrenciaId, empresaId }, select: { fimAno: true, fimMes: true, ocorrencias: true } })
      : null,
    lerRateioPagar(prisma, conta.id),
    temModulo(empresaId, "projetos"),
  ]);
  const travada = motivoContraparteTravada({
    notaCompraId: conta.notaCompraId, reembolsoTipo: conta.reembolsoTipo,
    deDespesaCampo: !!conta.despesaCampo || conta._count.despesasReembolso > 0, deComissao: conta._count.fechamentoLinhas > 0,
  });

  const dados: ContaDoEditar = {
    id: conta.id, numero: conta.numero,
    contraparteId: contraparteDaConta(conta),
    fornecedorTexto: !conta.fornecedorId && !conta.tecnicoId && conta.fornecedor ? conta.fornecedor : null,
    fornecedorCnpj: conta.fornecedorCnpj,
    colaborador: conta.tecnico ? { id: conta.tecnico.id, nome: conta.tecnico.nome } : null,
    descricao: conta.descricao,
    valorTotal: Number(conta.valorTotal), valorPago: Number(conta.valorPago),
    dataVencimento: dia(conta.dataVencimento), dataCompetencia: dia(conta.dataCompetencia), previsaoPagamento: dia(conta.previsaoPagamento),
    formaPagamento: conta.formaPagamento, contaBancariaId: conta.contaBancariaId,
    categoriaId: conta.categoriaId, centroCustoId: conta.centroCustoId, codigoReferencia: conta.codigoReferencia,
    observacao: conta.observacao, linhaDigitavel: conta.linhaDigitavel, projetoId: conta.projetoId,
    rateio,
    recorrenciaId: conta.recorrenciaId,
    recorrenciaSemFim: !!regra && regraSemFim(regra),
    contraparteTravada: travada,
    aceitaObra: aceitaObraNoEditar(conta, comProjetos, pode(u.permissoes, "projetos", "visualizar", u.role)),
  };

  return (
    <div className="max-w-6xl mx-auto">
      <PageHeader title={`Editar ${conta.numero}`} description={conta.tecnico?.nome ?? conta.fornecedor} dica={AJUDA} backHref="/financeiro/contas-pagar" />
      <ProtegerSaida><EditarDespesa conta={dados} /></ProtegerSaida>
    </div>
  );
}
