import { beforeEach, describe, expect, it, vi } from "vitest";

const db = vi.hoisted(() => ({ atual: {} as Record<string, unknown> }));
vi.mock("@/lib/prisma", () => ({ prisma: new Proxy({}, { get: (_t, k: string) => db.atual[k] }) }));

/** A leitura do histórico falhou: a ficha abre e recebe "não deu para saber" (null), nunca "não pode excluir" */
describe("Excluir só sem histórico: a ficha não cai se a consulta falhar", () => {
  let erro: ReturnType<typeof vi.spyOn>;
  beforeEach(() => { erro = vi.spyOn(console, "error").mockImplementation(() => {}); return () => erro.mockRestore(); });
  const ler = async () => (await import("@/lib/clientes/exclusao-server")).clientesExcluiveis("e1", ["c1"]);

  it("uma tabela nova do schema ainda sem o SQL aplicado no banco: null, sem derrubar", async () => {
    db.atual = {
      $queryRawUnsafe: async (sql: string) => {
        if (sql.includes("UNION ALL")) throw new Error('relation "notas_fiscais_produto" does not exist');
        return [{ id: "c1" }];
      },
      cliente: { findMany: async () => [{ id: "c1" }] },
    };
    await expect(ler()).resolves.toBeNull();
    expect(erro).toHaveBeenCalled();
  });

  it("as duas leituras quebram já ao começar: null, e nenhuma falha fica solta (o que deixava a CI vermelha com os testes verdes)", async () => {
    const soltas: unknown[] = [];
    const anotar = (e: unknown) => { soltas.push(e); };
    process.on("unhandledRejection", anotar);
    try {
      db.atual = { cliente: undefined };
      await expect(ler()).resolves.toBeNull();
      await new Promise((r) => setTimeout(r, 20));
      expect(soltas).toEqual([]);
    } finally { process.off("unhandledRejection", anotar); }
  });

  it("sem falha: só quem não tem histórico", async () => {
    db.atual = { $queryRawUnsafe: async (sql: string) => (sql.includes("UNION ALL") ? [] : [{ id: "c1" }]), cliente: { findMany: async () => [{ id: "c1" }] } };
    await expect(ler()).resolves.toEqual(new Set(["c1"]));
  });
});
