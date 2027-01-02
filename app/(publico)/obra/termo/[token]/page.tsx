import { paginaDoLink } from "@/lib/publico/limite-do-link-server";
import { LABEL_MEDIDA_TESTE, medidasPresentes } from "@/lib/projetos/teste-pressao";
import type { Metadata } from "next";
import { formatarDocumento } from "@/lib/documento";
import { notFound } from "next/navigation";
import { ResultadoDaResposta } from "@/components/public/atualizar-pagina";
import { AlertTriangle, CheckCircle2, Download } from "lucide-react";
import { carregarTermo } from "@/lib/projetos/entrega-server";
import { textoGarantiaDoTermo, tokenTermoValido } from "@/lib/projetos/entrega";
import { prisma } from "@/lib/prisma";
import { formatarData } from "@/lib/utils";
import { AssinaturaTermo } from "@/components/projetos/assinatura-termo";
import { empresaDoToken } from "@/lib/publico/empresa-do-link";
import { LinkVencido } from "@/components/public/link-vencido";
import { termoVencidoNoLink } from "@/lib/publico/validade-server";
import { metadataDaEmpresa, metadataLinkVencido } from "@/lib/publico/previa-server";

export const dynamic = "force-dynamic";

const dataBR = (iso: string | null) => (iso ? iso.slice(0, 10).split("-").reverse().join("/") : "—");

export async function generateMetadata({ params }: { params: Promise<{ token: string }> }): Promise<Metadata> {
  const { token } = await params;
  const t = tokenTermoValido(token) ? await prisma.projetoTermoEntrega.findUnique({ where: { token }, select: { projeto: { select: { numero: true, empresaId: true, ativo: true } } } }) : null;
  const caminho = `/obra/termo/${encodeURIComponent(token)}`;
  // A página que não abre também não diz de qual obra é
  if (!t?.projeto.ativo) return metadataDaEmpresa(null, { titulo: "Termo de entrega" });
  if (await termoVencidoNoLink(token)) return metadataLinkVencido(t.projeto.empresaId, caminho);
  // G5: a prévia do link com a empresa da obra, nunca o Frivo
  return metadataDaEmpresa(t.projeto.empresaId, { titulo: `Termo de entrega da obra ${t.projeto.numero}`, caminho });
}

/**
 * O termo de entrega da obra que o cliente abre pelo link (O-5, PR C): a obra, os equipamentos entregues com a garantia e o
 * start-up, as pendências justificadas, a garantia da obra e a assinatura. Nunca custos. O token antigo não abre.
 */
async function TermoObraPublicoPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const t = await carregarTermo({ token });
  if (!t) notFound();
  if (await termoVencidoNoLink(token)) return <LinkVencido empresa={await empresaDoToken("termo", token)} />;
  return (
    <div className="min-h-screen flex flex-col bg-surface-alt">
      <header className="bg-white border-b border-surface-border py-4 px-4">
        <div className="max-w-5xl mx-auto flex items-center justify-between gap-3 flex-wrap">
          <div className="flex items-center gap-3 min-w-0">
            {t.empresa.logo && /^data:image\//.test(t.empresa.logo) && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={t.empresa.logo} alt="" className="h-10 w-auto max-w-[8rem] object-contain" />
            )}
            <div className="min-w-0">
              <p className="font-semibold text-ink truncate">{t.empresa.nome}</p>
              <p className="text-xs text-ink-muted truncate">{[t.empresa.cnpj && `CNPJ ${formatarDocumento(t.empresa.cnpj)}`, t.empresa.telefone, t.empresa.email].filter(Boolean).join(" · ")}</p>
            </div>
          </div>
          <a href={`/obra/termo/${token}/pdf`} target="_blank" rel="noopener noreferrer" data-baixar-termo
            className="inline-flex items-center gap-1.5 text-sm border border-surface-border rounded-lg px-3 py-2 bg-white text-ink hover:bg-surface-alt font-medium">
            <Download className="w-4 h-4" aria-hidden /> PDF
          </a>
        </div>
      </header>

      <main className="flex-1 py-6 px-4">
        <div className="max-w-5xl mx-auto space-y-4">
          {t.assinatura && (
            <ResultadoDaResposta className="flex items-center gap-2 bg-ok-claro border border-ok/30 text-ok-texto rounded-card px-4 py-3" data-aviso-assinado>
              <CheckCircle2 className="w-5 h-5 shrink-0" aria-hidden /> Assinado por {t.assinatura.nome}{t.assinatura.assinadoEm ? ` em ${formatarData(t.assinatura.assinadoEm, "dd/MM/yyyy 'às' HH:mm")}` : ""}.
            </ResultadoDaResposta>
          )}
          {t.emRevisao && (
            <p className="flex items-center gap-2 bg-white border border-surface-border rounded-card px-4 py-3 text-sm text-ink" data-aviso-revisao>
              <AlertTriangle className="w-5 h-5 shrink-0 text-atencao" aria-hidden /> Termo em revisão pela empresa.
            </p>
          )}

          <section className="bg-white rounded-card shadow-card p-4 md:p-6 space-y-4">
            <h1 className="text-xl font-bold text-ink">Termo de entrega</h1>
            <dl className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-sm">
              <div><dt className="text-xs text-ink-muted">Obra</dt><dd className="text-ink">{t.obra.numero} · {t.obra.titulo}</dd></div>
              <div><dt className="text-xs text-ink-muted">Cliente</dt><dd className="text-ink">{t.obra.cliente}</dd></div>
              {t.obra.local && <div><dt className="text-xs text-ink-muted">Local</dt><dd className="text-ink">{t.obra.local}</dd></div>}
              <div><dt className="text-xs text-ink-muted">Data da entrega</dt><dd className="text-ink" data-data-entrega>{t.obra.dataEntrega ? dataBR(t.obra.dataEntrega) : "Na assinatura deste termo"}</dd></div>
            </dl>

            <div className="space-y-2" data-equipamentos-termo>
              <h2 className="text-base font-semibold text-ink">Equipamentos entregues</h2>
              {t.equipamentos.length ? (
                <ul className="divide-y divide-surface-border/60 text-sm">
                  {t.equipamentos.map((e, i) => (
                    <li key={i} className="py-2 space-y-0.5">
                      <p className="text-ink font-medium" data-equipamento-termo-nome>{e.nome}</p>
                      <p className="text-xs text-ink-muted break-words">
                        {[e.fabricante, e.capacidade, e.numeroSerie && `série ${e.numeroSerie}`, e.tag && `TAG ${e.tag}`, e.ambiente, e.garantiaAte && `garantia até ${dataBR(e.garantiaAte)}`, `start-up: ${e.startup.charAt(0).toLowerCase()}${e.startup.slice(1)}`].filter(Boolean).join(" · ")}
                      </p>
                    </li>
                  ))}
                </ul>
              ) : <p className="text-sm text-ink-muted">Nenhum equipamento cadastrado na obra.</p>}
            </div>

            {t.testes.length > 0 && (
              <div className="space-y-2" data-testes-termo>
                <h2 className="text-base font-semibold text-ink">Teste de pressão e vácuo</h2>
                <ul className="divide-y divide-surface-border/60 text-sm">
                  {t.testes.map((x, i) => (
                    <li key={i} className="py-2">
                      <p className="text-ink font-medium">{[x.nome, x.tag && `TAG ${x.tag}`].filter(Boolean).join(" · ")}</p>
                      <p className="text-xs text-ink-muted break-words">{[...medidasPresentes([x]).map((m) => `${LABEL_MEDIDA_TESTE[m]}: ${x.medidas[m]}`), dataBR(x.dia)].join(" · ")}</p>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {t.pendenciasJustificadas.length > 0 && (
              <div className="space-y-2" data-pendencias-termo>
                <h2 className="text-base font-semibold text-ink">Pendências justificadas</h2>
                <ul className="divide-y divide-surface-border/60 text-sm">
                  {t.pendenciasJustificadas.map((p, i) => (
                    <li key={i} className="py-2"><p className="text-ink break-words">{p.descricao}</p><p className="text-xs text-ink-muted break-words">Justificativa: {p.justificativa}</p></li>
                  ))}
                </ul>
              </div>
            )}

            <div className="space-y-1" data-garantia-termo>
              <h2 className="text-base font-semibold text-ink">Garantia da obra</h2>
              <p className="text-sm text-ink">
                {textoGarantiaDoTermo(t.garantia)}
              </p>
            </div>
          </section>

          {t.podeAssinar && t.token === token && <AssinaturaTermo token={token} />}
        </div>
      </main>
      <footer className="bg-white border-t border-surface-border py-5 text-center text-xs text-ink-subtle">
        <p>{t.empresa.nome}{t.empresa.email && ` · ${t.empresa.email}`}</p>
        <p className="mt-1">Documento eletrônico</p>
      </footer>
    </div>
  );
}

export default paginaDoLink(TermoObraPublicoPage);
