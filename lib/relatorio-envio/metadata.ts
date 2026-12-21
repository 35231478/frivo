/**
 * A PRÉVIA do link do relatório (R2) no WhatsApp, no e-mail e onde mais o link for colado: Open Graph com o LOGO e o
 * NOME DA EMPRESA assinante, título "Relatório de serviço · <empresa>" e descrição "<tipo de OS> · <localização> ·
 * <data>". Sem o token (ou o código) certo: só "Relatório", sem nada do cliente nem da empresa. O nome Frivo não
 * aparece na prévia (fica discreto no rodapé da página).
 */
import type { Metadata } from "next";
import type { PreviaRelatorio } from "@/lib/relatorio-envio/server";

const BASE = { robots: { index: false, follow: false }, referrer: "no-referrer" as const };

/** A origem da requisição (o endereço que o robô da prévia usou), para os endereços absolutos do Open Graph */
export function origemDe(h: { get(n: string): string | null }): string | null {
  const host = h.get("x-forwarded-host") ?? h.get("host");
  if (!host || !/^[A-Za-z0-9.:-]+$/.test(host)) return null;
  const proto = h.get("x-forwarded-proto") === "http" ? "http" : "https";
  return `${proto}://${host}`;
}

/** `logo`: o endereço ABSOLUTO do logo (null = sem logo cadastrado); `url`: o endereço absoluto do link */
export function metadataDoRelatorio(p: PreviaRelatorio | null, op: { logo?: string | null; url?: string | null } = {}): Metadata {
  if (!p) return { ...BASE, title: { absolute: "Relatório" }, description: null, icons: null, manifest: null, applicationName: null, openGraph: { title: "Relatório" }, twitter: { card: "summary", title: "Relatório" } };
  const descricao = p.descricao || undefined;
  const imagens = op.logo ? [{ url: op.logo, alt: p.empresa }] : undefined;
  return {
    ...BASE,
    title: { absolute: p.titulo },
    description: descricao ?? null,
    applicationName: p.empresa,
    appleWebApp: { title: p.empresa },
    // G5: o ícone da aba é o logo da empresa (o do Frivo vinha do layout raiz)
    icons: op.logo ? { icon: op.logo, apple: op.logo } : null,
    manifest: null,
    openGraph: { type: "website", locale: "pt_BR", siteName: p.empresa, title: p.titulo, description: descricao, images: imagens, ...(op.url && { url: op.url }) },
    twitter: { card: "summary", title: p.titulo, description: descricao, images: imagens },
  };
}
