/**
 * Painel (Visão geral, 18/12): fuso de Brasília, seções por permissão e módulo, preferência do usuário, largura na
 * grade e consultas (sempre filtradas pela empresa; só as seções pedidas são consultadas; seção com erro não derruba as outras).
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { chaveDiaBR, inicioHojeBR, inicioMesBR } from "@/lib/fuso";
import { PRESETS, permissoesTotais, permissoesVazias } from "@/lib/permissoes";
import { aplicarPreferencia, BLOCOS, blocosPermitidos, FONTES_VENCIMENTOS, larguraNaGrade, lerPreferencia, PREF_PADRAO, serializarPreferencia } from "@/lib/dashboard/blocos";

const chamadas = vi.hoisted(() => [] as { alvo: string; args: any }[]);
const falhar = vi.hoisted(() => new Set<string>());
vi.mock("@/lib/prisma", () => {
  const model = (nome: string) => new Proxy({}, {
    get: (_t, metodo: string) => async (args: any) => {
      const alvo = `${nome}.${metodo}`;
      chamadas.push({ alvo, args });
      if (falhar.has(alvo)) throw new Error("tabela inexistente (simulado)");
      if (metodo === "findMany" || metodo === "groupBy") return [];
      if (metodo === "count") return 0;
      if (metodo === "aggregate") return { _sum: {}, _count: { _all: 0 } };
      if (metodo === "updateMany") return { count: 0 };
      return null;
    },
  });
  return { prisma: new Proxy({}, { get: (_t, nome: string) => model(nome) }) };
});

beforeEach(() => { chamadas.length = 0; falhar.clear(); });

describe("fuso de Brasília", () => {
  it("23h30 de Brasília ainda é o mesmo dia (servidor em UTC já virou)", () => {
    const agora = new Date("2026-10-07T02:30:00Z"); // 06/10 23:30 em Brasília
    expect(chaveDiaBR(agora)).toBe("2026-10-06");
    expect(inicioHojeBR(agora).toISOString()).toBe("2026-10-06T03:00:00.000Z");
    expect(inicioHojeBR(agora, 1).toISOString()).toBe("2026-10-07T03:00:00.000Z");
    expect(inicioMesBR(agora).toISOString()).toBe("2026-10-01T03:00:00.000Z");
  });

  it("virada de mês e de ano", () => {
    expect(inicioMesBR(new Date("2027-01-01T02:00:00Z")).toISOString()).toBe("2026-12-01T03:00:00.000Z");
    expect(inicioMesBR(new Date("2026-12-15T12:00:00Z"), 1).toISOString()).toBe("2027-01-01T03:00:00.000Z");
  });
});

describe("seções por permissão (Visão geral, 18/12)", () => {
  const ids = (p: any, role?: string) => blocosPermitidos(p, role).map((b) => b.id);
  const R$ = ["receber-pagar", "saldo", "fluxo", "faturamento"];

  it("sem o financeiro, nenhuma seção de R$: o painel fica só operacional", () => {
    const t = ids(PRESETS.TECNICO);
    for (const id of R$) expect(t).not.toContain(id);
    expect(t).toEqual(["hoje", "equipe", "vencimentos"]);
  });

  it("o financeiro vê as seções de R$ e a operação (ele vê as OS)", () => {
    expect(ids(PRESETS.FINANCEIRO)).toEqual(expect.arrayContaining([...R$, "hoje", "equipe", "vencimentos"]));
  });

  it("o fluxo pede o fluxo de caixa; o faturamento, as contas a receber", () => {
    const semCR = { ...PRESETS.FINANCEIRO, financeiro: { ...PRESETS.FINANCEIRO.financeiro, contasReceber: false } };
    expect(ids(semCR)).not.toContain("faturamento");
    expect(ids(semCR)).toContain("fluxo");
    const semFluxo = { ...PRESETS.FINANCEIRO, financeiro: { ...PRESETS.FINANCEIRO.financeiro, fluxoCaixa: false } };
    expect(ids(semFluxo)).not.toContain("fluxo");
    expect(ids(semFluxo)).toContain("faturamento");
  });

  it("sem perfil não vê bloco nenhum; ADMIN vê todos", () => {
    expect(ids(permissoesVazias(), "OPERADOR")).toEqual([]);
    expect(ids(permissoesVazias(), "ADMIN")).toHaveLength(PREF_PADRAO.ordem.length);
  });
});

describe("preferência (cookie)", () => {
  it("cookie inválido ou vazio vira o padrão", () => {
    expect(lerPreferencia(undefined)).toEqual(PREF_PADRAO);
    expect(lerPreferencia("%%%nao-e-json")).toEqual(PREF_PADRAO);
  });

  it("ids desconhecidos e repetidos são descartados", () => {
    const p = lerPreferencia(encodeURIComponent(JSON.stringify({ ordem: ["saldo", "hack", "saldo", 3], ocultos: ["hoje", "<script>"] })));
    expect(p).toEqual({ ordem: ["saldo"], ocultos: ["hoje"] });
  });

  it("o cookie do painel antigo (frota, operacional...) não quebra: os ids velhos somem", () => {
    const p = lerPreferencia(serializarPreferencia({ ordem: ["frota", "operacional", "hoje"], ocultos: ["agenda"] } as any));
    expect(p).toEqual({ ordem: ["hoje"], ocultos: [] });
  });

  it("aplica ordem e ocultos; seção que não estava na ordem entra no fim", () => {
    const permitidos = blocosPermitidos(permissoesTotais());
    const pref = lerPreferencia(serializarPreferencia({ ordem: ["equipe", "hoje"], ocultos: ["fluxo"] }));
    const { todos, visiveis } = aplicarPreferencia(permitidos, pref);
    expect(todos.slice(0, 2).map((b) => b.id)).toEqual(["equipe", "hoje"]);
    expect(todos).toHaveLength(permitidos.length);
    expect(visiveis.map((b) => b.id)).not.toContain("fluxo");
  });

  it("a seção de um MÓDULO que a empresa desligou some do painel (que é núcleo)", () => {
    const todos = blocosPermitidos(permissoesTotais()).map((b) => b.id);
    expect(todos).toEqual(PREF_PADRAO.ordem);
    // Financeiro desligado: as quatro seções de R$ saem, a operação fica
    const semFin = blocosPermitidos(permissoesTotais(), undefined, new Set(["financeiro"])).map((b) => b.id);
    expect(semFin).toEqual(["hoje", "equipe", "vencimentos"]);
    // "Vence nos próximos dias" junta cinco módulos: só some quando TODOS estão desligados
    const fontes = ["pmoc", "documentosEmpresa", "equipamentos", "veiculos", "contratos"];
    expect(blocosPermitidos(permissoesTotais(), undefined, new Set(fontes.slice(1)))).toContainEqual(expect.objectContaining({ id: "vencimentos" }));
    expect(blocosPermitidos(permissoesTotais(), undefined, new Set(fontes)).map((b) => b.id)).not.toContain("vencimentos");
    // sem o conjunto (chamada antiga): nada muda — ausência de linha = tudo ligado
    expect(blocosPermitidos(permissoesTotais(), undefined, new Set()).map((b) => b.id)).toEqual(todos);
  });

  it("preferência nunca libera seção sem permissão", () => {
    const pref = lerPreferencia(serializarPreferencia({ ordem: ["saldo", "hoje"], ocultos: [] }));
    const { visiveis } = aplicarPreferencia(blocosPermitidos(PRESETS.TECNICO), pref);
    expect(visiveis.map((b) => b.id)).not.toContain("saldo");
  });
});

describe("largura na grade de 6 colunas", () => {
  const larg = (ids: string[]) => Object.fromEntries(larguraNaGrade(BLOCOS.filter((b) => ids.includes(b.id))));

  it("as faixas ocupam a linha; os três painéis dividem em 2+2+2; Equipe e Vence, 4+2", () => {
    expect(larg(PREF_PADRAO.ordem)).toEqual({ "receber-pagar": 6, hoje: 6, saldo: 2, fluxo: 2, faturamento: 2, equipe: 4, vencimentos: 2 });
  });

  it("com um painel oculto, os outros dois dividem a linha; sozinho, ocupa tudo", () => {
    expect(larg(["saldo", "faturamento"])).toEqual({ saldo: 3, faturamento: 3 });
    expect(larg(["fluxo"])).toEqual({ fluxo: 6 });
    expect(larg(["equipe"])).toEqual({ equipe: 6 });
    expect(larg(["vencimentos"])).toEqual({ vencimentos: 6 });
  });
});

describe("consultas do dashboard", () => {
  const ctx = (podeTudo = true) => ({ empresaId: "e1", podeVer: () => podeTudo, fontesVencimento: new Set(FONTES_VENCIMENTOS) });

  /** Procura `empresaId` em qualquer nível do argumento da consulta. */
  function filtraEmpresa(args: any, empresa = "e1"): boolean {
    if (!args || typeof args !== "object") return false;
    if (args.empresaId === empresa) return true;
    return Object.values(args).some((v) => filtraEmpresa(v, empresa));
  }

  it("toda consulta filtra pela empresa do usuário", async () => {
    const { carregarBlocos } = await import("@/lib/dashboard/visao-geral-server");
    const erro = vi.spyOn(console, "error").mockImplementation(() => {});
    await carregarBlocos(PREF_PADRAO.ordem, ctx());
    erro.mockRestore();
    expect(chamadas.length).toBeGreaterThan(20);
    const semEmpresa = chamadas.filter((c) => !filtraEmpresa(c.args));
    expect(semEmpresa.map((c) => c.alvo)).toEqual([]);
  });

  it("só consulta as seções pedidas (o financeiro não roda para quem não o vê)", async () => {
    const { carregarBlocos } = await import("@/lib/dashboard/visao-geral-server");
    await carregarBlocos(blocosPermitidos(PRESETS.TECNICO).map((b) => b.id), { ...ctx(), fontesVencimento: new Set(["equipamentos", "veiculos"] as const) });
    for (const t of ["contaReceber.", "contaPagar.", "contaBancaria.", "movimentoFinanceiro.", "contrato."]) {
      expect(chamadas.some((c) => c.alvo.startsWith(t)), t).toBe(false);
    }
  });

  it("listas são curtas (take) — nada de carregar tabelas inteiras", async () => {
    const { carregarBlocos } = await import("@/lib/dashboard/visao-geral-server");
    // O saldo e o fluxo usam os motores da tela de Contas financeiras e do Extrato (saldosDaEmpresa, extratoDaEmpresa),
    // que somam os movimentos com as próprias regras: o painel mostra o mesmo número daquelas telas
    await carregarBlocos(PREF_PADRAO.ordem.filter((id) => id !== "fluxo" && id !== "saldo"), ctx());
    const listas = chamadas.filter((c) => c.alvo.endsWith(".findMany") && !c.alvo.startsWith("tecnico.") && !c.alvo.startsWith("equipe.") && !c.alvo.startsWith("pmocAviso."));
    expect(listas.length).toBeGreaterThan(0);
    expect(listas.filter((l) => !(l.args?.take > 0)).map((l) => l.alvo)).toEqual([]);
  });

  it("uma seção com erro (ex.: coluna faltando no banco) não derruba as outras", async () => {
    falhar.add("contaReceber.aggregate");
    const { carregarBlocos } = await import("@/lib/dashboard/visao-geral-server");
    const erro = vi.spyOn(console, "error").mockImplementation(() => {});
    const dados = await carregarBlocos(["hoje", "receber-pagar"], ctx());
    erro.mockRestore();
    expect(dados["receber-pagar"]).toEqual({ erro: true });
    expect(dados.hoje).toEqual({ osHoje: 0, emExecucao: 0, atrasadas: 0, solicitacoes: 0 });
  });

  it("sem contas a receber, a faixa mostra só o A pagar (e não consulta o receber)", async () => {
    const { carregarBlocos } = await import("@/lib/dashboard/visao-geral-server");
    const dados: any = await carregarBlocos(["receber-pagar"], { ...ctx(), podeVer: (m, a) => m === "financeiro" && a !== "contasReceber" });
    expect(dados["receber-pagar"].receber).toBeNull();
    expect(dados["receber-pagar"].pagar.vencidos).toEqual({ valor: 0, quantidade: 0 });
    expect(chamadas.some((c) => c.alvo.startsWith("contaReceber."))).toBe(false);
  });
});
