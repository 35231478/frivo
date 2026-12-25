/**
 * Rotinas com 200 empresas (PostgreSQL real, tudo simulado). A Vercel corta a função aos 300 s sem avisar: o que não coube
 * ficava para trás, e a lista tinha sempre a mesma ordem. O relógio aqui é de mentira: cada e-mail "demora" 2,5 s.
 *  - nenhuma parte passa do limite; as partes seguintes terminam o dia, cada empresa uma vez;
 *  - sem a parte seguinte (a chamada se perdeu), amanhã começa por quem ficou sem vez;
 *  - a falha de uma empresa não para as outras e aparece no registro dela, uma vez por rodada; some quando volta a dar certo.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { criptografar } from "@/lib/crypto";
import { hojeDiaCivil } from "@/lib/fuso";
import { bancoDeTeste, URL_PG } from "../util/modulos-pg";

// A régua só cobra em dia útil: o dia do teste é fixo
await vi.hoisted(async () => (await import("../util/dia-util")).relogioEmDiaUtil());
vi.setConfig({ testTimeout: 90_000 });
const LIMITE_MS = 300_000, POR_EMAIL_MS = 2_500;
const correio = vi.hoisted(() => ({ para: [] as string[], falhar: "", pausa: 0, noAr: [] as string[], picoDaEmpresa: 0, picoDeEmpresas: 0 }));
const depois = vi.hoisted(() => ({ fila: [] as (() => unknown)[] }));
let passou = 0;
vi.mock("resend", () => ({ Resend: class { emails = { send: async (m: any) => {
  passou += POR_EMAIL_MS;
  if (correio.pausa) {
    const e = String(m.to).split("@")[1];
    correio.noAr.push(e);
    correio.picoDaEmpresa = Math.max(correio.picoDaEmpresa, correio.noAr.filter((x) => x === e).length);
    correio.picoDeEmpresas = Math.max(correio.picoDeEmpresas, new Set(correio.noAr).size);
    await new Promise((r) => setTimeout(r, correio.pausa));
    correio.noAr.splice(correio.noAr.indexOf(e), 1);
  }
  if (correio.falhar && String(m.to).includes(correio.falhar)) return { error: { name: "validation_error", message: "Domínio não verificado" } };
  correio.para.push(String(m.to)); return { data: { id: "x" } };
} }; } }));
vi.mock("@/lib/mensagens/horario", async (o) => ({ ...(await o<object>()), diaDaSemanaBR: () => 3, diaDeMensagem: () => true, horarioDeMensagem: () => true }));
vi.mock("next/server", async (o) => ({ ...(await o<typeof import("next/server")>()), after: (f: () => unknown) => { depois.fila.push(f); } }));

const EMPRESAS = Array.from({ length: 200 }, (_, i) => `e${String(i + 1).padStart(3, "0")}`);

describe.skipIf(!URL_PG)("200 empresas no limite de tempo (PostgreSQL real)", () => {
  const banco = bancoDeTeste("teste_rot_tempo");
  let prisma: any;
  const real = Date.now;
  const chamadas: string[] = [];

  /** Uma chamada da rota; devolve quanto tempo "passou" nela e as chamadas que ela deixou para depois */
  async function parte(url: string) {
    const { GET } = await import(/* @vite-ignore */ `@/app${new URL(url).pathname}/route`);
    const antes = passou;
    depois.fila.length = 0;
    const r: Response = await GET(new NextRequest(url, { headers: { authorization: "Bearer segredo-do-teste" } }));
    const corpo = await r.json();
    expect(r.status, JSON.stringify(corpo)).toBe(200);
    const levou = passou - antes;
    chamadas.length = 0;
    for (const f of [...depois.fila]) await f();
    return { levou, corpo, seguinte: chamadas.find((c) => c.includes(new URL(url).pathname)) ?? null };
  }
  async function dia(caminho: string, partes = 99) {
    const levou: number[] = [];
    let url: string | null = `https://frivo.exemplo${caminho}`;
    for (let i = 0; url && i < partes; i++) { const p = await parte(url); levou.push(p.levou); url = p.seguinte; }
    return levou;
  }
  const cobrar = (atraso = 0) => prisma.contaReceber.createMany({ data: EMPRESAS.map((e) => ({
    empresaId: e, clienteId: `c-${e}`, numero: `R-${e}-${atraso}`, descricao: "Serviço", valor: 100, status: "A_RECEBER", dataVencimento: hojeDiaCivil(new Date(), atraso),
  })) });

  beforeAll(async () => {
    vi.stubEnv("CRON_SECRET", "segredo-do-teste"); vi.stubEnv("NEXTAUTH_URL", "https://frivo.exemplo"); vi.stubEnv("NEXT_PUBLIC_APP_URL", "https://frivo.exemplo");
    process.env.NEXTAUTH_SECRET ||= "segredo-de-teste-0123456789abcdef";
    await banco.subir();
    prisma = banco.prisma;
    vi.stubGlobal("fetch", vi.fn(async (u: any) => { chamadas.push(String(u)); return new Response("{}"); }));
    const apiKey = criptografar("re_teste");
    await prisma.empresa.createMany({ data: EMPRESAS.map((id, i) => ({ id, nome: `Empresa ${id}`, cnpj: String(10_000_000_000_000 + i), email: `${id}@exemplo.com` })) });
    await prisma.configuracao.createMany({ data: EMPRESAS.map((empresaId) => ({ empresaId, reguaCobrancaAtiva: true })) });
    await prisma.emailConfig.createMany({ data: EMPRESAS.map((empresaId) => ({ empresaId, ativo: true, apiKey, remetente: "c@exemplo.com", nomeRemetente: "x" })) });
    await prisma.cliente.createMany({ data: EMPRESAS.map((e) => ({ id: `c-${e}`, empresaId: e, nome: "Mercado", cpfCnpj: "11222333000181", emailsFaturamento: [`cliente@${e}.com`] })) });
    vi.spyOn(Date, "now").mockImplementation(() => real() + passou);
  }, 240_000);
  afterAll(async () => { vi.restoreAllMocks(); vi.unstubAllGlobals(); vi.unstubAllEnvs(); await banco.descer(); });
  beforeEach(async () => {
    correio.para.length = 0; correio.falhar = ""; correio.pausa = 0; correio.picoDaEmpresa = 0; correio.picoDeEmpresas = 0;
    for (const t of ["cobrancaLembrete", "contaReceberEvento", "emailLog", "contaReceber", "rotinaEstado", "rotinaExecucao", "rotinaTrava", "rotinaMarca"]) await prisma[t].deleteMany({});
  });

  it("régua de cobrança: nenhuma parte passa do limite, e o dia termina com um e-mail por empresa", async () => {
    await cobrar();
    const levou = await dia("/api/cron/regua-cobranca");
    expect(Math.max(...levou)).toBeLessThan(LIMITE_MS);
    expect(levou.length).toBeGreaterThan(1);
    expect([...correio.para].sort()).toEqual(EMPRESAS.map((e) => `cliente@${e}.com`));
    const rodadas = await prisma.rotinaExecucao.findMany({ where: { rotina: "regua-cobranca" }, orderBy: { iniciadaEm: "asc" } });
    expect(rodadas.map((r: any) => r.situacao)).toEqual(levou.map(() => "OK"));
    expect(rodadas.at(-1).resumo.resultado).toMatchObject({ parte: levou.length, faltam: 0 });
  });

  it("uma empresa com 200 parcelas não segura as outras: ela continua na parte seguinte, sem repetir", async () => {
    await prisma.contaReceber.createMany({ data: Array.from({ length: 200 }, (_, i) => ({ empresaId: "e001", clienteId: "c-e001", numero: `L-${i}`, descricao: "Serviço", valor: 10, status: "A_RECEBER", dataVencimento: hojeDiaCivil() })) });
    const levou = await dia("/api/cron/regua-cobranca");
    expect(Math.max(...levou)).toBeLessThan(LIMITE_MS);
    expect(correio.para).toHaveLength(200);
    expect(await prisma.cobrancaLembrete.count({ where: { status: "ENVIADO" } })).toBe(200);
  });

  it("duas mensagens por empresa e quatro empresas ao mesmo tempo, nunca mais que isso", async () => {
    // Bem mais que as consultas entre um envio e outro: senão, em máquina cheia, as quatro não se encontram
    correio.pausa = 200;
    await prisma.contaReceber.createMany({ data: EMPRESAS.slice(0, 6).flatMap((e) => Array.from({ length: 5 }, (_, i) => ({ empresaId: e, clienteId: `c-${e}`, numero: `J-${e}-${i}`, descricao: "Serviço", valor: 10, status: "A_RECEBER", dataVencimento: hojeDiaCivil() }))) });
    await dia("/api/cron/regua-cobranca");
    expect([correio.picoDaEmpresa, correio.picoDeEmpresas]).toEqual([2, 4]);
    expect(correio.para).toHaveLength(30);
    expect(await prisma.cobrancaLembrete.count({ where: { status: "ENVIADO" } })).toBe(30);
  });

  it("lembretes de orçamento: a empresa grande para no meio e continua dela, cada orçamento uma vez", async () => {
    await prisma.usuario.upsert({ where: { id: "u-e001" }, update: {}, create: { id: "u-e001", empresaId: "e001", nome: "Ana", email: "ana@e001.com", senha: "x" } });
    await prisma.emailConfig.update({ where: { empresaId: "e001" }, data: { lembreteOrcVencido: true, lembreteOrcVencendo: true, lembreteOrcNaoRespondido: true, pararSeVisualizado: false } });
    await prisma.cliente.update({ where: { id: "c-e001" }, data: { email: "cliente@e001.com" } });
    const ha = (dias: number) => new Date(Date.now() - dias * 86_400_000);
    await prisma.orcamento.createMany({ data: Array.from({ length: 150 }, (_, i) => ({ id: `o${i}`, empresaId: "e001", clienteId: "c-e001", criadoPorId: "u-e001", codigo: `O-${i}`, nome: "Troca", status: "ENVIADO", enviadoEm: ha(20), validadeEm: ha(3), tokenPublico: `t${i}` })) });
    const levou = await dia("/api/email/processar-lembretes");
    expect(levou.length).toBeGreaterThan(1);
    expect(Math.max(...levou)).toBeLessThan(LIMITE_MS);
    expect(correio.para).toHaveLength(150);
    expect(await prisma.orcamento.count({ where: { totalLembretes: 1 } })).toBe(150);
    await prisma.orcamento.deleteMany({});
    await prisma.usuario.deleteMany({ where: { id: "u-e001" } });
  });

  it("um erro no meio da fila: os que já estavam em andamento terminam antes de a empresa tentar de novo", async () => {
    const { juntos } = await import("@/lib/rotinas/tempo");
    const fez: number[] = [];
    await expect(juntos([1, 2, 3, 4], 2, async (n) => { if (n === 1) throw new Error("caiu"); await new Promise((r) => setTimeout(r, 20)); fez.push(n); })).rejects.toThrow("caiu");
    expect(fez).toEqual([2]);
  });

  it("a parte seguinte se perdeu: amanhã começa por quem ficou sem vez", async () => {
    await cobrar();
    await dia("/api/cron/regua-cobranca", 1);
    const hoje = new Set(correio.para);
    expect(hoje.size).toBeLessThan(200);
    correio.para.length = 0;
    await dia("/api/cron/regua-cobranca", 1);
    expect(correio.para.length).toBeGreaterThan(50);
    expect(correio.para.filter((p) => hoje.has(p))).toEqual([]);
    expect(hoje.size + correio.para.length).toBeGreaterThan(150);
  });

  it("uma empresa com erro: as outras saem, a falha dela fica no registro uma vez e some quando volta", async () => {
    await cobrar(); correio.falhar = "@e005.com";
    await prisma.contaReceber.create({ data: { empresaId: "e005", clienteId: "c-e005", numero: "R-2", descricao: "Serviço", valor: 50, status: "A_RECEBER", dataVencimento: hojeDiaCivil() } });
    await dia("/api/cron/regua-cobranca");
    expect(new Set(correio.para).size).toBe(199);
    const estado = () => prisma.rotinaEstado.findUnique({ where: { rotina_empresaId: { rotina: "regua-cobranca", empresaId: "e005" } } });
    expect(await estado()).toMatchObject({ falhasSeguidas: 1 });
    correio.falhar = "";
    await dia("/api/cron/regua-cobranca");
    expect(await estado()).toMatchObject({ falhasSeguidas: 0 });
  });

  it("pedido de compra recorrente com erro numa empresa: as outras geram, e o administrador dela fica sabendo", async () => {
    await prisma.usuario.createMany({ data: ["e001", "e002"].map((e) => ({ id: `u-${e}`, empresaId: e, nome: "Ana", email: `ana@${e}.com`, senha: "x" })) });
    const regra = (e: string, solicitanteId: string, itens: number) => prisma.pedidoCompraRecorrencia.create({ data: { empresaId: e, nome: "Filtros", solicitanteId, proximaEm: hojeDiaCivil(), itens: { create: Array.from({ length: itens }, () => ({ empresaId: e, descricao: "Filtro" })) } } });
    await regra("e001", "u-e001", 0); // sem itens: a geração recusa
    await regra("e002", "u-e002", 1);
    await dia("/api/cron/compras-recorrentes");
    expect(await prisma.pedidoCompraInterno.groupBy({ by: ["empresaId"], _count: true })).toEqual([{ empresaId: "e002", _count: 1 }]);
    const { avisosDeRotinas } = await import("@/lib/rotinas/servidor");
    expect((await avisosDeRotinas("e001")).map((a) => a.rotina)).toEqual(["compras-recorrentes"]);
    expect(await avisosDeRotinas("e002")).toEqual([]);
    await prisma.pedidoCompraRecorrencia.updateMany({ data: { ativo: false } }); // a regra foi desligada: o aviso sai na rodada seguinte
    await dia("/api/cron/compras-recorrentes");
    expect(await avisosDeRotinas("e001")).toEqual([]);
  });

  it("a rodada repetida ou fora do agendador (uma empresa só, pela tela) não depende do relógio", async () => {
    await cobrar();
    const { processarReguaCobranca } = await import("@/lib/financeiro/regua-cobranca-server");
    expect((await processarReguaCobranca({ empresaId: "e007" })).enviados).toBe(1);
    expect((await processarReguaCobranca({ empresaId: "e007" })).enviados).toBe(0);
  });
});
