/** Centro de custo com código: a mesma ordem e o mesmo nome na lista, nos seletores, nos filtros e nos relatórios. */
import { describe, expect, it } from "vitest";
import { comCodigoNoNome, opcoesDeCentros, ordenarPorCodigo, rotuloDoCentro } from "@/lib/financeiro/centros-custo";
import { opcoesCadastro } from "@/lib/cadastros/opcoes";
import { nomesDeCentros } from "@/lib/financeiro/categoria";
import { montarDreCentros } from "@/lib/financeiro/dre-centros";
import { montarAnaliseCentros } from "@/lib/financeiro/centros-analise";
import { montarLancamentosCentros } from "@/lib/financeiro/centros-lancamentos";
import { opcoesDaDre } from "@/lib/financeiro/dre-filtros";
import { filtrarPelasPilulas, pilulasDoCadastro } from "@/lib/financeiro/pilulas-parcelas";
import { opcoesDosChips } from "@/lib/financeiro/relacao-contas";
import { comparadorDeCentros } from "@/lib/financeiro/centros-custo";

const c = (id: string, nome: string, codigo: string | null, ativo = true) => ({ id, nome, codigo, ativo });
// Na ordem do nome, como o banco traz
const CENTROS = [c("adm", "Administrativo", null), c("com", "Comercial", "10.01"), c("fro", "Frota", "2.02"), c("ins", "Instalação", "1.01"), c("obr", "Obras", null, false), c("pmo", "PMOC", "2.1")];
const SEM = CENTROS.map((x) => ({ ...x, codigo: null }));
const ORDEM = ["ins", "pmo", "fro", "com", "adm", "obr"]; // 2.1 é 2.01
const NOMES = ["1.01 Instalação", "2.1 PMOC", "2.02 Frota", "10.01 Comercial", "Administrativo", "Obras"];
const mov = (id: string | null) => ({ tipo: "SAIDA" as const, dia: "2026-12-10", valor: 10, categoriaId: null, categoria: "Peças", centroCustoId: id });
const MOVS = [...CENTROS.map((x) => mov(x.id)), mov(null)];

describe("a ordem dos centros de custo", () => {
  it("com código em ordem numérica, sem código depois, pelo nome; a lista de quem não usa código não muda", () => {
    expect(ordenarPorCodigo(CENTROS).map((x) => x.id)).toEqual(ORDEM);
    expect(comCodigoNoNome(ordenarPorCodigo(CENTROS)).map((x) => x.nome)).toEqual(NOMES);
    expect(ordenarPorCodigo(SEM)).toEqual(SEM);
    expect(comCodigoNoNome(SEM)).toEqual(SEM);
    expect(rotuloDoCentro({ nome: "Frota" })).toBe("Frota");
  });

  it("seletor: o código antes do nome, o recém-criado no lugar dele e o inativo só quando é o atual", () => {
    const novo = c("nov", "Garantia", "1.05");
    expect(opcoesCadastro([...CENTROS, novo], ["obr"], "id", { porCodigo: true }).map((o) => o.rotulo))
      .toEqual(["1.01 Instalação", "1.05 Garantia", "2.1 PMOC", "2.02 Frota", "10.01 Comercial", "Administrativo", "Obras (inativo)"]);
    // Os outros cadastros com código continuam como eram
    expect(opcoesCadastro([c("s", "Limpeza", "LIMP01")], []).map((o) => o.rotulo)).toEqual(["LIMP01 · Limpeza"]);
  });

  it("filtro das listas: as opções e a etiqueta com o código", () => {
    expect(opcoesDeCentros(ordenarPorCodigo(CENTROS)).map((o) => o.label)).toEqual([...NOMES.slice(0, 5), "Obras (inativo)"]);
    expect(nomesDeCentros("fro,adm", CENTROS)).toBe("2.02 Frota, Administrativo");
  });
});

describe("os relatórios seguem a mesma ordem", () => {
  const rel = comCodigoNoNome(ordenarPorCodigo(CENTROS));
  const comSem = [...NOMES, "Sem centro de custo"];

  it("DRE por centro: as colunas", () => {
    expect(montarDreCentros({ movimentos: MOVS, categorias: [], centros: rel }).colunas.map((x) => x.nome)).toEqual(comSem);
    expect(montarDreCentros({ movimentos: MOVS, categorias: [], centros: SEM }).colunas.map((x) => x.id).slice(0, 6)).toEqual(SEM.map((x) => x.id));
  });

  it("Análise por centros e os Lançamentos por centro", () => {
    const analise = montarAnaliseCentros({ registros: MOVS.map((m) => ({ m, situacao: null })) as any, centros: rel, meses: ["2026-12"] });
    expect(analise.linhas.map((x) => x.nome)).toEqual(comSem);
    expect(montarLancamentosCentros({ movimentos: MOVS as any, categorias: [], centros: rel }).linhas.map((x) => x.centro)).toEqual(comSem);
  });

  it("os filtros da DRE, da Relação de contas e das pílulas dos relatórios", () => {
    const nomes = { categorias: new Map<string, string>(), contas: new Map<string, string>(), centros: new Map(rel.map((x) => [x.id, x.nome])), compararCentros: comparadorDeCentros(rel) };
    const registros = [...CENTROS].reverse().map((x) => ({ centros: [x.id] }));
    expect(opcoesDaDre(MOVS as any, [], rel).centros.map((x) => x.rotulo)).toEqual([...NOMES, "(Sem centro de custo)"]);
    expect(opcoesDosChips(registros as any, nomes).centros.map((x) => x.rotulo)).toEqual(NOMES);
    expect(filtrarPelasPilulas(registros, {}, nomes, (r) => r, { quais: ["centro"] }).filtros[0].opcoes.map((x) => x.rotulo)).toEqual(NOMES);
    expect(pilulasDoCadastro(nomes, ["centro"])[0].opcoes.map((x) => x.rotulo)).toEqual(comSem);
  });
});
