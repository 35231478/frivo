/**
 * G5: a PRÉVIA dos links públicos que vão para o cliente (WhatsApp, e-mail, onde o link for colado) e a aba do
 * navegador mostram a EMPRESA da OS (nome e logo), nunca o Frivo. O layout raiz põe "Frivo", a descrição do sistema,
 * o manifesto e o ícone do Frivo; as páginas públicas trocam tudo isso aqui.
 *  - METADATA_NEUTRA: a base dos segmentos públicos (layout), para nada do Frivo vazar mesmo numa página sem prévia
 *    própria ou com o token errado (aí a prévia fica só com o título, sem dizer de quem é).
 *  - metadataPublica: título do documento ("Relatório de serviço - OS-4479"), a empresa na descrição e no siteName,
 *    e o logo da empresa como imagem da prévia e ícone da aba.
 */
import type { Metadata } from "next";

const BASE = { robots: { index: false, follow: false }, referrer: "no-referrer" as const };

/** Sem nada do Frivo: sem nome do aplicativo, descrição, manifesto, ícone nem prévia */
export const METADATA_NEUTRA: Metadata = {
  ...BASE,
  title: { default: "Documento", template: "%s" },
  description: null, applicationName: null, manifest: null, icons: null,
  appleWebApp: null, openGraph: null, twitter: null,
};

export interface PreviaPublica {
  /** O que é o documento: "Relatório de serviço - OS-4479" */
  titulo: string;
  /** O nome da empresa (nome fantasia ou razão social); null = documento não achado */
  empresa: string | null;
  /** O resto da descrição, depois do nome da empresa ("Higienização · Loja Centro · 19/12/2026") */
  detalhe?: string | null;
  /** O endereço ABSOLUTO do logo (null = sem logo cadastrado) */
  logo?: string | null;
  /** O endereço absoluto da página */
  url?: string | null;
}

/** As partes que existirem, separadas por " · " */
export const juntar = (...partes: (string | null | undefined)[]) =>
  partes.map((p) => p?.trim()).filter((p): p is string => !!p && p !== "—").join(" · ");

export function metadataPublica(p: PreviaPublica): Metadata {
  if (!p.empresa) return { ...METADATA_NEUTRA, title: { absolute: p.titulo }, openGraph: { title: p.titulo }, twitter: { card: "summary", title: p.titulo } };
  const descricao = juntar(p.empresa, p.detalhe) || undefined;
  const imagens = p.logo ? [{ url: p.logo, alt: p.empresa }] : undefined;
  return {
    ...METADATA_NEUTRA,
    title: { absolute: p.titulo },
    description: descricao ?? null,
    applicationName: p.empresa,
    appleWebApp: { title: p.empresa },
    icons: p.logo ? { icon: p.logo, apple: p.logo } : null,
    openGraph: { type: "website", locale: "pt_BR", siteName: p.empresa, title: p.titulo, description: descricao, images: imagens, ...(p.url && { url: p.url }) },
    twitter: { card: "summary", title: p.titulo, description: descricao, images: imagens },
  };
}
