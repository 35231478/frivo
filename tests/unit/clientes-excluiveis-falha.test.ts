import { describe, expect, it, vi } from "vitest";

// Uma tabela nova do schema ainda sem o SQL aplicado no banco: a leitura do histórico falha
vi.mock("@/lib/prisma", () => ({
  prisma: {
    $queryRawUnsafe: vi.fn(async (sql: string) => {
      if (sql.includes("UNION ALL")) throw new Error('relation "notas_fiscais_produto" does not exist');
      return [{ id: "c1" }];
    }),
    cliente: { findMany: vi.fn(async () => [{ id: "c1" }]) },
  },
}));

describe("Excluir só sem histórico: a lista não cai se uma tabela nova ainda não está no banco", () => {
  it("ninguém aparece como excluível, sem erro", async () => {
    const erro = vi.spyOn(console, "error").mockImplementation(() => {});
    const { clientesExcluiveis } = await import("@/lib/clientes/exclusao-server");
    await expect(clientesExcluiveis("e1", ["c1"])).resolves.toEqual(new Set());
    expect(erro).toHaveBeenCalled();
    erro.mockRestore();
  });
});
