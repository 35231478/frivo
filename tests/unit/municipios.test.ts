/**
 * Lista nacional de municípios (IBGE) — regras puras e o servidor com um banco de mentira:
 *  - a chave de casamento (UF + nome sem acento e sem caixa) é a mesma das regras de ISS;
 *  - comCodigoIbge só mexe quando o endereço muda, e completa com o registro atual (edição parcial);
 *  - cidadeNaLista: pelo código ou pelo nome; fora da lista recusa;
 *  - a lista vive no código (lista-ibge.json): 5.571, códigos e UFs coerentes; a tabela o sistema preenche sozinho.
 */
import { describe, expect, it, vi } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { chaveCidade, cidadeForaDaLista, nomeOficial, rotuloCidade, ufDaBusca } from "@/lib/municipios/municipios";
import { normalizarNome } from "@/lib/nfse/municipio";
import {
  cidadeNaLista, codigoIbgeDaCidade, comCodigoIbge, garantirTabelaMunicipios, municipiosDaUf, todosOsMunicipios, TOTAL_MUNICIPIOS,
} from "@/lib/municipios/municipios-server";

vi.mock("@/lib/prisma", () => ({ prisma: {} }));
import { chaveMunicipio } from "@/lib/fiscal/iss-municipio";

const LISTA = [
  { codigoIbge: "3509502", nome: "Campinas", uf: "SP", nomeBusca: "campinas" },
  { codigoIbge: "3145455", nome: "Olhos-d'Água", uf: "MG", nomeBusca: "olhos d agua" },
];
const LISTA_IBGE = JSON.parse(fs.readFileSync(path.resolve(__dirname, "../../lib/municipios/lista-ibge.json"), "utf8")) as [string, string, string][];

describe("regras puras", () => {
  it("chave: UF válida + nome sem acento, sem caixa, pontuação vira espaço — a mesma das regras de ISS", () => {
    expect(chaveCidade(" Olhos-d’Água ", "mg")).toEqual({ uf: "MG", nomeBusca: "olhos d agua" });
    expect(`${chaveCidade("São José dos Campos", "SP")!.uf}|${chaveCidade("São José dos Campos", "SP")!.nomeBusca}`).toBe(chaveMunicipio("São José dos Campos", "SP"));
    expect(chaveCidade("Campinas", "XX")).toBeNull();
    expect(chaveCidade("", "SP")).toBeNull();
    expect(chaveCidade(null, null)).toBeNull();
    expect(ufDaBusca(" go ")).toBe("GO");
  });
  it("rótulo, fora da lista e nome oficial", () => {
    expect(rotuloCidade({ nome: "Campinas", uf: "SP" })).toBe("Campinas/SP");
    expect(cidadeForaDaLista("CAMPINAS", LISTA)).toBe(false);
    expect(cidadeForaDaLista("Campinass", LISTA)).toBe(true);
    expect(cidadeForaDaLista("Campinass", [])).toBe(false); // sem lista, nada é "fora"
    expect(nomeOficial("olhos d'agua", LISTA)).toBe("Olhos-d'Água");
    expect(nomeOficial(" Outra ", LISTA)).toBe("Outra");
  });
});

describe("a lista no código (lib/municipios/lista-ibge.json)", () => {
  it("5.571 municípios, 27 UFs; código de 7 dígitos, único; os 2 primeiros dígitos são a UF", () => {
    expect(LISTA_IBGE).toHaveLength(5571);
    expect(TOTAL_MUNICIPIOS).toBe(5571);
    expect(LISTA_IBGE.every(([c, n, uf]) => /^\d{7}$/.test(c) && n.trim() === n && n.length > 1 && /^[A-Z]{2}$/.test(uf))).toBe(true);
    expect(new Set(LISTA_IBGE.map(([c]) => c)).size).toBe(5571);
    expect(new Set(LISTA_IBGE.map(([, , uf]) => uf)).size).toBe(27);
    const ufDoPrefixo = new Map<string, Set<string>>();
    for (const [c, , uf] of LISTA_IBGE) ufDoPrefixo.set(c.slice(0, 2), (ufDoPrefixo.get(c.slice(0, 2)) ?? new Set()).add(uf));
    expect([...ufDoPrefixo.values()].every((s) => s.size === 1)).toBe(true);
    expect(ufDoPrefixo.size).toBe(27);
  });
  it("o nome sem acento é único dentro da UF (a busca por cidade + UF acha um só)", () => {
    const chaves = LISTA_IBGE.map(([, n, uf]) => `${uf}|${normalizarNome(n)}`);
    expect(new Set(chaves).size).toBe(5571);
  });
});

describe("servidor", () => {
  it("o código da cidade: casa sem acento e sem caixa; fora da lista ou sem UF = null", async () => {
    expect(await codigoIbgeDaCidade("CAMPINAS", "sp")).toBe("3509502");
    expect(await codigoIbgeDaCidade("Campinas", "MG")).toBeNull();
    expect(await codigoIbgeDaCidade("Campinas", "")).toBeNull();
    expect(await codigoIbgeDaCidade("brasilia", "DF")).toBe("5300108");
  });
  it("a lista de uma UF, em ordem alfabética; UF inválida = vazia", async () => {
    const df = await municipiosDaUf("df");
    expect(df).toEqual([{ codigoIbge: "5300108", nome: "Brasília", uf: "DF" }]);
    expect((await municipiosDaUf("SP")).length).toBe(645);
    expect(await municipiosDaUf("XX")).toEqual([]);
    const todos = await todosOsMunicipios();
    expect(todos).toHaveLength(5571);
    const chaves = todos.map((m) => normalizarNome(m.nome));
    expect(chaves).toEqual([...chaves].sort((a, b) => a.localeCompare(b)));
  });
  it("comCodigoIbge: só quando o endereço muda; o que falta vem do registro atual", async () => {
    const semEndereco: { nome: string; cidade?: string } = { nome: "X" };
    expect(await comCodigoIbge(semEndereco, null)).toEqual({ nome: "X" }); // nada de endereço: nada muda
    expect(await comCodigoIbge({ cidade: "Campinas", estado: "SP" }, null)).toEqual({ cidade: "Campinas", estado: "SP", codigoIbge: "3509502" });
    expect(await comCodigoIbge({ estado: "MG" }, { cidade: "Olhos d'Agua", estado: "SP" })).toEqual({ estado: "MG", codigoIbge: "3145455" });
    expect(await comCodigoIbge({ cidade: "Inventada" }, { cidade: "Campinas", estado: "SP" })).toEqual({ cidade: "Inventada", codigoIbge: null });
    expect(await comCodigoIbge({ cidade: null, estado: null }, null)).toEqual({ cidade: null, estado: null, codigoIbge: null });
  });
  it("cidadeNaLista: pelo código ou pelo nome; o código de outra UF não vale; fora da lista recusa (qualquer UF)", async () => {
    expect(await cidadeNaLista({ cidade: "campinas", uf: "sp" })).toEqual({ ok: true, municipio: { codigoIbge: "3509502", nome: "Campinas", uf: "SP" } });
    expect(await cidadeNaLista({ cidade: "qualquer", uf: "", codigoIbge: "3145455" })).toEqual({ ok: true, municipio: { codigoIbge: "3145455", nome: "Olhos-d'Água", uf: "MG" } });
    expect(await cidadeNaLista({ cidade: "Lugar", uf: "sp" })).toEqual({ ok: false, erro: "Lugar/SP não está na lista de municípios do IBGE: escolha a cidade na lista." });
    expect((await cidadeNaLista({ cidade: "Campinas", uf: "MG", codigoIbge: "3509502" })).ok).toBe(false);
    expect(await cidadeNaLista({ cidade: "niteroi", uf: "RJ" })).toEqual({ ok: true, municipio: { codigoIbge: "3303302", nome: "Niterói", uf: "RJ" } });
    expect((await cidadeNaLista({ cidade: "Lugar", uf: "RJ" })).ok).toBe(false);
  });
  it("garantirTabelaMunicipios: tabela vazia = insere tudo (em lotes, sem repetir); completa = não escreve", async () => {
    const lotes: number[] = [];
    let n = 0;
    const db = { municipio: { count: async () => n, createMany: async ({ data, skipDuplicates }: any) => { expect(skipDuplicates).toBe(true); lotes.push(data.length); n += data.length; return { count: data.length }; } } } as any;
    expect(await garantirTabelaMunicipios(db)).toEqual({ antes: 0, inseridos: 5571, total: 5571 });
    expect(lotes).toEqual([1000, 1000, 1000, 1000, 1000, 571]);
    expect(await garantirTabelaMunicipios(db)).toEqual({ antes: 5571, inseridos: 0, total: 5571 });
    expect(lotes).toHaveLength(6);
  });
});
