import type { Metadata } from "next";
import { ProtegerSaida } from "@/components/ui/proteger-saida";
import { TEXTO_DESCARTAR_EDICOES } from "@/lib/ui/sair-sem-salvar";
import { redirect } from "next/navigation";
import { pode } from "@/lib/permissoes";
import { prisma } from "@/lib/prisma";
import { TelaCheia } from "@/components/ui/tela-cheia";
import { NovaReceita } from "@/components/financeiro/lancamento/nova-receita";
import { exigirModuloNaPagina } from "@/lib/modulos/pagina";
import { contaPadraoDaEmpresa } from "@/lib/financeiro/contas-bancarias-server";
import { PARAM_RECEITA_PRODUTO, categoriaDeProduto } from "@/lib/financeiro/lancamento";
import { camposParaClonar } from "@/lib/financeiro/clonar-lancamento-server";
import { importadoParaFormulario } from "@/lib/importacoes/servidor";
import { lerRegra } from "@/lib/financeiro/regra-retencao";

export const metadata: Metadata = { title: "Nova receita" };

const AJUDA = "Receita que não nasce de fatura de OS, orçamento ou contrato. O boleto é emitido depois, na lista de Contas a receber.";

/**
 * Nova receita: a "Receita diversa" do botão Nova receita ▾ (pergunta 9). A "Receita de produto" abre aqui também,
 * com `?receita=produto`: a categoria de venda de produtos já vem escolhida (o Frivo não emite nota de produto).
 * Criar cobrança é mexer em dinheiro: Financeiro › contas a receber (a mesma permissão da rota).
 */
export default async function NovaCobrancaPage({ searchParams }: { searchParams: Promise<{ receita?: string; clonar?: string; ler?: string; importacao?: string; importado?: string; lancamento?: string }> }) {
  const u = (await exigirModuloNaPagina("financeiro"))!.user!;
  if (!pode(u.permissoes, "financeiro", "contasReceber", u.role)) redirect("/sem-permissao");

  const { receita, clonar, ler, importacao, importado, lancamento } = await searchParams;
  // importado: um lançamento da fila de Importações (que é do fluxo de caixa); se já saiu da fila, volta para ela
  const daFila = importado && pode(u.permissoes, "financeiro", "fluxoCaixa", u.role)
    ? await importadoParaFormulario(u.empresaId, { documentoId: importado, lancamentoId: lancamento ?? null }, "RECEITA") : null;
  if (importado && !daFila) redirect("/financeiro/importacoes");
  // Clonar lançamento (Extrato › Ações): abre preenchida com a receita da empresa; de outra empresa, abre em branco
  const copia = clonar ? await camposParaClonar(u.empresaId, "receber", clonar) : null;
  const categoriaInicial = receita === PARAM_RECEITA_PRODUTO
    ? categoriaDeProduto(await prisma.categoriaFinanceira.findMany({ where: { empresaId: u.empresaId, ativo: true }, select: { id: true, nome: true, ativo: true, tipo: true, grupo: true } }))?.id ?? ""
    : "";

  // Retenções na fonte: a grade já traz a alíquota de ISS da empresa (desmarcada) e, com a regra automática ligada em
  // Dados fiscais, vem marcada pelo regime do cliente
  const cfg = await prisma.configuracao.findUnique({ where: { empresaId: u.empresaId }, select: { issAliquota: true, regraRetencao: true } });
  const regra = lerRegra(cfg?.regraRetencao);

  return (
    // Em tela cheia, como no Conta Azul (components/ui/tela-cheia.tsx): o X, o Voltar e o Esc voltam para a lista.
    // O Ler documento (Preencher com a ajuda da IA) vai para a barra do título: o NovaReceita monta o botão
    <TelaCheia titulo="Nova receita" dica={AJUDA} lista="/financeiro/contas-receber">
      <ProtegerSaida texto={TEXTO_DESCARTAR_EDICOES}><NovaReceita cabecalho={{ titulo: "Nova receita", dica: AJUDA, voltar: "/financeiro/contas-receber" }}
        contaPadraoId={await contaPadraoDaEmpresa(u.empresaId)} categoriaInicial={categoriaInicial} copia={copia ?? undefined} abrirLeitura={ler === "1"} importacaoId={importacao ?? null} importado={daFila}
        retencao={{ aliquotaIss: cfg?.issAliquota == null ? null : Number(cfg.issAliquota), regra: regra.ativa ? regra : null }} /></ProtegerSaida>
    </TelaCheia>
  );
}
