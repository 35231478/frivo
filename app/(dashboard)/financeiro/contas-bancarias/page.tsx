import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/ui/page-header";
import { ContasBancariasTela } from "@/components/cadastros/telas/contas-bancarias";
import { Building2, ArrowRight } from "lucide-react";
import { hrefSecaoConfig } from "@/lib/navegacao/configuracoes";
import { exigirModuloNaPagina } from "@/lib/modulos/pagina";
import { auth } from "@/lib/auth";
import { saldosDaEmpresa } from "@/lib/financeiro/movimentos-server";

export const metadata: Metadata = { title: "Contas bancárias" };

/** Cadastro padronizado (lib/cadastros): permissões em registro.ts (ler: quem vê o financeiro; gravar: fluxo de caixa ou Configurações › gerenciar). */
export default async function ContasBancariasPage() {
  await exigirModuloNaPagina("financeiro");
  const session = await auth();
  const s = session?.user?.empresaId ? await saldosDaEmpresa(session.user.empresaId) : null;
  return (
    <div className="max-w-5xl mx-auto space-y-4">
      <PageHeader title="Contas bancárias" dica="Onde a empresa recebe e paga. A padrão vem marcada nas cobranças e nas despesas novas." backHref="/financeiro" />
      <div className="bg-white rounded-card border border-surface-border p-4 sm:p-6">
        <ContasBancariasTela saldos={{ ativas: s?.ativas ?? 0, emBranco: s?.emBranco ?? 0, total: s?.total ?? 0 }} />
      </div>
      <Link href={hrefSecaoConfig("banco-inter")} data-link-inter
        className="flex items-center gap-2 bg-white rounded-card border border-surface-border px-4 py-3 text-sm text-ink hover:bg-surface-alt transition-colors">
        <Building2 className="w-4 h-4 text-primary-600 shrink-0" aria-hidden="true" />
        <span className="flex-1">Integração bancária (emissão e baixa automática de boletos)</span>
        <ArrowRight className="w-4 h-4 text-ink-muted" aria-hidden="true" />
      </Link>
    </div>
  );
}
