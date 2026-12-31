/**
 * Configurações › Preço pelo custo: a negativa (quem não vê custo de compra) é uma resposta nova a cada chamada.
 * Antes, a mesma resposta era criada uma vez no carregamento do módulo e devolvida pelo GET e pelo PUT: o corpo
 * só se lê uma vez, e da segunda negativa em diante a leitura falhava ("Body is unusable").
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const estado = vi.hoisted(() => ({ veCusto: false }));
vi.mock("@/lib/permissoes-server", () => ({
  exigirPermissao: vi.fn(async () => ({ erro: false, session: { user: { id: "u1", empresaId: "e1", role: "OPERADOR", permissoes: {} } } })),
}));
vi.mock("@/lib/estoque/custo-acesso", () => ({ usuarioVeCustoDeCompra: () => estado.veCusto }));
vi.mock("@/lib/ia/orcamento/preco-server", () => ({
  lerConfigPreco: vi.fn(async () => ({ margemPct: 30 })),
  custoHoraDaEquipe: vi.fn(async () => ({ custoHora: 38, pessoas: 2 })),
  salvarConfigPreco: vi.fn(async () => ({ margemPct: 30 })),
}));

const put = () => new Request("http://x/api/configuracoes/preco-custo", {
  method: "PUT", headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ margemPct: 30, impostosPct: 10, custoKm: null, custoVisita: null, custoHora: null, kmVisita: null }),
}) as any;

describe("preço pelo custo: negativa sem custo de compra", () => {
  beforeEach(() => { estado.veCusto = false; });

  it("GET e PUT seguidos: sempre 403 com o motivo legível, nunca o mesmo objeto", async () => {
    const { GET, PUT } = await import("@/app/api/configuracoes/preco-custo/route");
    const respostas = [await GET(), await GET(), await PUT(put()), await PUT(put()), await GET()];
    for (const r of respostas) {
      expect(r.status).toBe(403);
      expect(await r.json()).toEqual({ erro: "Sem permissão para ver custo. Fale com o administrador." });
    }
    expect(new Set(respostas).size).toBe(respostas.length);
  });

  it("quem vê custo segue lendo a configuração", async () => {
    estado.veCusto = true;
    const { GET } = await import("@/app/api/configuracoes/preco-custo/route");
    const r = await GET();
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({ config: { margemPct: 30 }, equipe: { custoHora: 38, pessoas: 2 } });
  });
});
