/**
 * Relatório único (e): no relatório da OS, o "Baixar PDF" do servidor (o PDF da OS, um só) com o código de verificação
 * que o PDF imprime ao lado do QR. O "Imprimir / PDF" do topo continua o da página (no idioma escolhido), então aqui não
 * se repete o "Imprimir". Em outro idioma, só o do topo (o PDF do servidor é em português).
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { createElement } from "react";
import { AcoesRelatorioAtividade } from "@/components/relatorio/acoes-relatorio-atividade";

describe("Relatório único (e): o botão do PDF da OS", () => {
  it("Baixar PDF e o código, sem o segundo Imprimir; o link da atividade segue com os dois", () => {
    const os = renderToStaticMarkup(createElement(AcoesRelatorioAtividade, { pdf: "/relatorio/os/tok/pdf", portal: "/portal", imprimir: false, codigo: "4F2A-91C3" }));
    expect(os).toContain('href="/relatorio/os/tok/pdf"');
    expect(os).toContain("Baixar PDF");
    expect(os).not.toContain("data-imprimir-relatorio");
    expect(os).toContain("data-entrar-portal");
    expect(os).toMatch(/data-codigo-verificacao[^>]*>Código de verificação <span[^>]*>4F2A-91C3<\/span>/);
    const atividade = renderToStaticMarkup(createElement(AcoesRelatorioAtividade, { pdf: "/relatorio/atividade/a/pdf?t=x" }));
    expect(atividade).toContain("data-imprimir-relatorio");
    expect(atividade).not.toContain("data-codigo-verificacao");
  });

  it("a página do relatório da OS: o PDF da OS em português, com o código do mesmo token", () => {
    const pagina = readFileSync("app/(publico)/relatorio/os/[token]/page.tsx", "utf8");
    expect(pagina).toContain('idioma === "pt" ? (');
    expect(pagina).toContain("<AcoesRelatorioAtividade pdf={linkPdfDoRelatorioOs(token)} portal={portal} imprimir={false} codigo={codigoVerificacao(token)} />");
  });
});
