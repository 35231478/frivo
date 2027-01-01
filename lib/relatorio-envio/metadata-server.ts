import type { Metadata } from "next";
import { headers } from "next/headers";
import { previaPorToken } from "@/lib/relatorio-envio/server";
import { tituloDoLimite } from "@/lib/publico/limite-do-link-server";
import { metadataDoRelatorio, origemDe } from "@/lib/relatorio-envio/metadata";

/**
 * A prévia (Open Graph) do link comprido do relatório, /relatorio/atividade/<id>?t=<token> (R2): a mesma do link curto.
 * Fica aqui, fora da página do relatório, para a página só apontar para ela.
 */
export async function metadataDoLinkComprido({ params, searchParams }: {
  params: Promise<{ id: string }>; searchParams: Promise<{ t?: string | string[] }>;
}): Promise<Metadata> {
  const limite = await tituloDoLimite();
  if (limite) return limite;
  const { id } = await params;
  const { t } = await searchParams;
  const achado = await previaPorToken(id, t);
  const origem = origemDe(await headers());
  const qs = achado && typeof t === "string" ? `a=${encodeURIComponent(id)}&t=${encodeURIComponent(t)}` : null;
  return metadataDoRelatorio(achado?.previa ?? null, {
    logo: achado?.previa.temLogo && origem && qs ? `${origem}/api/publico/relatorio-logo?${qs}` : null,
    url: achado && origem && typeof t === "string" ? `${origem}/relatorio/atividade/${encodeURIComponent(id)}?t=${encodeURIComponent(t)}` : null,
  });
}
