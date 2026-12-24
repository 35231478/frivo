import { describe, expect, it, vi } from "vitest";
import { lerPorPartes, repartir } from "@/lib/ler-por-partes";

/** Um banco de mentira que responde como o Prisma: só o que o include/select pede. */
function ler(registro: any, args: any): any {
  if (registro === null || registro === undefined) return null;
  if (Array.isArray(registro)) return registro.map((r) => ler(r, args));
  if (args === true || (!args.include && !args.select)) return Object.fromEntries(Object.entries(registro).filter(([, v]) => typeof v !== "object" || v === null || v instanceof Date));
  const r: any = args.include ? ler(registro, true) : {};
  for (const [k, a] of Object.entries(args.include ?? args.select)) if (a) r[k] = typeof registro[k] === "object" && registro[k] !== null && !(registro[k] instanceof Date) ? ler(registro[k], a) : registro[k] ?? null;
  return r;
}

const DIA = new Date("2026-12-24T12:00:00Z");
const OS = {
  id: "os1", numero: "OS-1", criadoEm: DIA, cliente: { id: "c1", nome: "Hospital" }, unidade: null, tipoOs: { id: "t1", nome: "Corretiva" }, criadoPor: { id: "u1", nome: "Ana" },
  marcadores: [{ id: "m1", marcador: { id: "k1", nome: "Urgente" } }],
  atividades: [1, 2].map((n) => ({
    id: `a${n}`, titulo: `Visita ${n}`, tecnico: { id: "t9", nome: "Bruno" }, equipe: null, veiculo: null, respostas: [{ id: `r${n}`, campo: { id: "f1", nome: "Pressão" } }],
    equipamentos: [{ id: `e${n}`, feito: true, equipamento: { id: "q1", nome: "Split" } }], pausas: [], historico: [{ id: `h${n}`, usuario: { nome: "Ana" } }],
  })),
};
const ARGS = {
  where: { id: "os1", empresaId: "e1" },
  include: {
    cliente: { select: { nome: true } }, unidade: true, tipoOs: { select: { id: true, nome: true } }, criadoPor: true, _count: { select: { atividades: true } },
    marcadores: { select: { marcador: { select: { nome: true } } } },
    atividades: {
      orderBy: { criadoEm: "asc" as const },
      include: { tecnico: true, equipe: true, veiculo: true, respostas: { include: { campo: true } }, equipamentos: { select: { feito: true, equipamento: { select: { nome: true } } } }, pausas: true, historico: { select: { usuario: { select: { nome: true } } } } },
    },
  },
};
const REG = { ...OS, _count: { atividades: 2 } };
const relacoes = (a: any): number => Object.entries(a.include ?? a.select ?? {}).reduce((n, [k, v]: any) => n + (k !== "_count" && (a.include ? v : typeof v === "object") ? 1 + (typeof v === "object" ? relacoes(v) : 0) : 0), 0);

describe("lerPorPartes: a ficha com muitas relações em leituras que saem juntas", () => {
  it("devolve o mesmo objeto da leitura inteira, sem campo a mais", async () => {
    const inteira = ler(REG, ARGS);
    const f = vi.fn(async (a: any) => ler(REG, a));
    expect(await lerPorPartes(ARGS, f)).toEqual(inteira);
    expect(f.mock.calls.length).toBeGreaterThan(2);
  });

  it("nenhuma parte enfileira a ficha inteira, e todas levam o mesmo filtro e a mesma ordem", () => {
    const partes = repartir(ARGS);
    expect(relacoes(ARGS)).toBe(17);
    for (const p of partes as any[]) {
      expect(relacoes(p)).toBeLessThanOrEqual(7);
      expect(p.where).toEqual(ARGS.where);
      const at = (p.include ?? p.select).atividades;
      if (at) expect(at.orderBy).toEqual({ criadoEm: "asc" });
    }
  });

  it("as leituras saem ao mesmo tempo, não uma depois da outra", async () => {
    let abertas = 0, maximo = 0;
    await lerPorPartes(ARGS, async (a: any) => { maximo = Math.max(maximo, ++abertas); await new Promise((r) => setTimeout(r, 5)); abertas--; return ler(REG, a); });
    expect(maximo).toBe(repartir(ARGS).length);
  });

  it("alguém gravou no meio (uma visita a mais numa das partes): vale a leitura inteira, feita de novo", async () => {
    const depois = { ...REG, atividades: [...REG.atividades, { ...REG.atividades[0], id: "a3" }] };
    let n = 0;
    const f = vi.fn(async (a: any) => ler(a === ARGS || ++n >= repartir(ARGS).length ? depois : REG, a));
    expect(await lerPorPartes(ARGS, f)).toEqual(ler(depois, ARGS));
    expect(f.mock.calls.at(-1)![0]).toBe(ARGS);
  });

  it("registro que não existe devolve null; select sem id não ganha id; poucas relações saem numa leitura só", async () => {
    expect(await lerPorPartes(ARGS, async () => null)).toBeNull();
    const sel = { where: {}, select: { numero: true, cliente: true, tipoOs: { select: { nome: true } }, criadoPor: { select: { nome: true } }, marcadores: { select: { marcador: { select: { nome: true } } } }, atividades: { select: { titulo: true, tecnico: { select: { nome: true } } } } } };
    const r = await lerPorPartes(sel, async (a: any) => ler(REG, a));
    expect(r).toEqual(ler(REG, sel));
    expect(r).not.toHaveProperty("id");
    expect((r as any).atividades[0]).not.toHaveProperty("id");
    const pequeno = { where: { id: "os1" }, include: { cliente: true, tipoOs: true } };
    const f = vi.fn(async (a: any) => ler(REG, a));
    await lerPorPartes(pequeno, f);
    expect(f).toHaveBeenCalledTimes(1);
    expect(f.mock.calls[0][0]).toBe(pequeno);
  });

  it("com uma ida por parte, cada relação sai numa leitura própria", async () => {
    const args = { where: { id: "os1" }, select: { id: true, cliente: { select: { nome: true } }, tipoOs: { select: { nome: true } }, atividades: { select: { titulo: true } } } };
    const f = vi.fn(async (a: any) => ler(REG, a));
    expect(await lerPorPartes(args, f, 1)).toEqual(ler(REG, args));
    expect(f.mock.calls.map(([a]) => relacoes(a))).toEqual([1, 1, 1]);
  });

  it("lista: cada registro costurado com o dele", async () => {
    const f = async (a: any) => ler([REG, { ...REG, id: "os2", cliente: { id: "c2", nome: "Escola" } }], a);
    expect(await lerPorPartes(ARGS, f)).toEqual(await f(ARGS));
  });
});
