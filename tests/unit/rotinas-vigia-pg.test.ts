/**
 * Rotinas: o que ninguém via (PostgreSQL real, e-mail simulado). A Vercel não avisa quando o agendamento não dispara nem
 * quando corta a rodada no limite de tempo: a rodada ficava "Rodando" para sempre e a falta não aparecia em lugar nenhum.
 *  - não rodou no horário, parou no meio, deu erro: na tela do dono do Frivo, no sino dele e num e-mail por dia;
 *  - a tela diz quanto cada rodada fez; a conferência diária dos boletos também deixa registro.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { bancoDeTeste, URL_PG } from "../util/modulos-pg";
import { ultimoHorarioPrevisto } from "@/lib/rotinas/horario";
import { quantoFez } from "@/lib/rotinas/quanto-fez";
import { cronsDaRotina, horarioDaRotina, ROTINAS, type DefRotina } from "@/lib/rotinas/catalogo";
import { escopoDoSino } from "@/lib/alertas/sino";
import { permissoesTotais } from "@/lib/permissoes";

vi.setConfig({ testTimeout: 60_000 });
vi.mock("next/server", async (o) => ({ ...(await o<typeof import("next/server")>()), after: () => {} }));
const boletos = vi.hoisted(() => ({ empresas: {} as Record<string, unknown> }));
vi.mock("@/lib/financeiro/boleto-conferir-server", async (o) => ({ ...(await o<object>()), conferirBoletosDeTodasEmpresas: async () => boletos.empresas }));
const t = (iso: string) => new Date(iso);

describe("o horário previsto (UTC) e o que a rodada fez", () => {
  it("diária, de segunda a sábado, de 15 em 15 minutos e em vários horários", () => {
    const em = (cron: string | string[], limite: string) => ultimoHorarioPrevisto({ cron }, t(limite))?.toISOString().slice(0, 16);
    expect(em("23 11 * * *", "2027-01-01T11:22:00Z")).toBe("2026-12-31T11:23");
    expect(em("23 11 * * *", "2027-01-01T11:23:00Z")).toBe("2027-01-01T11:23");
    expect(em("31 12 * * 1-6", "2027-01-03T20:00:00Z")).toBe("2027-01-02T12:31"); // 03/01 é domingo
    expect(em("*/15 0-2,9-23 * * *", "2027-01-05T08:00:00Z")).toBe("2027-01-05T02:45");
    expect(em(["2 8 * * *", "2 12 * * *"], "2027-01-05T10:00:00Z")).toBe("2027-01-05T08:02");
    expect(ultimoHorarioPrevisto({}, t("2027-01-05T10:00:00Z"))).toBeNull();
    expect(horarioDaRotina(ROTINAS["boletos-pendentes"])).toBe("De 15 em 15 min");
  });
  it("soma o que cada passo e cada empresa fez, com o nome de cada coisa", () => {
    expect(quantoFez("faturar-contratos", { resultado: { horizonte: { contratos: 9, previsoes: 2, falhas: 1 }, recorrentes: { regras: 3, contas: 1, falhas: 1 }, processadas: 0 } }))
      .toBe("2 previsões geradas · 1 conta a pagar gerada · 2 falhas");
    expect(quantoFez("conferir-boletos", { resultado: { empresas: { e1: { total: 4, pagos: 1, erros: 0 }, e2: { total: 2, pagos: 0 } } } })).toBe("6 boletos conferidos · 1 pago");
    expect(quantoFez("compras-recorrentes", { resultado: { geradas: 0, puladas: 3, erros: [] } })).toBe("Nada a fazer");
    expect(quantoFez("arts", { falhas: [] })).toBeNull();
  });
});

describe.skipIf(!URL_PG)("a vigia das rotinas (PostgreSQL real)", () => {
  const banco = bancoDeTeste("teste_rot_vigia");
  let prisma: any;
  let v: typeof import("@/lib/rotinas/vigia");
  let r: typeof import("@/lib/rotinas/servidor");
  const saiu: { para: string; assunto: string; html: string }[] = [];
  const correio = async (_e: string, para: string, assunto: string, html: string) => { saiu.push({ para, assunto, html }); return { ok: true }; };
  const rodou = (rotina: string, quando: string, extra: Record<string, unknown> = {}) =>
    prisma.rotinaExecucao.create({ data: { rotina, situacao: "OK", iniciadaEm: t(quando), terminadaEm: t(quando), duracaoMs: 10, resumo: { resultado: {}, falhas: [] }, ...extra } });
  /** Tudo rodou no dia, menos o que a prova tira */
  const tudoRodou = async (dia: string, menos: string[] = []) => {
    for (const [id, d] of Object.entries(ROTINAS)) if (d.origem === "AGENDADA" && !menos.includes(id)) {
      await rodou(id, `${dia}T12:40:00Z`);
      // A de vários horários também rodou nos da tarde
      const crons = cronsDaRotina(d as DefRotina);
      if (crons.length > 1) for (const [m, h] of crons.map((c) => c.split(" "))) if (Number(h) > 12) await rodou(id, `${dia}T${h}:${m}:30Z`);
    }
  };
  const faltas = async (agora: string) => (await v.rotinasComFalta(t(agora))).map((f) => `${f.id} ${f.tipo}`);

  beforeAll(async () => {
    await banco.subir();
    prisma = banco.prisma;
    v = await import("@/lib/rotinas/vigia"); r = await import("@/lib/rotinas/servidor");
    await prisma.empresa.create({ data: { id: "e1", nome: "Clima Total", cnpj: "12345678000190", email: "e1@exemplo.com" } });
    await prisma.usuario.createMany({ data: [
      { id: "dono", empresaId: "e1", nome: "Dono", email: "dono@exemplo.com", senha: "x", role: "SUPER_ADMIN" },
      { id: "saiu", empresaId: "e1", nome: "Antigo", email: "antigo@exemplo.com", senha: "x", role: "SUPER_ADMIN", ativo: false },
      { id: "adm", empresaId: "e1", nome: "Ana", email: "ana@exemplo.com", senha: "x", role: "ADMIN" },
    ] });
  }, 180_000);
  afterAll(() => banco.descer());
  beforeEach(async () => {
    saiu.length = 0;
    await prisma.rotinaExecucao.deleteMany(); await prisma.rotinaMarca.deleteMany(); await prisma.rotinaTrava.deleteMany(); await prisma.rotinaEstado.deleteMany();
  });

  it("a rotina que não rodou: um e-mail no dia a quem administra o Frivo, e some quando volta a rodar", async () => {
    await v.vigiarRotinas(t("2027-01-04T10:00:00Z"), correio); // vista pela primeira vez: nada a cobrar ainda
    expect(saiu).toEqual([]);
    await tudoRodou("2027-01-04"); await tudoRodou("2027-01-05", ["regua-cobranca"]);
    expect(await faltas("2027-01-05T14:00:00Z")).toEqual([]); // dentro da folga de 2 h
    expect(await faltas("2027-01-05T15:00:00Z")).toEqual(["regua-cobranca NAO_RODOU"]);
    for (let i = 0; i < 3; i++) await v.vigiarRotinas(t("2027-01-05T15:00:00Z"), correio);
    expect(saiu).toEqual([{ para: "dono@exemplo.com", assunto: "Frivo: rotina com problema (Régua de cobrança)", html: expect.stringContaining("Não rodou em 05/01/2027 às 09:31.") }]);
    await v.vigiarRotinas(t("2027-01-06T10:00:00Z"), correio); // no dia seguinte, ainda parada
    expect(saiu.filter((e) => e.assunto.includes("Régua"))).toHaveLength(2);
    await rodou("regua-cobranca", "2027-01-06T12:31:20Z");
    expect(await faltas("2027-01-06T12:40:00Z")).not.toContain("regua-cobranca NAO_RODOU");
  });

  it("domingo não falta quem roda de segunda a sábado; rotina nova não falta no primeiro dia; o agendador inteiro parado falta tudo", async () => {
    await v.vigiarRotinas(t("2027-01-01T10:00:00Z"), correio);
    await tudoRodou("2027-01-02");
    const domingo = await faltas("2027-01-03T20:00:00Z");
    expect(domingo).toContain("arts NAO_RODOU");
    for (const id of ["regua-cobranca", "lembretes-pedido", "email-lembretes", "relatorios-em-espera"]) expect(domingo).not.toContain(`${id} NAO_RODOU`);
    // Os boletos sem resposta estão desligados no ambiente: não rodar é o certo
    expect(domingo).not.toContain("boletos-pendentes NAO_RODOU");
    await v.vigiarRotinas(t("2027-01-03T20:00:00Z"), correio);
    expect(saiu).toHaveLength(1);
    expect(saiu[0].assunto).toMatch(/^Frivo: \d+ rotinas com problema$/);
  });

  it("e-mail fora do ar: a marca volta e a conferência seguinte tenta de novo", async () => {
    await v.vigiarRotinas(t("2027-01-04T10:00:00Z"), correio);
    await tudoRodou("2027-01-05", ["arts"]);
    expect(await v.vigiarRotinas(t("2027-01-05T15:00:00Z"), async () => ({ ok: false, erro: "fora do ar" }))).toEqual({ faltas: 1, avisadas: 0 });
    expect(await v.vigiarRotinas(t("2027-01-05T15:05:00Z"), async () => { throw new Error("rede"); })).toEqual({ faltas: 0, avisadas: 0 });
    expect(await v.vigiarRotinas(t("2027-01-05T15:10:00Z"), correio)).toEqual({ faltas: 1, avisadas: 1 });
  });

  it("a rodada cortada no meio aparece como interrompida e a seguinte fecha a linha", async () => {
    await prisma.rotinaExecucao.create({ data: { rotina: "arts", situacao: "RODANDO", iniciadaEm: t("2027-01-05T11:53:00Z") } });
    expect(await faltas("2027-01-05T12:00:00Z")).toEqual([]); // ainda pode estar rodando
    expect(await faltas("2027-01-05T12:10:00Z")).toEqual(["arts INTERROMPIDA"]);
    const arts = (await r.painelDasRotinas(t("2027-01-05T12:10:00Z"))).find((l) => l.id === "arts")!;
    expect([arts.ultima?.situacao, arts.falta?.texto]).toEqual(["INTERROMPIDA", "A rodada de 05/01/2027 às 08:53 parou antes do fim."]);
    await r.executarRotina("arts", async () => ({ enviados: 3 }), { agora: () => t("2027-01-06T11:53:00Z") });
    expect((await prisma.rotinaExecucao.findMany({ where: { rotina: "arts" }, orderBy: { iniciadaEm: "asc" } })).map((x: any) => `${x.situacao} ${x.erro}`))
      .toEqual(["FALHOU A rodada parou antes do fim.", "OK null"]);
    const depois = (await r.painelDasRotinas(t("2027-01-06T12:00:00Z"))).find((l) => l.id === "arts")!;
    expect([depois.falta, depois.ultima?.fez]).toEqual([null, "3 e-mails ao responsável técnico"]);
  });

  it("a rodada inteira com erro é avisada; a falha de uma empresa só, não (o administrador dela já vê)", async () => {
    await r.executarRotina("arts", async () => { throw new Error("banco"); });
    await r.executarRotina("ocorrencias", (ctx) => ctx.porEmpresa(["e1"], async () => { throw new Error("dado inválido"); }).then(() => ({ empresas: 1 })));
    expect(await faltas(new Date().toISOString())).toEqual(["arts FALHOU"]);
  });

  it("o sino: o dono do Frivo vê a rotina parada; o administrador da empresa, não", async () => {
    await r.executarRotina("arts", async () => { throw new Error("banco"); });
    const { contarSino } = await import("@/lib/alertas/sino-server");
    const ver = async (id: string, role: string) => {
      const permissoes = permissoesTotais();
      const s: any = await contarSino({ empresaId: "e1", usuarioId: id, escopo: escopoDoSino({ permissoes, role, restrito: false } as any), filtroTecnico: {}, quem: { id, role, permissoes } as any });
      return JSON.stringify(s);
    };
    expect(await ver("dono", "SUPER_ADMIN")).toMatch(/"rotinasComFalha":1.*Renovação de ARTs\. A rodada de .* deu erro\..*\/admin\/rotinas/);
    expect(await ver("adm", "ADMIN")).toContain('"rotinasComFalha":0');
  });

  it("a conferência diária dos boletos deixa registro: quanto conferiu, a empresa com erro e a que ficou sem tempo", async () => {
    vi.stubEnv("CRON_SECRET", "segredo-do-teste");
    try {
      boletos.empresas = { e1: { erro: "401 credencial" }, e2: { total: 5, pagos: 2, cancelados: 0, erros: 0, completo: true }, e3: { erro: "sem tempo nesta rodada" } };
      const { GET } = await import("@/app/api/cron/conferir-boletos/route");
      const { NextRequest } = await import("next/server");
      const res = await GET(new NextRequest("http://localhost/api/cron/conferir-boletos", { headers: { authorization: "Bearer segredo-do-teste" } }));
      expect([res.status, (await res.json()).empresas.e2.total]).toEqual([200, 5]);
    } finally { vi.unstubAllEnvs(); }
    const l = (await r.painelDasRotinas()).find((x) => x.id === "conferir-boletos")!;
    expect(l.ultima).toMatchObject({ situacao: "FALHOU", fez: "5 boletos conferidos · 2 pagos · 1 empresa sem tempo" });
    expect(l.falhas).toEqual([expect.objectContaining({ empresa: "Clima Total", erro: "401 credencial" })]);
  });
});
