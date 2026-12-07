/**
 * Varredura de profissionalização (operacional), grupo Colaboradores e equipes — PostgreSQL real:
 *  - a ficha (/colaboradores/[id]/editar) entrega ao formulário só os campos dele: banco, PIX, titular, PIS, CTPS,
 *    filiação, salário, assinatura e GPS ficam fora, mesmo gravados;
 *  - GET /api/tecnicos e GET /api/equipes: a foto vai como endereço (/api/tecnicos/:id/avatar?v=), nunca o base64;
 *    quem não tem foto vem com null;
 *  - "sem notificação" de um colaborador só: a mesma resposta da empresa inteira, filtrada; outra empresa não entra.
 *   PG_TESTE_URL="postgresql://postgres:postgres@localhost:5432/postgres" npx vitest run tests/unit/varredura-colaboradores-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { isValidElement, type ReactElement } from "react";
import { NextRequest } from "next/server";
import { permissoesTotais } from "@/lib/permissoes";
import { FORA_DA_FICHA } from "@/lib/colaborador/ficha";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_varredura_colab_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
vi.setConfig({ testTimeout: 60_000 });

const h = vi.hoisted(() => ({ sessao: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => h.sessao) }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: () => {} }));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => { throw new Error(`REDIRECT ${url}`); },
  notFound: () => { throw new Error("NOT_FOUND"); },
}));

const FOTO = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
const como = (empresaId = "e1") => { h.sessao = { user: { id: "u1", empresaId, role: "ADMIN", empresaNome: "Clima", permissoes: permissoesTotais() } }; };

async function get(mod: string) {
  const m = await import(/* @vite-ignore */ `@/app/api/${mod}/route`);
  const r: Response = await m.GET(new NextRequest(`http://localhost/api/${mod}`));
  return { status: r.status, json: await r.json() };
}

/** Acha, na árvore devolvida pela página, as props do primeiro elemento com esse nome de componente. */
function propsDe(no: unknown, nome: string): Record<string, any> | null {
  if (Array.isArray(no)) { for (const x of no) { const p = propsDe(x, nome); if (p) return p; } return null; }
  if (!isValidElement(no)) return null;
  const el = no as ReactElement<Record<string, any>>;
  const tipo = el.type as { name?: string } | string;
  if (typeof tipo !== "string" && tipo?.name === nome) return el.props;
  return propsDe(el.props?.children, nome) ?? propsDe(el.props?.actions, nome);
}

describe.skipIf(!URL_PG)("colaboradores e equipes: ficha enxuta e foto por endereço (PostgreSQL real)", () => {
  let prisma: any;

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=8`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await prisma.empresa.createMany({ data: [{ id: "e1", nome: "Clima", cnpj: "1", email: "e@x.com" }, { id: "e2", nome: "Outra", cnpj: "2", email: "o@x.com" }] });
    await prisma.configuracao.createMany({ data: [{ empresaId: "e1" }, { empresaId: "e2" }] });
    await prisma.tecnico.createMany({ data: [
      {
        id: "tJoao", empresaId: "e1", nome: "João", cpf: "1", telefone: "1", email: "joao@x.com", avatar: FOTO,
        banco: "001", agencia: "1234", conta: "99999-9", pixChave: "joao@pix.com", pixTipo: "EMAIL", titularNome: "João", titularDocumento: "11144477735",
        pis: "12345678900", ctpsNumero: "1234567", nomeMae: "Maria", salario: 3500, latitude: -22.9, longitude: -47.06,
        assinaturaUrl: FOTO, jornadaEntrada: "08:00", jornadaSaida: "17:00", jornadaDias: ["SEG"],
      },
      { id: "tBia", empresaId: "e1", nome: "Bia", cpf: "2", telefone: "2" },
      { id: "tOutro", empresaId: "e2", nome: "Outro", cpf: "3", telefone: "3", avatar: FOTO },
    ] });
    await prisma.equipe.create({ data: { id: "eqA", empresaId: "e1", nome: "Alfa", liderId: "tJoao", membros: { connect: [{ id: "tJoao" }, { id: "tBia" }] } } });
  }, 180_000);
  afterAll(async () => {
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  it("a ficha entrega ao formulário só os campos dele (nada de banco, PIX, admissão, salário, assinatura ou GPS)", async () => {
    como();
    const { default: Pagina } = await import("@/app/(dashboard)/colaboradores/[id]/editar/page");
    const arvore = await Pagina({ params: Promise.resolve({ id: "tJoao" }) });
    const props = propsDe(arvore, "ColaboradorForm");
    expect(props).toBeTruthy();
    const dados = props!.initialData as Record<string, unknown>;
    for (const campo of FORA_DA_FICHA) expect(dados, campo).not.toHaveProperty(campo);
    expect(JSON.stringify(dados)).not.toContain("joao@pix.com");
    expect(JSON.stringify(dados)).not.toContain("99999-9");
    expect(dados).toMatchObject({ id: "tJoao", nome: "João", cpf: "1", jornadaEntrada: "08:00", ativo: true });
    expect(dados.avatar).toBe(FOTO); // a foto da própria ficha continua (é editada ali)
  });

  it("a ficha de outra empresa não abre", async () => {
    como("e2");
    const { default: Pagina } = await import("@/app/(dashboard)/colaboradores/[id]/editar/page");
    await expect(Pagina({ params: Promise.resolve({ id: "tJoao" }) })).rejects.toThrow("NOT_FOUND");
  });

  it("GET /api/tecnicos: a foto vem como endereço; sem foto, null; nunca o base64", async () => {
    como();
    const { status, json } = await get("tecnicos");
    expect(status).toBe(200);
    const joao = json.find((t: any) => t.id === "tJoao");
    const bia = json.find((t: any) => t.id === "tBia");
    expect(joao.avatar).toMatch(/^\/api\/tecnicos\/tJoao\/avatar\?v=\d+$/);
    expect(bia.avatar).toBeNull();
    expect(JSON.stringify(json)).not.toContain("base64");
    expect(json.map((t: any) => t.id)).not.toContain("tOutro");
    expect(joao).not.toHaveProperty("atualizadoEm");
  });

  it("GET /api/equipes: líder e membros com a foto como endereço", async () => {
    como();
    const { status, json } = await get("equipes");
    expect(status).toBe(200);
    const alfa = json.find((e: any) => e.id === "eqA");
    expect(alfa.lider.avatar).toMatch(/^\/api\/tecnicos\/tJoao\/avatar\?v=\d+$/);
    const porId = Object.fromEntries(alfa.membros.map((m: any) => [m.id, m.avatar]));
    expect(porId.tJoao).toMatch(/^\/api\/tecnicos\/tJoao\/avatar/);
    expect(porId.tBia).toBeNull();
    expect(JSON.stringify(json)).not.toContain("base64");
  });

  it("o endereço da foto devolve a imagem (o mesmo que a lista de colaboradores já usava)", async () => {
    como();
    const { GET } = await import("@/app/api/tecnicos/[id]/avatar/route");
    const r: Response = await GET(new NextRequest("http://localhost/x"), { params: Promise.resolve({ id: "tJoao" }) });
    expect(r.status).toBe(200);
    expect(r.headers.get("content-type")).toContain("image/png");
  });

  it("sem notificação de um colaborador só: filtra pelo id e não cruza empresa", async () => {
    const { colaboradoresSemNotificacao } = await import("@/lib/push/sem-notificacoes-server");
    // sem chaves de push no servidor, ninguém é apontado: a ficha não mostra o aviso
    expect(await colaboradoresSemNotificacao("e1", new Date(), "tJoao")).toEqual([]);
    Object.assign(process.env, { VAPID_PUBLIC_KEY: "BPublicaFicticia", VAPID_PRIVATE_KEY: "privadaFicticia", VAPID_SUBJECT: "mailto:contato@exemplo.com" });
    try {
      await prisma.configuracao.update({ where: { empresaId: "e1" }, data: { appPushRegras: { OS_NOVA: "OBRIGATORIO" } } });
      await prisma.configuracao.update({ where: { empresaId: "e2" }, data: { appPushRegras: { OS_NOVA: "OBRIGATORIO" } } });
      await prisma.usuario.createMany({ data: [
        { id: "uJoao", empresaId: "e1", nome: "João", email: "joao@x.com", senha: "x", role: "TECNICO" },
        { id: "uBia", empresaId: "e1", nome: "Bia", email: "bia@x.com", senha: "x", role: "TECNICO" },
      ] });
      await prisma.tecnico.update({ where: { id: "tBia" }, data: { email: "bia@x.com" } });
      const todos = await colaboradoresSemNotificacao("e1");
      expect(todos.map((x) => x.tecnicoId).sort()).toEqual(["tBia", "tJoao"]);
      const so = await colaboradoresSemNotificacao("e1", new Date(), "tJoao");
      expect(so).toEqual(todos.filter((x) => x.tecnicoId === "tJoao"));
      expect(await colaboradoresSemNotificacao("e2", new Date(), "tJoao")).toEqual([]);
    } finally {
      for (const k of ["VAPID_PUBLIC_KEY", "VAPID_PRIVATE_KEY", "VAPID_SUBJECT"]) delete process.env[k];
    }
  });
});
