/**
 * Relação de contas a receber/pagar (prints r01 a r06 do CA): as regras puras. O pagar entra negativo, o em aberto se
 * divide pelo vencimento, a árvore é Data › Descrição › Nome com as somas em cada nível, e a URL guarda os filtros.
 */
import { describe, expect, it } from "vitest";
import {
  hrefRelacaoDaTela,
  chavesQueAbrem, filtroPeriodoDaUrl, hrefRelacaoContas, ladosDaUrl, mesDaUrl, mesMais, montarRelacao, rotuloMes,
  valorBr, valoresDaParcela, type ParcelaRelacao,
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
