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
  it("Próxima visita só com os nomes de quem vem; a fatura não manda procurar a OS no portal em que a pessoa já está", () => {
    expect(ler("lib/portal/inicio-server.ts")).toContain("textoTecnicosDaOs(o.atividades, false)");
    expect(ler("components/medicao/relatorio-mensal-contrato.tsx")).not.toMatch(/Acompanhe esta OS|Movimentação/);
  });
});
