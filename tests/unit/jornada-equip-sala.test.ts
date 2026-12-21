/**
 * Decisão 9 (jornada 20/12): no portal, o equipamento sem nome cadastrado se chama pela sala ("Sala 03"), como no
 * relatório, com o aparelho embaixo; sem sala, o nome de sempre; com nome cadastrado, ele.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { aparelhoNoPortal, nomeNoPortal } from "@/lib/equipamento-descricao";

const ler = (p: string) => readFileSync(p, "utf8");
const semNome = { nome: null, tipo: "SPLIT_HI_WALL", tipoEquipamento: { nome: "Split Hi-Wall (parede)" }, marca: "Gree", capacidade: "9000", localizacao: "Sala 03" };

describe("nome do equipamento no portal", () => {
  it("sem nome, a sala; o aparelho embaixo", () => {
    expect(nomeNoPortal(semNome)).toBe("Sala 03");
    expect(aparelhoNoPortal(semNome)).toMatch(/^Split Hi-Wall \(parede\) Gree — 9\.000/);
  });
  it("com nome cadastrado, ele e nada embaixo", () => {
    expect(nomeNoPortal({ ...semNome, nome: "Split da recepção" })).toBe("Split da recepção");
    expect(aparelhoNoPortal({ ...semNome, nome: "Split da recepção" })).toBeNull();
  });
  it("sem nome e sem sala, o nome de sempre", () => {
    expect(nomeNoPortal({ ...semNome, localizacao: "  " })).toMatch(/^Split Hi-Wall \(parede\) Gree/);
    expect(aparelhoNoPortal({ ...semNome, localizacao: null })).toBeNull();
  });
  it("as telas do portal usam o nome do portal", () => {
    for (const p of ["lib/portal/equipamentos-server.ts", "lib/ocorrencias/portal-server.ts", "lib/portal/inicio-server.ts",
      "app/(portal)/portal/(protegido)/chamados/[id]/page.tsx", "app/(portal)/portal/(protegido)/chamados/novo/page.tsx",
      "app/(portal)/portal/(protegido)/reclamacao/page.tsx"]) {
      expect(ler(p), p).toContain("nomeNoPortal(");
      expect(ler(p), p).not.toContain("nomeDoEquipamento(");
    }
    expect(ler("components/portal/equipamentos-portal.tsx")).toContain("data-aparelho-cartao");
  });
});
