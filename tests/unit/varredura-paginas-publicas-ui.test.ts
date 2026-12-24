// @vitest-environment happy-dom
/**
 * Varredura (Financeiro, portais, relatórios e PDFs), PR 1: páginas públicas e impressão.
 *  - DOC-01: o link que vai no e-mail e no WhatsApp leva o domínio, sem erro de hidratação (no servidor, o caminho;
 *    no navegador, o endereço completo);
 *  - DOC-03: na impressão, as fotos preguiçosas carregam já (e de novo antes de imprimir);
 *  - DOC-07 e DOC-91: o link inválido mostra "Link indisponível", sem a marca do produto;
 *  - DOC-13 e DOC-14: "Imprimir / PDF" e o mesmo texto de aprovação no relatório e na medição;
 *  - DOC-31: o documento do relatório não leva a etiqueta "Rascunho";
 *  - FOR-01: o pedido ao fornecedor diz para onde responder;
 *  - DOC-08: o título das rotas de impressão é o nome do arquivo, sem "Frivo".
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { act, createElement } from "react";
import { createRoot, hydrateRoot, type Root } from "react-dom/client";
import { renderToString, renderToStaticMarkup } from "react-dom/server";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
const RAIZ = path.resolve(__dirname, "../..");
const ler = (f: string) => readFileSync(path.join(RAIZ, f), "utf8");

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }), notFound: () => { throw new Error("NEXT_NOT_FOUND"); } }));

let raiz: Root | null = null;
afterEach(() => { act(() => raiz?.unmount()); raiz = null; document.body.innerHTML = ""; });

describe("DOC-01: o link da mensagem com o domínio, sem erro de hidratação", () => {
  it("no servidor, sem domínio; hidratado, com o domínio do navegador e sem aviso do React", async () => {
    const { RelatorioEnvio } = await import("@/components/relatorio/relatorio-envio");
    const el = createElement(RelatorioEnvio, { token: "tk", numero: "REL-1", empresaNome: "Clima Exemplo", emailDestino: "c@x.com", publicPath: "/relatorio/os/tk" });
    const html = renderToString(el);
    expect(decodeURIComponent(html)).toContain("\n\n/relatorio/os/tk\n\n");
    const div = document.createElement("div"); div.innerHTML = html; document.body.appendChild(div);
    const erros: string[] = [];
    const espiao = vi.spyOn(console, "error").mockImplementation((...a) => { erros.push(a.join(" ")); });
    await act(async () => { raiz = hydrateRoot(div, el, { onRecoverableError: (e) => erros.push(String(e)) }); });
    espiao.mockRestore();
    expect(erros).toEqual([]);
    const mailto = decodeURIComponent(div.querySelector<HTMLAnchorElement>('a[href^="mailto:"]')!.href);
    expect(mailto).toContain(`${window.location.origin}/relatorio/os/tk`);
    expect(div.textContent).toContain("Imprimir / PDF");
  });

  it("no celular, o nome curto aparece e o inteiro fica para o leitor de tela; sem envio, só o nome inteiro (Field, linha 167)", async () => {
    const { RelatorioEnvio } = await import("@/components/relatorio/relatorio-envio");
    const dados = { token: "tk", numero: "REL-1", empresaNome: "Clima Exemplo", publicPath: "/relatorio/os/tk" };
    const div = document.createElement("div");
    div.innerHTML = renderToString(createElement(RelatorioEnvio, dados));
    expect([...div.querySelectorAll(".sm\\:hidden")].map((e) => [e.textContent, e.getAttribute("aria-hidden")])).toEqual([["PDF", "true"], ["E-mail", "true"]]);
    expect([...div.querySelectorAll(".max-sm\\:sr-only")].map((e) => e.textContent)).toEqual(["Imprimir / PDF", "Enviar por E-mail"]);
    div.innerHTML = renderToString(createElement(RelatorioEnvio, { ...dados, comEnvio: false }));
    expect(div.textContent!.trim()).toBe("Imprimir / PDF");
  });

  it("a medição: o mesmo, e o botão de impressão com o mesmo nome", async () => {
    const { MedicaoEnvio } = await import("@/components/medicao/medicao-envio");
    const div = document.createElement("div"); document.body.appendChild(div);
    await act(async () => { raiz = createRoot(div); raiz.render(createElement(MedicaoEnvio, { token: "tm", numero: "MED-1", empresaNome: "Clima Exemplo" })); });
    expect(decodeURIComponent(div.querySelector<HTMLAnchorElement>('a[href^="mailto:"]')!.href)).toContain(`${window.location.origin}/medicao/tm`);
    expect(div.textContent).toContain("Imprimir / PDF");
    expect(div.textContent).not.toContain("Baixar / Imprimir");
  });

  it("nenhum componente de envio lê window durante o render", () => {
    for (const f of ["components/relatorio/relatorio-envio.tsx", "components/medicao/medicao-envio.tsx", "components/medicao/medicao-acoes.tsx"]) {
      expect(ler(f), f).not.toMatch(/typeof window !== "undefined" \? .*window\.location\.origin/);
    }
  });
});

describe("DOC-03: as fotos carregam na impressão", () => {
  it("as preguiçosas passam a carregar já, e de novo antes de imprimir", async () => {
    const { FotosNaImpressao, carregarTodasAsFotos } = await import("@/components/relatorio/fotos-na-impressao");
    document.body.innerHTML = '<img loading="lazy" src="/a.jpg"><img loading="lazy" src="/b.jpg"><img src="/c.jpg">';
    carregarTodasAsFotos();
    expect([...document.querySelectorAll("img")].slice(0, 2).map((i) => i.loading)).toEqual(["eager", "eager"]);
    const div = document.createElement("div"); document.body.appendChild(div);
    await act(async () => { raiz = createRoot(div); raiz.render(createElement(FotosNaImpressao)); });
    const nova = document.createElement("img"); nova.loading = "lazy"; document.body.appendChild(nova);
    window.dispatchEvent(new Event("beforeprint"));
    expect(nova.loading).toBe("eager");
  });

  it("o AutoPrint e o relatório interno da OS usam o mesmo carregamento", () => {
    expect(ler("components/orcamento/auto-print.tsx")).toContain("useImprimirComFotos()");
    expect(ler("components/relatorio/barra-relatorio-os.tsx")).toContain("useImprimirComFotos()");
    expect(ler("app/(impressao)/ordens/[id]/relatorio/page.tsx")).toContain("<FotosNaImpressao />");
  });

  it("DOC-04: nenhuma rota de impressão deixa o fundo cinza na última folha", () => {
    for (const f of ["app/(publico)/relatorio/os/[token]/imprimir/page.tsx", "app/(publico)/relatorio/[token]/imprimir/page.tsx", "app/(publico)/medicao/[token]/imprimir/page.tsx",
      "app/(impressao)/financeiro/contas-receber/[id]/recibo/page.tsx", "app/(impressao)/ordens/[id]/relatorio/page.tsx", "app/(publico)/orcamento/[token]/imprimir/page.tsx"]) {
      const s = ler(f);
      // A folha única dos documentos (EstiloFolha) ou o estilo da própria página
      expect(s.includes("<EstiloFolha />") ? ler("components/documento/estilo-documento.tsx") : s, f).toContain("html, body { background: white !important; }");
      expect(s, f).toContain("print:min-h-0");
    }
  });
});

describe("DOC-07 e DOC-91: link inválido sem a marca do produto", () => {
  it("relatório, orçamento, medição e pedido de compra: Link indisponível", async () => {
    for (const d of ["relatorio", "orcamento", "medicao", "pedido-compra"]) {
      const { default: P } = await import(`@/app/(publico)/${d}/not-found`);
      const h = renderToStaticMarkup(createElement(P));
      expect(h, d).toContain("Link indisponível");
      expect(h, d).not.toMatch(/frivo|Termofrio/i);
    }
  });

  it("a etiqueta QR inválida não mostra o logo do produto", async () => {
    const { default: P } = await import("@/app/(publico)/qr/[token]/not-found");
    expect(renderToStaticMarkup(createElement(P))).not.toMatch(/frivo|Termofrio/i);
  });
});

describe("DOC-14: o mesmo texto de aprovação", () => {
  it("relatório e medição", () => {
    for (const f of ["components/relatorio/aprovacao-relatorio.tsx", "components/medicao/aprovacao-medicao.tsx"]) {
      const s = ler(f);
      expect(s, f).toContain("A aprovação leva nome, CPF e assinatura de quem aprova.");
      expect(s, f).not.toContain(">cancelar<");
      expect(s, f).not.toContain("Tente de novo");
    }
  });
});

describe("DOC-31: o documento do relatório sem a situação interna", () => {
  it("nem Rascunho nem Enviado no documento", () => {
    const s = ler("components/relatorio/relatorio-documento.tsx");
    expect(s).not.toContain("LABELS_STATUS_RELATORIO");
  });
});

describe("FOR-01: o pedido ao fornecedor diz para onde responder", () => {
  const base = {
    numero: "PC-1", emitidoEm: "2026-12-01", prazoNecessario: null, observacao: null, motivo: null, origem: {} as any, fornecedor: null,
    itens: [{ descricao: "Filtro", quantidade: 1, unidade: "un" }],
  };
  const empresa = { nome: "Clima Exemplo", cnpj: "11111111000111", email: "compras@clima.exemplo", telefone: "6233334444" };

  it("o contato de quem comprou; sem ele, o da empresa", async () => {
    const { PedidoCompraDocumento } = await import("@/components/compras/pedido-compra-documento");
    const com = renderToStaticMarkup(createElement(PedidoCompraDocumento, { empresa, pedido: { ...base, comprador: { nome: "Ana", email: "ana@clima.exemplo", telefone: "62999998888" } } }));
    expect(com).toMatch(/aos cuidados de <strong[^>]*>Ana<\/strong>, pelo <span[^>]*>ana@clima\.exemplo ou \(62\) 99999-8888<\/span>/);
    const sem = renderToStaticMarkup(createElement(PedidoCompraDocumento, { empresa, pedido: { ...base, comprador: null } }));
    expect(sem).toMatch(/pelo <span[^>]*>compras@clima\.exemplo ou \(62\) 3333-4444<\/span>/);
  });

  it("a página pública lê só o timbre da empresa", () => {
    const s = ler("app/(publico)/pedido-compra/[token]/page.tsx");
    expect(s).not.toContain("empresa: true");
    expect(s).toContain("comprador: { select: { nome: true, email: true, telefone: true } }");
  });
});

describe("DOC-08: o nome do arquivo ao salvar em PDF", () => {
  it("as partes com ' - ', sem a marca do produto; sem dados, o nome genérico", async () => {
    const { tituloDeArquivo } = await import("@/lib/impressao/titulo-arquivo-server");
    expect(tituloDeArquivo(["Relatório REL-901", "OS-1180", "Clínica Vitta"], "Relatório").title).toEqual({ absolute: "Relatório REL-901 - OS-1180 - Clínica Vitta" });
    expect(tituloDeArquivo(["Recibo CR-900", null, " "], "Recibo").title).toEqual({ absolute: "Recibo CR-900" });
    expect(tituloDeArquivo([], "Medição").title).toEqual({ absolute: "Medição" });
  });

  it("as rotas de impressão usam o título do documento", () => {
    for (const f of ["app/(publico)/relatorio/os/[token]/imprimir/page.tsx", "app/(publico)/relatorio/[token]/imprimir/page.tsx", "app/(publico)/medicao/[token]/imprimir/page.tsx", "app/(impressao)/financeiro/contas-receber/[id]/recibo/page.tsx"]) {
      expect(ler(f), f).toContain("export async function generateMetadata");
    }
  });
});

describe("DOC-10: as páginas públicas sem o rodapé repetido", () => {
  it("o documento já termina com o rodapé da empresa", () => {
    for (const f of ["app/(publico)/relatorio/os/[token]/page.tsx", "app/(publico)/relatorio/[token]/page.tsx", "app/(publico)/medicao/[token]/page.tsx", "app/(publico)/relatorio/aceite/[token]/page.tsx"]) {
      expect(ler(f), f).not.toContain("<footer");
    }
  });
});
