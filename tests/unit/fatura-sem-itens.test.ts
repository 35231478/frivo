/**
 * VF-24 (varredura do financeiro): a tela da fatura exige ao menos um serviço ou produto, mas a API gravava a fatura sem
 * itens, com R$ 0,00 (POST), e a edição apagava todos os itens (PUT). As duas rotas usam o medicaoSchema.
 */
import { describe, expect, it } from "vitest";
import { MSG_FATURA_SEM_ITENS, medicaoSchema } from "@/lib/validations";

const base = { clienteId: "cliente-1" };
const item = { tipo: "SERVICO", descricao: "Manutenção preventiva", quantidade: 1, valorUnitario: 380 };

describe("VF-24: fatura sem itens", () => {
  it("recusa a fatura sem itens, com a mesma frase da tela", () => {
    for (const corpo of [base, { ...base, itens: [] }]) {
      const r = medicaoSchema.safeParse(corpo);
      expect(r.success).toBe(false);
      if (!r.success) expect(r.error.issues.map((i) => i.message)).toContain(MSG_FATURA_SEM_ITENS);
    }
  });

  it("aceita a fatura com um item", () => {
    const r = medicaoSchema.safeParse({ ...base, itens: [item] });
    expect(r.success).toBe(true);
    if (r.success) expect(r.data.itens).toHaveLength(1);
  });

  it("a frase é a mesma do formulário", async () => {
    const { readFileSync } = await import("node:fs");
    expect(readFileSync("components/medicao/medicao-form.tsx", "utf8")).toContain(`"${MSG_FATURA_SEM_ITENS}"`);
  });
});
