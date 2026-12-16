// @vitest-environment happy-dom
/**
 * GER-05: os prazos de aviso da empresa (regra pura, SQL e telas que mostram os dias).
 *  - padrão de fábrica 30 dias cada; o valor gravado vale; vazio ou fora da faixa volta ao padrão;
 *  - a validação da rota; o SQL aditivo e o schema;
 *  - o selo da garantia e o painel inicial dizem os dias da empresa (sem eles, o padrão).
 */
import { describe, expect, it } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync } from "node:fs";
import path from "node:path";
import { PRAZOS_AVISO_PADRAO, PRAZO_AVISO_MAX, prazoAviso, prazosAvisoSchema, prazosDaConfig } from "@/lib/prazos-aviso";
import { DIAS_AVISO_GARANTIA, situacaoGarantia } from "@/lib/equipamento-garantia";
import { DIAS_FORA_DA_FAIXA } from "@/lib/checklist/faixas";
import { DIAS_GARANTIA } from "@/lib/projetos/alertas";
import { GarantiaSelo } from "@/components/equipamentos/selos";
import { BlocoEquipamentos } from "@/components/dashboard/blocos";

const RAIZ = path.resolve(__dirname, "../..");
const dia = (n: number) => new Date(Date.now() + n * 86_400_000);

describe("regra pura", () => {
  it("o padrão de fábrica é o de hoje: 30 dias cada, os mesmos números que eram fixos", () => {
    expect(PRAZOS_AVISO_PADRAO).toEqual({ garantiaEquipamento: 30, foraDaFaixa: 30, garantiaObra: 30 });
    expect(PRAZOS_AVISO_PADRAO.garantiaEquipamento).toBe(DIAS_AVISO_GARANTIA);
    expect(PRAZOS_AVISO_PADRAO.foraDaFaixa).toBe(DIAS_FORA_DA_FAIXA);
    expect(PRAZOS_AVISO_PADRAO.garantiaObra).toBe(DIAS_GARANTIA);
  });

  it("o gravado vale; vazio, negativo, quebrado ou acima do máximo volta ao padrão", () => {
    expect(prazosDaConfig(null)).toEqual(PRAZOS_AVISO_PADRAO);
    expect(prazosDaConfig({ garantiaEquipamentoAvisoDias: 60, foraDaFaixaDias: 7, garantiaObraAvisoDias: 0 }))
      .toEqual({ garantiaEquipamento: 60, foraDaFaixa: 7, garantiaObra: 0 });
    expect(prazoAviso("foraDaFaixa", 0)).toBe(30); // a janela do fora da faixa tem ao menos 1 dia
    expect(prazoAviso("garantiaEquipamento", -1)).toBe(30);
    expect(prazoAviso("garantiaEquipamento", 2.5)).toBe(30);
    expect(prazoAviso("garantiaObra", PRAZO_AVISO_MAX + 1)).toBe(30);
    expect(prazoAviso("garantiaObra", PRAZO_AVISO_MAX)).toBe(PRAZO_AVISO_MAX);
  });

  it("a rota aceita um ou mais dos três, inteiros na faixa, e nada além", () => {
    expect(prazosAvisoSchema.safeParse({ garantiaEquipamento: 45 }).success).toBe(true);
    expect(prazosAvisoSchema.safeParse({ garantiaEquipamento: 0, foraDaFaixa: 1, garantiaObra: 365 }).success).toBe(true);
    for (const ruim of [{}, { foraDaFaixa: 0 }, { garantiaObra: 366 }, { garantiaEquipamento: 1.5 }, { garantiaEquipamento: "30" }, { outro: 1 }]) {
      expect(prazosAvisoSchema.safeParse(ruim).success, JSON.stringify(ruim)).toBe(false);
    }
    expect(prazosAvisoSchema.safeParse({}).error?.issues[0].message).toBe("Informe ao menos um prazo.");
  });

  it("situacaoGarantia: 'vencendo' segue os dias recebidos; sem eles, o padrão", () => {
    expect(situacaoGarantia(dia(45))).toBe("vigente");
    expect(situacaoGarantia(dia(45), undefined, 60)).toBe("vencendo");
    expect(situacaoGarantia(dia(20), undefined, 10)).toBe("vigente");
    expect(situacaoGarantia(dia(-2), undefined, 60)).toBe("vencida");
  });
});

describe("SQL e schema", () => {
  const sql = readFileSync(path.join(RAIZ, "prisma/sql/2027-05-14_prazos_aviso.sql"), "utf8");
  const comandos = sql.split("\n").filter((l) => !l.trim().startsWith("--")).join("\n");
  const schema = readFileSync(path.join(RAIZ, "prisma/schema.prisma"), "utf8");

  it("só ADD COLUMN IF NOT EXISTS; nenhum UPDATE, DELETE, DROP ou INSERT", () => {
    expect(comandos).not.toMatch(/\b(UPDATE|DELETE|DROP|TRUNCATE|INSERT)\b/i);
    for (const col of ["garantia_equipamento_aviso_dias", "fora_da_faixa_dias", "garantia_obra_aviso_dias"]) {
      expect(comandos).toContain(`ALTER TABLE "configuracoes" ADD COLUMN IF NOT EXISTS "${col}" INTEGER NOT NULL DEFAULT 30;`);
    }
  });

  it("o schema tem as mesmas colunas, com o padrão de fábrica 30", () => {
    expect(schema).toMatch(/garantiaEquipamentoAvisoDias\s+Int\s+@default\(30\) @map\("garantia_equipamento_aviso_dias"\)/);
    expect(schema).toMatch(/foraDaFaixaDias\s+Int\s+@default\(30\) @map\("fora_da_faixa_dias"\)/);
    expect(schema).toMatch(/garantiaObraAvisoDias\s+Int\s+@default\(30\) @map\("garantia_obra_aviso_dias"\)/);
  });
});

describe("telas", () => {
  it("o selo da garantia: com 60 dias de aviso, a de 45 dias já está 'vencendo'", () => {
    const padrao = renderToStaticMarkup(createElement(GarantiaSelo, { fim: dia(45) }));
    const empresa = renderToStaticMarkup(createElement(GarantiaSelo, { fim: dia(45), avisoDias: 60 }));
    expect(padrao).toContain("Em garantia");
    expect(empresa).not.toContain("Em garantia");
    expect(empresa).toMatch(/vencendo/i);
  });

  it("painel inicial: os dias da empresa no texto da garantia e do fora da faixa", () => {
    const base = { total: 10, garantiaVencendo: 2, garantiaVigente: 5, semQr: 1, foraDaFaixa: { equipamentos: 1, ultimas: [] } };
    const empresa = renderToStaticMarkup(createElement(BlocoEquipamentos, { d: { ...base, avisoGarantiaDias: 60, foraDaFaixaDias: 7 } as any }));
    expect(empresa).toContain("nos próximos 60 dias");
    expect(empresa).toContain("equipamento · 7 dias");
    const padrao = renderToStaticMarkup(createElement(BlocoEquipamentos, { d: base as any }));
    expect(padrao).toContain("nos próximos 30 dias");
    expect(padrao).toContain("equipamento · 30 dias");
  });
});
