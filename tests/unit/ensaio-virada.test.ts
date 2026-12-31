/**
 * Ensaio da virada (troca do sistema anterior pelo Frivo num dia) — as regras puras do que o ensaio corrigiu:
 *  - receita ligada a contrato: o número do contrato (CT-101, "ct 101" ou só "101"), a competência e o resumo;
 *  - saldo inicial antigo na planilha de contas: aviso (não barra);
 *  - a planilha que traz só "Descrição" (sem coluna de nome) liga a descrição ao nome do produto;
 *  - a conferência da virada na etapa Financeiro da Implantação (os totais em R$).
 */
import { describe, expect, it } from "vitest";
import { chaveCobrancaDoMes, chaveNumeroContrato, contratoDaLinha, refDaReceita, resumoLigadasAContrato } from "@/lib/importacao/receitas";
import { avisoSaldoAntigo, DIAS_SALDO_SEM_AVISO, IMPORTACOES } from "@/lib/importacao/entidades";
import { mapearCabecalho } from "@/lib/importacao/motor";
import { itensConferencia } from "@/lib/implantacao/etapas";

describe("receita ligada a contrato", () => {
  const porNumero = new Map([[chaveNumeroContrato("CT-101"), "c101"], [chaveNumeroContrato("2024/15"), "cAntigo"]]);
  it("acha o contrato pelo número, sem maiúsculas e espaços, ou só pelos dígitos", () => {
    expect(contratoDaLinha("CT-101", porNumero)).toBe("c101");
    expect(contratoDaLinha(" ct-101 ", porNumero)).toBe("c101");
    expect(contratoDaLinha("101", porNumero)).toBe("c101");
    expect(contratoDaLinha("0101", porNumero)).toBe("c101");
    expect(contratoDaLinha("2024/15", porNumero)).toBe("cAntigo");
    expect(contratoDaLinha("CT-102", porNumero)).toBeUndefined();
    expect(contratoDaLinha("CT-101", undefined)).toBeUndefined();
  });
  it("a competência do contrato é o mês da data de competência", () => {
    expect(refDaReceita("2027-02-01")).toEqual({ refAno: 2027, refMes: 2 });
    expect(refDaReceita("2026-12-31")).toEqual({ refAno: 2026, refMes: 12 });
    expect(chaveCobrancaDoMes("c1", 2027, 2)).toBe("c1:2027-2");
  });
  it("o resultado diz quantas ficaram ligadas, por mês, e que o Frivo não cobra esses meses de novo", () => {
    expect(resumoLigadasAContrato([])).toBeNull();
    const t = resumoLigadasAContrato([{ refAno: 2027, refMes: 1 }, { refAno: 2026, refMes: 12 }, { refAno: 2026, refMes: 12 }]);
    expect(t).toBe("3 receitas ficaram ligadas a contrato (12/2026: 2, 01/2027: 1): o Frivo não cobra esses meses de novo ao ativar os contratos.");
    expect(resumoLigadasAContrato([{ refAno: 2027, refMes: 1 }])).toMatch(/^1 receita ficou ligada a contrato \(01\/2027: 1\)/);
    const muitos = [11, 12].map((m) => ({ refAno: 2025, refMes: m })).concat([1, 2, 3].map((m) => ({ refAno: 2026, refMes: m })));
    expect(resumoLigadasAContrato(muitos)).toMatch(/^5 receitas ficaram ligadas a contrato \(de 11\/2025 a 03\/2026\): /);
  });
  it("a planilha de receitas tem a coluna opcional contrato, com os apelidos", () => {
    const c = IMPORTACOES.receitas.colunas.find((x) => x.chave === "contrato")!;
    expect(c.obrig).toBeFalsy();
    expect(c.apelidos).toContain("numero_contrato");
  });
});

describe("saldo inicial na virada", () => {
  it("saldo de até 31 dias não avisa; mais antigo avisa o que usar", () => {
    expect(DIAS_SALDO_SEM_AVISO).toBe(31);
    expect(avisoSaldoAntigo("2027-02-01", "2027-02-01")).toBeNull();
    expect(avisoSaldoAntigo("2027-01-01", "2027-02-01")).toBeNull();
    const a = avisoSaldoAntigo("2023-03-01", "2027-02-01")!;
    expect(a).toMatch(/^Saldo de 01\/03\/2023: o saldo de hoje só confere com o banco se todos os recebimentos e pagamentos/);
    expect(a).toMatch(/último dia no sistema antigo, com a data do primeiro dia no Frivo/);
  });
});

describe("coluna obrigatória sem coluna fica com o apelido ligado a uma opcional", () => {
  const cols = IMPORTACOES.produtos.colunas;
  it("só “Descrição”: vira o nome do produto", () => {
    const { mapa } = mapearCabecalho(["Código", "Descrição", "Unidade de medida", "Valor de venda (R$)"], cols);
    expect(mapa.get("nome")).toBe(1);
    expect(mapa.has("descricao")).toBe(false);
  });
  it("com “Nome” e “Descrição”: cada uma no seu lugar", () => {
    const { mapa } = mapearCabecalho(["Nome", "Descrição"], cols);
    expect(mapa.get("nome")).toBe(0);
    expect(mapa.get("descricao")).toBe(1);
  });
  it("o que a pessoa ligou não muda", () => {
    const { mapa } = mapearCabecalho(["Código", "Descrição"], cols, { descricao: "Descrição" });
    expect(mapa.get("descricao")).toBe(1);
    expect(mapa.has("nome")).toBe(false);
  });
});

describe("conferência da virada na Implantação", () => {
  it("sem conferência, nada a mais; com ela, os totais em R$", () => {
    expect(itensConferencia(undefined)).toEqual([]);
    const it = itensConferencia({ receberAberto: { qtd: 130, valor: 222347 }, receberVencido: 111201, pagarAberto: { qtd: 129, valor: 263930.2 }, saldoContas: 61757.87, ligadasAContrato: 45 });
    const t = Object.fromEntries(it.map((x) => [x.rotulo, x.texto?.replace(/\s/g, " ")]));
    expect(t["A receber em aberto"]).toBe("130 · R$ 222.347,00");
    expect(t["Vencido a receber"]).toBe("R$ 111.201,00");
    expect(t["A pagar em aberto"]).toBe("129 · R$ 263.930,20");
    expect(t["Saldo das contas hoje"]).toBe("R$ 61.757,87");
    expect(t["Mensalidades ligadas a contrato"]).toBe("45");
    expect(itensConferencia({ receberAberto: { qtd: 0, valor: 0 }, receberVencido: 0, pagarAberto: { qtd: 0, valor: 0 }, saldoContas: null, ligadasAContrato: 0 })
      .find((x) => x.rotulo === "Saldo das contas hoje")!.texto).toBe("falta saldo inicial");
  });
});
