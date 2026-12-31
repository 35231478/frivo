import type { Metadata } from "next";
import { TelaCheia } from "@/components/ui/tela-cheia";
import { ProtegerSaida } from "@/components/ui/proteger-saida";
import { TEXTO_DESCARTAR_EDICOES } from "@/lib/ui/sair-sem-salvar";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { pode } from "@/lib/permissoes";
import { NovaDespesa } from "@/components/financeiro/lancamento/nova-despesa";
import { exigirModuloNaPagina } from "@/lib/modulos/pagina";
import { contaPadraoDaEmpresa } from "@/lib/financeiro/contas-bancarias-server";
import { camposParaClonar } from "@/lib/financeiro/clonar-lancamento-server";
import { manutencaoParaLancar } from "@/lib/veiculos/manutencao-financeiro-server";
import { recusaFolhaDoLancamento } from "@/lib/financeiro/sigilo-folha-server";

export const metadata: Metadata = { title: "Nova despesa" };

const AJUDA = "Despesa que não vem de nota de compra (serviço, aluguel, taxa). A de NF-e é criada ao lançar a nota em Estoque › Notas de compras.";

/**
 * Nova despesa: o formulário comum da Nova receita no tipo despesa (docs/contas-pagar/proposta.md, P1).
 * Criar conta a pagar é mexer em dinheiro: Financeiro › fluxo de caixa (a mesma permissão da rota).
 */
export default async function NovaContaPagarPage({ searchParams }: { searchParams: Promise<{ clonar?: string; documento?: string; importacao?: string; ler?: string; manutencao?: string; cartao?: string }> }) {
  const u = (await exigirModuloNaPagina("financeiro"))!.user!;
  if (!pode(u.permissoes, "financeiro", "fluxoCaixa", u.role)) redirect("/sem-permissao");
  // Clonar lançamento (Extrato › Ações): abre preenchida com a despesa da empresa; de outra empresa, abre em branco
  // documento: o lido no chat da Frivo IA (só um id; a leitura mora na memória da aba, nunca na URL)
  const { clonar, documento, importacao, ler, manutencao: manutencaoId, cartao: cartaoPedido } = await searchParams;
  const copia = clonar && !(await recusaFolhaDoLancamento(u, clonar)) ? await camposParaClonar(u.empresaId, "pagar", clonar) : null;
  // D-44, "Lançar no financeiro" da manutenção do veículo: abre preenchida; a que já tem conta abre a conta
  const manutencao = manutencaoId && !copia && pode(u.permissoes, "veiculos", "visualizar", u.role) ? await manutencaoParaLancar(u.empresaId, manutencaoId) : null;
  if (manutencao?.conta) redirect(`/financeiro/contas-pagar/${manutencao.conta.id}`);
  // "Adicionar lançamento" na fatura: o cartão ativo da empresa já vem escolhido (de outra empresa, a conta padrão)
  const cartao = cartaoPedido && !copia && !manutencao
    ? await prisma.contaBancaria.findFirst({ where: { id: cartaoPedido, empresaId: u.empresaId, tipo: "CARTAO_CREDITO", ativo: true }, select: { id: true } }) : null;

  return (
    // Em tela cheia, como no Conta Azul (components/ui/tela-cheia.tsx). O botão Ler documento (Frivo IA, Fase 2) vai
    // de dentro da Nova despesa para a barra do título
    <TelaCheia titulo="Nova despesa" dica={AJUDA} nomeDaDica="Ajuda rápida" lista="/financeiro/contas-pagar">
      <ProtegerSaida texto={TEXTO_DESCARTAR_EDICOES}>
        <NovaDespesa contaPadraoId={await contaPadraoDaEmpresa(u.empresaId)} cartaoId={cartao?.id ?? null} copia={copia ?? manutencao?.campos}
          manutencao={manutencao ? { id: manutencao.id, veiculo: manutencao.veiculo } : undefined} documentoId={documento ?? null} importacaoId={importacao ?? null} lerAoEntrar={ler === "1"}
          cabecalho={{ titulo: "Nova despesa", dica: AJUDA, voltar: "/financeiro/contas-pagar" }} />
      </ProtegerSaida>
    </TelaCheia>
  );
}
