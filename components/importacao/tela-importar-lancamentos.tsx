import { redirect } from "next/navigation";
import { pode } from "@/lib/permissoes";
import { exigirModuloNaPagina } from "@/lib/modulos/pagina";
import { listarLotes } from "@/lib/importacao/lotes";
import { ENTIDADE_LANCAMENTOS } from "@/lib/importacao/lancamentos";
import { ENTIDADE_RECEITAS } from "@/lib/importacao/receitas";
import { ENTIDADE_DESPESAS } from "@/lib/importacao/despesas";
import { PageHeader } from "@/components/ui/page-header";
import { ImportacoesLotes } from "@/components/implantacao/importacoes-lotes";
import { ImportarLancamentos } from "@/components/importacao/importar-lancamentos";

const AJUDA = "Uma planilha com receitas e despesas: entrada com valor positivo, saída com o sinal de menos. Nada é lançado antes da conferência, e enviar a mesma planilha de novo não lança em dobro.";

/**
 * Importar receitas e despesas (Contas a receber, Contas a pagar, Extrato e Competência › Importar ▾ › Por planilha
 * manualmente): os arquivos já importados e, no botão, a importação em etapas (abre direto quando se vem do menu). Entra
 * quem lança um dos dois lados; a linha do outro lado fica de fora, com o motivo.
 */
export async function TelaImportarLancamentos({ voltar }: { voltar: { href: string; rotulo: string; acao: string } }) {
  const u = (await exigirModuloNaPagina("financeiro"))!.user!;
  const tem = (acao: "contasReceber" | "fluxoCaixa") => pode(u.permissoes, "financeiro", acao, u.role);
  if (!tem("contasReceber") && !tem("fluxoCaixa")) redirect("/sem-permissao");
  const lotes = await listarLotes(u.empresaId, 50, [ENTIDADE_LANCAMENTOS, ...(tem("contasReceber") ? [ENTIDADE_RECEITAS] : []), ...(tem("fluxoCaixa") ? [ENTIDADE_DESPESAS] : [])]);
  return (
    <div className="space-y-4">
      <PageHeader title="Importar receitas e despesas" dica={AJUDA} backHref={voltar.href} actions={<ImportarLancamentos voltar={voltar} abrir />} />
      <ImportacoesLotes lotes={lotes} tabela semDesfazer={!pode(u.permissoes, "configuracoes", "gerenciar", u.role)} />
    </div>
  );
}
