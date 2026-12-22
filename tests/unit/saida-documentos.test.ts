// @vitest-environment happy-dom
/**
 * O que sai do sistema, documento a documento, com pouco dado, com campo faltando e com valor quebrado (dados
 * fictícios). Cada caso é um defeito visto no papel em 22/12: docs/varredura/VARREDURA-SAIDAS.md.
 */
import { describe, expect, it, vi } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: () => {}, refresh: () => {} }), usePathname: () => "/", useSearchParams: () => new URLSearchParams() }));
import { versaoCliente } from "@/lib/orcamentos/calculo";
import { destinatarioOrcamento, enderecoEmLinha } from "@/lib/orcamentos/proposta";
import { valoresDoRecibo } from "@/lib/financeiro/recibo";
import { ambienteEquipamento } from "@/lib/equipamento-descricao";
import { rotuloArt } from "@/lib/pmoc-documento-pdf";
import { MedicaoDocumento } from "@/components/medicao/medicao-documento";
import { PedidoCompraDocumento } from "@/components/compras/pedido-compra-documento";
import { PropostaDocumento } from "@/components/orcamento/proposta-documento";

const tela = (c: unknown, props: Record<string, unknown>) => {
  const d = document.createElement("div");
  d.innerHTML = renderToStaticMarkup(createElement(c as any, props));
  return d;
};
/** Nenhum rótulo sem valor, nenhuma variável crua */
const semSobra = (d: HTMLElement) => expect(d.textContent).not.toMatch(/undefined|null|NaN|\{\{|\[object/);
const empresa = { nome: "Polar Climatização Ltda", nomeFantasia: "Polar", cnpj: "90341722000101", email: "contato@polar.exemplo", telefone: null, logo: null };
const cliente = { nome: "João Araújo", cpfCnpj: "" };

describe("orçamento", () => {
  it("o unitário é o digitado, não o recalculado pelo total arredondado", () => {
    const v = versaoCliente({ servicos: [], produtos: [{ quantidade: 0.5, valorUnitario: 87.33 }], despesas: [{ quantidade: 0.5, valorUnitario: 87.33 }] } as any);
    expect(v.produtos[0]).toMatchObject({ valorUnitario: 87.33, valorTotal: 43.67 });
  });
  it("cliente sem documento: nada de 'CPF' sozinho; CEP com o traço", () => {
    expect(JSON.stringify(destinatarioOrcamento(cliente as any, null, null as any))).not.toMatch(/CPF|CNPJ/);
    expect(enderecoEmLinha({ endereco: "Rua A", numero: "1", cep: "74230010" } as any)).toBe("Rua A, 1 — CEP 74230-010");
  });
});

describe("recibo: quanto o cliente pagou", () => {
  const data = new Date("2026-12-01T12:00:00Z");
  it("juros e multa somam, desconto diminui, com a composição escrita", () => {
    expect(valoresDoRecibo({ valor: 1000, recebimentos: [{ valor: 1000, jurosMulta: 33.4, data, formaPagamento: "PIX" }] })).toMatchObject({
      total: 1033.4, linhas: [{ rotulo: "Valor da cobrança", valor: 1000 }, { rotulo: "Juros e multa", valor: 33.4 }],
    });
    expect(valoresDoRecibo({ valor: 100, recebimentos: [{ valor: 100, desconto: 10, data, formaPagamento: null }] }).total).toBe(90);
  });
  it("dois pagamentos: a soma e cada um; sem baixa registrada, o valor da conta", () => {
    const r = valoresDoRecibo({ valor: 1000, recebimentos: [{ valor: 400, data, formaPagamento: "PIX" }, { valor: 600, data, formaPagamento: "BOLETO" }] });
    expect([r.total, r.linhas, r.pagamentos.map((p) => p.valor)]).toEqual([1000, [], [400, 600]]);
    expect(valoresDoRecibo({ valor: "150.00", recebimentos: [] })).toEqual({ total: 150, linhas: [], pagamentos: [] });
  });
});

describe("fatura", () => {
  const medicao = { numero: "2026-0001", avulsa: true, tipo: "MENSAL", status: "AGUARDANDO_APROVACAO", criadoEm: new Date("2026-12-01T12:00:00Z"), valorTotal: 1000, descontoValor: 0, descontoPercent: 0, valorLiquido: 1000,
    itens: [{ descricao: "Limpeza", quantidade: 1.5, valorUnitario: 666.67, valorTotal: 1000, tipo: "SERVICO" }] };
  it("com retenção na fonte, mostra quanto o cliente paga; sem, não", () => {
    const com = tela(MedicaoDocumento, { medicao: { ...medicao, retIssAliquota: 5 }, empresa, cliente });
    expect(com.querySelector("[data-valor-a-pagar]")!.textContent!.replace(/\s/g, " ")).toContain("R$ 950,00");
    const sem = tela(MedicaoDocumento, { medicao, empresa, cliente });
    expect(sem.querySelector("[data-valor-a-pagar]")).toBeNull();
    expect(sem.textContent).toContain("1,5");
    expect(sem.textContent).not.toMatch(/CPF|1\.5/);
    semSobra(com); semSobra(sem);
  });
});

describe("pedido de compra", () => {
  const pedido = { numero: "PC-1", emitidoEm: new Date("2026-12-01T12:00:00Z"), prazoNecessario: null, observacao: null, motivo: null, origem: { os: null, orcamento: null, obra: null }, comprador: null, fornecedor: null,
    itens: [{ descricao: "Gás R-410A", quantidade: 1, unidade: "kg" }] };
  it("sem prazo, origem e fornecedor: o rótulo some junto; nada de 'Avulso' nem traço", () => {
    const d = tela(PedidoCompraDocumento, { pedido, empresa });
    expect(d.querySelector("[data-prazo-documento]")).toBeNull();
    expect(d.textContent).not.toMatch(/Avulso|Referente a|Por favor/i);
    semSobra(d);
  });
});

describe("proposta", () => {
  it("sem capa e sem seção vazia; o cliente não lê o perfil de faturamento (interno)", () => {
    const orcamento = { codigo: "ORC-2026-0001", tipo: "PROPOSTA_CONTRATO", status: "ENVIADO", titulo: "Limpeza", criadoEm: new Date("2026-12-01T12:00:00Z"), validade: null, valorTotal: 100, valorServicos: 100, desconto: 0,
      servicos: [{ id: "s", descricao: "Limpeza", quantidade: 1, valorUnitario: 100, valorTotal: 100 }], produtos: [], despesas: [], equipamentosCobertos: [], parcelas: [] };
    const d = tela(PropostaDocumento, { orcamento, empresa, cliente, responsavelTecnico: null, equipamentos: [] });
    expect(d.textContent).not.toMatch(/perfil de faturamento/i);
    expect(d.textContent).not.toMatch(/:\s*—/);
    semSobra(d);
  });
});

describe("equipamento e PMOC", () => {
  it("sala igual ao setor sai uma vez", () => {
    expect(ambienteEquipamento({ localizacao: "Portaria", setor: "portaria " })).toMatchObject({ principal: "Portaria", complemento: null });
    expect(ambienteEquipamento({ localizacao: "Sala 2", setor: "Térreo" }).complemento).toBe("Térreo");
  });
  it("a sigla ART não se repete", () => {
    expect([rotuloArt("1020250000417"), rotuloArt("ART-1020")]).toEqual(["ART nº 1020250000417", "ART-1020"]);
  });
});
