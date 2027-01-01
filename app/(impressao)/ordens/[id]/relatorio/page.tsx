import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { pode } from "@/lib/permissoes";
import { prisma } from "@/lib/prisma";
import { relatorioInterno } from "@/lib/relatorio-os/dados";
import { linkarDocumento } from "@/lib/relatorio-os/foto-link";
import { noEscopo } from "@/lib/escopo/proprios-server";
import { executadoPorDaOs } from "@/lib/relatorio-os/executado-por-server";
import { RelatorioOsDocumento } from "@/components/relatorio/relatorio-os-documento";
import { BarraRelatorioOs } from "@/components/relatorio/barra-relatorio-os";
import { metadataImpressaoRelatorioDaOs } from "@/lib/impressao/titulo-arquivo-server";
import { FaixaRevisaoRt } from "@/components/relatorio/revisao-rt";
import { modeloDoRelatorio } from "@/lib/relatorio-os/modelo-server";
import { textoDaRevisao } from "@/lib/relatorio-os/revisao-rt";
import { marcaDoConteudo } from "@/lib/relatorio-os/revisao-rt-server";
import { tecnicoDaSessao } from "@/lib/tecnico/sessao";
import { FotosNaImpressao } from "@/components/relatorio/fotos-na-impressao";

export const dynamic = "force-dynamic";
/** O título é o nome do arquivo ao salvar em PDF: "Relatório OS-1287 - Cliente", o mesmo do link do cliente */
export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const [{ id }, session] = await Promise.all([params, auth()]);
  return metadataImpressaoRelatorioDaOs(id, session?.user?.empresaId);
}

/**
 * Relatório da OS para quem tem login (Ordens › visualizar), da empresa da sessão. Relatório único (decisão do
 * Edione, 21/12): é exatamente o que o cliente vê no link, no portal e no PDF; não há versão interna. O antigo
 * "?versao=cliente" é ignorado (abre o mesmo). Fica fora do layout do painel para imprimir limpo (A4).
 */
export default async function RelatorioOsInternoPage({ params, searchParams }: {
  params: Promise<{ id: string }>; searchParams: Promise<{ imprimir?: string }>;
}) {
  const [{ id }, sp, session] = await Promise.all([params, searchParams, auth()]);
  const u = session?.user;
  if (!u) redirect(`/login?callbackUrl=/ordens/${id}/relatorio`);
  if (!pode(u.permissoes, "ordens", "visualizar", u.role)) redirect("/sem-permissao");
  // PJ4.2 — "Ver só os próprios": a OS de outra pessoa não existe para quem tem a marca (o mesmo 404 da OS)
  if (!(await noEscopo(u, "ordem", id))) notFound();
  // DOC-23: as fotos não vão dentro do HTML; cada uma aponta para a rota de foto da OS, já no tamanho de impressão
  // A marca sai antes da leitura: o que mudar no meio derruba a assinatura, nunca passa sem ser lido
  const antes = (await modeloDoRelatorio(id, u.empresaId))?.exigeRt ? await marcaDoConteudo(id, u.empresaId) : null;
  const r = await relatorioInterno(id, u.empresaId, { fotos: "referencia" });
  if (!r) notFound();
  const dados = linkarDocumento(r.dados, { base: `/api/ordens/${encodeURIComponent(id)}/relatorio-foto` }, true);
  // O modelo exige responsável técnico: a empresa lê o relatório inteiro, e quem assina é ele, sobre o que está na tela
  const rt = r.rt;
  const souEle = rt?.situacao === "PENDENTE" && rt.osConcluida && !!rt.rt && (await tecnicoDaSessao(session))?.id === rt.rt.id;
  const [geral, executadoPor] = await Promise.all([
    prisma.relatorioOs.findFirst({ where: { ordemServicoId: id, empresaId: u.empresaId, escopo: "GERAL" }, orderBy: { criadoEm: "desc" }, select: { tokenPublico: true } }),
    executadoPorDaOs(id, u.empresaId), // R1: a assinatura de cada técnico, congelada na conclusão
  ]);

  const marca = souEle && geral ? antes : null;

  return (
    <>
      <style>{`
        @page { size: A4; margin: 1.5cm; }
        @media print { html, body { background: white !important; } .print-hide { display: none !important; } }
      `}</style>
      <div className="min-h-screen bg-surface-page py-4 sm:py-6 print:min-h-0 print:bg-white print:py-0">
        <FotosNaImpressao />
        <BarraRelatorioOs osId={id} linkCliente={geral ? `/relatorio/os/${geral.tokenPublico}` : null} imprimir={sp.imprimir === "1"} emRevisao={rt?.situacao === "PENDENTE"} />
        {rt && <div className="max-w-4xl mx-auto mb-3 px-3 sm:px-0"><FaixaRevisaoRt osId={id} texto={textoDaRevisao(rt)} assinado={rt.situacao === "ASSINADO"} marca={marca} /></div>}
        <div className="max-w-4xl mx-auto bg-white p-4 sm:p-6 md:p-10 sm:rounded-2xl shadow-card print:shadow-none print:rounded-none print:p-0">
          <RelatorioOsDocumento dados={dados} config={r.config} executadoPor={executadoPor} recolher />
        </div>
      </div>
    </>
  );
}
