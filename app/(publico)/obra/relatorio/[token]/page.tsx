import { paginaDoLink } from "@/lib/publico/limite-do-link-server";
import type { Metadata } from "next";
import { formatarDocumento } from "@/lib/documento";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { Download } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { periodoDoRelatorio, TOKEN_RELATORIO_OBRA } from "@/lib/projetos/relatorio";
import { carregarRelatorio } from "@/lib/projetos/relatorio-server";
import { caminhoFotoClienteDiario } from "@/lib/projetos/diario";
import { lerOpcoesDiario } from "@/lib/projetos/opcoes-link";
import { RelatorioObraCorpo } from "@/components/projetos/relatorio-obra";
import { DiarioCliente } from "@/components/projetos/diario-cliente";
import { empresaDoToken } from "@/lib/publico/empresa-do-link";
import { LinkVencido } from "@/components/public/link-vencido";
import { relatorioObraVencidoNoLink } from "@/lib/publico/validade-server";
import { metadataDaEmpresa, metadataLinkVencido } from "@/lib/publico/previa-server";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ token: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { token } = await params;
  const p = TOKEN_RELATORIO_OBRA.test(token) ? await prisma.projeto.findFirst({ where: { relatorioToken: token, ativo: true }, select: { numero: true, empresaId: true } }) : null;
  const caminho = `/obra/relatorio/${encodeURIComponent(token)}`;
  if (p && await relatorioObraVencidoNoLink(token)) return metadataLinkVencido(p.empresaId, caminho);
  // G5: a prévia do link com a empresa da obra, nunca o Frivo
  return metadataDaEmpresa(p?.empresaId, { titulo: p ? `Relatório da obra ${p.numero}` : "Relatório da obra", caminho });
}

/**
 * O relatório geral da obra que o cliente abre pelo link (só com o token): avanço, etapas, medições (opcional) e as OS.
 * O diário de obra só entra com as opções assinadas do envio (`o`), no período assinado.
 */
async function RelatorioObraPublicoPage({ params, searchParams }: Props) {
  const { token } = await params;
  const q = await searchParams;
  const um = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? null;
  const periodo = periodoDoRelatorio(um(q.de), um(q.ate));
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host");
  const origem = host ? `${h.get("x-forwarded-proto") ?? "https"}://${host}` : null;
  const o = um(q.o);
  const op = lerOpcoesDiario(o, token);
  const diario = op.diario && o ? { anotacoes: op.anotacoes, de: op.de, ate: op.ate, srcFoto: (f: { id: string }) => caminhoFotoClienteDiario(f.id, { relatorio: token }, o) } : null;
  const r = await carregarRelatorio({ token }, origem, periodo, new Date(), { diario });
  if (!r) notFound();
  if (await relatorioObraVencidoNoLink(token)) return <LinkVencido empresa={await empresaDoToken("relatorioObra", token)} />;
  const qs = new URLSearchParams([...Object.entries(periodo).filter(([, v]) => v), ...(diario && o ? [["o", o]] : [])] as [string, string][]).toString();
  return (
    <div className="min-h-screen flex flex-col bg-surface-alt">
      <header className="bg-white border-b border-surface-border py-4 px-4">
        <div className="max-w-5xl mx-auto flex items-center justify-between gap-3 flex-wrap">
          <div className="flex items-center gap-3 min-w-0">
            {r.empresa.logo && /^data:image\//.test(r.empresa.logo) && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={r.empresa.logo} alt="" className="h-10 w-auto max-w-[8rem] object-contain" />
            )}
            <div className="min-w-0">
              <p className="font-semibold text-ink truncate">{r.empresa.nome}</p>
              <p className="text-xs text-ink-muted truncate">{[r.empresa.cnpj && `CNPJ ${formatarDocumento(r.empresa.cnpj)}`, r.empresa.telefone, r.empresa.email].filter(Boolean).join(" · ")}</p>
            </div>
          </div>
          <a href={`/obra/relatorio/${token}/pdf${qs ? `?${qs}` : ""}`} target="_blank" rel="noopener noreferrer" data-baixar-relatorio
            className="inline-flex items-center gap-1.5 text-sm border border-surface-border rounded-lg px-3 py-2 bg-white text-ink hover:bg-surface-alt font-medium">
            <Download className="w-4 h-4" aria-hidden /> PDF
          </a>
        </div>
      </header>
      <main className="flex-1 py-6 px-4">
        <div className="max-w-5xl mx-auto space-y-4">
          <RelatorioObraCorpo r={r} />
          {r.diario && <DiarioCliente dias={r.diario} />}
        </div>
      </main>
      <footer className="bg-white border-t border-surface-border py-5 text-center text-xs text-ink-subtle">
        <p>{r.empresa.nome}{r.empresa.email && ` · ${r.empresa.email}`}</p>
        <p className="mt-1">Documento eletrônico</p>
      </footer>
    </div>
  );
}

export default paginaDoLink(RelatorioObraPublicoPage);
