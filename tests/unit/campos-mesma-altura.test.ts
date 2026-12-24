/**
 * Campos lado a lado têm a mesma altura: telefone, WhatsApp, hora e data com hora usam o respiro do Input
 * (docs/varredura/campos-mesma-altura.md). Com respiro menor, "Telefone" ficava 4 px mais baixo que "E-mail".
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";

const fonte = (arquivo: string) => readFileSync(path.resolve(__dirname, "../../components/ui", arquivo), "utf8");
/** O respiro vertical da caixa do campo: a classe py-* da linha que tem a borda e a largura cheia */
const respiro = (arquivo: string) =>
  fonte(arquivo).split("\n").filter((l) => l.includes("w-full") && l.includes("border rounded-lg")).map((l) => l.match(/\bpy-[\d.]+/)?.[0]);

describe("altura dos campos", () => {
  it.each(["phone-input.tsx", "whatsapp-input.tsx", "input-hora.tsx", "input-data-hora.tsx", "input-data.tsx", "select.tsx"])("%s segue o Input", (arquivo) => {
    expect(respiro("input.tsx")).toEqual(["py-2.5"]);
    expect(respiro(arquivo).length).toBeGreaterThan(0);
    expect(new Set(respiro(arquivo))).toEqual(new Set(["py-2.5"]));
  });

  it("Inativar com texto tem a altura de Excluir ao lado (44 px)", () => {
    expect(fonte("inativar-registro.tsx")).toContain("px-3 py-2 min-h-[44px]");
  });
});
