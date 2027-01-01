/**
 * SEG-24 (varredura de segurança 18/12) — a assinatura dos links públicos só tinha o começo conferido.
 *
 * Antes: a aprovação do orçamento, da medição e do relatório da OS (`aprovacaoPublicaSchema`) e as do termo de entrega
 * e da medição de obra aceitavam qualquer texto que começasse com "data:image/" (SVG, um texto qualquer com cabeçalho
 * de PNG), sem teto de tamanho; nas obras, o que passava de 400 mil caracteres era cortado no meio (imagem quebrada).
 * Agora: só o PNG do quadro, conferido pelos bytes, até 300 KB. A assinatura feita no quadro continua passando.
 */
import { describe, expect, it } from "vitest";
import { aprovacaoMedicaoSchema, aprovacaoPublicaSchema, aprovacaoRelatorioSchema } from "@/lib/validations";
import { assinaturaTermoSchema } from "@/lib/projetos/entrega";
import { aprovacaoLinkSchema } from "@/lib/projetos/medicao";

/** Um PNG de verdade (1×1), como o quadro exporta */
const PNG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==";
const SVG = `data:image/svg+xml;base64,${btoa('<svg xmlns="http://www.w3.org/2000/svg"><image href="https://rastreio.exemplo/p.png"/></svg>')}`;
const PNG_FALSO = `data:image/png;base64,${btoa("<html><body>isto não é um PNG</body></html>".replace(/[^\x00-\x7f]/g, "a"))}`;
const PNG_NAO_BASE64 = "data:image/png;base64,iVBORw0KGgo<script>alert(1)</script>";
/** Um PNG que passa de 300 KB */
const PNG_GRANDE = `data:image/png;base64,iVBORw0KGgo${"A".repeat(Math.ceil((310 * 1024 * 4) / 3))}`;

const corpo = (assinaturaUrl: string) => ({ nome: "Maria Souza", cpf: "529.982.247-25", assinaturaUrl });

describe("SEG-24 — assinatura dos links públicos: PNG pelos bytes, até 300 KB", () => {
  it("orçamento, medição e relatório: a assinatura do quadro passa", () => {
    for (const s of [aprovacaoPublicaSchema, aprovacaoMedicaoSchema, aprovacaoRelatorioSchema]) {
      expect(s.safeParse(corpo(PNG)).success).toBe(true);
    }
  });

  it("orçamento, medição e relatório: SVG, PNG falso, base64 quebrado e acima de 300 KB voltam erro", () => {
    for (const v of [SVG, PNG_FALSO, PNG_NAO_BASE64]) {
      const r = aprovacaoPublicaSchema.safeParse(corpo(v));
      expect(r.success, v.slice(0, 40)).toBe(false);
      expect(r.error?.issues[0].message).toBe("Assinatura inválida");
    }
    const g = aprovacaoPublicaSchema.safeParse(corpo(PNG_GRANDE));
    expect(g.success).toBe(false);
    expect(g.error?.issues[0].message).toBe("Assinatura grande demais: limpe o quadro e assine de novo.");
  });

  it("termo de entrega da obra: a do quadro passa; SVG, PNG falso e acima de 300 KB são recusados (não cortados)", () => {
    expect(assinaturaTermoSchema.parse({ nome: "Síndico (fictício)", assinaturaUrl: PNG }).assinaturaUrl).toBe(PNG);
    for (const v of [SVG, PNG_FALSO, PNG_GRANDE]) {
      expect(assinaturaTermoSchema.safeParse({ nome: "Síndico (fictício)", assinaturaUrl: v }).success, v.slice(0, 40)).toBe(false);
    }
  });

  it("medição da obra: a do quadro passa; SVG, PNG falso e acima de 300 KB ficam sem assinatura (não cortados)", () => {
    expect(aprovacaoLinkSchema.parse({ nome: "Marta", assinaturaUrl: PNG }).assinaturaUrl).toBe(PNG);
    for (const v of [SVG, PNG_FALSO, PNG_GRANDE]) {
      expect(aprovacaoLinkSchema.parse({ nome: "Marta", assinaturaUrl: v }).assinaturaUrl, v.slice(0, 40)).toBeNull();
    }
  });
});

describe("o registro de quem aprovou: o nome e o CPF conferidos no servidor", () => {
  const erro = (mudou: object) => aprovacaoPublicaSchema.safeParse({ ...corpo(PNG), ...mudou }).error?.issues[0].message;

  it("CPF com os dígitos que não conferem, ou repetidos, é recusado nos três documentos", () => {
    for (const s of [aprovacaoPublicaSchema, aprovacaoMedicaoSchema, aprovacaoRelatorioSchema]) {
      for (const cpf of ["111.111.111-11", "000.000.000-00", "529.982.247-26", "123.456.789-00", "529.982"]) {
        expect(s.safeParse({ ...corpo(PNG), cpf }).error?.issues[0].message, cpf).toBe("CPF inválido: confira os dígitos.");
      }
      expect(s.safeParse({ ...corpo(PNG), cpf: "52998224725" }).success).toBe(true);
    }
  });
  it("nome só com espaços ou de tamanho sem medida é recusado; o resto vai sem os espaços das pontas", () => {
    expect(erro({ nome: "     " })).toBe("Informe o nome completo.");
    expect(erro({ nome: "a".repeat(121) })).toBe("Até 120 caracteres.");
    expect(aprovacaoPublicaSchema.parse({ ...corpo(PNG), nome: "  Maria Souza " }).nome).toBe("Maria Souza");
  });
});
