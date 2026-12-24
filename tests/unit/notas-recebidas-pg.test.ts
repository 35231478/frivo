/**
 * NOTAS RECEBIDAS PR1 — servidor e rotas reais com o Prisma num PostgreSQL real; o PlugNotas é substituído
 * só nas funções de rede (listar, baixar o XML/PDF, ligar a busca no emitente):
 *  - ligar a busca: exige emitente e certificado válido; liga e já traz as notas (mês atual e anterior);
 *  - a mesma nota nunca entra duas vezes (rotina de novo, botão, nota já gravada com outro id);
 *  - cancelada no PlugNotas = situação fiscal CANCELADA; XML ilegível ou de outro tomador = ignorada;
 *  - certificado vencido: não chama o PlugNotas e grava o motivo; erro do PlugNotas: grava e devolve;
 *  - o botão não repete antes de 1 minuto; a rotina passa por todas as empresas com a busca ligada;
 *  - cada empresa só vê e baixa as próprias notas; técnico (sem Financeiro) recebe 403; cron só com o segredo.
 *   PG_TESTE_URL="postgresql://frivo:frivo@localhost:5432/postgres" npx vitest run tests/unit/notas-recebidas-pg
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { montarPermissoes, PRESETS, type Permissoes } from "@/lib/permissoes";
import { xmlNfseNacional } from "./helpers/nfse-nacional";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_notas_recebidas_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

interface NotaFalsa { id: string; dia: string; xml: string; situacao?: string }
const pn = vi.hoisted(() => ({
  notas: {} as Record<string, NotaFalsa[]>, // cnpj → notas que o PlugNotas tem
  disponivel: true,
  falhaListar: null as null | { status: number; msg: string },
  falhaLigar: null as null | { status: number; msg: string },
  falhaBaixar: [] as string[], // ids cujo XML o PlugNotas recusa
  chamadas: [] as string[],
}));

vi.mock("@/lib/nfse/plugnotas", async (original) => {
  const mod = await original<typeof import("@/lib/nfse/plugnotas")>();
  return {
    ...mod,
    ambienteDisponivel: () => pn.disponivel,
    listarNfseRecebidas: vi.fn(async (_amb: string, cnpj: string, p: { dataInicial: string; dataFinal: string; hashProximaPagina?: string | null }) => {
      pn.chamadas.push(`listar ${cnpj} ${p.dataInicial} ${p.dataFinal} ${p.hashProximaPagina ?? ""}`.trim());
      if (pn.falhaListar) throw new mod.ErroPlugNotas(pn.falhaListar.msg, pn.falhaListar.status);
      const todas = (pn.notas[cnpj] ?? []).filter((n) => n.dia >= p.dataInicial && n.dia <= p.dataFinal);
      const ini = Number(p.hashProximaPagina ?? 0);
      const pagina = todas.slice(ini, ini + 25);
      return { notas: pagina.map((n) => ({ id: n.id, situacao: n.situacao ?? "CONCLUIDO" })), proxima: ini + 25 < todas.length ? String(ini + 25) : null };
    }),
    // PR3: as NF-e destinadas têm o próprio teste (notas-recebidas-nfe-pg); aqui o PlugNotas não tem nenhuma
    listarNfeDestinadas: vi.fn(async () => ({ notas: [], proxima: null })),
    baixarNfse: vi.fn(async (_amb: string, tipo: string, id: string) => {
      pn.chamadas.push(`baixar ${tipo} ${id}`);
      if (pn.falhaBaixar.includes(id)) throw new mod.ErroPlugNotas("Arquivo da nota indisponível", 422);
      const n = Object.values(pn.notas).flat().find((x) => x.id === id);
      if (!n) throw new mod.ErroPlugNotas("Nota não encontrada. Atualize a página.", 404);
      return tipo === "pdf"
        ? { bytes: new TextEncoder().encode(`%PDF-falso ${id}`), contentType: "application/pdf" }
        : { bytes: new TextEncoder().encode(n.xml), contentType: "application/xml" };
    }),
  };
});
vi.mock("@/lib/nfse/emitente-server", async (original) => {
  const mod = await original<typeof import("@/lib/nfse/emitente-server")>();
  const { ErroPlugNotas } = await import("@/lib/nfse/plugnotas");
  return {
    ...mod,
    ligarBuscaRecebidasNoEmitente: vi.fn(async (empresaId: string) => {
      pn.chamadas.push(`ligar ${empresaId}`);
      if (pn.falhaLigar) throw new ErroPlugNotas(pn.falhaLigar.msg, pn.falhaLigar.status);
    }),
  };
});

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));

const FISCAL = montarPermissoes({ financeiro: ["visualizar", "fiscal"] });
const SO_VER = montarPermissoes({ financeiro: ["visualizar"] });
const logar = (permissoes: Permissoes = FISCAL, empresaId = "e1", role = "OPERADOR") => {
  sessao.atual = { user: { id: `u-${empresaId}`, name: "x", email: "x@x.com", empresaId, empresaNome: "x", role, permissoes } };
};

async function chamar(rota: string, metodo: string, o: { params?: Record<string, string>; query?: string; headers?: Record<string, string> } = {}) {
  const mod = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
  const req = new NextRequest(`http://localhost/api/x${o.query ?? ""}`, { method: metodo, headers: o.headers });
  const res: Response = await mod[metodo](req, { params: Promise.resolve(o.params ?? {}) });
  const texto = await res.text();
  return { status: res.status, texto, headers: res.headers, json: (() => { try { return JSON.parse(texto); } catch { return null; } })() };
}

const CNPJ_E1 = "12345678000190";
const CNPJ_E2 = "98765432000110";
const chave = (n: number) => String(n).padStart(50, "5");
const nota = (n: number, o: Partial<NotaFalsa> & Parameters<typeof xmlNfseNacional>[0] = {}): NotaFalsa => ({
  id: o.id ?? `pn-${n}`, dia: o.dia ?? "2026-12-10", situacao: o.situacao,
  xml: o.xml ?? xmlNfseNacional({ chave: chave(n), numero: String(n), tomadorCnpj: CNPJ_E1, emitenteNome: `Fornecedor ${n} Ltda`, ...o }),
});

describe.skipIf(!URL_PG)("Notas recebidas: busca no PlugNotas, tela e arquivos (PostgreSQL real)", () => {
  let prisma: any;
  let srv: typeof import("@/lib/notas-recebidas/servidor");
  const AGORA = new Date("2026-12-21T15:00:00Z");

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe",
    });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    srv = await import("@/lib/notas-recebidas/servidor");
    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Clima Total Ltda", cnpj: CNPJ_E1, email: "a@x.com" },
      { id: "e2", nome: "Outra Ltda", cnpj: CNPJ_E2, email: "b@x.com" },
      { id: "e3", nome: "Sem Emitente Ltda", cnpj: "11222333000181", email: "c@x.com" },
    ] });
    const valido = new Date("2027-10-01T00:00:00Z");
    await prisma.empresaFiscal.createMany({ data: [
      { empresaId: "e1", ambiente: "HOMOLOGACAO", emitenteCnpj: CNPJ_E1, emitenteAmbiente: "HOMOLOGACAO", certificadoId: "cert-1", certificadoValidoAte: valido, status: "ATIVO" },
      { empresaId: "e2", ambiente: "HOMOLOGACAO", emitenteCnpj: CNPJ_E2, emitenteAmbiente: "HOMOLOGACAO", certificadoId: "cert-2", certificadoValidoAte: valido, status: "ATIVO" },
      { empresaId: "e3", ambiente: "HOMOLOGACAO" },
    ] });
  }, 120_000);
  afterAll(async () => {
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });
  beforeEach(() => {
    pn.chamadas = []; pn.falhaListar = null; pn.falhaLigar = null; pn.disponivel = true;
    logar();
  });

  const fiscal = (empresaId = "e1") => prisma.empresaFiscal.findUnique({ where: { empresaId } });
  const doBanco = (empresaId = "e1") => prisma.notaRecebida.findMany({ where: { empresaId }, orderBy: { numero: "asc" } });

  it("ligar a busca: sem emitente = 409; PlugNotas recusa = erro gravado; liga e traz as notas do mês atual e do anterior", async () => {
    // e3 não é emitente
    logar(FISCAL, "e3");
    let r = await chamar("fiscal/recebidas/ativar", "POST");
    expect([r.status, r.json.erro]).toEqual([409, "Cadastre a empresa como emitente em Dados fiscais antes de ligar a busca."]);

    // o PlugNotas recusa o cadastro com a busca
    logar();
    pn.falhaLigar = { status: 400, msg: "Falha na validação do JSON de Empresa" };
    r = await chamar("fiscal/recebidas/ativar", "POST");
    expect([r.status, r.json.erro]).toEqual([422, "Falha na validação do JSON de Empresa"]);
    expect(await fiscal()).toMatchObject({ recebidasAtiva: false, recebidasErro: "Falha na validação do JSON de Empresa" });

    // novembro e dezembro: 30 notas (passa de uma página de 25) + uma de outubro (antes do mês anterior: não vem)
    pn.falhaLigar = null;
    pn.notas[CNPJ_E1] = [
      ...Array.from({ length: 29 }, (_, i) => nota(100 + i, { dia: "2026-12-05" })),
      nota(200, { dia: "2026-11-03", situacao: "CANCELADO" }),
      nota(300, { dia: "2026-10-15" }),
    ];
    vi.useFakeTimers({ now: AGORA, toFake: ["Date"] });
    try {
      r = await chamar("fiscal/recebidas/ativar", "POST");
    } finally { vi.useRealTimers(); }
    expect(r.status).toBe(200);
    expect(r.json).toMatchObject({ ok: true, novas: 30, atualizadas: 0, ignoradas: 0, incompleta: false });
    expect(pn.chamadas[0]).toBe("ligar e1");
    // períodos de até 31 dias desde 1º de novembro, e a segunda página do de dezembro
    expect(pn.chamadas.filter((c) => c.startsWith("listar"))).toEqual([
      `listar ${CNPJ_E1} 2026-11-01 2026-12-01`,
      `listar ${CNPJ_E1} 2026-12-02 2026-12-21`,
      `listar ${CNPJ_E1} 2026-12-02 2026-12-21 25`,
    ]);
    const f = await fiscal();
    expect(f).toMatchObject({ recebidasAtiva: true, recebidasErro: null });
    expect(f.recebidasBuscaEm.toISOString()).toBe(AGORA.toISOString());
    const notas = await doBanco();
    expect(notas).toHaveLength(30);
    const n200 = notas.find((n: any) => n.numero === "200");
    expect(n200).toMatchObject({
      tipo: "NFSE", plugnotasId: "pn-200", chave: chave(200), emitenteCnpj: "22123456000155", emitenteNome: "Fornecedor 200 Ltda",
      serie: "900", situacaoFiscal: "CANCELADA", situacao: "A_INFORMAR", xmlCompleto: true, ambiente: "HOMOLOGACAO",
    });
    expect(Number(n200.valor)).toBe(1850);
    expect(n200.xml).toContain(`NFS${chave(200)}`);
  });

  it("nunca duplica: rotina de novo não baixa o que já tem; cancelamento posterior só atualiza; mesma chave com outro id só completa", async () => {
    await prisma.empresaFiscal.update({ where: { empresaId: "e1" }, data: { recebidasBuscaEm: new Date("2026-12-18T15:00:00Z") } });
    // a 101 foi cancelada depois; chegou uma nova (400); e a 102 voltou com outro id no PlugNotas
    pn.notas[CNPJ_E1] = [
      ...pn.notas[CNPJ_E1].map((n) => (n.id === "pn-101" ? { ...n, situacao: "CANCELADO", dia: "2026-12-20" } : n)),
      nota(400, { dia: "2026-12-20" }),
      { ...nota(102, { dia: "2026-12-20" }), id: "pn-102-b" },
    ];
    const r = await srv.buscarRecebidas("e1", { agora: AGORA });
    expect(r).toMatchObject({ ok: true, novas: 1, atualizadas: 2, ignoradas: 0 });
    // a nova busca volta 3 dias (folga do PlugNotas)
    expect(pn.chamadas.filter((c) => c.startsWith("listar"))).toEqual([`listar ${CNPJ_E1} 2026-12-15 2026-12-21`]);
    // só baixou o XML da nova e da que veio com outro id (as já gravadas não são baixadas de novo)
    expect(pn.chamadas.filter((c) => c.startsWith("baixar")).sort()).toEqual(["baixar xml pn-102-b", "baixar xml pn-400"]);
    const notas = await doBanco();
    expect(notas).toHaveLength(31);
    expect(notas.filter((n: any) => n.chave === chave(102))).toHaveLength(1);
    expect(notas.find((n: any) => n.numero === "102").plugnotasId).toBe("pn-102-b");
    expect(notas.find((n: any) => n.numero === "101").situacaoFiscal).toBe("CANCELADA");

    // mais uma vez, igual: nada muda
    const r2 = await srv.buscarRecebidas("e1", { agora: AGORA });
    expect(r2).toMatchObject({ ok: true, novas: 0, atualizadas: 0 });
    expect(await prisma.notaRecebida.count({ where: { empresaId: "e1" } })).toBe(31);
  });

  it("XML ilegível ou nota de outro tomador: ignorada (não entra)", async () => {
    await prisma.empresaFiscal.update({ where: { empresaId: "e1" }, data: { recebidasBuscaEm: new Date("2026-12-20T15:00:00Z") } });
    pn.notas[CNPJ_E1].push(
      { id: "pn-lixo", dia: "2026-12-21", xml: "<html>erro</html>" },
      nota(500, { dia: "2026-12-21", tomadorCnpj: "55666777000100" }),
    );
    const r = await srv.buscarRecebidas("e1", { agora: AGORA });
    expect(r).toMatchObject({ ok: true, novas: 0, ignoradas: 2 });
    expect(await prisma.notaRecebida.count({ where: { empresaId: "e1" } })).toBe(31);
  });

  it("o XML de UMA nota não vem: as outras entram, a data da busca não avança e a próxima traz a que faltou", async () => {
    // Varredura 22/12: o erro de uma nota saía do laço; a busca parava nela toda vez e nada depois dela entrava
    const antes = new Date("2026-12-20T15:00:00Z");
    await prisma.empresaFiscal.update({ where: { empresaId: "e1" }, data: { recebidasBuscaEm: antes } });
    const ruim = nota(600, { dia: "2026-12-21" });
    pn.notas[CNPJ_E1].push(ruim, nota(601, { dia: "2026-12-21" }));
    pn.falhaBaixar = [ruim.id];
    const total = await prisma.notaRecebida.count({ where: { empresaId: "e1" } });
    let r = await srv.buscarRecebidas("e1", { agora: AGORA });
    expect(r).toMatchObject({ ok: true, novas: 1, incompleta: true });
    expect(await prisma.notaRecebida.count({ where: { empresaId: "e1" } })).toBe(total + 1);
    const f = await fiscal();
    expect(f.recebidasBuscaEm).toEqual(antes);
    expect(f.recebidasErro).toBe("1 nota não baixou (Arquivo da nota indisponível). A próxima busca tenta de novo.");

    // o PlugNotas volta a entregar: entra, a data avança e o aviso some
    pn.falhaBaixar = [];
    r = await srv.buscarRecebidas("e1", { agora: AGORA });
    expect(r).toMatchObject({ ok: true, novas: 1 });
    expect(await prisma.notaRecebida.count({ where: { empresaId: "e1" } })).toBe(total + 2);
    expect(await fiscal()).toMatchObject({ recebidasErro: null, recebidasBuscaEm: AGORA });
    // desfaz: as duas notas deste teste saem (os testes seguintes contam 31)
    await prisma.notaRecebida.deleteMany({ where: { empresaId: "e1", plugnotasId: { in: [ruim.id, pn.notas[CNPJ_E1].at(-1)!.id] } } });
    pn.notas[CNPJ_E1] = pn.notas[CNPJ_E1].slice(0, -2);
  });

  it("todas as notas novas falham no download: é a busca (token, certificado), erro como antes e nada avança", async () => {
    const antes = new Date("2026-12-20T15:00:00Z");
    await prisma.empresaFiscal.update({ where: { empresaId: "e1" }, data: { recebidasBuscaEm: antes } });
    const a = nota(610, { dia: "2026-12-21" }), b = nota(611, { dia: "2026-12-21" });
    pn.notas[CNPJ_E1].push(a, b);
    pn.falhaBaixar = [a.id, b.id];
    const r = await srv.buscarRecebidas("e1", { agora: AGORA });
    expect(r).toMatchObject({ ok: false, motivo: "plugnotas", erro: "Arquivo da nota indisponível" });
    expect(await fiscal()).toMatchObject({ recebidasBuscaEm: antes, recebidasErro: "Arquivo da nota indisponível" });
    pn.falhaBaixar = [];
    pn.notas[CNPJ_E1] = pn.notas[CNPJ_E1].filter((n) => n !== a && n !== b);
  });

  it("botão: não repete antes de 1 minuto; pede Financeiro › Fiscal; erro do PlugNotas gravado e devolvido (502)", async () => {
    await prisma.empresaFiscal.update({ where: { empresaId: "e1" }, data: { recebidasBuscaEm: new Date() } });
    logar(SO_VER);
    expect((await chamar("fiscal/recebidas/atualizar", "POST")).status).toBe(403); // acesso 22/12, ponto 10
    logar();
    let r = await chamar("fiscal/recebidas/atualizar", "POST");
    expect([r.status, r.json.motivo]).toEqual([200, "cedo"]);
    expect(pn.chamadas).toEqual([]);

    await prisma.empresaFiscal.update({ where: { empresaId: "e1" }, data: { recebidasBuscaEm: new Date(Date.now() - 5 * 60_000) } });
    pn.falhaListar = { status: 500, msg: "Serviço indisponível no momento" };
    r = await chamar("fiscal/recebidas/atualizar", "POST");
    expect([r.status, r.json.ok, r.json.motivo, r.json.erro]).toEqual([502, false, "plugnotas", "Serviço indisponível no momento"]);
    expect(await fiscal()).toMatchObject({ recebidasErro: "Serviço indisponível no momento" });

    // PlugNotas recusa o certificado: motivo "certificado" e a tela passa a mostrar o aviso de recusado
    pn.falhaListar = { status: 400, msg: "Certificado digital inválido para a empresa" };
    r = await chamar("fiscal/recebidas/atualizar", "POST");
    expect([r.status, r.json.motivo]).toEqual([409, "certificado"]);
    const tela = await srv.carregarRecebidas("e1", {});
    expect(tela.busca.aviso).toMatchObject({ tipo: "recusado", bloqueia: true });

    // deu certo de novo: limpa o erro
    pn.falhaListar = null;
    r = await chamar("fiscal/recebidas/atualizar", "POST");
    expect([r.status, r.json.ok]).toEqual([200, true]);
    expect(await fiscal()).toMatchObject({ recebidasErro: null });

    // ligar a busca exige Financeiro › Fiscal; técnico não chega em nenhuma rota
    logar(SO_VER);
    expect((await chamar("fiscal/recebidas/ativar", "POST")).status).toBe(403);
    logar(PRESETS.TECNICO, "e1", "TECNICO");
    const id = (await doBanco())[0].id;
    for (const [rota, m, params] of [
      ["fiscal/recebidas/ativar", "POST", {}], ["fiscal/recebidas/atualizar", "POST", {}], ["fiscal/recebidas/[id]/arquivo", "GET", { id }],
    ] as const) {
      expect((await chamar(rota, m, { params })).status).toBe(403);
    }
  });

  it("módulo NFS-e desligado: Atualizar lista e Ligar a busca recusam (403) e não chamam o PlugNotas", async () => {
    // Varredura 22/12: a tela pedia o módulo, a rota só o Financeiro
    await prisma.empresaFiscal.update({ where: { empresaId: "e1" }, data: { recebidasBuscaEm: new Date(Date.now() - 5 * 60_000) } });
    await prisma.empresaModulo.create({ data: { empresaId: "e1", modulo: "fiscal", ativo: false } });
    const { esquecerModulos } = await import("@/lib/modulos/servidor");
    esquecerModulos("e1");
    logar(PRESETS.ADMINISTRADOR, "e1", "ADMIN");
    pn.chamadas = [];
    expect((await chamar("fiscal/recebidas/atualizar", "POST")).status).toBe(403);
    expect((await chamar("fiscal/recebidas/ativar", "POST")).status).toBe(403);
    expect(pn.chamadas).toEqual([]);
    await prisma.empresaModulo.deleteMany({ where: { empresaId: "e1", modulo: "fiscal" } });
    esquecerModulos("e1");
  });

  it("certificado vencido (como o da Termofrio): não chama o PlugNotas, grava o motivo e a tela mostra o passo", async () => {
    await prisma.empresaFiscal.update({ where: { empresaId: "e1" }, data: { certificadoValidoAte: new Date("2026-11-30T12:00:00Z"), recebidasBuscaEm: null } });
    const r = await srv.buscarRecebidas("e1", { agora: AGORA });
    expect(r).toMatchObject({ ok: false, motivo: "certificado", erro: "Certificado A1 vencido em 30/11/2026." });
    expect(pn.chamadas).toEqual([]);
    expect(await fiscal()).toMatchObject({ recebidasErro: "Certificado A1 vencido em 30/11/2026." });
    const tela = await srv.carregarRecebidas("e1", { periodo: "todos" }, AGORA);
    expect(tela.busca.aviso).toMatchObject({ tipo: "vencido", titulo: "Certificado A1 vencido em 30/11/2026", bloqueia: true });
    expect(tela.busca.aviso!.passo).toContain("Dados fiscais");
    // a lista continua lá
    expect(tela.total).toBe(31);
    // ligar de novo também é recusado com o passo
    const a = await chamar("fiscal/recebidas/ativar", "POST");
    expect(a.status).toBe(409);
    expect(a.json.erro).toContain("Certificado A1 vencido em 30/11/2026");
    expect(pn.chamadas).toEqual([]);
    await prisma.empresaFiscal.update({ where: { empresaId: "e1" }, data: { certificadoValidoAte: new Date("2027-10-01T00:00:00Z"), recebidasErro: null } });
  });

  it("rotina diária: todas as empresas com a busca ligada; cron só com o segredo", async () => {
    await prisma.empresaFiscal.update({ where: { empresaId: "e2" }, data: { recebidasAtiva: true } });
    await prisma.empresaFiscal.update({ where: { empresaId: "e1" }, data: { recebidasBuscaEm: new Date("2026-12-20T15:00:00Z") } });
    pn.notas[CNPJ_E2] = [{ ...nota(700, { dia: "2026-12-15", tomadorCnpj: CNPJ_E2 }), id: "pn-e2-700" }];
    const r = await srv.buscarRecebidasDeTodas(AGORA);
    expect(r).toEqual({ empresas: 2, novas: 1, comErro: 0 });
    expect(await prisma.notaRecebida.count({ where: { empresaId: "e2" } })).toBe(1);
    expect(await prisma.notaRecebida.count({ where: { empresaId: "e3" } })).toBe(0);

    process.env.CRON_SECRET = "segredo-do-cron-de-teste";
    expect((await chamar("cron/notas-recebidas", "GET")).status).toBe(401);
    expect((await chamar("cron/notas-recebidas", "GET", { headers: { authorization: "Bearer errado" } })).status).toBe(401);
    const ok = await chamar("cron/notas-recebidas", "GET", { headers: { authorization: "Bearer segredo-do-cron-de-teste" } });
    expect([ok.status, ok.json.ok, ok.json.empresas]).toEqual([200, true, 2]);
    delete process.env.CRON_SECRET;
  });

  it("caçada FC-1: empresa desativada ou com o módulo NFS-e desligado não busca (nem chama o PlugNotas)", async () => {
    const { esquecerModulos } = await import("@/lib/modulos/servidor");
    pn.notas[CNPJ_E2] = [{ ...nota(701, { dia: "2026-12-16", tomadorCnpj: CNPJ_E2 }), id: "pn-e2-701" }];
    await prisma.empresa.update({ where: { id: "e2" }, data: { ativo: false } });
    await prisma.empresaModulo.create({ data: { empresaId: "e1", modulo: "fiscal", ativo: false } });
    esquecerModulos("e1");
    pn.chamadas.length = 0;
    const r = await srv.buscarRecebidasDeTodas(AGORA);
    expect(r.novas).toBe(0);
    expect(pn.chamadas).toEqual([]);
    expect(await prisma.notaRecebida.count({ where: { empresaId: "e2", numero: "701" } })).toBe(0);
    await prisma.empresa.update({ where: { id: "e2" }, data: { ativo: true } });
    await prisma.empresaModulo.deleteMany({ where: { empresaId: "e1", modulo: "fiscal" } });
    esquecerModulos("e1");
  });

  it("tela e arquivos: cada empresa só vê e baixa as próprias notas; filtros por período, busca e situação", async () => {
    const e1 = await srv.carregarRecebidas("e1", { periodo: "todos" }, AGORA);
    expect(e1.total).toBe(31);
    expect(e1.notas.every((n) => n.emitenteNome.startsWith("Fornecedor"))).toBe(true);
    // PR2: as autorizadas viram conta a pagar sozinhas quando são do mês da ativação em diante (aqui a ativação usa o
    // relógio de verdade: o detalhe fica em notas-recebidas-lancar-pg); a cancelada fica sempre "A informar"
    expect(e1.resumo.A_INFORMAR.q + e1.resumo.IMPORTADA.q).toBe(31);
    expect(e1.resumo.A_INFORMAR.q).toBeGreaterThanOrEqual(1);
    expect((await srv.carregarRecebidas("e1", { periodo: "todos", q: "Fornecedor 200" }, AGORA)).notas[0]).toMatchObject({ cancelada: true, situacaoLabel: "A informar", serie: "900", temXml: true, temPdf: true });
    expect((await srv.carregarRecebidas("e1", { periodo: "todos", q: "Fornecedor 200" }, AGORA)).total).toBe(1);
    expect((await srv.carregarRecebidas("e1", { periodo: "todos", situacao: "VINCULADA" }, AGORA)).total).toBe(0);
    // "%" e "_" são texto, não curinga
    expect((await srv.carregarRecebidas("e1", { periodo: "todos", q: "%" }, AGORA)).total).toBe(0);
    expect((await srv.carregarRecebidas("e1", { periodo: "todos", q: "Fornecedor_2" }, AGORA)).total).toBe(0);
    // o período é o da emissão (o XML de teste é de 10/12/2026)
    expect((await srv.carregarRecebidas("e1", { de: "2026-11-01", ate: "2026-11-30" }, AGORA)).total).toBe(0);
    const e2 = await srv.carregarRecebidas("e2", { periodo: "todos" }, AGORA);
    expect(e2.notas.map((n) => n.numero)).toEqual(["700"]);

    const daE1 = (await doBanco("e1")).find((n: any) => n.numero === "200");
    let r = await chamar("fiscal/recebidas/[id]/arquivo", "GET", { params: { id: daE1.id }, query: "?tipo=xml" });
    expect(r.status).toBe(200);
    expect(r.headers.get("content-type")).toBe("application/xml");
    expect(r.headers.get("content-disposition")).toBe('attachment; filename="nfse-900-200.xml"');
    expect(r.texto).toContain(`NFS${chave(200)}`);
    r = await chamar("fiscal/recebidas/[id]/arquivo", "GET", { params: { id: daE1.id }, query: "?tipo=pdf" });
    expect([r.status, r.headers.get("content-type"), r.texto]).toEqual([200, "application/pdf", "%PDF-falso pn-200"]);

    // a outra empresa não acha a nota (404) nem pelo id
    logar(FISCAL, "e2");
    for (const tipo of ["xml", "pdf"]) {
      r = await chamar("fiscal/recebidas/[id]/arquivo", "GET", { params: { id: daE1.id }, query: `?tipo=${tipo}` });
      expect([r.status, r.json.erro]).toEqual([404, "Nota não encontrada. Atualize a página."]);
    }
  });
});
