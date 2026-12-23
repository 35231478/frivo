import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { exigirModuloNaPagina } from "@/lib/modulos/pagina";
import { pode } from "@/lib/permissoes";
import { carregarFila } from "@/lib/importacoes/servidor";
import { telaDaCaixa } from "@/lib/importacoes/email-server";
import { abaValida } from "@/lib/importacoes/fila";
import { FilaImportacoes } from "@/components/financeiro/importacoes/fila-importacoes";
import { Dica } from "@/components/ui/dica";

export const metadata: Metadata = { title: "Importações" };

const AJUDA = "PDF, foto ou XML das despesas e das receitas. Confira o que foi lido e crie a conta. Um arquivo pode ter vários lançamentos.";

/**
 * Financeiro › Importações (21/12, paridade com o Conta Azul): a fila única dos documentos de despesa e de receita. Ver =
 * Financeiro › visualizar; enviar, lançar e descartar = Financeiro › fluxo de caixa (a mesma permissão da Nova
 * despesa); criar receita pede também contas a receber. O perfil somente leitura (Contador) vê a fila e baixa os arquivos.
 */
export default async function ImportacoesPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const session = await exigirModuloNaPagina("financeiro");
  const u = session.user;
  if (!pode(u.permissoes, "financeiro", "visualizar", u.role)) redirect("/sem-permissao");
  const podeLancar = !u.somenteLeitura && pode(u.permissoes, "financeiro", "fluxoCaixa", u.role);
  const aba = abaValida(sp.aba);
  const [tela, caixaEmail] = await Promise.all([carregarFila(u.empresaId, { aba, doc: sp.doc ?? null, lancamento: sp.item ?? null }), podeLancar ? telaDaCaixa(u.empresaId) : null]);
  return <FilaImportacoes tela={tela} podeLancar={podeLancar} podeReceita={podeLancar && pode(u.permissoes, "financeiro", "contasReceber", u.role)} abertoNoCelular={!!sp.doc && !!tela.selecionado} caixaEmail={caixaEmail} ajuda={<Dica texto={AJUDA} rotulo="Importações" lado="direita" />} />;
}
