/**
 * CONFIGURAÇÕES LIMPAS — Comissões: a regra em linguagem natural (só texto da tela; o motor não usa).
 */
import { describe, expect, it } from "vitest";
import { fraseDaRegra, resumoDoPagamento } from "@/lib/comissoes/frase";
import type { RegraComissao } from "@/lib/comissoes/regras";

const r = (x: Partial<RegraComissao>) => ({ id: "r", quemTipo: "TODOS", usuarioId: null, cargoId: null, papel: "VENDEDOR", sobreTipo: "TODOS_SERVICOS", categoria: null, servicoId: null, base: "PERC_VENDA", valor: 5, ...x }) as RegraComissao;

describe("fraseDaRegra", () => {
  it("o exemplo do dono: 5% sobre serviços recebidos, para o vendedor", () => {
    expect(fraseDaRegra(r({}))).toBe("5% sobre serviços recebidos, para o vendedor");
  });
  it("o gatilho da empresa muda o particípio (e peças concorda no feminino)", () => {
    expect(fraseDaRegra(r({}), {}, { quando: "APROVACAO" })).toBe("5% sobre serviços aprovados, para o vendedor");
    expect(fraseDaRegra(r({ sobreTipo: "PECAS", base: "PERC_LUCRO", valor: 10 }), {}, { quando: "CONCLUSAO_OS" })).toBe("10% do lucro sobre peças concluídas, para o vendedor");
  });
  it("pessoa, cargo, categoria e serviço", () => {
    expect(fraseDaRegra(r({ quemTipo: "PESSOA", usuarioId: "u", sobreTipo: "SERVICO", servicoId: "s", valor: 7.5 }), { pessoa: "Ana", servico: "Limpeza" }))
      .toBe("7,5% sobre o serviço Limpeza, para Ana, como vendedor");
    expect(fraseDaRegra(r({ quemTipo: "CARGO", cargoId: "c", sobreTipo: "CATEGORIA", categoria: "Instalação" }), { cargo: "Vendedores" }))
      .toBe("5% sobre serviços da categoria Instalação recebidos, para o cargo Vendedores, como vendedor");
  });
  it("técnico e contrato", () => {
    expect(fraseDaRegra(r({ papel: "EXECUTOR", base: "FIXO_ITEM", valor: 15 }))).toBe("R$ 15,00 por equipamento atendido em serviços, para o técnico");
    expect(fraseDaRegra(r({ sobreTipo: "CONTRATOS", base: "PERC_MENSALIDADE", valor: 8, meses: 0 }))).toBe("8% das mensalidades de contratos, enquanto o contrato estiver ativo, para o vendedor");
    expect(fraseDaRegra(r({ sobreTipo: "CONTRATOS", base: "FIXO_CONTRATO", valor: 200 }))).toBe("R$ 200,00 por contrato fechado, para o vendedor");
  });
});

describe("resumoDoPagamento", () => {
  const c = { quando: "RECEBIMENTO" as const, liquidaImpostos: true, vencimento: { tipo: "DIA_UTIL" as const, dia: 5 }, executorQuando: "ACEITE" as const, retornoDias: 30, tiposRetorno: ["t"], renovacaoGera: false };
  it("uma linha por assunto; o técnico só com regra de técnico", () => {
    expect(resumoDoPagamento(c, false, 0).map((l) => l.rotulo)).toEqual(["Vendedor", "Vencimento", "Contratos", "Teto mensal"]);
    expect(resumoDoPagamento(c, true, 2)).toEqual([
      { rotulo: "Vendedor", valor: "Por data de recebimento · base sem o ISS" },
      { rotulo: "Técnico", valor: "No aceite do cliente · retorno em 30 dias" },
      { rotulo: "Vencimento", valor: "5º dia útil do mês seguinte" },
      { rotulo: "Contratos", valor: "Só o fechamento gera" },
      { rotulo: "Teto mensal", valor: "2 tetos" },
    ]);
  });
});
