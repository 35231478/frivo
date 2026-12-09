/**
 * P-15 (varredura do app, g3-08; decisão do Edione 08/12): "OK do checklist em cinza escuro; só Atenção e Parado com cor".
 *  - o OK escolhido no checklist e o Normal escolhido na Situação ficam em cinza escuro (a cor do texto, `ink`), sem verde;
 *  - Atenção (âmbar) e Parado (vermelho) são os únicos escolhidos com cor;
 *  - o N/A continua no cinza do previsto, diferente do cinza do OK;
 *  - o padrão visual diz a mesma regra (o documento e o código não se contradizem mais).
 */
import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { ESCOLHIDO, NAO_ESCOLHIDO, SIGNIFICADO_ITEM, SIGNIFICADO_SITUACAO } from "@/components/tecnico/escolha";
import { neutro } from "@/lib/ui/tokens";

const RAIZ = path.resolve(__dirname, "../..");
const VERDE = /\b(bg|border|text)-(ok|success)(-|\b)/;
const COR = /\b(bg|border)-(ok|success|atencao|atrasado|acento|primary)(-|\b)/;

describe("P-15: OK e Normal escolhidos em cinza escuro; só Atenção e Parado com cor", () => {
  it("OK do checklist e Normal da Situação: o mesmo cinza escuro, sólido, letra branca, sem verde", () => {
    expect(ESCOLHIDO[SIGNIFICADO_ITEM.OK]).toBe("bg-ink border-ink text-white");
    expect(ESCOLHIDO[SIGNIFICADO_SITUACAO.FUNCIONANDO]).toBe("bg-ink border-ink text-white");
    for (const v of Object.values(ESCOLHIDO)) expect(v).not.toMatch(VERDE);
    expect(NAO_ESCOLHIDO).not.toMatch(COR);
  });

  it("com cor, só Atenção e Parado", () => {
    const comCor = Object.entries({ ...SIGNIFICADO_ITEM, ...SIGNIFICADO_SITUACAO })
      .filter(([, g]) => COR.test(ESCOLHIDO[g])).map(([s]) => s).sort();
    expect(comCor).toEqual(["ATENCAO", "COM_RESTRICAO", "PARADO"]);
    expect(ESCOLHIDO[SIGNIFICADO_ITEM.ATENCAO]).toBe("bg-atencao border-atencao text-white");
    expect(ESCOLHIDO[SIGNIFICADO_SITUACAO.COM_RESTRICAO]).toBe("bg-atencao border-atencao text-white");
    expect(ESCOLHIDO[SIGNIFICADO_SITUACAO.PARADO]).toBe("bg-atrasado border-atrasado text-white");
  });

  it("o N/A fica num cinza diferente do OK (os dois escolhidos não se confundem)", () => {
    expect(ESCOLHIDO[SIGNIFICADO_ITEM.NAO_SE_APLICA]).toBe("bg-previsto border-previsto text-white");
    expect(ESCOLHIDO[SIGNIFICADO_ITEM.NAO_SE_APLICA]).not.toBe(ESCOLHIDO[SIGNIFICADO_ITEM.OK]);
  });

  it("o cinza escuro do OK é o texto do tema (contraste com branco bem acima de 4,5:1)", () => {
    const lum = (hex: string) => {
      const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
      return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
    };
    expect(1.05 / (lum(neutro.texto) + 0.05)).toBeGreaterThanOrEqual(7);
  });

  it("a tela do checklist e a Situação usam as cores de escolha.ts (nenhum verde escrito à mão no escolhido)", () => {
    const equip = fs.readFileSync(path.join(RAIZ, "components/tecnico/equipamento.tsx"), "utf8");
    const situacao = fs.readFileSync(path.join(RAIZ, "components/tecnico/situacao-equipamento.tsx"), "utf8");
    expect(equip).toContain("ESCOLHIDO[SIGNIFICADO_ITEM[s]]");
    expect(situacao).toContain("ESCOLHIDO[SIGNIFICADO_SITUACAO[s]]");
  });

  it("o padrão visual diz a mesma regra", () => {
    const doc = fs.readFileSync(path.join(RAIZ, "docs/padrao-visual-app-tecnico.md"), "utf8");
    expect(doc).toContain("OK (e o Normal da Situação) em cinza escuro (`ink`); só Atenção (âmbar) e Parado");
  });
});
