/**
 * 17/12, item 1: a NFS-e leva as retenções federais (IR, PIS, COFINS, CSLL, INSS) com os valores da fatura.
 * Regras puras: o rateio pelos itens (centavos exatos), a soma por nota e o `servico[].retencao` do PlugNotas.
 */
import { describe, expect, it } from "vitest";
import { agruparNotas, corpoNotaPlugNotas, type ItemEmissao, type TomadorEmissao } from "@/lib/nfse/nota";
import { retencaoPlugNotas, retencoesPorItem, somarRetencoes, totalRetencoes } from "@/lib/nfse/retencoes-nota";
import { calcularRetencoes } from "@/lib/financeiro/retencoes";

const servico = (id: string, codigoLc116: string) => ({ id, nome: `Serviço ${id}`, codigoLc116, aliquotaISS: 5 });
const item = (id: string, valorTotal: number, s: ReturnType<typeof servico> | null, extra: Partial<ItemEmissao> = {}): ItemEmissao =>
  ({ id, tipo: "SERVICO", descricao: id, quantidade: 1, valorTotal, servico: s, ...extra });
const CTX = { medicaoNumero: "MED-1" };
const soma = (xs: number[]) => Math.round(xs.reduce((s, x) => s + Math.round(x * 100), 0)) / 100;

describe("retenções federais por item", () => {
  it("reparte cada retenção da fatura pelos itens, em centavos exatos: a soma dá o valor da fatura", () => {
    const fatura = calcularRetencoes(1000, { ir: 1.5, pis: 0.65, cofins: 3, csll: 1, inss: 11, iss: 5 });
    const partes = retencoesPorItem([333.33, 333.33, 333.34], fatura);
    for (const chave of ["ir", "pis", "cofins", "csll", "inss"] as const) {
      const daFatura = fatura.linhas.find((l) => l.chave === chave)!.valor;
      expect(soma(partes.map((p) => p.find((r) => r.chave === chave)?.valor ?? 0)), chave).toBe(daFatura);
    }
    // ISS retido não entra: ele segue no `iss` do serviço
    expect(partes.flat().some((r) => (r.chave as string) === "iss")).toBe(false);
    expect(partes[0].map((r) => r.chave)).toEqual(["ir", "pis", "cofins", "csll", "inss"]);
  });

  it("item sem valor (ou produto, base 0) não recebe parte", () => {
    const fatura = calcularRetencoes(100, { ir: 1.5 });
    expect(retencoesPorItem([100, 0], fatura)).toEqual([[{ chave: "ir", rotulo: "IR", aliquota: 1.5, valor: 1.5 }], []]);
  });

  it("sem retenção na fatura, nada", () => {
    expect(retencoesPorItem([100, 50], calcularRetencoes(150, {}))).toEqual([[], []]);
  });
});

describe("notas da medição", () => {
  it("duas notas (um código cada): cada uma leva a parte dela, e as duas somam a fatura", () => {
    const itens = [item("a", 600, servico("s1", "14.01")), item("b", 400, servico("s2", "07.02"))];
    const fatura = calcularRetencoes(1000, { ir: 1.5, pis: 0.65, cofins: 3, csll: 1 });
    const grupos = agruparNotas(itens, 0, { aliquotaPadrao: 5, cnaeEmpresa: null, retencoes: fatura }, CTX);
    expect(grupos).toHaveLength(2);
    expect(grupos[0].retencoes).toEqual([
      { chave: "ir", rotulo: "IR", aliquota: 1.5, valor: 9 },
      { chave: "pis", rotulo: "PIS", aliquota: 0.65, valor: 3.9 },
      { chave: "cofins", rotulo: "COFINS", aliquota: 3, valor: 18 },
      { chave: "csll", rotulo: "CSLL", aliquota: 1, valor: 6 },
    ]);
    expect(grupos[1].retencoes.map((r) => r.valor)).toEqual([6, 2.6, 12, 4]);
    expect(totalRetencoes(grupos[0].retencoes) + totalRetencoes(grupos[1].retencoes)).toBe(fatura.total);
  });

  it("com desconto e produto: a base de cada item é o valor com a parte dele no desconto; produto fica de fora", () => {
    // medição 1.000 (serviço 800 + produto 200), desconto 100 → serviço líquido 720 (a base da fatura)
    const itens = [item("s", 800, servico("s1", "14.01")), { ...item("p", 200, null), tipo: "PRODUTO" as const }];
    const fatura = calcularRetencoes(720, { ir: 1.5 });
    const [g] = agruparNotas(itens, 100, { aliquotaPadrao: 5, cnaeEmpresa: null, retencoes: fatura }, CTX);
    expect(g.valorServicos - g.valorDesconto).toBe(720);
    expect(g.retencoes).toEqual([{ chave: "ir", rotulo: "IR", aliquota: 1.5, valor: 10.8 }]);
  });

  it("emissão por OS: o item que já está em nota guarda a parte dele; a nota nova leva só a do item livre", () => {
    const itens = [item("a", 500, servico("s1", "14.01"), { emNota: true }), item("b", 500, servico("s1", "14.01"))];
    const fatura = calcularRetencoes(1000, { ir: 1.5 });
    const [g] = agruparNotas(itens, 0, { aliquotaPadrao: 5, cnaeEmpresa: null, retencoes: fatura }, CTX);
    expect(g.itens.map(({ item: i }) => i.id)).toEqual(["b"]);
    expect(g.retencoes).toEqual([{ chave: "ir", rotulo: "IR", aliquota: 1.5, valor: 7.5 }]);
  });

  it("sem as retenções da fatura (como antes): nenhuma na nota", () => {
    const [g] = agruparNotas([item("a", 100, servico("s1", "14.01"))], 0, { aliquotaPadrao: 5, cnaeEmpresa: null }, CTX);
    expect(g.retencoes).toEqual([]);
  });
});

describe("corpo do PlugNotas", () => {
  const tomador: TomadorEmissao = {
    id: "c1", nome: "Cliente", cpfCnpj: "11.222.333/0001-81", endereco: "Rua A", numero: "1", bairro: "Centro",
    cidade: "Goiânia", estado: "GO", cep: "74000-000", codigoCidade: "5208707",
  };
  const base = { id: "n1", prestadorCnpj: "12345678000190", tomador, discriminacao: "Serviço", valorServicos: 1000, valorDesconto: 0 };
  const servicoNota = { codigo: "14.01", codigoTributacao: "14.01", iss: { tipoTributacao: 6 as const, exigibilidade: 1 as const, aliquota: 5, retido: false } };

  it("retencao com irrf, pis, cofins, csll e inss ({ aliquota, valor }), separados (o PlugNotas soma a CSRF no Padrão Nacional)", () => {
    const retencoes = somarRetencoes(retencoesPorItem([1000], calcularRetencoes(1000, { ir: 1.5, pis: 0.65, cofins: 3, csll: 1, inss: 11 })));
    const c = corpoNotaPlugNotas({ ...base, servico: servicoNota, retencoes });
    expect(c.servico[0].retencao).toEqual({
      irrf: { aliquota: 1.5, valor: 15 }, pis: { aliquota: 0.65, valor: 6.5 }, cofins: { aliquota: 3, valor: 30 },
      csll: { aliquota: 1, valor: 10 }, inss: { aliquota: 11, valor: 110 },
    });
    // O resto da nota não muda: o valor dos serviços é o bruto (o líquido é da cobrança, não da nota)
    expect(c.servico[0].valor).toEqual({ servico: 1000 });
    expect(c.servico[0].iss).toEqual(servicoNota.iss);
  });

  it("sem retenção, o campo nem vai (a nota de hoje fica igual)", () => {
    expect("retencao" in corpoNotaPlugNotas({ ...base, servico: servicoNota })).toBe(false);
    expect("retencao" in corpoNotaPlugNotas({ ...base, servico: servicoNota }).servico[0]).toBe(false);
    expect(retencaoPlugNotas([])).toBeUndefined();
    expect(retencaoPlugNotas([{ chave: "ir", rotulo: "IR", aliquota: 1.5, valor: 0 }])).toBeUndefined();
  });
});
