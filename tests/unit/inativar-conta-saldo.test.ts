/** D-15: a mensagem do saldo, a transferência que zera e a gaveta preenchida (regras puras e fonte das telas) */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { msgSaldoAoInativar, temSaldo, transferenciaQueZera } from "@/lib/financeiro/inativar-conta";

const ler = (f: string) => readFileSync(path.resolve(__dirname, "../..", f), "utf8");
const sp = (s: string) => s.replace(/\u00a0/g, " ");

describe("D-15: inativar conta financeira com saldo", () => {
  it("saldo abaixo de meio centavo conta como zero", () => {
    expect(temSaldo(0)).toBe(false);
    expect(temSaldo(0.004)).toBe(false);
    expect(temSaldo(0.01)).toBe(true);
    expect(temSaldo(-80)).toBe(true);
  });

  it("a mensagem da conta pede a transferência; a do cartão, a fatura", () => {
    expect(sp(msgSaldoAoInativar(100))).toBe("A conta tem saldo de R$ 100,00. Transfira o saldo para outra conta antes de inativar.");
    expect(sp(msgSaldoAoInativar(-120, "CARTAO_CREDITO"))).toMatch(/^O cartão tem saldo de .*120,00\. Pague a fatura antes de inativar\.$/);
  });

  it("a transferência que zera: positivo sai da conta; negativo entra nela", () => {
    expect(transferenciaQueZera({ contaId: "r", nome: "Reserva", saldo: 100 })).toEqual({ contaOrigemId: "r", contaDestinoId: "", valor: 100, descricao: "Saldo de Reserva antes de inativar" });
    expect(transferenciaQueZera({ contaId: "r", nome: "Reserva", saldo: -80.5 })).toMatchObject({ contaOrigemId: "", contaDestinoId: "r", valor: 80.5 });
  });

  it("a gaveta abre preenchida só na nova; o layout das contas financeiras a monta; a lista passa a conta com o saldo", () => {
    const gaveta = ler("components/financeiro/transferencia-gaveta.tsx");
    expect(gaveta).toContain("setF({ ...vazio, ...(!editarId && inicial) })");
    expect(ler("app/(dashboard)/financeiro/contas-financeiras/layout.tsx")).toContain("<TransferirSaldo />");
    const acao = ler("components/financeiro/excluir-conta-financeira.ts");
    expect(acao).toContain('titulo: "Transfira o saldo antes"');
    expect(acao).toContain('titulo: "Inativar conta financeira?", mensagem: msgInativarSemSaldo(nome)');
    expect(ler("components/financeiro/contas-financeiras-view.tsx")).toContain("if (await mudarAtivoConta(c, ativo)) atualizar();");
  });
});
