/** QA-48 (parte operacional): o selo do item da OS dizia "1 materiais" */
import { describe, expect, it } from "vitest";
import { readFileSync } from "fs";
import { join } from "path";
import { textoQtdMateriais } from "@/lib/os/materiais";

describe("QA-48 quantidade de materiais do item", () => {
  it("singular e plural", () => {
    expect(textoQtdMateriais(1)).toBe("1 material");
    expect(textoQtdMateriais(2)).toBe("2 materiais");
    expect(textoQtdMateriais(1200)).toBe("1.200 materiais");
  });

  it("a aba Comercial da OS usa o texto único", () => {
    const fonte = readFileSync(join(process.cwd(), "components/os/os-orcamento.tsx"), "utf8");
    expect(fonte).toMatch(/textoQtdMateriais\(i\.materiais\.length\)/);
    expect(fonte).not.toMatch(/\.length\} materiais/);
  });
});
