/** Monitor largo (24/12): a sobra da tabela vai para todas as colunas, e não só para a do nome (lib/listagem/espalhar) */
import { describe, expect, it } from "vitest";
import { espalharSobra, SOBRA_MINIMA, type ColunaEspalha } from "@/lib/listagem/espalhar";

// Clientes em 2560: antes o nome ficava com 1.469 px e o vão até o Perfil era de 1.304
const clientes: ColunaEspalha[] = [
  { id: "sel", largura: 36, parada: true }, { id: "nome", pede: 240 }, { id: "perfis", largura: 148 }, { id: "documento", largura: 178 },
  { id: "email", largura: 259 }, { id: "telefone", largura: 156 }, { id: "situacao", largura: 104 }, { id: "acoes", largura: 96, parada: true },
];
const total = (cs: ColunaEspalha[], novas: Map<string, number>, disponivel: number) => {
  const l = cs.map((c) => novas.get(c.id) ?? c.largura);
  const nome = disponivel - l.reduce<number>((s, n) => s + (n ?? 0), 0);
  return { l, nome };
};

describe("a sobra do monitor largo", () => {
  it("cada coluna cresce na proporção dela; o nome fica com o resto exato e a soma não muda", () => {
    const novas = espalharSobra(clientes, 2446);
    const { nome } = total(clientes, novas, 2446);
    const vezes = (2446 - 36 - 96) / (240 + 148 + 178 + 259 + 156 + 104);
    expect(novas.has("nome")).toBe(false);
    expect(Math.abs(nome - 240 * vezes)).toBeLessThan(8);
    expect(novas.get("email")).toBe(Math.floor(259 * vezes));
    expect(novas.has("sel")).toBe(false);
    expect(novas.has("acoes")).toBe(false);
  });
  it("sem sobra de verdade (notebook) ou com o nome cortado, nada muda", () => {
    expect(espalharSobra(clientes, 36 + 96 + 845 + 240 + SOBRA_MINIMA - 1).size).toBe(0);
    expect(espalharSobra(clientes, 1000).size).toBe(0);
    expect(espalharSobra(clientes, 0).size).toBe(0);
  });
  it("a coluna que a pessoa ajustou fica como ela deixou", () => {
    const novas = espalharSobra(clientes.map((c) => (c.id === "email" ? { ...c, parada: true } : c)), 2446);
    expect(novas.has("email")).toBe(false);
    expect(novas.get("perfis")).toBeGreaterThan(148);
  });
  it("duas elásticas: nenhuma guarda o vão, e só a última fica com o resto", () => {
    const pmoc: ColunaEspalha[] = [{ id: "nome", pede: 300 }, { id: "cliente", pede: 200 }, { id: "status", largura: 150 }];
    const novas = espalharSobra(pmoc, 1300);
    expect(novas.get("nome")).toBe(600);
    expect(novas.get("status")).toBe(300);
    expect(novas.has("cliente")).toBe(false);
  });
  it("lista de largura real (OS, Atividades): a que crescia sozinha divide, e nenhuma encolhe", () => {
    const atividades: ColunaEspalha[] = [{ id: "n", largura: 130 }, { id: "cliente", largura: 1478, pede: 320 }, { id: "local", largura: 200 }, { id: "situacao", largura: 130 }];
    const novas = espalharSobra(atividades, 1938);
    expect([...novas.values()].reduce((s, n) => s + n, 0)).toBe(1938);
    for (const c of atividades) expect(novas.get(c.id)).toBeGreaterThanOrEqual(c.pede ?? (c.largura as number));
  });
  it("sem elástica, nada muda", () => {
    expect(espalharSobra([{ id: "a", largura: 100 }, { id: "b", largura: 100 }], 2000).size).toBe(0);
  });
});
