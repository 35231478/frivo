import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { painelDaTvComModulo } from "@/lib/desempenho/tv-modulo-server";
import { PainelDaTv } from "@/components/desempenho/tv-client";
import { paginaDoLink } from "@/lib/publico/limite-do-link-server";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Ranking do mês", robots: { index: false, follow: false } };

/**
 * MODO TV do Desempenho: rota pública (sem login), só leitura, para deixar aberta numa tela da
 * empresa. A chave é o link gerado na configuração; trocar ou desligar o link derruba esta página.
 */
async function TvPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const painel = await painelDaTvComModulo(token);
  if (!painel) notFound();
  return <PainelDaTv token={token} inicial={painel} />;
}

export default paginaDoLink(TvPage);
