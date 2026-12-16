/**
 * Relação de contas a receber/pagar (prints r01 a r06 do CA): as regras puras. O pagar entra negativo, o em aberto se
 * divide pelo vencimento, a árvore é Data › Descrição › Nome com as somas em cada nível, e a URL guarda os filtros.
 */
import { describe, expect, it } from "vitest";
import {
  hrefRelacaoDaTela,
  chavesQueAbrem, chipsDaUrl, filtrarParcelas, filtroPeriodoDaUrl, hrefExportarRelacao, hrefRelacaoContas, ladosDaUrl, listaDaUrl, mesDaUrl,
  mesMais, montarRelacao, opcoesDosChips, rotuloDoChip, rotuloMes, valorBr, valoresDaParcela, valoresNoChip, type ParcelaRelacao,
  filtrarNiveis, niveisDaUrl, opcoesDosNiveis,
} from "@/lib/financeiro/relacao-contas";

const HOJE = "2026-12-12";
let n = 0;
const p = (x: Partial<ParcelaRelacao>): ParcelaRelacao => ({
  id: `p${++n}`, lado: "receber", data: "2026-12-01", descricao: "Serviço", nome: "Cliente", vencimento: "2026-12-01",
  aberto: 0, baixado: 0, perda: 0, href: `/conta/${n}`, ...x,
});

describe("os valores de uma parcela", () => {
  it("o em aberto se divide pelo vencimento: vencido, vencendo hoje ou a vencer", () => {
    expect(valoresDaParcela(p({ vencimento: "2026-12-01", aberto: 200000 }), HOJE)).toEqual({ emAberto: 200000, aVencer: 0, vencendoHoje: 0, vencido: 200000, baixado: 0, perda: 0 });
    expect(valoresDaParcela(p({ vencimento: HOJE, aberto: 500 }), HOJE)).toMatchObject({ emAberto: 500, vencendoHoje: 500, vencido: 0, aVencer: 0 });
    expect(valoresDaParcela(p({ vencimento: "2026-12-20", aberto: 500 }), HOJE)).toMatchObject({ emAberto: 500, aVencer: 500, vencido: 0 });
    // Sem vencimento: a vencer
    expect(valoresDaParcela(p({ vencimento: null, aberto: 500 }), HOJE)).toMatchObject({ aVencer: 500 });
  });

  it("o pagar entra negativo (como o CA), sem -0", () => {
    const v = valoresDaParcela(p({ lado: "pagar", vencimento: "2026-12-01", aberto: 150000, baixado: 1039852 }), HOJE);
    expect(v).toEqual({ emAberto: -150000, aVencer: 0, vencendoHoje: 0, vencido: -150000, baixado: -1039852, perda: 0 });
    expect(Object.is(v.aVencer, -0)).toBe(false);
    expect(valorBr(v.aVencer)).toBe("0,00");
    expect(valorBr(v.vencido)).toBe("-1.500,00");
  });

  it("a perda do receber", () => {
    expect(valoresDaParcela(p({ perda: 30000, baixado: 70000 }), HOJE)).toMatchObject({ emAberto: 0, baixado: 70000, perda: 30000 });
  });
});

describe("a árvore Data › Descrição da parcela › Nome", () => {
  const parcelas = [
    p({ data: "2026-12-08", descricao: "Copa Cozinha", nome: "Mercado", lado: "pagar", vencimento: "2026-12-08", aberto: 50000 }),
    p({ data: "2026-12-01", descricao: "Combustível", nome: "TICKET LOG", lado: "pagar", aberto: 150000 }),
    p({ data: "2026-12-01", descricao: "conserto as bombas", nome: "Oficina", lado: "pagar", baixado: 20000 }),
    p({ data: "2026-12-01", descricao: "Compra de produto", nome: "Fornecedor A", lado: "pagar", baixado: 10000 }),
    p({ data: "2026-12-01", descricao: "Compra de produto", nome: "Fornecedor B", lado: "pagar", baixado: 5000 }),
    p({ data: "2026-12-01", descricao: "Manutenção", nome: "Clínica Fictícia", aberto: 120000 }),
  ];
  const r = montarRelacao(parcelas, HOJE);

  it("as datas do mais antigo ao mais novo, com as somas (receber menos pagar)", () => {
    expect(r.linhas.map((l) => l.rotulo)).toEqual(["01/12/2026", "08/12/2026"]);
    expect(r.linhas[0].valores).toEqual({ emAberto: -30000, aVencer: 0, vencendoHoje: 0, vencido: -30000, baixado: -35000, perda: 0 });
    expect(r.total).toEqual({ emAberto: -80000, aVencer: 0, vencendoHoje: 0, vencido: -80000, baixado: -35000, perda: 0 });
    expect(r.parcelas).toBe(6);
  });

  it("as descrições pelo alfabeto sem olhar maiúsculas (\"conserto\" entre \"Compra\" e \"Manutenção\"), com o nome embaixo", () => {
    const dia1 = r.linhas[0];
    expect(dia1.filhos.map((f) => f.rotulo)).toEqual(["Combustível", "Compra de produto", "conserto as bombas", "Manutenção"]);
    const compra = dia1.filhos[1];
    expect(compra.valores.baixado).toBe(-15000);
    expect(compra.filhos.map((f) => [f.rotulo, f.valores.baixado])).toEqual([["Fornecedor A", -10000], ["Fornecedor B", -5000]]);
  });

  it("o nome de uma parcela só abre a conta; as chaves são únicas e o Expandir tudo pega quem tem filhos", () => {
    const nome = r.linhas[0].filhos[0].filhos[0];
    expect(nome.href).toMatch(/^\/conta\//);
    expect(r.linhas[0].href).toBeUndefined();
    const abrem = chavesQueAbrem(r.linhas);
    expect(abrem).toContain("2026-12-01");
    expect(abrem).toContain("2026-12-01|Compra de produto");
    expect(abrem.some((k) => k.split("|").length === 3)).toBe(false);
    expect(new Set(abrem).size).toBe(abrem.length);
  });

  it("duas parcelas com a mesma descrição e o mesmo nome no dia somam numa linha, sem link", () => {
    const rr = montarRelacao([p({ aberto: 100 }), p({ aberto: 200 })], HOJE);
    const folha = rr.linhas[0].filhos[0].filhos[0];
    expect(folha.valores.emAberto).toBe(300);
    expect(folha.href).toBeUndefined();
  });

  it("sem parcela, sem linha e total zero", () => {
    expect(montarRelacao([], HOJE)).toEqual({ linhas: [], total: { emAberto: 0, aVencer: 0, vencendoHoje: 0, vencido: 0, baixado: 0, perda: 0 }, parcelas: 0 });
  });
});

describe("a URL", () => {
  it("lê o filtro, os lados e o mês, com os padrões do CA", () => {
    expect(filtroPeriodoDaUrl("baixa")).toBe("baixa");
    expect(filtroPeriodoDaUrl("x")).toBe("vencimento");
    expect(ladosDaUrl("pagar")).toEqual(["pagar"]);
    expect(ladosDaUrl("lixo")).toEqual(["pagar", "receber"]);
    expect(ladosDaUrl(undefined)).toEqual(["pagar", "receber"]);
    expect(mesDaUrl("2026-11", HOJE)).toBe("2026-11");
    expect(mesDaUrl("2026-13", HOJE)).toBe("2026-12");
  });

  it("navega pelos meses e escreve o mês como o CA", () => {
    expect(mesMais("2026-12", 1)).toBe("2027-01");
    expect(mesMais("2026-01", -1)).toBe("2025-12");
    expect(rotuloMes("2026-12")).toBe("Dezembro de 2026");
  });

  it("monta o endereço sem os padrões", () => {
    expect(hrefRelacaoContas({ mes: "2026-12", filtro: "vencimento", lados: ["pagar", "receber"] }, HOJE)).toBe("/financeiro/relatorios/relacao-contas");
    expect(hrefRelacaoContas({ mes: "2026-11", filtro: "competencia", lados: ["receber"] }, HOJE))
      .toBe("/financeiro/relatorios/relacao-contas?filtro=competencia&mes=2026-11&lados=receber");
  });

  it("Relatórios ▾ das listas e da Competência: o lado ou a competência, no mês em que começa o período da tela", () => {
    expect(hrefRelacaoDaTela({ lado: "receber", periodo: { mes: "2026-11" } })).toBe("/financeiro/relatorios/relacao-contas?mes=2026-11&lados=receber");
    expect(hrefRelacaoDaTela({ lado: "pagar", periodo: { mes: null, dias: { de: "2026-10-15" } } })).toBe("/financeiro/relatorios/relacao-contas?mes=2026-10&lados=pagar");
    expect(hrefRelacaoDaTela({ filtro: "competencia", periodo: { mes: "2026-12", dias: { de: "2026-12-01" } } }))
      .toBe("/financeiro/relatorios/relacao-contas?filtro=competencia&mes=2026-12");
    // Todo o período (sem dias): o mês de hoje, que é o padrão da tela
    expect(hrefRelacaoDaTela({ lado: "pagar", periodo: { mes: null, dias: null } })).toBe("/financeiro/relatorios/relacao-contas?lados=pagar");
    expect(hrefRelacaoDaTela({ filtro: "competencia", periodo: null })).toBe("/financeiro/relatorios/relacao-contas?filtro=competencia");
  });
});

describe("os chips Origem do lançamento, Categoria e Centro de custo", () => {
  const nf = p({ lado: "pagar", origem: "NF", categorias: ["cPecas"], centros: ["ccObras"] });
  const rateio = p({ origem: "CONTRATO", categorias: ["cManut", "cInstal"], centros: ["ccObras", "ccAdm"] });
  const nada = p({});
  const NOMES = {
    categorias: new Map([["cPecas", "Peças"], ["cManut", "Manutenção"], ["cInstal", "Instalação"]]),
    centros: new Map([["ccObras", "Obras"], ["ccAdm", "Administrativo"]]),
  };

  it("os valores da parcela: sem origem, lançamento manual; sem categoria ou centro, 'sem'", () => {
    expect(valoresNoChip(nada, "origens")).toEqual(["MANUAL"]);
    expect(valoresNoChip(nada, "categorias")).toEqual(["sem"]);
    expect(valoresNoChip(nada, "centros")).toEqual(["sem"]);
    expect(valoresNoChip(rateio, "categorias")).toEqual(["cManut", "cInstal"]);
  });

  it("filtra: em cada chip com seleção, um valor da parcela marcado; a conta com rateio entra por qualquer categoria dela", () => {
    const todas = [nf, rateio, nada];
    expect(filtrarParcelas(todas, {})).toBe(todas);
    expect(filtrarParcelas(todas, { origens: null, categorias: null })).toBe(todas);
    expect(filtrarParcelas(todas, { origens: ["NF", "MANUAL"] })).toEqual([nf, nada]);
    expect(filtrarParcelas(todas, { categorias: ["cInstal"] })).toEqual([rateio]);
    expect(filtrarParcelas(todas, { categorias: ["sem"] })).toEqual([nada]);
    // Os chips somam: a origem E o centro
    expect(filtrarParcelas(todas, { origens: ["NF", "CONTRATO"], centros: ["ccAdm"] })).toEqual([rateio]);
    expect(filtrarParcelas(todas, { centros: ["nenhum-deste-mes"] })).toEqual([]);
  });

  it("a lista de cada chip: os valores do mês com os nomes; a origem na ordem do filtro, os nomes pelo alfabeto e o 'sem' no fim", () => {
    const o = opcoesDosChips([nf, rateio, nada], NOMES);
    expect(o.origens).toEqual([
      { valor: "MANUAL", rotulo: "Lançamento manual" }, { valor: "CONTRATO", rotulo: "Contrato" }, { valor: "NF", rotulo: "Nota de compra" },
    ]);
    expect(o.categorias.map((x) => x.rotulo)).toEqual(["Instalação", "Manutenção", "Peças", "(Sem categoria)"]);
    expect(o.centros.map((x) => [x.valor, x.rotulo])).toEqual([["ccAdm", "Administrativo"], ["ccObras", "Obras"], ["sem", "(Sem centro de custo)"]]);
    // Sem parcela nenhuma, listas vazias; o id sem nome no cadastro não quebra
    expect(opcoesDosChips([], NOMES)).toEqual({ origens: [], categorias: [], centros: [] });
    expect(opcoesDosChips([p({ categorias: ["xx"] })], NOMES).categorias).toEqual([{ valor: "xx", rotulo: "(Categoria não encontrada)" }]);
  });

  it("o texto do chip: Todos, os nomes (até dois), 'N de M' ou Nenhum", () => {
    const opcoes = opcoesDosChips([nf, rateio, nada], NOMES).categorias;
    expect(rotuloDoChip(null, opcoes)).toBe("Todos");
    expect(rotuloDoChip(["cPecas"], opcoes)).toBe("Peças");
    expect(rotuloDoChip(["cPecas", "sem"], opcoes)).toBe("Peças, (Sem categoria)");
    expect(rotuloDoChip(["cPecas", "sem", "cManut"], opcoes)).toBe("3 de 4");
    expect(rotuloDoChip(["cPecas", "sem", "cManut", "cInstal"], opcoes)).toBe("Todos");
    expect(rotuloDoChip(["de-outro-mes"], opcoes)).toBe("Nenhum");
  });

  it("a URL guarda os chips (sem eles, Todos) e o Exportar leva os mesmos", () => {
    expect(listaDaUrl(" a, b,,a ")).toEqual(["a", "b"]);
    expect(listaDaUrl("")).toBeNull();
    expect(chipsDaUrl({ origens: "NF", categorias: "c1,sem", outro: "x" })).toEqual({ origens: ["NF"], categorias: ["c1", "sem"], centros: null });
    expect(hrefRelacaoContas({ mes: "2026-12", origens: ["NF"], categorias: null, centros: ["cc1", "sem"] }, HOJE))
      .toBe("/financeiro/relatorios/relacao-contas?origens=NF&centros=cc1%2Csem");
    expect(hrefExportarRelacao("pdf", { mes: "2026-12", filtro: "vencimento", lados: ["pagar"], categorias: ["c1"] }))
      .toBe("/api/financeiro/relatorios/relacao-contas?formato=pdf&mes=2026-12&filtro=vencimento&lados=pagar&categorias=c1");
  });
});

describe("a engrenagem de cada nível: ordenar e filtrar valores", () => {
  const lista = [
    p({ data: "2026-12-01", descricao: "Combustível", nome: "Posto", aberto: 100 }),
    p({ data: "2026-12-01", descricao: "Aluguel", nome: "Imobiliária", aberto: 200 }),
    p({ data: "2026-12-05", descricao: "Combustível", nome: "Auto Posto", aberto: 400 }),
    p({ data: "2026-12-05", descricao: "  ", nome: "", aberto: 800 }),
  ];

  it("ordena cada nível de Z a A (a data, do mais novo ao mais antigo); o padrão é de A a Z", () => {
    const az = montarRelacao(lista, HOJE);
    expect(az.linhas.map((l) => l.rotulo)).toEqual(["01/12/2026", "05/12/2026"]);
    expect(az.linhas[1].filhos.map((f) => f.rotulo)).toEqual(["(Sem descrição)", "Combustível"]);
    const za = montarRelacao(lista, HOJE, ["za", "za", "az"]);
    expect(za.linhas.map((l) => l.rotulo)).toEqual(["05/12/2026", "01/12/2026"]);
    expect(za.linhas[1].filhos.map((f) => f.rotulo)).toEqual(["Combustível", "Aluguel"]);
    const nomes = montarRelacao([...lista, p({ data: "2026-12-01", descricao: "Combustível", nome: "Auto Posto" })], HOJE, ["az", "az", "za"]);
    expect(nomes.linhas[0].filhos.find((f) => f.rotulo === "Combustível")!.filhos.map((f) => f.rotulo)).toEqual(["Posto", "Auto Posto"]);
    // A ordem não muda as somas
    expect(za.total).toEqual(az.total);
  });

  it("tira os valores desmarcados de um nível; as somas de cima e o total descontam", () => {
    expect(filtrarNiveis(lista)).toBe(lista);
    expect(filtrarNiveis(lista, [[], [], []])).toBe(lista);
    const semComb = montarRelacao(filtrarNiveis(lista, [[], ["Combustível"], []]), HOJE);
    expect(semComb.linhas.map((l) => [l.rotulo, l.valores.emAberto])).toEqual([["01/12/2026", 200], ["05/12/2026", 800]]);
    expect(semComb.total.emAberto).toBe(1000);
    // O dia some quando nada dele fica; o "(Sem nome)" e o "(Sem descrição)" também se tiram
    expect(montarRelacao(filtrarNiveis(lista, [["2026-12-01"], [], ["(Sem nome)"]]), HOJE).linhas.map((l) => [l.rotulo, l.valores.emAberto]))
      .toEqual([["05/12/2026", 400]]);
    expect(filtrarNiveis(lista, [[], ["(Sem descrição)"], []])).toHaveLength(3);
  });

  it("a lista de cada nível: os valores das parcelas, de A a Z, a data como dd/mm/aaaa", () => {
    expect(opcoesDosNiveis(lista)).toEqual([
      [{ valor: "2026-12-01", rotulo: "01/12/2026" }, { valor: "2026-12-05", rotulo: "05/12/2026" }],
      [{ valor: "(Sem descrição)", rotulo: "(Sem descrição)" }, { valor: "Aluguel", rotulo: "Aluguel" }, { valor: "Combustível", rotulo: "Combustível" }],
      [{ valor: "(Sem nome)", rotulo: "(Sem nome)" }, { valor: "Auto Posto", rotulo: "Auto Posto" }, { valor: "Imobiliária", rotulo: "Imobiliária" }, { valor: "Posto", rotulo: "Posto" }],
    ]);
  });

  it("a URL: ordem1=za e um ocultar por valor; a página e o Exportar leem igual", () => {
    expect(niveisDaUrl({})).toEqual({ ordem: ["az", "az", "az"], ocultos: [[], [], []] });
    expect(niveisDaUrl({ ordem0: "za", ordem1: "xx", ocultar1: ["Aluguel", "Combustível, diesel", "Aluguel"], ocultar2: "Posto" }))
      .toEqual({ ordem: ["za", "az", "az"], ocultos: [[], ["Aluguel", "Combustível, diesel"], ["Posto"]] });
    const href = hrefRelacaoContas({ mes: "2026-12", ordem: ["az", "za", "az"], ocultos: [[], ["Aluguel", "Combustível, diesel"], []] }, HOJE);
    expect(href).toBe("/financeiro/relatorios/relacao-contas?ordem1=za&ocultar1=Aluguel&ocultar1=Combust%C3%ADvel%2C+diesel");
    // Ida e volta
    const q = new URL(href, "http://x").searchParams;
    expect(niveisDaUrl(Object.fromEntries([...new Set(q.keys())].map((k) => [k, q.getAll(k)])))).toEqual({
      ordem: ["az", "za", "az"], ocultos: [[], ["Aluguel", "Combustível, diesel"], []],
    });
    expect(hrefExportarRelacao("csv", { mes: "2026-12", filtro: "vencimento", lados: ["pagar"], ordem: ["za"], ocultos: [["2026-12-01"]] }))
      .toBe("/api/financeiro/relatorios/relacao-contas?formato=csv&mes=2026-12&filtro=vencimento&lados=pagar&ordem0=za&ocultar0=2026-12-01");
  });
});
