import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { exigirModuloNaPagina } from "@/lib/modulos/pagina";
import { pode } from "@/lib/permissoes";
import { semFolhaPara } from "@/lib/financeiro/sigilo-folha-server";
import { carregarFila } from "@/lib/importacoes/servidor";
import { telaDaCaixa } from "@/lib/importacoes/email-server";
import { abaValida } from "@/lib/importacoes/fila";
import { filtroTipo, telaDeAjuste } from "@/lib/importacoes/lancamentos";
import { contaPadraoDaEmpresa } from "@/lib/financeiro/contas-bancarias-server";
import { prisma } from "@/lib/prisma";
import { FilaImportacoes } from "@/components/financeiro/importacoes/fila-importacoes";
import { Dica } from "@/components/ui/dica";

export const metadata: Metadata = { title: "Importações" };

const AJUDA = "PDF, foto ou XML do que chega. Confira o que foi lido e crie a despesa ou a receita, ou anexe a uma conta que já existe.";

/**
 * Financeiro › Importações (21/12, paridade com o Conta Azul): a fila única dos documentos de despesa e de receita. Ver =
 * Financeiro › visualizar; enviar, lançar e descartar = Financeiro › fluxo de caixa (a mesma permissão da Nova
 * despesa); criar receita pede também Contas a receber. O perfil somente leitura (Contador) vê a fila e baixa os arquivos.
 */
export default async function ImportacoesPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const session = await exigirModuloNaPagina("financeiro");
  const u = session.user;
  if (!pode(u.permissoes, "financeiro", "visualizar", u.role)) redirect("/sem-permissao");
  const podeLancar = !u.somenteLeitura && pode(u.permissoes, "financeiro", "fluxoCaixa", u.role);
  const podeReceber = podeLancar && pode(u.permissoes, "financeiro", "contasReceber", u.role);
  const aba = abaValida(sp.aba), ajuste = podeLancar ? telaDeAjuste(sp.aba) : null;
  const [tela, caixaEmail, whatsapp, contaPadraoId] = await Promise.all([
    carregarFila(u.empresaId, { aba, doc: sp.doc ?? null, filtro: filtroTipo(sp.tipo), soContagem: !!ajuste, semFolha: semFolhaPara(u) }),
    ajuste === "integracoes" ? telaDaCaixa(u.empresaId) : null,
    ajuste === "integracoes" ? prisma.whatsappConta.count({ where: { empresaId: u.empresaId, ativo: true } }) : 0,
    podeLancar && !ajuste ? contaPadraoDaEmpresa(u.empresaId) : null,
  ]);
  return (
    <FilaImportacoes tela={tela} ajuste={ajuste} podeLancar={podeLancar} podeReceber={podeReceber} abertoNoCelular={!!sp.doc && !!tela.selecionado} caixaEmail={caixaEmail} whatsapp={whatsapp > 0}
      contaPadraoId={contaPadraoId} podePlanilha={!u.somenteLeitura} ajuda={<Dica texto={AJUDA} rotulo="Importações" lado="direita" />} />
  );
}
