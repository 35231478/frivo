/**
 * PC2-20: um formato só para o número do orçamento no que o CLIENTE vê. O Início do portal dizia "Orçamento ORC-9002"
 * e o documento "Orçamento Nº 9002"; agora tudo diz "Nº 9002" (portal, documento, proposta, e-mails automáticos).
 * O código interno (ORC-9002) continua nas telas do escritório.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { numeroDoOrcamentoParaOCliente, numeroFormalOrcamento, tituloDoOrcamentoParaOCliente } from "@/lib/orcamentos/proposta";
import { itensAguardando } from "@/lib/portal/inicio";

const ler = (rel: string) => readFileSync(join(__dirname, "../..", rel), "utf8");

describe("número do orçamento para o cliente", () => {
  it("o número é o do documento, com Nº", () => {
    expect(numeroDoOrcamentoParaOCliente("ORC-9002")).toBe("Nº 9002");
    expect(numeroDoOrcamentoParaOCliente("ORC-2026-0147")).toBe("Nº 2026-0147");
    expect(numeroDoOrcamentoParaOCliente("PROP-7")).toBe("Nº PROP-7");
    expect(numeroFormalOrcamento("ORC-9002")).toBe("9002");
  });

  it("o título diz Orçamento ou Proposta", () => {
    expect(tituloDoOrcamentoParaOCliente({ codigo: "ORC-9002" })).toBe("Orçamento Nº 9002");
    expect(tituloDoOrcamentoParaOCliente({ codigo: "ORC-9002", proposta: true })).toBe("Proposta Nº 9002");
  });

  it("o Início do portal usa o mesmo formato", () => {
    const [item] = itensAguardando({
      verValores: true, orcamentos: [{ id: "o1", codigo: "ORC-9002", nome: "Split", proposta: false, total: 10, validade: null, href: "/orcamento/t" }],
      faturasAprovar: [], faturasAbertas: [], confirmar: [], pedidosSemCompra: 0, contratosVencendo: [],
    } as any);
    expect(item.principal).toBe("Orçamento Nº 9002");
  });

  it("a proposta de contrato e os e-mails automáticos não mostram o código interno", () => {
    expect(ler("components/orcamento/proposta-documento.tsx")).toContain("{numeroFormalOrcamento(o.codigo)}");
    const email = ler("lib/email.ts");
    expect(email).not.toContain("numero_orcamento: o.codigo");
    expect(email.match(/numero_orcamento: numeroDoOrcamentoParaOCliente\(o\.codigo\)/g)).toHaveLength(2);
  });
});
