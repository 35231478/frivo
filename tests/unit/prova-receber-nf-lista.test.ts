/**
 * Prova de 22/12, linha 28 (parcelas a receber com "Venda N / NF" do Conta Azul): a linha da lista mostra o número da
 * nota que vale (emitindo ou autorizada); a rejeitada, a cancelada e a sem número não aparecem.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { numeroNotaDaLista } from "@/lib/financeiro/conta-receber-gestao";

describe("NF na linha do contas a receber", () => {
  it("só a nota que vale, com número", () => {
    expect(numeroNotaDaLista([])).toBeNull();
    expect(numeroNotaDaLista(undefined)).toBeNull();
    expect(numeroNotaDaLista([{ status: "REJEITADO", numero: "10" }, { status: "CANCELADO", numero: "11" }])).toBeNull();
    expect(numeroNotaDaLista([{ status: "PROCESSANDO", numero: null }])).toBeNull();
    expect(numeroNotaDaLista([{ status: "REJEITADO", numero: "10" }, { status: "CONCLUIDO", numero: "28732" }])).toBe("28732");
  });
  it("a lista carrega o número e mostra o NF na tabela e no cartão do celular", () => {
    const pagina = readFileSync("app/(dashboard)/financeiro/contas-receber/page.tsx", "utf8");
    expect(pagina.match(/notasFiscais: \{ select: \{ status: true, numero: true \} \}/g)?.length).toBe(2);
    const view = readFileSync("components/financeiro/contas-receber-view.tsx", "utf8");
    expect(view.match(/data-nf-conta=/g)?.length).toBe(3);
    expect(view).toContain("/financeiro/notas-fiscais?q=${encodeURIComponent(nf)}&periodo=todos");
  });
});
