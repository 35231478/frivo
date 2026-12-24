/**
 * TELA INICIAL (anotações 02/12) com o Prisma real num PostgreSQL real (schema descartável via `prisma db push`):
 *  - /inicio lê a escolha da EMPRESA da sessão e a preferência do PRÓPRIO usuário (multiempresa: a escolha de uma
 *    empresa não vale na outra; a preferência de um usuário não vale para o vizinho);
 *  - sem a linha de configurações: o padrão (Calendário); sem permissão de calendário: /dashboard; app de campo;
 *  - módulo desligado na empresa (tabela empresa_modulos) tira a tela;
 *  - PUT /api/configuracoes/tela-inicial: 401 sem sessão, 403 sem Configurações › gerenciar, 400 fora do catálogo,
 *    grava só na empresa da sessão;
 *  - GET/PUT /api/preferencias/inicio: só a do usuário da sessão, só opção do catálogo que ele pode ver, null volta ao
 *    padrão (a linha sai); o GET diz o que "o padrão da empresa" abre para ele.
 * Dados fictícios. Pula sem PG_TESTE_URL.
 *   PG_TESTE_URL=postgresql://postgres:postgres@localhost:5432/postgres npx vitest run tests/unit/tela-inicial-pg
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { HREF_IMPLANTACAO } from "@/lib/implantacao/etapas";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { PRESETS, montarPermissoes, permissoesTotais, type Permissoes } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_tela_inicial_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
// redirect() do Next lança: aqui o erro carrega o destino, para o teste ler
vi.mock("next/navigation", () => ({ redirect: (url: string) => { throw Object.assign(new Error("NEXT_REDIRECT"), { url }); } }));

const USUARIOS: Record<string, { empresaId: string; role: string; permissoes: Permissoes; tecnicoId?: string | null }> = {
  admin1: { empresaId: "e1", role: "ADMIN", permissoes: permissoesTotais() },
  oper1: { empresaId: "e1", role: "OPERADOR", permissoes: montarPermissoes({ calendario: ["visualizar"], ordens: ["visualizar"], estoque: ["visualizar"] }) },
  semcal1: { empresaId: "e1", role: "OPERADOR", permissoes: montarPermissoes({ ordens: ["visualizar"], clientes: ["visualizar"] }) },
  tec1: { empresaId: "e1", role: "TECNICO", permissoes: PRESETS.TECNICO, tecnicoId: "t1" },
  admin2: { empresaId: "e2", role: "ADMIN", permissoes: permissoesTotais() },
  oper2: { empresaId: "e2", role: "OPERADOR", permissoes: montarPermissoes({ calendario: ["visualizar"], ordens: ["visualizar"] }) },
};
const como = (id: string | null) => {
  const u = id ? USUARIOS[id] : null;
  sessao.atual = u ? { user: { id, name: id, email: `${id}@ficticio.test`, empresaNome: "Empresa Fictícia", tecnicoId: null, ...u } } : null;
};

/** Para onde /inicio manda quem está na sessão */
async function inicio(): Promise<string> {
  const { default: pagina } = await import("@/app/inicio/page");
  try { await pagina(); } catch (e: any) { if (e?.url) return e.url; throw e; }
  throw new Error("/inicio não redirecionou");
}

async function config(metodo: "GET" | "PUT", corpo?: unknown) {
  const mod = await import("@/app/api/configuracoes/tela-inicial/route");
  const req = new NextRequest("http://localhost/api/configuracoes/tela-inicial", { method: metodo, headers: { "Content-Type": "application/json" }, ...(corpo !== undefined && { body: typeof corpo === "string" ? corpo : JSON.stringify(corpo) }) });
  const res = metodo === "GET" ? await mod.GET() : await mod.PUT(req);
  return { status: res.status, json: await res.json() };
}

async function pref(metodo: "GET" | "PUT", corpo?: unknown, chave = "inicio") {
  const mod = await import("@/app/api/preferencias/[chave]/route");
  const req = new NextRequest(`http://localhost/api/preferencias/${chave}`, { method: metodo, headers: { "Content-Type": "application/json" }, ...(corpo !== undefined && { body: typeof corpo === "string" ? corpo : JSON.stringify(corpo) }) });
  const res = await mod[metodo](req, { params: Promise.resolve({ chave }) });
  return { status: res.status, json: await res.json() };
}

describe.skipIf(!URL_PG)("tela inicial (PostgreSQL real)", () => {
  let prisma: any;
  let esquecerModulos: (e?: string) => void;
  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe",
    });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    ({ esquecerModulos } = await import("@/lib/modulos/servidor"));
    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Refrigeração Exemplo (fictícia)", cnpj: "11111111000191", email: "e1@ficticio.test" },
      { id: "e2", nome: "Clima Modelo (fictícia)", cnpj: "22222222000191", email: "e2@ficticio.test" },
    ] });
    await prisma.usuario.createMany({ data: Object.entries(USUARIOS).map(([id, u]) => ({ id, empresaId: u.empresaId, nome: id, email: `${id}@ficticio.test`, senha: "x", role: u.role })) });
    // As duas empresas já trabalham no Frivo (têm OS e são de antes dos Primeiros passos): a Implantação não passa na
    // frente (QA-05, no fim do arquivo) e a empresa nova tem o caso dela
    await prisma.empresa.updateMany({ data: { criadoEm: new Date("2026-06-01T12:00:00Z") } });
    for (const e of ["e1", "e2"]) {
      await prisma.cliente.create({ data: { id: `c-${e}`, empresaId: e, nome: "Cliente Fictício", cpfCnpj: `cpf-${e}` } });
      await prisma.unidade.create({ data: { id: `un-${e}`, empresaId: e, clienteId: `c-${e}`, nome: "Principal" } });
      await prisma.ordemServico.create({ data: { id: `os-${e}`, empresaId: e, numero: "OS-1", clienteId: `c-${e}`, unidadeId: `un-${e}`, criadoPorId: `admin${e.slice(1)}`, descricao: "Manutenção" } });
    }
  }, 120_000);
  afterAll(async () => {
    await prisma?.$disconnect();
    if (URL_PG) execFileSync("psql", [URL_PG, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });
  beforeEach(async () => {
    await prisma.preferenciaUsuario.deleteMany();
    await prisma.configuracao.deleteMany();
    await prisma.empresaModulo.deleteMany();
    esquecerModulos();
  });

  describe("/inicio", () => {
    it("empresa sem a linha de configurações: Calendário no escritório, Meu dia no app; sem calendário → /dashboard", async () => {
      como("admin1"); expect(await inicio()).toBe("/calendario");
      como("oper1"); expect(await inicio()).toBe("/calendario");
      como("semcal1"); expect(await inicio()).toBe("/dashboard");
      como("tec1"); expect(await inicio()).toBe("/tecnico");
    });

    it("QA-05: empresa começando (sem OS, implantação aberta) leva quem configura à Implantação; os outros e a escolha pessoal seguem", async () => {
      await prisma.ordemServico.delete({ where: { id: "os-e1" } });
      // Criada antes dos Primeiros passos (lib/implantacao/primeiros-passos): a Implantação, como sempre foi
      await prisma.empresa.update({ where: { id: "e1" }, data: { criadoEm: new Date("2026-06-01T12:00:00Z") } });
      try {
        como("admin1"); expect(await inicio()).toBe(HREF_IMPLANTACAO);
        // quem não configura a empresa não tem o que fazer na Implantação: a tela inicial de sempre
        como("oper1"); expect(await inicio()).toBe("/calendario");
        como("tec1"); expect(await inicio()).toBe("/tecnico");
        // a escolha pessoal vale mais
        await prisma.preferenciaUsuario.create({ data: { usuarioId: "admin1", chave: "inicio", valor: { escritorio: "ordens" } } });
        como("admin1"); expect(await inicio()).toBe("/ordens");
        await prisma.preferenciaUsuario.deleteMany();
        // empresa criada agora: o Início, com os Primeiros passos; quem os fecha volta à tela inicial de sempre
        await prisma.empresa.update({ where: { id: "e1" }, data: { criadoEm: new Date("2026-12-24T12:00:00Z") } });
        como("admin1"); expect(await inicio()).toBe("/dashboard");
        como("oper1"); expect(await inicio()).toBe("/calendario");
        await prisma.preferenciaUsuario.create({ data: { usuarioId: "admin1", chave: "primeirosPassos", valor: { fechado: true } } });
        como("admin1"); expect(await inicio()).toBe("/calendario");
        await prisma.preferenciaUsuario.deleteMany();
        // a tela que a empresa escolheu vale mais que os Primeiros passos
        await prisma.configuracao.create({ data: { empresaId: "e1", telaInicialEscritorio: "pendencias" } });
        como("admin1"); expect(await inicio()).toBe("/pendencias");
        // a outra empresa (com OS) não muda
        como("admin2"); expect(await inicio()).toBe("/calendario");
      } finally {
        await prisma.ordemServico.create({ data: { id: "os-e1", empresaId: "e1", numero: "OS-1", clienteId: "c-e1", unidadeId: "un-e1", criadoPorId: "admin1", descricao: "Manutenção" } });
        await prisma.empresa.update({ where: { id: "e1" }, data: { criadoEm: new Date("2026-06-01T12:00:00Z") } });
      }
    });

    it("a escolha de uma empresa não vale na outra (multiempresa)", async () => {
      await prisma.configuracao.create({ data: { empresaId: "e1", telaInicialEscritorio: "pendencias", telaInicialCampo: "agenda" } });
      como("admin1"); expect(await inicio()).toBe("/pendencias");
      como("tec1"); expect(await inicio()).toBe("/tecnico?ver=agenda");
      como("admin2"); expect(await inicio()).toBe("/calendario");
      await prisma.configuracao.create({ data: { empresaId: "e2", telaInicialEscritorio: "dashboard" } });
      como("oper2"); expect(await inicio()).toBe("/dashboard");
      como("oper1"); expect(await inicio()).toBe("/pendencias");
    });

    it("a preferência é do próprio usuário: vale para ele, não para o vizinho da mesma empresa", async () => {
      await prisma.preferenciaUsuario.create({ data: { usuarioId: "oper1", chave: "inicio", valor: { escritorio: "ordens" } } });
      como("oper1"); expect(await inicio()).toBe("/ordens");
      como("admin1"); expect(await inicio()).toBe("/calendario");
      // preferência torta (gravada por fora): ignorada
      await prisma.preferenciaUsuario.create({ data: { usuarioId: "admin1", chave: "inicio", valor: { escritorio: "/admin" } } });
      expect(await inicio()).toBe("/calendario");
    });

    it("módulo desligado na empresa: a tela dele não abre (cai na da empresa ou na de sempre)", async () => {
      await prisma.configuracao.create({ data: { empresaId: "e1", telaInicialEscritorio: "estoque" } });
      como("oper1"); expect(await inicio()).toBe("/estoque");
      await prisma.empresaModulo.create({ data: { empresaId: "e1", modulo: "estoque", ativo: false } });
      esquecerModulos("e1");
      expect(await inicio()).toBe("/dashboard");
      await prisma.preferenciaUsuario.create({ data: { usuarioId: "oper1", chave: "inicio", valor: { escritorio: "calendario" } } });
      expect(await inicio()).toBe("/calendario");
    });

    it("sem sessão: /sessao-encerrada (o middleware já manda ao login antes)", async () => {
      como(null); expect(await inicio()).toBe("/sessao-encerrada");
    });
  });

  describe("PUT /api/configuracoes/tela-inicial", () => {
    it("401 sem sessão; 403 sem Configurações › gerenciar (nada gravado)", async () => {
      como(null);
      expect((await config("PUT", { escritorio: "dashboard", campo: "agenda" })).status).toBe(401);
      como("oper1");
      expect((await config("PUT", { escritorio: "dashboard", campo: "agenda" })).status).toBe(403);
      expect((await config("GET")).status).toBe(403);
      expect(await prisma.configuracao.count()).toBe(0);
    });

    it("400 fora do catálogo (ou corpo torto), sem gravar", async () => {
      como("admin1");
      for (const ruim of [{ escritorio: "admin", campo: "agenda" }, { escritorio: "dashboard", campo: "calendario" }, { escritorio: "dashboard" }, "{nao-json"]) {
        const r = await config("PUT", ruim);
        expect(r.status, JSON.stringify(ruim)).toBe(400);
        expect(r.json.erro).toBeTruthy();
      }
      expect(await prisma.configuracao.count()).toBe(0);
    });

    it("grava só na empresa da sessão; o GET devolve; /inicio passa a usar", async () => {
      como("admin2");
      expect(await config("GET")).toEqual({ status: 200, json: { escritorio: "calendario", campo: "meu-dia" } });
      expect(await config("PUT", { escritorio: "ordens", campo: "agenda" })).toEqual({ status: 200, json: { escritorio: "ordens", campo: "agenda" } });
      expect(await config("GET")).toEqual({ status: 200, json: { escritorio: "ordens", campo: "agenda" } });
      expect(await prisma.configuracao.findMany({ select: { empresaId: true, telaInicialEscritorio: true, telaInicialCampo: true } }))
        .toEqual([{ empresaId: "e2", telaInicialEscritorio: "ordens", telaInicialCampo: "agenda" }]);
      como("oper2"); expect(await inicio()).toBe("/ordens");
      como("oper1"); expect(await inicio()).toBe("/calendario");
      // de novo: atualiza a mesma linha
      como("admin2"); await config("PUT", { escritorio: "dashboard", campo: "meu-dia" });
      expect(await prisma.configuracao.count()).toBe(1);
    });

    it("a tela geral de Configurações (que manda a configuração INTEIRA de volta) continua salvando e não mexe na tela inicial", async () => {
      como("admin2");
      await config("PUT", { escritorio: "ordens", campo: "agenda" });
      const geral = await import("@/app/api/configuracoes/route");
      const atual = await (await geral.GET()).json();
      expect([atual.telaInicialEscritorio, atual.telaInicialCampo]).toEqual(["ordens", "agenda"]);
      const req = new NextRequest("http://localhost/api/configuracoes", {
        method: "PUT", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...atual, telaInicialEscritorio: "dashboard", telaInicialCampo: "meu-dia" }),
      });
      const r = await geral.PUT(req);
      expect(r.status).toBe(200);
      expect(await config("GET")).toEqual({ status: 200, json: { escritorio: "ordens", campo: "agenda" } });
    });
  });

  describe("GET/PUT /api/preferencias/inicio", () => {
    it("401 sem sessão", async () => {
      como(null);
      expect((await pref("GET")).status).toBe(401);
      expect((await pref("PUT", { escritorio: "ordens" })).status).toBe(401);
    });

    it("GET: o contexto, as opções que ele vê e o que o padrão da empresa abre para ele", async () => {
      como("oper1");
      expect((await pref("GET")).json).toEqual({
        chave: "inicio", valor: {}, contexto: "escritorio",
        opcoes: [
          { id: "calendario", rotulo: "Agenda", descricao: expect.any(String) },
          { id: "dashboard", rotulo: "Início", descricao: expect.any(String) },
          { id: "pendencias", rotulo: "Pendências", descricao: expect.any(String) },
          { id: "ordens", rotulo: "Ordens de serviço", descricao: expect.any(String) },
          { id: "estoque", rotulo: "Situação de estoque", descricao: expect.any(String) },
        ],
        padraoEmpresa: { id: "calendario", rotulo: "Agenda" },
      });
      como("semcal1");
      expect((await pref("GET")).json.padraoEmpresa).toEqual({ id: "dashboard", rotulo: "Início" });
      como("tec1");
      const t = (await pref("GET")).json;
      expect([t.contexto, t.opcoes.map((o: any) => o.id), t.padraoEmpresa.id]).toEqual(["campo", ["meu-dia", "agenda"], "meu-dia"]);
    });

    it("PUT grava só a do usuário da sessão; null volta ao padrão e a linha sai", async () => {
      como("oper1");
      const r = await pref("PUT", { escritorio: "ordens" });
      expect([r.status, r.json.valor]).toEqual([200, { escritorio: "ordens" }]);
      expect(await prisma.preferenciaUsuario.findMany({ select: { usuarioId: true, chave: true, valor: true } }))
        .toEqual([{ usuarioId: "oper1", chave: "inicio", valor: { escritorio: "ordens" } }]);
      como("admin1");
      expect((await pref("GET")).json.valor).toEqual({});
      como("oper1");
      expect((await pref("PUT", { escritorio: null })).json.valor).toEqual({});
      expect(await prisma.preferenciaUsuario.count()).toBe(0);
    });

    it("400: fora do catálogo, do outro contexto, ou tela que ele não pode ver (nada gravado)", async () => {
      como("semcal1");
      for (const ruim of [{ escritorio: "admin" }, { escritorio: "meu-dia" }, { campo: "calendario" }, {}, { escritorio: "ordens", usuarioId: "oper1" }, "{x"]) {
        expect((await pref("PUT", ruim)).status, JSON.stringify(ruim)).toBe(400);
      }
      const r = await pref("PUT", { escritorio: "calendario" });
      expect([r.status, r.json.erro]).toEqual([400, "Agenda não está disponível para o seu perfil de acesso."]);
      expect(await prisma.preferenciaUsuario.count()).toBe(0);
    });

    it("as preferências de tabela continuam como antes (a mesma rota)", async () => {
      como("oper1");
      expect((await pref("PUT", { larguras: { nome: 200 } }, "tabela:ordens")).status).toBe(200);
      expect((await pref("GET", undefined, "tabela:ordens")).json).toEqual({ chave: "tabela:ordens", valor: { larguras: { nome: 200 } } });
      expect((await pref("PUT", { escritorio: "ordens" }, "inicio:x")).status).toBe(400);
    });
  });
});
