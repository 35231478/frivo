/**
 * O pedido do chat cabe nos limites da API. Até o Opus 5.5, por pedido, somando as ferramentas `strict`: 20 ferramentas,
 * 24 parâmetros opcionais, 16 de tipo variado, e todo objeto com additionalProperties: false. Fora disso a API devolve
 * 400 em toda pergunta. O teste olha o pedido montado para quem tem todas as permissões (o maior).
 */
import { describe, expect, it, vi } from "vitest";
import { permissoesTotais } from "@/lib/permissoes";

vi.mock("@/lib/prisma", () => ({ prisma: new Proxy({}, { get: () => new Proxy({}, { get: () => async () => [] }) }) }));

const LIMITE = { ferramentas: 20, opcionais: 24, variados: 16 };

function medir(tools: any[]) {
  let opcionais = 0, variados = 0;
  const soltos: string[] = [];
  const andar = (s: any, nome: string) => {
    if (!s || typeof s !== "object") return;
    if (s.properties) {
      if (s.additionalProperties !== false) soltos.push(nome);
      for (const [k, v] of Object.entries<any>(s.properties)) {
        if (!(s.required ?? []).includes(k)) opcionais++;
        if (v.anyOf || Array.isArray(v.type)) variados++;
        andar(v, nome);
      }
    }
    if (s.items) andar(s.items, nome);
  };
  const strict = tools.filter((t) => t.strict);
  for (const t of strict) andar(t.input_schema, t.name);
  return { ferramentas: strict.length, opcionais, variados, soltos };
}

describe("o pedido do chat cabe nos limites da API", () => {
  it("quem tem todas as permissões: as ferramentas vão inteiras e dentro do limite", async () => {
    const { responderPergunta } = await import("@/lib/ia/assistente");
    const { FERRAMENTAS } = await import("@/lib/ia/ferramentas");
    const pedidos: any[] = [];
    const cliente: any = { beta: { messages: { create: async (r: any) => {
      pedidos.push(r);
      return { model: r.model, stop_reason: "end_turn", content: [{ type: "text", text: "Certo." }], usage: { input_tokens: 1, output_tokens: 1 } };
    } } } };
    const ctx = { empresaId: "e1", usuarioId: "u1", role: "ADMIN", permissoes: permissoesTotais(), desligados: new Set() } as any;
    await responderPergunta({ pergunta: "Abre uma OS", cliente, ctx });
    expect(pedidos[0].tools).toHaveLength(FERRAMENTAS.length);
    // Consulta: só as de leitura, sempre o mesmo conjunto (o cache vale entre as perguntas)
    await responderPergunta({ pergunta: "O que vence hoje?", cliente, ctx });
    expect(pedidos[1].tools.map((t: any) => t.name)).toEqual(FERRAMENTAS.map((f) => f.nome).filter((n) => !n.startsWith("preparar_")));
    expect(pedidos[1].messages.at(-1).content).toContain("Nenhum pedido de ação reconhecido");
    // O pedido num turno anterior da pessoa também conta ("a Ana, quinta às 9")
    await responderPergunta({ pergunta: "a Ana, quinta às 9", historico: [{ papel: "usuario", texto: "Abre uma OS para a escola" }], cliente, ctx });
    expect(pedidos[2].tools).toHaveLength(FERRAMENTAS.length);
    const m = medir(pedidos[0].tools);
    expect(m.ferramentas).toBeLessThanOrEqual(LIMITE.ferramentas);
    expect(m.opcionais).toBeLessThanOrEqual(LIMITE.opcionais);
    expect(m.variados).toBeLessThanOrEqual(LIMITE.variados);
    expect(m.soltos).toEqual([]);
  });

  it("a medida pega o pedido que passaria do limite", async () => {
    const { FERRAMENTAS } = await import("@/lib/ia/ferramentas");
    const m = medir(FERRAMENTAS.map((f) => ({ name: f.nome, input_schema: f.schema, strict: true })));
    expect(m.opcionais > LIMITE.opcionais || m.soltos.length > 0).toBe(true);
  });

  it("sem strict, a entrada errada continua recusada antes da consulta, e o null vale como ausente", async () => {
    const { executarFerramenta } = await import("@/lib/ia/ferramentas");
    const ctx = { empresaId: "e1", usuarioId: "u1", role: "ADMIN", permissoes: permissoesTotais(), desligados: new Set() } as any;
    const errada = await executarFerramenta("preparar_cobranca", { cliente: "Padaria", descricao: "Visita", valor: "muito" }, ctx);
    expect(errada).toMatchObject({ ok: false, erro: expect.stringContaining("Parâmetros inválidos") });
    const nula = await executarFerramenta("preparar_os", { cliente: "Padaria Inexistente", descricao: "Ar pingando", tecnico: null, data: null }, ctx);
    expect(nula.ok || !/Parâmetros inválidos/.test((nula as any).erro)).toBe(true);
  });
});
