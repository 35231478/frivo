/**
 * Documentos que vão junto da fatura do contrato público (lib/faturamento/documentos-fatura): qual certidão de cada tipo
 * vale, o que falta e por quê, e o quadro da fatura. Massa fictícia.
 */
import { describe, expect, it } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { certidoesDaFatura, resumoDosDocumentos } from "@/lib/faturamento/documentos-fatura";
import { DocumentosDaFatura } from "@/components/medicao/documentos-da-fatura";

const agora = new Date("2027-03-10T15:00:00.000Z");
const doc = (id: string, tipo: string, validoAte: string | null, temArquivo = true) => ({ id, tipo, validoAte, temArquivo });

describe("certidões da fatura", () => {
  it("as cinco do pagamento, com a situação de hoje: em dia, vencendo, vencida, sem arquivo e não cadastrada", () => {
    const r = certidoesDaFatura([
      doc("a", "CND_FEDERAL", "2027-06-08"), doc("b", "CND_ESTADUAL", "2027-03-15"), doc("c", "CND_MUNICIPAL", "2027-03-07"), doc("d", "CRF_FGTS", "2027-04-01", false), doc("z", "BALANCO", null),
    ], 15, agora);
    expect(r.map((x) => [x.chave, x.situacao, x.detalhe, x.id])).toEqual([
      ["CND_FEDERAL", "PRONTO", "vence em 90 dias", "a"], ["CND_ESTADUAL", "VENCENDO", "vence em 5 dias", "b"],
      ["CND_MUNICIPAL", "FALTA", "venceu há 3 dias", null], ["CRF_FGTS", "FALTA", "sem arquivo", null], ["CNDT", "FALTA", "não cadastrada", null],
    ]);
    expect(resumoDosDocumentos(r)).toEqual({ prontos: 2, total: 5, faltam: 3 });
  });

  it("duas do mesmo tipo: vale a em dia com arquivo que vence por último; a que vence hoje ainda vale", () => {
    expect(certidoesDaFatura([doc("velha", "CNDT", "2027-01-01"), doc("curta", "CNDT", "2027-04-01"), doc("longa", "CNDT", "2027-08-01"), doc("semArquivo", "CNDT", "2028-01-01", false)], 15, agora)[4].id).toBe("longa");
    expect(certidoesDaFatura([doc("h", "CRF_FGTS", "2027-03-10")], 15, agora)[3]).toMatchObject({ id: "h", situacao: "VENCENDO", detalhe: "vence hoje" });
  });

  it("o quadro: o botão conta só os prontos, a que falta leva a Documentos da empresa; sem nenhum pronto, sem botão", () => {
    const html = (xs: Parameters<typeof DocumentosDaFatura>[0]["documentos"]) => renderToStaticMarkup(createElement(DocumentosDaFatura, { medicaoId: "m1", documentos: xs }));
    const h = html(certidoesDaFatura([doc("a", "CND_FEDERAL", "2027-06-08"), doc("b", "CNDT", "2027-06-08")], 15, agora));
    expect(h).toContain("Baixar 2 documentos"); expect(h).toContain("/api/medicoes/m1/documentos"); expect(h).toContain("Os 3 que faltam ficam fora do arquivo"); expect(h).toContain('href="/documentos-empresa"');
    expect(html(certidoesDaFatura([], 15, agora))).not.toContain("data-baixar-documentos");
  });
});
