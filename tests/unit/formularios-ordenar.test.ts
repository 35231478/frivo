/** Formulários: a lista ordena por qualquer coluna, como os outros cadastros. */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { ordenarFormularios } from "@/lib/formularios/ordenar-lista";
import { proximaOrdem, type Ordem } from "@/lib/listagem";

const f = (nome: string, perguntas: number, criadoEm: string, atualizadoEm: string, visibilidade = "PUBLICO") =>
  ({ nome, campos: Array(perguntas).fill(0), criadoEm, atualizadoEm, visibilidade });
const LISTA = [
  f("Vistoria 10", 5, "2026-01-02T10:00:00Z", "2026-03-01T10:00:00Z"),
  f("Água gelada", 12, "2026-01-03T10:00:00Z", "2026-02-01T10:00:00Z", "PRIVADO"),
  f("Vistoria 9", 5, "2026-01-01T10:00:00Z", "2026-04-01T10:00:00Z"),
];
const nomes = (campo: string | null, dir: "asc" | "desc" = "asc") => ordenarFormularios(LISTA, { campo, dir }).map((x) => x.nome);

describe("Formulários: ordenar pela coluna", () => {
  it("nome sem ligar para acento e com número na ordem certa", () => {
    expect(nomes("nome")).toEqual(["Água gelada", "Vistoria 9", "Vistoria 10"]);
    expect(nomes("nome", "desc")).toEqual(["Vistoria 10", "Vistoria 9", "Água gelada"]);
  });
  it("perguntas, datas e visibilidade; no empate, por nome", () => {
    expect(nomes("campos")).toEqual(["Vistoria 9", "Vistoria 10", "Água gelada"]);
    expect(nomes("campos", "desc")).toEqual(["Água gelada", "Vistoria 9", "Vistoria 10"]);
    expect(nomes("criadoEm")).toEqual(["Vistoria 9", "Vistoria 10", "Água gelada"]);
    expect(nomes("atualizadoEm", "desc")).toEqual(["Vistoria 9", "Vistoria 10", "Água gelada"]);
    expect(nomes("visibilidade")[0]).toBe("Água gelada");
  });
  it("sem coluna, a lista fica como veio e a original não muda", () => {
    const antes = LISTA.map((x) => x.nome);
    expect(nomes(null)).toEqual(antes);
    nomes("nome");
    expect(LISTA.map((x) => x.nome)).toEqual(antes);
  });
  it("toda coluna de dado da tela tem ordem, e o clique repetido inverte", () => {
    const tela = readFileSync("components/config/telas/formularios.tsx", "utf8");
    for (const id of ["nome", "visibilidade", "campos", "criadoEm", "atualizadoEm"]) expect(tela).toContain(`ordenar: "${id}"`);
    expect(tela).toContain("onOrdenar:");
    const ordem: Ordem = { campo: "nome", dir: "asc" };
    expect(proximaOrdem(ordem, "nome").dir).toBe("desc");
  });
});
