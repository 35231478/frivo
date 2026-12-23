/**
 * CF-01 (decisão do Edione, 17/12): as preferências "Campos obrigatórios no cadastro de clientes" valem no cadastro,
 * contra PostgreSQL real. A regra é a do servidor:
 *  - POST /api/clientes: cada preferência ligada recusa sem o campo (400, erro no campo) e aceita com ele; desligada aceita;
 *  - PUT /api/clientes/[id]: o cliente antigo sem o campo é cobrado ao salvar a edição;
 *  - PATCH (edição no contexto): apagar um campo exigido é recusado; mudar outro campo não cobra o que não veio;
 *  - importação: a linha que cria cliente sem o campo vira erro; a que atualiza, não;
 *  - a preferência de uma empresa não vale na outra.
 *   PG_TESTE_URL="postgresql://root@localhost/postgres?host=/var/run/postgresql" npx vitest run tests/unit/cf01-cliente-obrigatorios-pg
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { permissoesTotais } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_cf01_cli_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.setConfig({ testTimeout: 60_000 });

/** CNPJ válido a partir de 12 dígitos (os dois verificadores calculados) */
function cnpj(base12: string) {
  const dv = (s: string) => {
    const pesos = s.length === 12 ? [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2] : [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
    const r = s.split("").reduce((t, d, i) => t + Number(d) * pesos[i], 0) % 11;
    return r < 2 ? 0 : 11 - r;
  };
  const d1 = dv(base12);
  return `${base12}${d1}${dv(`${base12}${d1}`)}`;
}
let seq = 100;
const novoCnpj = () => cnpj(`11${String(seq++).padStart(6, "0")}0001`);

const PREFS = [
  { chave: "clienteEmailObrigatorio", campo: "email", valor: "contato@cliente.ficticio" },
  { chave: "clienteWhatsappObrigatorio", campo: "celular", valor: "(11) 98888-7777" },
  { chave: "clienteTelefoneObrigatorio", campo: "telefone", valor: "(11) 3333-4444" },
  { chave: "clienteCepObrigatorio", campo: "cep", valor: "01310-100" },
] as const;

describe.skipIf(!URL_PG)("CF-01 — campos obrigatórios do cadastro de clientes (PostgreSQL real)", () => {
  let prisma: any;
  const sessaoDe = (empresaId: string, id: string) => ({ user: { id, name: "Paula", email: `${id}@polar.ficticio`, empresaId, role: "ADMIN", permissoes: permissoesTotais(), tecnicoId: null } });
  const pedir = async (metodo: "POST" | "PUT" | "PATCH", corpo: unknown, id?: string) => {
    const req = new NextRequest(`http://localhost/api/clientes${id ? `/${id}` : ""}`, { method: metodo, headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) });
    const rota = await import("@/app/api/clientes/[id]/route");
    const res = !id ? await (await import("@/app/api/clientes/route")).POST(req)
      : metodo === "PUT" ? await rota.PUT(req, { params: Promise.resolve({ id }) })
      : await rota.PATCH(req, { params: Promise.resolve({ id }) });
    return { status: res.status, json: await res.json() };
  };
  const preferencias = async (empresaId: string, dados: Record<string, boolean>) => {
    await prisma.configuracao.upsert({ where: { empresaId }, create: { empresaId, ...dados }, update: dados });
  };
  const todasDesligadas = Object.fromEntries(PREFS.map((p) => [p.chave, false]));

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=8`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe",
    });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await prisma.empresa.create({ data: { id: "e1", nome: "Polar Demo", cnpj: "11222333000181", email: "e1@polar.ficticio" } });
    await prisma.empresa.create({ data: { id: "e2", nome: "Outra Demo", cnpj: "45723174000110", email: "e2@outra.ficticio" } });
    await prisma.usuario.create({ data: { id: "u1", empresaId: "e1", nome: "Paula", email: "u1@polar.ficticio", senha: "x" } });
    await prisma.usuario.create({ data: { id: "u2", empresaId: "e2", nome: "Otto", email: "u2@outra.ficticio", senha: "x" } });
  });
  beforeEach(async () => {
    sessao.atual = sessaoDe("e1", "u1");
    await preferencias("e1", todasDesligadas);
    await preferencias("e2", todasDesligadas);
  });
  afterAll(async () => {
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  const base = () => ({ tipoPessoa: "JURIDICA", nome: "Cliente Polar", cpfCnpj: novoCnpj() });

  for (const p of PREFS) {
    it(`${p.chave} ligada: o cadastro sem ${p.campo} é recusado (400, erro no campo); com ele, aceito`, async () => {
      await preferencias("e1", { [p.chave]: true });
      const sem = await pedir("POST", base());
      expect(sem.status).toBe(400);
      expect(Object.keys(sem.json.campos)).toEqual([p.campo]);
      expect(sem.json.campos[p.campo]).toMatch(/obrigatório nas preferências da empresa/);
      expect(sem.json.erro).toMatch(/^Informe o /);
      // Só espaços também é vazio
      const branco = await pedir("POST", { ...base(), [p.campo]: "   " });
      expect(branco.status).toBe(400);
      const com = await pedir("POST", { ...base(), [p.campo]: p.valor });
      expect(com.status).toBe(201);
    });

    it(`${p.chave} desligada: o cadastro sem ${p.campo} é aceito`, async () => {
      const r = await pedir("POST", base());
      expect(r.status).toBe(201);
    });
  }

  it("várias ligadas: a frase geral lista todas as que faltam (o cadastro rápido mostra só ela)", async () => {
    await preferencias("e1", { clienteEmailObrigatorio: true, clienteCepObrigatorio: true });
    const r = await pedir("POST", base());
    expect(r.status).toBe(400);
    expect(Object.keys(r.json.campos).sort()).toEqual(["cep", "email"]);
    expect(r.json.erro).toBe("Informe o e-mail e o CEP: obrigatório nas preferências da empresa.");
  });

  it("cliente que já existia sem o campo: a edição completa cobra ao salvar; com o campo, salva", async () => {
    const c = await prisma.cliente.create({ data: { empresaId: "e1", nome: "Antigo Sem Email", cpfCnpj: novoCnpj(), tipoPessoa: "JURIDICA" } });
    await preferencias("e1", { clienteEmailObrigatorio: true });
    const corpo = { tipoPessoa: "JURIDICA", nome: "Antigo Sem Email", cpfCnpj: c.cpfCnpj, observacoes: "nova observação" };
    const sem = await pedir("PUT", corpo, c.id);
    expect(sem.status).toBe(400);
    expect(sem.json.campos).toEqual({ email: "Informe o e-mail: obrigatório nas preferências da empresa." });
    expect((await prisma.cliente.findUnique({ where: { id: c.id } })).observacoes).toBeNull();
    const com = await pedir("PUT", { ...corpo, email: "antigo@cliente.ficticio" }, c.id);
    expect(com.status).toBe(200);
    expect((await prisma.cliente.findUnique({ where: { id: c.id } })).email).toBe("antigo@cliente.ficticio");
  });

  it("edição no contexto (PATCH): apagar o campo exigido é recusado; mudar outro não cobra o que não veio", async () => {
    const c = await prisma.cliente.create({ data: { empresaId: "e1", nome: "Contexto", cpfCnpj: novoCnpj(), tipoPessoa: "JURIDICA", telefone: "(11) 3333-0000" } });
    await preferencias("e1", { clienteTelefoneObrigatorio: true, clienteEmailObrigatorio: true });
    const apagar = await pedir("PATCH", { telefone: "" }, c.id);
    expect(apagar.status).toBe(400);
    expect(apagar.json.campos).toEqual({ telefone: "Informe o telefone: obrigatório nas preferências da empresa." });
    expect((await prisma.cliente.findUnique({ where: { id: c.id } })).telefone).toBe("(11) 3333-0000");
    // O e-mail (exigido) não veio e o cliente não tem: a edição do celular passa
    const outro = await pedir("PATCH", { celular: "(11) 97777-0000" }, c.id);
    expect(outro.status).toBe(200);
  });

  it("22/12: CPF/CNPJ não é obrigatório; vários clientes sem documento convivem; o informado é conferido e o repetido diz de quem é", async () => {
    const a = await pedir("POST", { tipoPessoa: "FISICA", nome: "Sem Documento Um" });
    const b = await pedir("POST", { tipoPessoa: "FISICA", nome: "Sem Documento Dois", cpfCnpj: "  " });
    expect([a.status, b.status]).toEqual([201, 201]);
    const gravados = await prisma.cliente.findMany({ where: { empresaId: "e1", nome: { startsWith: "Sem Documento" } } });
    expect(gravados.map((c: any) => c.cpfCnpj)).toEqual([null, null]);
    expect((await pedir("POST", { tipoPessoa: "FISICA", nome: "Errado", cpfCnpj: "529.982.247-24" })).status).toBe(400);
    // Completar depois (nota ou boleto): grava; inválido e repetido são recusados
    const [um, dois] = gravados;
    expect((await pedir("PATCH", { cpfCnpj: "529.982.247-24" }, um.id)).status).toBe(400);
    expect((await pedir("PATCH", { cpfCnpj: "529.982.247-25" }, um.id)).status).toBe(200);
    const repetido = await pedir("PATCH", { cpfCnpj: "52998224725" }, dois.id);
    expect(repetido.status).toBe(409);
    expect(JSON.stringify(repetido.json)).toContain(um.nome);
    const novo = await pedir("POST", { tipoPessoa: "FISICA", nome: "Terceiro", cpfCnpj: "529.982.247-25" });
    expect(novo.status).toBe(409);
    expect(JSON.stringify(novo.json)).toContain(um.nome);
  });

  it("isolamento: a preferência de uma empresa não vale na outra", async () => {
    await preferencias("e2", { clienteEmailObrigatorio: true, clienteWhatsappObrigatorio: true, clienteTelefoneObrigatorio: true, clienteCepObrigatorio: true });
    const e1 = await pedir("POST", base());
    expect(e1.status).toBe(201);
    sessao.atual = sessaoDe("e2", "u2");
    const e2 = await pedir("POST", base());
    expect(e2.status).toBe(400);
    expect(Object.keys(e2.json.campos).sort()).toEqual(["celular", "cep", "email", "telefone"]);
    // E o inverso: e1 ligada, e2 desligada
    await preferencias("e2", todasDesligadas);
    await preferencias("e1", { clienteCepObrigatorio: true });
    expect((await pedir("POST", base())).status).toBe(201);
  });

  it("importação: a linha que cria cliente sem o campo exigido vira erro; com ele, ou atualizando, passa", async () => {
    const { carregarContexto, conferirObrigatoriosCliente } = await import("@/lib/importacao/servidor");
    const { analisar } = await import("@/lib/importacao/motor");
    const { IMPORTACOES } = await import("@/lib/importacao/entidades");
    const existente = await prisma.cliente.create({ data: { empresaId: "e1", nome: "Ja Existe", cpfCnpj: novoCnpj(), tipoPessoa: "JURIDICA" } });
    const [semCep, comCep] = [novoCnpj(), novoCnpj()];
    const tabela = [["cnpj_cpf", "nome", "cep"], [semCep, "Sem Cep", ""], [comCep, "Com Cep", "01310100"], [existente.cpfCnpj, "Ja Existe", ""]];
    const analise = async (empresaId: string) => conferirObrigatoriosCliente("clientes", analisar(tabela, IMPORTACOES.clientes, await carregarContexto("clientes", empresaId, true)), empresaId);

    const desligada = await analise("e1");
    expect(desligada.resumo).toMatchObject({ criar: 2, atualizar: 1, erros: 0 });

    await preferencias("e1", { clienteCepObrigatorio: true });
    const a = await analise("e1");
    expect(a.resumo).toMatchObject({ criar: 1, atualizar: 1, erros: 1 });
    expect(a.linhas[0]).toMatchObject({ status: "erro", erros: ["cep: obrigatório nas preferências da empresa."] });
    expect(a.linhas[1].status).toBe("criar");
    expect(a.linhas[2].status).toBe("atualizar");
    // A preferência de e1 não vale em e2 (lá os três documentos são novos)
    expect((await analise("e2")).resumo).toMatchObject({ criar: 3, erros: 0 });
  });
});
