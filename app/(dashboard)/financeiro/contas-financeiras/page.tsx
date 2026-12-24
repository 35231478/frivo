import type { Metadata } from "next";
import { LinkSePode } from "@/components/ui/link-se-pode";
import { redirect } from "next/navigation";
import { ArrowRight, Building2 } from "lucide-react";
import { pode, type Acao } from "@/lib/permissoes";
import { exigirModuloNaPagina } from "@/lib/modulos/pagina";
import { hojeBR } from "@/lib/periodo";
import { hrefSecaoConfig } from "@/lib/navegacao/configuracoes";
import { contasFinanceirasDaEmpresa } from "@/lib/financeiro/contas-financeiras-server";
import { ContasFinanceirasView } from "@/components/financeiro/contas-financeiras-view";
import { preferenciasDaEmpresa } from "@/lib/financeiro/conciliacao-server";

export const metadata: Metadata = { title: "Contas financeiras" };

/**
 * Contas financeiras (docs/fluxo-extrato/proposta.md, Parte 6): a lista do Conta Azul, o cadastro em passos e o
 * caminho para o detalhe de cada conta. Ler: quem vê o financeiro (como o cadastro de sempre, lib/cadastros);
 * gravar: Fluxo de caixa ou Configurações › gerenciar; abrir o detalhe (o extrato da conta): Fluxo de caixa.
 */
export default async function ContasFinanceirasPage() {
  const session = await exigirModuloNaPagina("financeiro");
  const u = session.user;
  const p = (m: string, a: Acao) => pode(u.permissoes, m, a, u.role);
  if (!p("financeiro", "visualizar") && !p("configuracoes", "visualizar")) redirect("/sem-permissao");
  const agora = new Date();
  // Configurar conciliação no topo: as preferências só para quem abre a conta (Fluxo de caixa)
  const [d, preferencias] = await Promise.all([
    contasFinanceirasDaEmpresa(u.empresaId, agora),
    p("financeiro", "fluxoCaixa") ? preferenciasDaEmpresa(u.empresaId) : Promise.resolve(null),
  ]);
  return (
    <div className="space-y-4">
      <ContasFinanceirasView
        contas={d.contas} emBranco={d.emBranco} total={d.total} hoje={hojeBR(agora)}
        podeEditar={!u.somenteLeitura && (p("financeiro", "fluxoCaixa") || p("configuracoes", "gerenciar"))}
        podeVerDetalhe={p("financeiro", "fluxoCaixa")} preferencias={preferencias}
      />
      {/* As integrações ficam em Configurações, fora do perfil somente leitura (Contador) */}
      {!u.somenteLeitura && <LinkSePode semAcesso={null} href={hrefSecaoConfig("banco-inter")} data-link-inter
        className="flex items-center gap-2 bg-white rounded-card border border-surface-border px-4 py-3 text-sm text-ink hover:bg-surface-alt transition-colors">
        <Building2 className="w-4 h-4 text-primary-600 shrink-0" aria-hidden="true" />
        <span className="flex-1">Integrações bancárias</span>
        <ArrowRight className="w-4 h-4 text-ink-muted" aria-hidden="true" />
      </LinkSePode>}
    </div>
  );
}
