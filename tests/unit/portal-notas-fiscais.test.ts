/** PC2-18: as regras puras das notas fiscais no portal (rótulo, origem, links, nome do arquivo) */
import { describe, expect, it } from "vitest";
import {
  linhasDeNotas, linkArquivoNota, nomeArquivoNota, referenciaDaNota, tipoDoArquivo, tituloDaNota,
} from "@/lib/portal/notas-portal";

const data = (d: Date) => d.toISOString().slice(0, 10);

describe("notas fiscais no portal", () => {
  it("o título é NFS-e com o número; sem número, só NFS-e", () => {
    expect(tituloDaNota("101")).toBe("NFS-e 101");
    expect(tituloDaNota("  ")).toBe("NFS-e");
    expect(tituloDaNota(null)).toBe("NFS-e");
  });

  it("a origem vem na língua do cliente: Fatura sem o prefixo, ou a OS", () => {
    expect(referenciaDaNota({ medicao: { numero: "MED-21" }, ordemServico: null })).toBe("Fatura 21");
    expect(referenciaDaNota({ medicao: null, ordemServico: { numero: "1234" } })).toBe("OS 1234");
    expect(referenciaDaNota({ medicao: null, ordemServico: null })).toBeNull();
  });

  it("o tipo só é XML quando pedido; o resto é PDF", () => {
    expect(tipoDoArquivo("xml")).toBe("xml");
    expect(tipoDoArquivo("pdf")).toBe("pdf");
    expect(tipoDoArquivo("exe")).toBe("pdf");
    expect(tipoDoArquivo(null)).toBe("pdf");
  });

  it("o link passa pelo nosso servidor e o nome do arquivo não leva caracteres estranhos", () => {
    expect(linkArquivoNota("n/1", "xml")).toBe("/api/portal/notas-fiscais/n%2F1/arquivo?tipo=xml");
    expect(nomeArquivoNota("2026/101", "id1", "pdf")).toBe("nfse-2026101.pdf");
    expect(nomeArquivoNota(null, "id1", "xml")).toBe("nfse-id1.xml");
  });

  it("a linha usa a data da emissão, mesmo autorizada depois, e marca só a cancelada", () => {
    const [ok, canc] = linhasDeNotas([
      { id: "a", numero: "101", status: "CONCLUIDO", autorizadaEm: new Date("2026-12-10T12:00:00Z"), criadoEm: new Date("2026-12-09T12:00:00Z"), valorServicos: "1500.00", medicao: { numero: "MED-21" } },
      { id: "b", numero: "99", status: "CANCELADO", autorizadaEm: null, criadoEm: new Date("2026-11-05T12:00:00Z"), valorServicos: 800, ordemServico: { numero: "77" } },
    ], data);
    expect(ok).toMatchObject({ titulo: "NFS-e 101", apoio: "Emitida em 2026-12-09 · Fatura 21", valor: 1500, situacao: null });
    expect(ok.pdf).toBe("/api/portal/notas-fiscais/a/arquivo?tipo=pdf");
    expect(canc).toMatchObject({ apoio: "Emitida em 2026-11-05 · OS 77", situacao: { texto: "Cancelada", tom: "previsto" } });
  });
});
