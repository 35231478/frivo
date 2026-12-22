/**
 * Acesso e contador, PR 2: o perfil de acesso pode exigir a verificação em duas etapas.
 *
 *  - a regra pura (lib/acesso/dois-fatores-obrigatorio): quem precisa ligar, o que abre enquanto isso;
 *  - o middleware REAL com o cookie marcado: API → 403 com a mensagem, página → a tela de ativação, a própria
 *    ativação e a rota do 2FA abrem (sem vaivém); sem a marca, nada muda;
 *  - o SQL de produção só acrescenta as colunas e bate com o schema.prisma; rodado 2 vezes num PostgreSQL real
 *    (PG_TESTE_URL), o perfil e o usuário que já existiam ficam como estavam.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { NextRequest } from "next/server";
import { encode } from "next-auth/jwt";
import {
  API_DOIS_FATORES, MENSAGEM_DOIS_FATORES_PENDENTE, ROTA_ATIVAR_DOIS_FATORES, ativacaoPendente, decisaoDoisFatores,
  doisFatoresLigado, perfilExigeDoisFatores, precisaAtivarDoisFatores,
} from "@/lib/acesso/dois-fatores-obrigatorio";
import { montarPermissoes } from "@/lib/permissoes";

const SEGREDO = "segredo-de-teste-2fa-exigido-com-32-caracteres!";
process.env.AUTH_SECRET = SEGREDO;
process.env.AUTH_URL = "http://localhost/api/auth";
const COOKIE = "authjs.session-token";
const RAIZ = path.resolve(__dirname, "../..");

const LIGADO = { totpSegredo: "cifrado", totpAtivadoEm: new Date("2027-01-01") };
const DESLIGADO = { totpSegredo: null, totpAtivadoEm: null };

describe("a regra pura", () => {
  it("ligado só com o segredo confirmado (o QR code gerado sem o 1º código não conta)", () => {
    expect(doisFatoresLigado(LIGADO)).toBe(true);
    expect(doisFatoresLigado(DESLIGADO)).toBe(false);
    expect(doisFatoresLigado({ totpSegredo: "cifrado", totpAtivadoEm: null })).toBe(false);
  });

  it("o perfil exige só se estiver ativo e com a marca; sem perfil (administrador), não", () => {
    expect(perfilExigeDoisFatores({ ativo: true, exigirDoisFatores: true })).toBe(true);
    expect(perfilExigeDoisFatores({ ativo: false, exigirDoisFatores: true })).toBe(false);
    expect(perfilExigeDoisFatores({ ativo: true, exigirDoisFatores: false })).toBe(false);
    expect(perfilExigeDoisFatores(null)).toBe(false);
    expect(perfilExigeDoisFatores(undefined)).toBe(false);
  });

  it("precisa ligar: o perfil exige e o 2FA está desligado", () => {
    const exige = { ativo: true, exigirDoisFatores: true };
    expect(precisaAtivarDoisFatores({ ...DESLIGADO, perfilAcesso: exige })).toBe(true);
    expect(precisaAtivarDoisFatores({ ...LIGADO, perfilAcesso: exige })).toBe(false);
    expect(precisaAtivarDoisFatores({ ...DESLIGADO, perfilAcesso: { ativo: true, exigirDoisFatores: false } })).toBe(false);
    expect(precisaAtivarDoisFatores({ ...DESLIGADO, perfilAcesso: null })).toBe(false);
  });

  it("com a marca: páginas vão para a ativação, APIs recebem 403; a ativação, a rota do 2FA e o encerramento abrem", () => {
    const u = { ativarDoisFatores: true };
    expect(ativacaoPendente(u)).toBe(true);
    expect(decisaoDoisFatores("/inicio", u)).toEqual({ tipo: "pagina", destino: ROTA_ATIVAR_DOIS_FATORES });
    expect(decisaoDoisFatores("/financeiro/contas-pagar", u)).toEqual({ tipo: "pagina", destino: ROTA_ATIVAR_DOIS_FATORES });
    expect(decisaoDoisFatores("/perfil", u)).toEqual({ tipo: "pagina", destino: ROTA_ATIVAR_DOIS_FATORES });
    expect(decisaoDoisFatores("/api/contas-pagar", u)).toEqual({ tipo: "api" });
    expect(decisaoDoisFatores("/api/perfil/senha", u)).toEqual({ tipo: "api" });
    expect(decisaoDoisFatores(ROTA_ATIVAR_DOIS_FATORES, u)).toBeNull();
    expect(decisaoDoisFatores(API_DOIS_FATORES, u)).toBeNull();
    expect(decisaoDoisFatores("/sessao-encerrada", u)).toBeNull();
    // um caminho que só começa igual não é liberado
    expect(decisaoDoisFatores(`${ROTA_ATIVAR_DOIS_FATORES}-x`, u)).toEqual({ tipo: "pagina", destino: ROTA_ATIVAR_DOIS_FATORES });
  });

  it("sem a marca, nada muda", () => {
    for (const u of [null, undefined, {}, { ativarDoisFatores: false }, { ativarDoisFatores: "true" }]) {
      expect(ativacaoPendente(u)).toBe(false);
      expect(decisaoDoisFatores("/api/contas-pagar", u)).toBeNull();
    }
  });
});

describe("o middleware real com o cookie marcado", () => {
  let middleware: (req: NextRequest, ev: unknown) => Promise<Response>;
  beforeAll(async () => { middleware = (await import("@/middleware")).default as never; });
  const PERMS = montarPermissoes({ financeiro: ["visualizar", "contasReceber"], ordens: ["visualizar"] });
  const pedido = async (caminho: string, metodo = "GET", extra: Record<string, unknown> = { ativarDoisFatores: true }) => {
    const cookie = `${COOKIE}=${await encode({
      salt: COOKIE, secret: SEGREDO,
      token: { sub: "uB", id: "uB", name: "Bruno", email: "bruno@clima.exemplo", empresaId: "e1", role: "OPERADOR", permissoes: PERMS, ...extra },
    })}`;
    return middleware(new NextRequest(`http://localhost${caminho}`, { method: metodo, headers: { cookie } }), {});
  };
  const destino = (res: Response) => new URL(res.headers.get("location")!).pathname;

  it("API: 403 com a mensagem, sem fazer nada", async () => {
    for (const [r, m] of [["/api/contas-receber", "POST"], ["/api/contas-receber", "GET"], ["/api/perfil/senha", "POST"]] as const) {
      const res = await pedido(r, m);
      expect(res.status, r).toBe(403);
      expect(await res.json(), r).toEqual({ erro: MENSAGEM_DOIS_FATORES_PENDENTE });
    }
  });

  it("página: vai para a tela de ativação", async () => {
    for (const r of ["/inicio", "/financeiro/contas-receber", "/perfil", "/ordens"]) {
      const res = await pedido(r);
      expect(res.status, r).toBeGreaterThanOrEqual(300);
      expect(res.status, r).toBeLessThan(400);
      expect(destino(res), r).toBe(ROTA_ATIVAR_DOIS_FATORES);
    }
  });

  it("a ativação e a rota do 2FA passam (sem vaivém), também no modo técnico", async () => {
    expect((await pedido(ROTA_ATIVAR_DOIS_FATORES)).headers.get("location")).toBeNull();
    expect((await pedido(API_DOIS_FATORES, "POST")).status).not.toBe(403);
    const tecnico = await pedido(ROTA_ATIVAR_DOIS_FATORES, "GET", { ativarDoisFatores: true, modoTecnico: true });
    expect(tecnico.headers.get("location")).toBeNull();
  });

  it("sem a marca, os mesmos pedidos seguem normalmente", async () => {
    expect((await pedido("/api/contas-receber", "GET", {})).status).not.toBe(403);
    expect((await pedido("/inicio", "GET", {})).headers.get("location")).toBeNull();
  });
});

describe("o SQL de produção só acrescenta e bate com o schema.prisma", () => {
  const texto = readFileSync(path.join(RAIZ, "prisma/sql/2027-06-27_perfil_exigir_dois_fatores.sql"), "utf8");
  const comandos = texto.split("\n").filter((l) => !l.trim().startsWith("--")).join("\n");

  it("um ADD COLUMN IF NOT EXISTS com padrão false, dentro de BEGIN/COMMIT; nenhum UPDATE/DELETE/DROP/INSERT", () => {
    expect(comandos).not.toMatch(/\b(UPDATE|DELETE|DROP|INSERT|TRUNCATE|ALTER\s+COLUMN|RENAME)\b/i);
    expect(comandos).toMatch(/^\s*BEGIN;/m);
    expect(comandos).toMatch(/^\s*COMMIT;/m);
    const alteracoes = comandos.match(/ALTER TABLE[^;]+;/g) ?? [];
    expect(alteracoes).toEqual([
      'ALTER TABLE "perfis_acesso" ADD COLUMN IF NOT EXISTS "exigir_dois_fatores" BOOLEAN NOT NULL DEFAULT false;',
      'ALTER TABLE "usuarios" ADD COLUMN IF NOT EXISTS "dois_fatores_zerado_em" TIMESTAMP(3);',
      'ALTER TABLE "usuarios" ADD COLUMN IF NOT EXISTS "dois_fatores_zerado_por_id" TEXT;',
    ]);
  });

  it("as colunas são as dos models PerfilAcesso e Usuario", () => {
    const schema = readFileSync(path.join(RAIZ, "prisma/schema.prisma"), "utf8");
    const ini = schema.indexOf("model PerfilAcesso {");
    const perfil = schema.slice(ini, schema.indexOf("\n}", ini));
    expect(perfil).toMatch(/exigirDoisFatores\s+Boolean\s+@default\(false\)\s+@map\("exigir_dois_fatores"\)/);
    expect(schema).toMatch(/@@map\("perfis_acesso"\)/);
    const ui = schema.indexOf("model Usuario {");
    const usuario = schema.slice(ui, schema.indexOf("\n}", ui));
    expect(usuario).toMatch(/doisFatoresZeradoEm\s+DateTime\?\s+@map\("dois_fatores_zerado_em"\)/);
    expect(usuario).toMatch(/doisFatoresZeradoPorId\s+String\?\s+@map\("dois_fatores_zerado_por_id"\)/);
  });
});

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA_SQL = `teste_sql_2fa_exigido_${process.pid}`;

describe.skipIf(!URL_PG)("o SQL rodado num PostgreSQL real (2 vezes)", () => {
  const ARQUIVO = path.join(RAIZ, "prisma/sql/2027-06-27_perfil_exigir_dois_fatores.sql");
  const psql = (args: string[]) => execFileSync("psql", [URL_PG!, "-v", "ON_ERROR_STOP=1", "-q", "-At", ...args], {
    env: { ...process.env, PGOPTIONS: `--search_path=${SCHEMA_SQL} --client_min_messages=warning` }, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"],
  }).trim();
  const sql = (q: string) => psql(["-c", q]);

  beforeAll(() => {
    execFileSync("psql", [URL_PG!, "-v", "ON_ERROR_STOP=1", "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA_SQL} CASCADE; CREATE SCHEMA ${SCHEMA_SQL};`]);
    sql(`CREATE TABLE "perfis_acesso" ("id" TEXT PRIMARY KEY, "nome" TEXT NOT NULL);
         CREATE TABLE "usuarios" ("id" TEXT PRIMARY KEY, "email" TEXT NOT NULL);
         INSERT INTO "perfis_acesso" VALUES ('p1', 'Financeiro'); INSERT INTO "usuarios" VALUES ('u1', 'ana@x.com');`);
    psql(["-f", ARQUIVO]);
    psql(["-f", ARQUIVO]);
  });
  afterAll(() => { execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA_SQL} CASCADE;`]); });

  it("as colunas com os tipos certos; rodar 2x não quebra nem duplica", () => {
    const colunas = (t: string) => sql(`SELECT column_name || ':' || data_type || ':' || is_nullable || ':' || coalesce(column_default, '-')
      FROM information_schema.columns WHERE table_schema = '${SCHEMA_SQL}' AND table_name = '${t}' ORDER BY ordinal_position`).split("\n");
    expect(colunas("perfis_acesso")).toEqual(["id:text:NO:-", "nome:text:NO:-", "exigir_dois_fatores:boolean:NO:false"]);
    expect(colunas("usuarios")).toEqual([
      "id:text:NO:-", "email:text:NO:-",
      "dois_fatores_zerado_em:timestamp without time zone:YES:-", "dois_fatores_zerado_por_id:text:YES:-",
    ]);
  });

  it("o perfil que já existia não passa a exigir; o usuário fica sem registro de zerado", () => {
    expect(sql(`SELECT "exigir_dois_fatores" FROM "perfis_acesso" WHERE "id" = 'p1'`)).toBe("f");
    expect(sql(`SELECT coalesce("dois_fatores_zerado_em"::text, 'NULL') || '|' || coalesce("dois_fatores_zerado_por_id", 'NULL') FROM "usuarios"`)).toBe("NULL|NULL");
  });
});
