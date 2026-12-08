/**
 * Licitações, fase 1: as regras puras dos Documentos da empresa — o catálogo dos tipos, o site do Emitir, a situação
 * da validade, a sugestão do "Válido até" e a validação.
 */
import { describe, expect, it } from "vitest";
import {
  configSchema, documentoSchema, nomeDoDocumento, situacaoDocumento, sitesDoBanco, textoValidade, validadeSugerida,
} from "@/lib/documentos-empresa/regras";
import { GRUPOS_DOCUMENTO, IDS_TIPO_DOCUMENTO, TIPOS_COM_SITE, TIPOS_DOCUMENTO, siteDeEmissao, siteValido } from "@/lib/documentos-empresa/tipos";

/** 10/03/2027, 12:00 em Brasília */
const AGORA = new Date("2027-03-10T15:00:00.000Z");

describe("o catálogo dos tipos", () => {
  it("ids únicos, grupo conhecido, emissão manual; os federais com o site oficial e a validade usual", () => {
    expect(new Set(IDS_TIPO_DOCUMENTO).size).toBe(TIPOS_DOCUMENTO.length);
    for (const t of TIPOS_DOCUMENTO) {
      expect(GRUPOS_DOCUMENTO, t.id).toContain(t.grupo);
      expect(t.emissao).toBe("manual");
      if (t.site) expect(siteValido(t.site), t.id).toBe(true);
    }
    const v = Object.fromEntries(TIPOS_DOCUMENTO.map((t) => [t.id, [t.validadeDias, t.site?.split("/")[2] ?? null]]));
    expect(v.CND_FEDERAL).toEqual([180, "servicos.receitafederal.gov.br"]);
    expect(v.CRF_FGTS).toEqual([30, "consulta-crf.caixa.gov.br"]);
    expect(v.CNDT).toEqual([180, "cndt-certidao.tst.jus.br"]);
    // Muda por UF e cidade: sem padrão, a empresa informa
    expect(v.CND_ESTADUAL).toEqual([null, null]);
    expect(v.CND_MUNICIPAL).toEqual([null, null]);
    expect(TIPOS_COM_SITE).toContain("CND_ESTADUAL");
    expect(TIPOS_COM_SITE).not.toContain("OUTRO");
  });

  it("sem vocabulário de ramo: o catálogo serve a qualquer empresa", () => {
    const textos = TIPOS_DOCUMENTO.map((t) => t.nome).join(" ").toLowerCase();
    for (const p of ["climatiza", "ar-condicionado", "pmoc", "refrigera", "crea"]) expect(textos).not.toContain(p);
  });

  it("o site do Emitir: o da empresa, senão o padrão, senão nenhum", () => {
    expect(siteDeEmissao("CNDT", {})).toBe("https://cndt-certidao.tst.jus.br/");
    expect(siteDeEmissao("CNDT", { CNDT: " https://outro.exemplo/ " })).toBe("https://outro.exemplo/");
    expect(siteDeEmissao("CND_MUNICIPAL", null)).toBeNull();
    expect(siteValido("javascript:alert(1)")).toBe(false);
    expect(siteValido("https://a.b/c d")).toBe(false);
    expect(sitesDoBanco({ CND_ESTADUAL: "https://x.gov.br", OUTRO: "https://y", CNDT: 3, CND_MUNICIPAL: "ftp://z" })).toEqual({ CND_ESTADUAL: "https://x.gov.br" });
    expect(sitesDoBanco(null)).toEqual({});
  });
});

describe("a validade", () => {
  it("situação: válido, vencendo nos dias de aviso, vencido, sem validade, anterior", () => {
    expect(situacaoDocumento("2027-04-30", false, 15, AGORA)).toEqual({ situacao: "VALIDO", dias: 51 });
    expect(situacaoDocumento("2027-03-25", false, 15, AGORA)).toEqual({ situacao: "VENCENDO", dias: 15 });
    expect(situacaoDocumento("2027-03-10", false, 15, AGORA)).toEqual({ situacao: "VENCENDO", dias: 0 });
    expect(situacaoDocumento("2027-03-09", false, 15, AGORA)).toEqual({ situacao: "VENCIDO", dias: -1 });
    expect(situacaoDocumento(null, false, 15, AGORA)).toEqual({ situacao: "SEM_VALIDADE", dias: null });
    expect(situacaoDocumento("2027-03-09", true, 15, AGORA)).toEqual({ situacao: "ANTERIOR", dias: null });
    expect([textoValidade(0), textoValidade(1), textoValidade(12), textoValidade(-1), textoValidade(-3), textoValidade(null)])
      .toEqual(["vence hoje", "vence em 1 dia", "vence em 12 dias", "venceu há 1 dia", "venceu há 3 dias", ""]);
  });

  it("o 'Válido até' sugerido pela validade usual do tipo", () => {
    expect(validadeSugerida("CRF_FGTS", "2027-03-10")).toBe("2027-04-09");
    expect(validadeSugerida("CNDT", "2027-03-10")).toBe("2027-09-06");
    expect(validadeSugerida("CND_ESTADUAL", "2027-03-10")).toBeNull();
    expect(validadeSugerida("CNDT", "")).toBeNull();
    expect(validadeSugerida("CNDT", "10/03/2027")).toBeNull();
  });
});

describe("a validação", () => {
  it("documento: tipo do catálogo; 'Outro' com nome; validade depois da emissão; vazios viram null", () => {
    const ok = documentoSchema.safeParse({ tipo: "CNDT", numero: " ", emitidoEm: "2027-03-10", validoAte: "2027-09-06", responsavelId: "" });
    expect(ok.success && ok.data).toMatchObject({ tipo: "CNDT", numero: null, responsavelId: null, renovaId: null });
    expect(documentoSchema.safeParse({ tipo: "XYZ" }).success).toBe(false);
    expect(documentoSchema.safeParse({ tipo: "OUTRO", nome: "" }).success).toBe(false);
    expect(documentoSchema.safeParse({ tipo: "OUTRO", nome: "Atestado" }).success).toBe(true);
    expect(documentoSchema.safeParse({ tipo: "CNDT", emitidoEm: "2027-03-10", validoAte: "2027-03-09" }).success).toBe(false);
    expect(documentoSchema.safeParse({ tipo: "CNDT", validoAte: "09/03/2027" }).success).toBe(false);
    expect(nomeDoDocumento("CNDT", "qualquer")).toBe("Certidão negativa de débitos trabalhistas");
    expect(nomeDoDocumento("OUTRO", " Atestado ")).toBe("Atestado");
  });

  it("configuração: 1 a 180 dias; só os sites preenchidos e de tipos com site", () => {
    const r = configSchema.safeParse({ avisoDias: "20", sites: { CND_ESTADUAL: " https://x.gov.br ", CNDT: "", CND_MUNICIPAL: null } });
    expect(r.success && r.data).toEqual({ avisoDias: 20, sites: { CND_ESTADUAL: "https://x.gov.br" } });
    expect(configSchema.safeParse({ avisoDias: 181, sites: {} }).success).toBe(false);
    expect(configSchema.safeParse({ avisoDias: 10, sites: { OUTRO: "https://x" } }).success).toBe(false);
    expect(configSchema.safeParse({ avisoDias: 10, sites: { CNDT: "http//x" } }).success).toBe(false);
  });
});
