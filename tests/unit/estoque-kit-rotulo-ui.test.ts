/** O kit vendido na OS: o rótulo do item sem "Kit Kit", e a aba de materiais da OS desenha a origem do material. */
import { describe, expect, it } from "vitest";
import { origemDoMaterial } from "@/lib/estoque/separacao";

describe("origemDoMaterial", () => {
  it.each([
    ["Kit instalação split 9 mil", "Kit instalação split 9 mil"],
    ["Instalação", "Kit instalação split 9 mil"],
    ["Instalação", null],
  ])("%s com %s não repete o nome nem a palavra Kit", (item, kit) => {
    const r = origemDoMaterial(item, kit);
    expect(r).toContain(item);
    expect(r).not.toMatch(/Kit Kit/i);
    expect(r.split(item).length).toBe(2);
    if (kit) expect(r).toContain(kit);
  });
});
