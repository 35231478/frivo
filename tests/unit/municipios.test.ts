/**
 * Lista nacional de municípios (IBGE) — regras puras e o servidor com um banco de mentira:
 *  - a chave de casamento (UF + nome sem acento e sem caixa) é a mesma das regras de ISS;
 *  - comCodigoIbge só mexe quando o endereço muda, e completa com o registro atual (edição parcial);
 *  - cidadeNaLista: pelo código ou pelo nome; fora da lista recusa só com a lista da UF carregada.
 */
import { describe, expect, it } from "vitest";
import { chaveCidade, cidadeForaDaLista, nomeOficial, rotuloCidade, ufDaBusca } from "@/lib/municipios/municipios";
import { cidadeNaLista, codigoIbgeDaCidade, comCodigoIbge } from "@/lib/municipios/municipios-server";
import { chaveMunicipio } from "@/lib/fiscal/iss-municipio";

const LISTA = [
  { codigoIbge: "3509502", nome: "Campinas", uf: "SP", nomeBusca: "campinas" },
  { codigoIbge: "3145455", nome: "Olhos-d'Água", uf: "MG", nomeBusca: "olhos d agua" },
];
/** O pedaço do Prisma que o servidor usa, em memória */
const db = (lista = LISTA) => ({
  municipio: {
    findUnique: async ({ where }: any) => {
      const m = where.codigoIbge ? lista.find((x) => x.codigoIbge === where.codigoIbge)
        : lista.find((x) => x.uf === where.uf_nomeBusca.uf && x.nomeBusca === where.uf_nomeBusca.nomeBusca);
      return m ? { codigoIbge: m.codigoIbge, nome: m.nome, uf: m.uf } : null;
    },
    findMany: async ({ where }: any) => lista.filter((x) => !where?.uf || x.uf === where.uf).map(({ codigoIbge, nome, uf }) => ({ codigoIbge, nome, uf })),
  },
}) as any;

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

describe("servidor", () => {
  it("o código da cidade: casa sem acento e sem caixa; fora da lista ou sem UF = null", async () => {
    expect(await codigoIbgeDaCidade("CAMPINAS", "sp", db())).toBe("3509502");
    expect(await codigoIbgeDaCidade("Campinas", "MG", db())).toBeNull();
    expect(await codigoIbgeDaCidade("Campinas", "", db())).toBeNull();
  });
  it("comCodigoIbge: só quando o endereço muda; o que falta vem do registro atual", async () => {
    const semEndereco: { nome: string; cidade?: string } = { nome: "X" };
    expect(await comCodigoIbge(semEndereco, null, db())).toEqual({ nome: "X" }); // nada de endereço: nada muda
    expect(await comCodigoIbge({ cidade: "Campinas", estado: "SP" }, null, db())).toEqual({ cidade: "Campinas", estado: "SP", codigoIbge: "3509502" });
    expect(await comCodigoIbge({ estado: "MG" }, { cidade: "Olhos d'Agua", estado: "SP" }, db())).toEqual({ estado: "MG", codigoIbge: "3145455" });
    expect(await comCodigoIbge({ cidade: "Inventada" }, { cidade: "Campinas", estado: "SP" }, db())).toEqual({ cidade: "Inventada", codigoIbge: null });
    expect(await comCodigoIbge({ cidade: null, estado: null }, null, db())).toEqual({ cidade: null, estado: null, codigoIbge: null });
  });
  it("cidadeNaLista: pelo código ou pelo nome; o código de outra UF não vale; fora da lista recusa só com a UF carregada", async () => {
    expect(await cidadeNaLista({ cidade: "campinas", uf: "sp" }, db())).toEqual({ ok: true, municipio: { codigoIbge: "3509502", nome: "Campinas", uf: "SP" } });
    expect(await cidadeNaLista({ cidade: "qualquer", uf: "", codigoIbge: "3145455" }, db())).toEqual({ ok: true, municipio: { codigoIbge: "3145455", nome: "Olhos-d'Água", uf: "MG" } });
    expect(await cidadeNaLista({ cidade: "Lugar", uf: "sp" }, db())).toEqual({ ok: false, erro: "Lugar/SP não está na lista de municípios do IBGE: escolha a cidade na lista." });
    expect((await cidadeNaLista({ cidade: "Campinas", uf: "MG", codigoIbge: "3509502" }, db())).ok).toBe(false);
    expect(await cidadeNaLista({ cidade: "Niterói", uf: "RJ" }, db())).toEqual({ ok: true, municipio: null }); // RJ ainda sem lista
  });
});
