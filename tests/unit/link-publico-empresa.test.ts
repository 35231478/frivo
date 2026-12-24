/**
 * Varredura "quem entra de fora" (24/12): o link vencido ou cancelado diz de qual empresa é e com quem falar, e o PDF
 * aberto direto no navegador mostra essa mesma mensagem, não o texto cru da resposta.
 */
import { describe, expect, it, vi } from "vitest";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { NextRequest } from "next/server";

vi.mock("@/lib/prisma", () => ({ prisma: {} }));
vi.mock("@/lib/portal-server", () => ({ getPortalBranding: vi.fn() }));

import { DocumentoCancelado } from "@/components/public/documento-cancelado";
import { LinkIndisponivel } from "@/components/public/link-indisponivel";
import { LinkVencido } from "@/components/public/link-vencido";
import { TopoDaEmpresa } from "@/components/portal/topo-da-empresa";
import { paginaIndisponivel } from "@/lib/publico/indisponivel";
import { respostaPdfIndisponivel } from "@/lib/publico/pdf-indisponivel";

const POLAR = { nome: "Polar & Filhos", logo: "data:image/png;base64,QQ==", telefone: "6230001000", email: "contato@polar.exemplo" };
const html = (el: any) => renderToStaticMarkup(el);
const pedir = (accept: string | null, busca = "") => new NextRequest(`https://frivo.exemplo/relatorio/os/tk/pdf${busca}`, { headers: accept ? { accept } : {} });
const NAVEGADOR = "text/html,application/xhtml+xml,*/*;q=0.8";

describe("link vencido e documento cancelado", () => {
  it("mostram a empresa, o logo e os contatos com toque de 44 px", () => {
    for (const [Pagina, titulo] of [[LinkVencido, "Link vencido"], [DocumentoCancelado, "Documento cancelado"]] as const) {
      const t = html(h(Pagina, { empresa: POLAR }));
      expect(t).toMatch(/^<main /);
      expect(t).toContain(`${titulo}</h1>`);
      expect(t).toContain("Polar &amp; Filhos");
      expect(t).toContain(POLAR.logo);
      expect(t).toMatch(/href="tel:[+\d]*6230001000"/);
      expect(t).toContain("mailto:contato@polar.exemplo");
      expect(t.match(/min-h-\[44px\]/g)).toHaveLength(2);
    }
  });
  it("sem contato no cadastro, não abre o bloco vazio; sem empresa, a mensagem de sempre", () => {
    expect(html(h(LinkVencido, { empresa: { ...POLAR, telefone: null, email: null } }))).not.toContain("data-link-contato");
    const t = html(h(LinkVencido, { empresa: null }));
    expect(t).toContain("Peça à empresa que o enviou");
    expect(t).not.toContain("data-link-empresa");
  });
  it("link que não existe segue sem empresa nenhuma", () => {
    const t = html(h(LinkIndisponivel));
    expect(t).toMatch(/^<main /);
    expect(t).not.toContain("<img");
  });
});

describe("PDF do link vencido ou cancelado", () => {
  it("aberto no navegador: página legível com a empresa, 410 e fora das buscas", async () => {
    const r = await respostaPdfIndisponivel(pedir(NAVEGADOR), "vencido", async () => POLAR);
    expect([r.status, r.headers.get("content-type"), r.headers.get("x-robots-tag")]).toEqual([410, "text/html; charset=utf-8", "noindex, nofollow"]);
    const t = await r.text();
    expect(t).toContain("<h1");
    expect(t).toContain("fale com Polar &#38; Filhos.");
    expect(t).not.toContain('"erro"');
  });
  it("o botão da página (etapa) e as chamadas por código seguem com o JSON, sem consultar a empresa", async () => {
    const empresa = vi.fn(async () => POLAR);
    for (const req of [pedir(NAVEGADOR, "?etapa=estado"), pedir("*/*"), pedir(null)]) {
      const r = await respostaPdfIndisponivel(req, "cancelado", empresa);
      expect([r.status, await r.json()]).toEqual([410, { erro: "Este documento foi cancelado." }]);
    }
    expect(empresa).not.toHaveBeenCalled();
  });
  it("nome da empresa com marcação não vira HTML", async () => {
    expect(await paginaIndisponivel("T", "<img src=x onerror=alert(1)>").text()).not.toContain("<img");
  });
});

it("topo das páginas: no celular com logo, o nome da empresa continua para o leitor de tela", () => {
  const t = html(h(TopoDaEmpresa, { empresaNome: "Polar", logo: POLAR.logo }));
  expect(t).toMatch(/class="max-sm:sr-only[^"]*"[^>]*>Polar</);
  expect(t).not.toContain("hidden");
});
