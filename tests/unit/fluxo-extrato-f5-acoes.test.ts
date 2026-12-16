import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import {
  ACOES_LOTE_EXTRATO, ROTULO_LOTE_EXTRATO, SEM_ACESSO_RECEBER, MOTIVO_TRANSFERENCIA, acoesDaLinha, alvoDaLinha, contaDaLinha,
  linhaSelecionavel, motivoForaDoLote, motivoPedidoExtratoInvalido, motivoSemContaNoLote, resumoLoteExtrato, separarPorLista,
  SO_DESPESA_AGENDA,
} from "@/lib/financeiro/extrato-acoes";
import { SEM_CONTA_NO_LOTE } from "@/lib/financeiro/conta-obrigatoria";

/**
 * F5 (docs/fluxo-extrato/proposta.md, Parte 2): ações da linha e em lote do extrato. Regras puras; o servidor e a
 * tela usam as mesmas.
 */
const ler = (f: string) => readFileSync(f, "utf8");

describe("F5: de que registro a linha veio", () => {
  it("o prefixo do id diz a lista e o registro", () => {
    expect(alvoDaLinha("ar-c1")).toEqual({ tipo: "receber", id: "c1" });
    expect(alvoDaLinha("ap-c2")).toEqual({ tipo: "pagar", id: "c2" });
    expect(alvoDaLinha("r-rc1")).toEqual({ tipo: "recebimento", id: "rc1" });
    expect(alvoDaLinha("a-c3")).toEqual({ tipo: "antiga", id: "c3" });
    expect(alvoDaLinha("p-pg1")).toEqual({ tipo: "pagamento", id: "pg1" });
    expect(alvoDaLinha("ts-t1")).toEqual({ tipo: "transferencia", id: "t1" });
    expect(alvoDaLinha("te-t1")).toEqual({ tipo: "transferencia", id: "t1" });
    expect(alvoDaLinha("si-b1")).toEqual({ tipo: "saldo", id: "b1" });
    expect(alvoDaLinha("x-1")).toBeNull();
    expect(alvoDaLinha("ar-")).toBeNull();
  });
  it("o saldo inicial não se marca; o resto sim", () => {
    expect(linhaSelecionavel("si-b1")).toBe(false);
    for (const id of ["ar-1", "ap-1", "r-1", "a-1", "p-1", "ts-1"]) expect(linhaSelecionavel(id)).toBe(true);
  });
  it("separa por lista, sem repetir e sem o que não é lançamento", () => {
    expect(separarPorLista(["ar-1", "ap-2", "r-3", "a-4", "p-5", "ts-6", "si-7", "ar-1"]))
      .toEqual({ receber: ["1"], pagar: ["2"], recebimentos: ["3"], antigas: ["4"], pagamentos: ["5"] });
  });
});

describe("F5: ações em lote, na ordem do Conta Azul", () => {
  it("as seis, na ordem e com os nomes do Conta Azul (o Pagar pelo CA de Bolso não entra)", () => {
    expect(ACOES_LOTE_EXTRATO.map((a) => ROTULO_LOTE_EXTRATO[a].rotulo)).toEqual([
      "Definir como quitado", "Definir como em aberto", "Marcar como agendado", "Desmarcar como agendado",
      "Alterar data prevista", "Alterar conta",
    ]);
  });
  it("agendado: só a despesa em aberto; a receita e o realizado ficam de fora", () => {
    for (const a of ["agendar", "desagendar"] as const) {
      expect(motivoForaDoLote(a, "ap-1", true)).toBeNull();
      expect(motivoForaDoLote(a, "p-1", true)).toMatch(/quitado/);
      for (const id of ["ar-1", "r-1", "a-1"]) expect(motivoForaDoLote(a, id, true)).toBe(SO_DESPESA_AGENDA);
    }
  });
  it("quitar sem conta escolhida (pergunta 7): o lançamento sem conta fica de fora, com o motivo do lote das listas", () => {
    const linhas = [
      { id: "ar-1", numero: "CR-1", valor: 100, contaBancariaId: null }, { id: "ap-2", numero: "CP-2", valor: 50, contaBancariaId: null },
      { id: "ap-3", numero: "CP-3", valor: 20, contaBancariaId: "itau" },
    ];
    const sem = resumoLoteExtrato("quitar", linhas, true, null);
    expect(sem.elegiveis.map((e) => e.id)).toEqual(["ap-3"]);
    expect(sem.ignoradas.map((i) => i.motivo)).toEqual([SEM_CONTA_NO_LOTE.receber, SEM_CONTA_NO_LOTE.pagar]);
    // Escolhida a conta no lote, todos entram
    expect(resumoLoteExtrato("quitar", linhas, true, "inter").elegiveis).toHaveLength(3);
    // As outras ações não pedem conta
    expect(resumoLoteExtrato("data", linhas, true, null).elegiveis).toHaveLength(3);
    expect(motivoSemContaNoLote("ap-1", null, null)).toBe(SEM_CONTA_NO_LOTE.pagar);
    expect(motivoSemContaNoLote("p-1", null, null)).toBeNull();
  });
  it("quitar e data: só o que está em aberto", () => {
    for (const a of ["quitar", "data"] as const) {
      expect(motivoForaDoLote(a, "ar-1", true)).toBeNull();
      expect(motivoForaDoLote(a, "ap-1", true)).toBeNull();
      expect(motivoForaDoLote(a, "r-1", true)).toMatch(/quitado/);
      expect(motivoForaDoLote(a, "p-1", true)).toMatch(/quitado/);
    }
  });
  it("em aberto: só o realizado (recebimento, baixa antiga e pagamento)", () => {
    expect(motivoForaDoLote("abrir", "r-1", true)).toBeNull();
    expect(motivoForaDoLote("abrir", "a-1", true)).toBeNull();
    expect(motivoForaDoLote("abrir", "p-1", true)).toBeNull();
    expect(motivoForaDoLote("abrir", "ar-1", true)).toBe("Já está em aberto.");
  });
  it("conta: em aberto e realizado; a baixa antiga não tem onde guardar a conta", () => {
    for (const id of ["ar-1", "ap-1", "r-1", "p-1"]) expect(motivoForaDoLote("conta", id, true)).toBeNull();
    expect(motivoForaDoLote("conta", "a-1", true)).toMatch(/Baixa antiga/);
  });
  it("transferência e saldo inicial ficam de fora de todas; receber sem acesso também", () => {
    for (const a of ACOES_LOTE_EXTRATO) {
      expect(motivoForaDoLote(a, "ts-1", true)).toBe(MOTIVO_TRANSFERENCIA);
      expect(motivoForaDoLote(a, "si-1", true)).toBe("Não é lançamento.");
    }
    expect(motivoForaDoLote("quitar", "ar-1", false)).toBe(SEM_ACESSO_RECEBER);
    expect(motivoForaDoLote("abrir", "r-1", false)).toBe(SEM_ACESSO_RECEBER);
    expect(motivoForaDoLote("quitar", "ap-1", false)).toBeNull();
  });
  it("o resumo soma o valor das que entram e conta as de fora por motivo", () => {
    const r = resumoLoteExtrato("quitar", [
      { id: "ar-1", numero: "CR-1", valor: 100 }, { id: "ap-2", numero: "CP-2", valor: 50.5 },
      { id: "r-3", numero: "CR-3", valor: 10 }, { id: "ts-4", numero: "", valor: 5 },
    ], true);
    expect(r.elegiveis.map((e) => e.id)).toEqual(["ar-1", "ap-2"]);
    expect(r.total).toBe(150.5);
    expect(r.ignoradas.map((i) => i.id)).toEqual(["r-3", "ts-4"]);
  });
  it("o pedido: data no quitar e na data prevista, conta no alterar conta, motivo no em aberto", () => {
    expect(motivoPedidoExtratoInvalido("quitar", { data: "" })).toBe("Informe a data.");
    expect(motivoPedidoExtratoInvalido("quitar", { data: "2026-12-10" })).toBeNull();
    expect(motivoPedidoExtratoInvalido("data", { data: "2026-13-40" })).toMatch(/data prevista/);
    expect(motivoPedidoExtratoInvalido("conta", { contaBancariaId: "" })).toBe("Escolha a conta.");
    expect(motivoPedidoExtratoInvalido("abrir", { motivo: " a " })).toBe("Informe o motivo.");
    expect(motivoPedidoExtratoInvalido("abrir", { motivo: "baixa errada" })).toBeNull();
  });
});

describe("F5: ações da linha", () => {
  it("receita e despesa: as ações do Conta Azul, com a permissão da lista; transferência e saldo inicial não", () => {
    const tudo = { receber: true, pagar: true };
    expect(acoesDaLinha("ar-1", tudo)).toEqual(["editar", "detalhes", "clonar", "excluir"]);
    expect(acoesDaLinha("p-1", tudo)).toEqual(["editar", "detalhes", "clonar", "excluir"]);
    expect(acoesDaLinha("r-1", { receber: false, pagar: true })).toEqual([]);
    expect(acoesDaLinha("ap-1", { receber: true, pagar: false })).toEqual([]);
    expect(acoesDaLinha("ts-1", tudo)).toEqual([]);
    expect(acoesDaLinha("si-1", tudo)).toEqual([]);
  });
  it("a conta por trás da linha é a do lançamento (no recebimento, a conta a receber)", () => {
    expect(contaDaLinha({ id: "r-rc1", contaId: "c1" })).toEqual({ lista: "receber", id: "c1" });
    expect(contaDaLinha({ id: "p-pg1", contaId: "c2" })).toEqual({ lista: "pagar", id: "c2" });
    expect(contaDaLinha({ id: "ts-t1", contaId: "t1" })).toBeNull();
  });
});

describe("F5: o extrato usa as regras das listas", () => {
  it("o servidor manda quitar e data para o lote de receber e pagar, e o em aberto para o estorno de cada lista", () => {
    const s = ler("lib/financeiro/extrato-lote-server.ts");
    expect(s).toMatch(/executarLoteReceber/);
    expect(s).toMatch(/executarLotePagar/);
    expect(s).toMatch(/estornarRecebimento/);
    expect(s).toMatch(/estornarPagamentoPagar/);
    // Toda leitura e escrita com a empresa
    expect(s.match(/empresaId: p\.empresaId/g)!.length).toBeGreaterThanOrEqual(10);
  });
  it("a rota exige Fluxo de caixa e confere a conta escolhida na empresa", () => {
    const r = ler("app/api/financeiro/extrato/lote/route.ts");
    expect(r).toMatch(/exigirPermissao\("financeiro", "fluxoCaixa"\)/);
    expect(r).toMatch(/contaBancariaParaGravar/);
    expect(r).toMatch(/"contasReceber"/);
  });
});
