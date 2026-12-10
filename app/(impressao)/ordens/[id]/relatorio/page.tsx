import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { pode } from "@/lib/permissoes";
import { prisma } from "@/lib/prisma";
import { relatorioInterno } from "@/lib/relatorio-os/dados";
import { linkarDocumento } from "@/lib/relatorio-os/foto-link";
import { noEscopo } from "@/lib/escopo/proprios-server";
import { getConfigRelatorio } from "@/lib/relatorio-os/config-server";
import { executadoPorDaOs } from "@/lib/relatorio-os/executado-por-server";
import { RelatorioOsDocumento } from "@/components/relatorio/relatorio-os-documento";
import { BarraRelatorioOs } from "@/components/relatorio/barra-relatorio-os";
import { FotosNaImpressao } from "@/components/relatorio/fotos-na-impressao";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Relatório da OS", robots: { index: false, follow: false } };

/**
 * Relatório da OS para quem tem login (Ordens › visualizar), da empresa da sessão:
 *  - padrão: VERSÃO INTERNA (todas as seções ligadas, inclusive as "só interno");
 *  - ?versao=cliente: prévia exata do que o cliente vê no link público.
 * Fica fora do layout do painel para imprimir limpo (A4).
 */
export default async function RelatorioOsInternoPage({ params, searchParams }: {
  params: Promise<{ id: string }>; searchParams: Promise<{ versao?: string; imprimir?: string }>;
}) {
  const [{ id }, sp, session] = await Promise.all([params, searchParams, auth()]);
  const u = session?.user;
  if (!u) redirect(`/login?callbackUrl=/ordens/${id}/relatorio`);
  if (!pode(u.permissoes, "ordens", "visualizar", u.role)) redirect("/sem-permissao");
  // PJ4.2 — "Ver só os próprios": a OS de outra pessoa não existe para quem tem a marca (o mesmo 404 da OS)
  if (!(await noEscopo(u, "ordem", id))) notFound();
  // DOC-23: as fotos não vão dentro do HTML; cada uma aponta para a rota de foto da OS, já no tamanho de impressão
  const versao = sp.versao === "cliente" ? "cliente" : "interna";
  // A prévia do cliente esconde os formulários privados, como o link dele (parte 6)
  const r = await relatorioInterno(id, u.empresaId, { fotos: "referencia", cliente: versao === "cliente" });
  if (!r) notFound();
  const dados = linkarDocumento(r.dados, { base: `/api/ordens/${encodeURIComponent(id)}/relatorio-foto` }, true);
  const [config, geral, executadoPor] = await Promise.all([
    getConfigRelatorio(u.empresaId),
    prisma.relatorioOs.findFirst({ where: { ordemServicoId: id, empresaId: u.empresaId, escopo: "GERAL" }, orderBy: { criadoEm: "desc" }, select: { tokenPublico: true } }),
    executadoPorDaOs(id, u.empresaId), // R1: a assinatura de cada técnico, congelada na conclusão
  ]);

  return (
    <>
      <style>{`
        @page { size: A4; margin: 1.5cm; }
        @media print { html, body { background: white !important; } .print-hide { display: none !important; } }
      `}</style>
      <div className="min-h-screen bg-surface-page py-4 sm:py-6 print:min-h-0 print:bg-white print:py-0">
        <FotosNaImpressao />
        <BarraRelatorioOs osId={id} versao={versao} linkCliente={geral ? `/relatorio/os/${geral.tokenPublico}` : null} imprimir={sp.imprimir === "1"} />
        <div className="max-w-4xl mx-auto bg-white p-4 sm:p-6 md:p-10 sm:rounded-2xl shadow-card print:shadow-none print:rounded-none print:p-0">
          <RelatorioOsDocumento dados={dados} config={config} versao={versao} executadoPor={executadoPor} />
        </div>
      </div>
    </>
  );
}
