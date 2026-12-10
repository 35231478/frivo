import type { Metadata } from "next";
import { ProtegerSaida } from "@/components/ui/proteger-saida";
import { notFound } from "next/navigation";
import { redirect } from "next/navigation";
import { pode } from "@/lib/permissoes";
import { prisma } from "@/lib/prisma";
import { chaveDiaCivil } from "@/lib/fuso";
import { PageHeader } from "@/components/ui/page-header";
import { ContaPagarForm } from "@/components/financeiro/conta-pagar-form";
import { motivoNaoEditarContaPagar } from "@/lib/cadastros/regras-arquivar";
import { lerRateioPagar } from "@/lib/financeiro/rateio-pagar-server";
import { regraSemFim } from "@/lib/financeiro/conta-pagar-recorrencia";
import { exigirModuloNaPagina } from "@/lib/modulos/pagina";

export const metadata: Metadata = { title: "Editar conta a pagar" };

const AJUDA = "Dá para corrigir dados, classificação e boleto enquanto a conta não está paga ou cancelada. O que já foi pago não muda por aqui: pagamento é registrado na ficha da conta. Numa conta de despesa recorrente, o alcance do ajuste é uma escolha: só este mês, ou este e os próximos que ainda estão em aberto.";

export default async function EditarContaPagarPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const u = (await exigirModuloNaPagina("financeiro"))!.user!;
  // Editar conta é mexer em dinheiro: Financeiro › fluxo de caixa (a mesma permissão da rota)
  if (!pode(u.permissoes, "financeiro", "fluxoCaixa", u.role)) redirect("/sem-permissao");
  const empresaId = u.empresaId;

  const conta = await prisma.contaPagar.findFirst({ where: { id, empresaId } });
  if (!conta) notFound();
  // Paga ou cancelada está encerrada (a rota recusa a gravação): volta para a ficha da conta
  if (motivoNaoEditarContaPagar(conta)) redirect(`/financeiro/contas-pagar/${id}`);

  // A regra antiga sem fim pede o término no "esta e as próximas" (P4, sempre com fim)
  const regra = conta.recorrenciaId
    ? await prisma.contaPagarRecorrencia.findFirst({ where: { id: conta.recorrenciaId, empresaId }, select: { fimAno: true, fimMes: true, ocorrencias: true } })
    : null;

  const initialData = {
    ...conta,
    valorTotal: Number(conta.valorTotal),
    // o formulário usa o que já foi pago para decidir o ALCANCE do ajuste numa conta recorrente
    valorPago: Number(conta.valorPago),
    saldoRestante: Number(conta.saldoRestante),
    dataVencimento: conta.dataVencimento ? conta.dataVencimento.toISOString() : null,
    dataCompetencia: conta.dataCompetencia ? chaveDiaCivil(conta.dataCompetencia) : null,
    previsaoPagamento: conta.previsaoPagamento ? chaveDiaCivil(conta.previsaoPagamento) : null,
    // Rateio (P3): a conta com rateio abre com as linhas
    rateio: await lerRateioPagar(prisma, conta.id),
    recorrenciaSemFim: !!regra && regraSemFim(regra),
  };

  return (
    <div className="max-w-3xl mx-auto">
      <PageHeader title={`Editar ${conta.numero}`} description={conta.fornecedor} dica={AJUDA} backHref="/financeiro/contas-pagar" />
      <ProtegerSaida><ContaPagarForm initialData={initialData} /></ProtegerSaida>
    </div>
  );
}
