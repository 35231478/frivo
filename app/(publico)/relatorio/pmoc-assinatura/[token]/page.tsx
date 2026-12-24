import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ResultadoDaResposta } from "@/components/public/atualizar-pagina";
import { CheckCircle2, FileText } from "lucide-react";
import { AssinarPlanos } from "@/components/public/assinar-planos";
import { LinkVencido } from "@/components/public/link-vencido";
import { TopoDaEmpresa } from "@/components/portal/topo-da-empresa";
import { getPortalBranding } from "@/lib/portal-server";
import { caminhoPublicoDocumento } from "@/lib/pmoc-avisos";
import { pedidoPeloToken } from "@/lib/pmoc-assinatura-server";
import { linkVencido } from "@/lib/publico/validade";
import { abreSemValidade } from "@/lib/publico/validade-server";
import { formatarData, formatarDataHora } from "@/lib/utils";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Planos de manutenção", robots: { index: false, follow: false } };

/** PMOC do zero: o cliente confere o documento de cada plano do contrato e assina uma vez, por todos. */
export default async function AssinaturaDosPlanosPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const p = await pedidoPeloToken(token);
  if (!p) notFound();
  if (linkVencido([p.enviadoEm, p.assinado?.em]) && !(await abreSemValidade(p))) return <LinkVencido />;
  const marca = await getPortalBranding(p.empresaId);
  return (
    <div className="flex min-h-screen flex-col">
      <header className="border-b border-surface-border bg-white px-6 py-4"><div className="mx-auto max-w-3xl"><TopoDaEmpresa empresaNome={marca.empresaNome} logo={marca.logo} /></div></header>
      <main className="flex-1 px-4 py-6">
        <div className="mx-auto max-w-3xl space-y-5">
          <div>
            <h1 className="text-xl font-bold text-ink">Planos de manutenção</h1>
            <p className="text-sm text-ink-muted">{p.clienteNome} · Contrato {p.contratoNumero}</p>
          </div>
          {p.assinado && (
            <ResultadoDaResposta className="flex items-center gap-3 rounded-card border border-ok/30 bg-ok-claro px-5 py-4 text-ok-texto" data-planos-ja-assinados>
              <CheckCircle2 className="h-6 w-6 shrink-0" aria-hidden />
              <p className="font-bold">Assinado por {p.assinado.nome} em {formatarDataHora(p.assinado.em)}.</p>
            </ResultadoDaResposta>
          )}
          <ul className="divide-y divide-surface-border rounded-card border border-surface-border bg-white shadow-card" data-planos-para-assinar={p.planos.length}>
            {p.planos.map((x) => (
              <li key={x.id} className="flex items-start justify-between gap-3 px-4 py-3 text-sm">
                <div className="min-w-0">
                  <p className="font-medium text-ink">{x.local}</p>
                  <p className="text-ink-muted">{x.equipamentos === 1 ? "1 equipamento" : `${x.equipamentos} equipamentos`} · {formatarData(x.dataInicio)} a {formatarData(x.dataExpiracao)}</p>
                  <p className="break-words text-xs text-ink-muted">{[x.rtNome, x.rtCrea, x.artNumero && (/^art\b/i.test(x.artNumero) ? x.artNumero : `ART ${x.artNumero}`)].filter(Boolean).join(" · ")}</p>
                </div>
                {x.token && (
                  <a href={caminhoPublicoDocumento(x.token)} target="_blank" rel="noopener noreferrer" className="inline-flex shrink-0 items-center gap-1 font-medium text-primary-600 hover:underline" data-abrir-documento>
                    <FileText className="h-4 w-4" aria-hidden /> Abrir
                  </a>
                )}
              </li>
            ))}
          </ul>
          {!p.assinado && <AssinarPlanos token={token} versao={p.versao} planos={p.planos.length} />}
        </div>
      </main>
    </div>
  );
}
