import type { Metadata } from "next";
import { ProtegerSaida } from "@/components/ui/proteger-saida";
import { TEXTO_DESCARTAR_EDICOES } from "@/lib/ui/sair-sem-salvar";
import { notFound } from "next/navigation";
import { redirect } from "next/navigation";
import { pode } from "@/lib/permissoes";
import { TelaCheia } from "@/components/ui/tela-cheia";
import { EditarDespesa } from "@/components/financeiro/lancamento/editar-despesa";
import { dadosDoEditarPagar } from "@/lib/financeiro/conta-pagar-editar-server";
import { exigirModuloNaPagina } from "@/lib/modulos/pagina";
import { baixaConciliadaDaConta } from "@/lib/financeiro/conciliacao-guarda";
import { hrefDetalhePagar } from "@/lib/financeiro/movimentos";
import { prisma } from "@/lib/prisma";
import { recusaFolha } from "@/lib/financeiro/sigilo-folha-server";

export const metadata: Metadata = { title: "Editar despesa" };

const AJUDA = "Dados, classificação e boleto podem ser corrigidos enquanto a conta não está paga nem cancelada. Na despesa recorrente, o ajuste vale só para este mês ou também para os próximos em aberto.";

/**
 * Editar despesa: o formulário comum da Nova despesa, aberto com a conta (docs/contas-pagar/p9-editar.md).
 * Editar conta é mexer em dinheiro: Financeiro › fluxo de caixa (a mesma permissão da rota). Os dados são os mesmos do
 * "Editar lançamento" empilhado no detalhe (PR E): lib/financeiro/conta-pagar-editar-server.
 */
export default async function EditarContaPagarPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const u = (await exigirModuloNaPagina("financeiro"))!.user!;
  if (!pode(u.permissoes, "financeiro", "fluxoCaixa", u.role)) redirect("/sem-permissao");
  if (await recusaFolha(u, id)) redirect("/sem-permissao");

  const r = await dadosDoEditarPagar(u.empresaId, id, u);
  if ("erro" in r) {
    if (r.erro === "nao-encontrada") notFound();
    // Paga ou cancelada está encerrada (a rota recusa a gravação): volta para a ficha da conta
    redirect(`/financeiro/contas-pagar/${id}`);
  }

  // Conciliada com o extrato do banco: o detalhe, onde o Editar abre só com a descrição e os anexos
  if (await baixaConciliadaDaConta(prisma, u.empresaId, "pagar", id)) redirect(hrefDetalhePagar(id));

  return (
    // Em tela cheia, como no Conta Azul (components/ui/tela-cheia.tsx): o X, o Voltar e o Esc voltam para a lista
    <TelaCheia titulo={`Editar ${r.conta.numero}`} dica={AJUDA} lista="/financeiro/contas-pagar" aoLadoDoTitulo={r.subtitulo ?? undefined}>
      <ProtegerSaida texto={TEXTO_DESCARTAR_EDICOES}><EditarDespesa conta={r.conta} /></ProtegerSaida>
    </TelaCheia>
  );
}
