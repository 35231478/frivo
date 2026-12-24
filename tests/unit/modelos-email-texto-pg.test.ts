/**
 * Modelos de e-mail em texto comum, pelas rotas reais com PostgreSQL real e o provedor de e-mail simulado: o remetente
 * fixo, o corpo de antes guardado, o teste que só vai para quem está logado, o SQL aditivo e o envio de sempre.
 *   PG_TESTE_URL="postgresql://..." npx vitest run tests/unit/modelos-email-texto-pg
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { NextRequest } from "next/server";
import { TEMPLATES_PADRAO } from "@/lib/email-templates";
import { montarPermissoes } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_modelos_email_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
vi.setConfig({ testTimeout: 60_000 });

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
const resend = vi.hoisted(() => ({ enviados: [] as any[], falhar: false }));
vi.mock("resend", () => ({
  Resend: class { emails = { send: async (m: any) => { resend.enviados.push(m); return resend.falhar ? { error: { message: "Domínio não verificado" } } : { data: { id: "x" } }; } }; },
}));

const logar = (empresaId = "e1") => {
  sessao.atual = { user: { id: `u-${empresaId}`, name: "Ana", email: `ana@${empresaId}.test`, empresaId, role: "OPERADOR", permissoes: montarPermissoes({ configuracoes: ["visualizar", "gerenciar"] }), tecnicoId: null } };
};
async function chamar(rota: string, metodo: string, id: string, corpo: unknown) {
  const mod = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
  const req = new NextRequest("http://localhost/api/x", { method: metodo, headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) });
  const res: Response = await mod[metodo](req, { params: Promise.resolve({ id }) });
  return { status: res.status, json: await res.json().catch(() => null) };
}
const salvar = (id: string, corpo: unknown) => chamar("email/templates/[id]", "PUT", id, corpo);
const testar = (id: string, corpo: unknown) => chamar("email/templates/[id]/teste", "POST", id, corpo);
const PADRAO = TEMPLATES_PADRAO.find((t) => t.tipo === "BOLETO_EMITIDO")!;
const HTML_ANTIGO = '<table><tr><td>{{valor}}</td></tr></table>';

describe.skipIf(!URL_PG)("Modelos de e-mail em texto (PostgreSQL real)", () => {
  let prisma: any;
  const ler = (id = "m1") => prisma.emailTemplate.findUnique({ where: { id } });

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=5`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    process.env.NEXTAUTH_SECRET ||= "segredo-de-teste-0123456789abcdef";
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    const { criptografar } = await import("@/lib/crypto");
    for (const e of ["e1", "e2"]) {
      await prisma.empresa.create({ data: { id: e, nome: `Empresa ${e}`, cnpj: e === "e1" ? "12345678000190" : "98765432000110", email: `contato@${e}.test` } });
      await prisma.emailConfig.create({ data: { empresaId: e, ativo: true, apiKey: criptografar("re_teste"), remetente: `aviso@${e}.test`, nomeRemetente: "Clima", replyTo: `sac@${e}.test` } });
    }
  }, 240_000);
  afterAll(async () => {
    if (!prisma) return;
    await prisma.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await prisma.$disconnect();
  });
  beforeEach(async () => {
    logar(); resend.enviados.length = 0; resend.falhar = false;
    await prisma.emailLog.deleteMany({});
    await prisma.emailTemplate.deleteMany({});
    await prisma.emailTemplate.create({ data: { id: "m1", empresaId: "e1", tipo: PADRAO.tipo, nome: PADRAO.nome, assunto: PADRAO.assunto, corpo: PADRAO.corpo } });
  });

  it("o SQL de produção é só aditivo, idempotente e cria as colunas do schema, sem tocar no que está gravado", async () => {
    const arquivo = path.join(RAIZ, "prisma/sql/2027-07-04_modelos_email_texto.sql");
    expect(readFileSync(arquivo, "utf8").replace(/--.*$/gm, "")).not.toMatch(/\b(DROP|DELETE|UPDATE|TRUNCATE|RENAME)\b/i);
    const colunas = () => prisma.$queryRawUnsafe(`SELECT column_name, data_type, is_nullable FROM information_schema.columns WHERE table_schema = '${SCHEMA}' AND table_name = 'email_templates' AND column_name IN ('remetente_email','corpo_anterior') ORDER BY 1`);
    const doPrisma = await colunas();
    await prisma.$executeRawUnsafe(`ALTER TABLE "${SCHEMA}"."email_templates" DROP COLUMN "remetente_email", DROP COLUMN "corpo_anterior"`);
    const rodar = () => execFileSync("psql", [URL_PG!, "-v", "ON_ERROR_STOP=1", "-q", "-f", arquivo], { env: { ...process.env, PGOPTIONS: `--search_path=${SCHEMA} --client_min_messages=warning` }, stdio: "pipe" });
    rodar(); rodar();
    expect(await colunas()).toEqual(doPrisma);
    expect(await ler()).toMatchObject({ corpo: PADRAO.corpo, remetenteEmail: null, corpoAnterior: null });
  });

  it("remetente fixo: só do domínio da empresa; null volta ao padrão; quem só muda o texto não é barrado por ele", async () => {
    expect(await salvar("m1", { remetenteEmail: "ana@gmail.com" })).toMatchObject({ status: 400, json: { campo: "remetenteEmail" } });
    expect(await salvar("m1", { remetenteEmail: "sem-arroba" })).toMatchObject({ status: 400, json: { erro: "E-mail inválido: confira o endereço." } });
    expect((await salvar("m1", { remetenteEmail: "cobranca@e1.test" })).json.remetenteEmail).toBe("cobranca@e1.test");
    await prisma.emailTemplate.update({ where: { id: "m1" }, data: { remetenteEmail: "antigo@outro.test" } });
    expect((await salvar("m1", { assunto: "Novo", remetenteEmail: "antigo@outro.test" })).status).toBe(200);
    expect((await salvar("m1", { remetenteEmail: null })).json.remetenteEmail).toBeNull();
  });

  it("o e-mail sai do remetente fixo e responde para ele; fora do domínio de hoje, sai do da empresa", async () => {
    const { enviarEmail } = await import("@/lib/email");
    const envio = { tipo: PADRAO.tipo, para: "cliente@x.test", variaveis: { cliente_nome: "Clima & Cia", valor: "R$ 10,00", link_boleto: "https://b.test/1" } };
    await enviarEmail("e1", envio);
    await salvar("m1", { remetenteEmail: "cobranca@e1.test" });
    await enviarEmail("e1", envio);
    await prisma.emailTemplate.update({ where: { id: "m1" }, data: { remetenteEmail: "antigo@outro.test" } });
    await enviarEmail("e1", envio);
    expect(resend.enviados.map((m) => [m.from, m.replyTo])).toEqual([
      ["Clima <aviso@e1.test>", "sac@e1.test"], ["Clima <cobranca@e1.test>", "cobranca@e1.test"], ["Clima <aviso@e1.test>", "sac@e1.test"],
    ]);
    expect(resend.enviados[0].html).toContain("<strong>Clima &amp; Cia</strong>");
    expect(resend.enviados[0].html).toBe(resend.enviados[1].html);
    expect(await prisma.emailLog.count()).toBe(3);
  });

  it("nada se perde: o HTML que não passa para texto e o texto próprio trocado pelo padrão ficam guardados", async () => {
    // editar o texto de fábrica não guarda nada
    await salvar("m1", { corpo: "<p>Meu texto</p>" });
    expect((await ler()).corpoAnterior).toBeNull();
    await salvar("m1", { corpo: "<p>Meu texto novo</p>" });
    expect((await ler()).corpoAnterior).toBeNull();
    await salvar("m1", { corpo: PADRAO.corpo });
    expect(await ler()).toMatchObject({ corpo: PADRAO.corpo, corpoAnterior: "<p>Meu texto novo</p>" });
    await prisma.emailTemplate.update({ where: { id: "m1" }, data: { corpo: HTML_ANTIGO, corpoAnterior: null } });
    // só o assunto: o corpo antigo não muda
    await salvar("m1", { assunto: "Outro", corpo: HTML_ANTIGO });
    expect(await ler()).toMatchObject({ assunto: "Outro", corpo: HTML_ANTIGO, corpoAnterior: null });
    const r = await salvar("m1", { corpo: "<p>{{valor}}</p>" });
    expect(r.json).toMatchObject({ corpo: "<p>{{valor}}</p>", corpoAnterior: HTML_ANTIGO });
    // editar depois não apaga o guardado
    await salvar("m1", { corpo: "<p>{{valor}} hoje</p>" });
    expect((await ler()).corpoAnterior).toBe(HTML_ANTIGO);
  });

  it("o teste vai só para quem está logado, com o que está na tela e o exemplo; não salva nem entra no histórico", async () => {
    const r = await testar("m1", { assunto: "Boleto de {{cliente_nome}}", corpo: "<p>Oi, {{cliente_nome}} e {{empresa_nome}}</p>", remetenteEmail: "cobranca@e1.test", para: "vitima@x.test" });
    expect(r).toEqual({ status: 200, json: { ok: true, para: "ana@e1.test" } });
    expect(resend.enviados).toHaveLength(1);
    expect(resend.enviados[0]).toMatchObject({ to: "ana@e1.test", from: "Clima <cobranca@e1.test>", subject: "[Teste] Boleto de João Silva" });
    expect(resend.enviados[0].html).toContain("Oi, João Silva e Empresa e1");
    expect((await ler()).assunto).toBe(PADRAO.assunto);
    expect(await prisma.emailLog.count()).toBe(0);
    resend.falhar = true;
    expect(await testar("m1", { assunto: "a", corpo: "b" })).toMatchObject({ status: 422, json: { erro: "Domínio não verificado" } });
    expect((await testar("m1", { assunto: "", corpo: "b" })).status).toBe(400);
  });

  it("excluir o modelo inativo devolve o texto padrão ao envio; o de outra empresa responde 404", async () => {
    const { enviarEmail } = await import("@/lib/email");
    const mandar = () => enviarEmail("e1", { tipo: PADRAO.tipo, para: "cliente@teste.test", vars: {} } as any);
    await prisma.emailTemplate.update({ where: { id: "m1" }, data: { ativo: false, assunto: "Só da empresa" } });
    expect((await mandar()).ok).toBe(false);
    logar("e2");
    expect((await chamar("email/templates/[id]", "DELETE", "m1", {})).status).toBe(404);
    logar();
    expect((await chamar("email/templates/[id]", "DELETE", "m1", {})).status).toBe(200);
    expect(await ler()).toBeNull();
    expect((await mandar()).ok).toBe(true);
    expect(resend.enviados.at(-1).subject).not.toBe("Só da empresa");
  });

  it("multiempresa: o modelo de outra empresa responde 404 e não manda nada", async () => {
    logar("e2");
    expect((await salvar("m1", { assunto: "Invadido" })).status).toBe(404);
    expect((await testar("m1", { assunto: "a", corpo: "b" })).status).toBe(404);
    expect(resend.enviados).toEqual([]);
    expect((await ler()).assunto).toBe(PADRAO.assunto);
  });
});
