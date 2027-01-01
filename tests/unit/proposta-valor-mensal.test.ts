/** A proposta de contrato vale pelo valor da cobrança em todo lugar que mostra um número só; e os itens no contrato. */
import { describe, expect, it } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { rotuloValorDaProposta, rotuloValorNoDocumento, valeOValorMensal, valorDaNegociacao } from "@/lib/orcamentos/valor-da-negociacao";
import { itensDaPropostaNoContrato } from "@/lib/contratos/itens-do-orcamento";
import { historicoDeOrcamentos } from "@/lib/portal/orcamentos-portal";
import { PropostaDocumento } from "@/components/orcamento/proposta-documento";

describe("o valor da negociação", () => {
  it("proposta: o valor da cobrança, com ou sem itens; sem ele, o total; orçamento comum: sempre o total", () => {
    expect(valorDaNegociacao({ tipo: "PROPOSTA_CONTRATO", totalGeral: "0", valorMensal: "1850.00" })).toBe(1850);
    expect(valorDaNegociacao({ tipo: "PROPOSTA_CONTRATO", totalGeral: 2000, valorMensal: 1850 })).toBe(1850);
    expect(valorDaNegociacao({ tipo: "COMUM", totalGeral: 0, valorMensal: 1850 })).toBe(0);
    expect(valorDaNegociacao({ tipo: "PROPOSTA_CONTRATO", totalGeral: 2000, valorMensal: null })).toBe(2000);
    expect(valeOValorMensal({ tipo: "PROPOSTA_CONTRATO", totalGeral: 0, valorMensal: 1850 })).toBe(true);
    expect(valeOValorMensal({ tipo: "PROPOSTA_CONTRATO", totalGeral: 2000, valorMensal: 1850 })).toBe(true);
  });
  it("no portal, a lista do cliente mostra o valor mensal", () => {
    const o = {
      id: "o1", codigo: "ORC-1", nome: "Manutenção", tipo: "PROPOSTA_CONTRATO", status: "ENVIADO", totalGeral: 0, valorMensal: 1850, validadeEm: null, tokenPublico: "t",
      enviadoEm: new Date("2027-01-05T12:00:00Z"), visualizadoEm: null, assinadoEm: null, assinadoPor: null, recusadoEm: null, recusadoPor: null, recusaMotivo: null,
      criadoEm: new Date("2027-01-05T12:00:00Z"), unidade: null,
    };
    expect(historicoDeOrcamentos([o] as never, new Date("2027-01-06T12:00:00Z")).enviados.map((l) => l.valor)).toEqual([1850]);
  });
  it("o rótulo segue a frequência: mensal só na que cobra todo mês", () => {
    expect(rotuloValorDaProposta({ periodicidade: "MENSAL" })).toBe("Valor mensal");
    expect(rotuloValorDaProposta({ periodicidade: null })).toBe("Valor mensal");
    expect(rotuloValorDaProposta({ periodicidade: "TRIMESTRAL" })).toBe("Valor da cobrança");
    expect(rotuloValorNoDocumento({ periodicidade: "MENSAL" })).toBe("Valor mensal");
    expect(rotuloValorNoDocumento({ periodicidade: "TRIMESTRAL" })).toBe("Valor da cobrança, a cada 3 meses");
    expect(rotuloValorNoDocumento({ periodicidade: "MENSAL", intervaloMeses: 4 })).toBe("Valor da cobrança, a cada 4 meses");
  });
  it("o documento da proposta trimestral não chama o valor de mensal", () => {
    const html = (frequenciaContrato: string) => renderToStaticMarkup(createElement(PropostaDocumento, {
      orcamento: { codigo: "ORC-1", nome: "Manutenção", status: "ENVIADO", criadoEm: "2027-01-05", valorMensal: 650, frequenciaContrato, servicos: [] },
      empresa: { nome: "Clima Teste", cnpj: "11111111000111" }, cliente: { nome: "Escola Fictícia", cpfCnpj: null },
    } as never));
    expect(html("TRIMESTRAL")).toContain("Valor da cobrança, a cada 3 meses");
    expect(html("TRIMESTRAL")).not.toContain("Valor mensal");
    expect(html("MENSAL")).toContain("Valor mensal");
  });
  it("visitas separadas da cobrança: o documento diz as duas; sem separar, sai igual a antes", () => {
    const html = (intervaloVisitas?: number | null) => renderToStaticMarkup(createElement(PropostaDocumento, {
      orcamento: { codigo: "ORC-1", nome: "Manutenção", status: "ENVIADO", criadoEm: "2027-01-05", valorMensal: 650, frequenciaContrato: "MENSAL", intervaloVisitas, servicos: [] },
      empresa: { nome: "Clima Teste", cnpj: "11111111000111" }, cliente: { nome: "Escola Fictícia", cpfCnpj: null },
    } as never));
    expect(html(3)).toMatch(/Periodicidade da cobrança[\s\S]*?Mensal[\s\S]*?Periodicidade das visitas[\s\S]*?Trimestral/);
    expect(html(null)).toBe(html(undefined));
    expect(html(null)).not.toContain("visitas");
  });
  it("o documento diz o dia do vencimento combinado", () => {
    const html = renderToStaticMarkup(createElement(PropostaDocumento, {
      orcamento: { codigo: "ORC-1", nome: "Manutenção", status: "ENVIADO", criadoEm: "2027-01-05", valorMensal: 1850, frequenciaContrato: "MENSAL", diaFaturamento: 5, diaVencimentoContrato: 15, servicos: [] },
      empresa: { nome: "Clima Teste", cnpj: "11111111000111" }, cliente: { nome: "Condomínio Fictício", cpfCnpj: null },
    } as never));
    expect(html).toMatch(/Dia do vencimento[\s\S]*?Dia 15/);
  });
});

describe("os itens da proposta no contrato", () => {
  const linha = { servicoId: "s1", descricao: "Preventiva mensal", quantidade: 2, valorUnitario: 500, valorTotal: 1000 };
  const o = { codigo: "ORC-1", totalGeral: 1000, valorMensal: 1000, servicos: [linha], produtos: [], despesas: [] };
  it("somam o valor da cobrança: vão com o serviço e a quantidade", () => {
    expect(itensDaPropostaNoContrato(o)).toEqual({ itens: [{ servicoId: "s1", descricao: "Preventiva mensal", quantidade: 2, valorUnitario: 500 }], desconto: null });
  });
  it("com desconto: vão os itens inteiros, e o desconto fica no contrato", () => {
    expect(itensDaPropostaNoContrato({ ...o, totalGeral: 900, valorMensal: 900 })).toEqual({ itens: [{ servicoId: "s1", descricao: "Preventiva mensal", quantidade: 2, valorUnitario: 500 }], desconto: 100 });
  });
  it("outro valor mensal ou sem itens: fica o item único", () => {
    expect(itensDaPropostaNoContrato({ ...o, valorMensal: 900 })).toBeNull();
    expect(itensDaPropostaNoContrato({ ...o, servicos: [] })).toBeNull();
    expect(itensDaPropostaNoContrato({ ...o, totalGeral: 0, servicos: [] })).toBeNull();
  });
});
