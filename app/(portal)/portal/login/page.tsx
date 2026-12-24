import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { PortalEntrada } from "@/components/portal/portal-entrada";
import { PortalLoginForm } from "@/components/portal/portal-login-form";
import { LimparCachesDaSessao } from "@/components/pwa/limpar-caches-da-sessao";
import { getPortalSession } from "@/lib/auth-portal";
import { marcaDaEntrada } from "@/lib/portal/empresa-da-entrada";
import { destinoDoPortal, destinoSeguroDoPortal } from "@/lib/portal/senha-provisoria";

export const metadata: Metadata = { title: "Portal do cliente · Entrar" };
export const dynamic = "force-dynamic";

export default async function PortalLoginPage({ searchParams }: { searchParams: Promise<{ destino?: string }> }) {
  const { destino } = await searchParams;
  const voltarPara = destinoSeguroDoPortal(destino);
  // Já logado: para onde ia (link do e-mail), o painel do portal, ou a tela de troca se a senha ainda é a provisória
  const sessao = await getPortalSession({ comTroca: true });
  if (sessao?.user) redirect(destinoDoPortal(sessao.user, voltarPara));

  return (
    <PortalEntrada marca={await marcaDaEntrada()} rodape="Chamados, equipamentos, documentos e faturas em um só lugar.">
      <LimparCachesDaSessao />
      <h1 className="text-lg font-semibold text-ink">Entrar</h1>
      <p className="text-sm text-ink-muted mt-1 mb-6">Entre com o e-mail de acesso e a senha.</p>
      <PortalLoginForm destino={voltarPara} />
    </PortalEntrada>
  );
}
