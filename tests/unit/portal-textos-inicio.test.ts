import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { pmocNumaLinha, servicoParaOCliente } from "@/lib/portal/inicio";

const ler = (p: string) => readFileSync(p, "utf8");

describe("Portal: textos que só a empresa entendia", () => {
  it("o código do orçamento sai do nome do serviço; outro parêntese fica", () => {
    const nome = (descricao: string) => servicoParaOCliente({ tipos: [], descricao });
    expect(nome("Troca do compressor (orçamento ORC-30027)")).toBe("Troca do compressor");
    expect(nome("Troca do compressor (sala 2)")).toBe("Troca do compressor (sala 2)");
    expect(nome("(orçamento ORC-1)")).toBeNull();
  });
  it("laudo do ar vencido no cartão PMOC tem a mesma cor de Precisa de você e de Locais", () => {
    const plano = { situacao: "VIGENTE" as const, dataInicio: "2026-01-01", dataExpiracao: "2027-06-13" };
    expect(pmocNumaLinha({ planos: [plano], equipamentos: [], laudosVencidos: 2 })?.tom).toBe("atrasada");
  });
  it("Última visita só com os nomes; a fatura não manda procurar a OS no portal em que a pessoa já está", () => {
    expect(ler("lib/portal/inicio-server.ts")).toContain("textoTecnicosDaOs(o.atividades, false)");
    expect(ler("components/medicao/relatorio-mensal-contrato.tsx")).not.toMatch(/Acompanhe esta OS|Movimentação/);
  });
});
