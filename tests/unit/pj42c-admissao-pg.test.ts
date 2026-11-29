/**
 * PJ4.2 PR C — admissão e jornada, com as rotas de verdade num PostgreSQL de verdade (dados fictícios):
 *   6. o RH vê o aviso "Sem jornada na ficha" (lista e painel) quando o modelo usa {{jornada}} e o colaborador está sem
 *      jornada — e a assinatura segue (não bloqueia);
 *   9. "Não tenho e-mail": o candidato marca, a conclusão espera o RH confirmar (409 com o motivo); o RH confirma
 *      (quem e quando ficam gravados; outra empresa 404; sem permissão 403; sem a marca 409); desmarcar derruba a
 *      confirmação e o código volta; quem TEM e-mail continua confirmando pelo código; nenhum login é criado;
 *  10. a escala em texto livre e a faixa noturna gravam pela rota do colaborador; o contrato leva a escala como escrita.
 *   PG_TESTE_URL="postgresql://root@localhost/postgres?host=/var/run/postgresql" npx vitest run tests/unit/pj42c-admissao-pg
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { montarPermissoes, permissoesTotais, type Permissoes } from "@/lib/permissoes";
import { MSG_EMAIL_NAO_VERIFICADO, MSG_SEM_EMAIL_AGUARDANDO_RH } from "@/lib/admissao/admissao";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_pj42c_adm_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
const AGORA = new Date("2026-11-16T12:00:00.000Z");
vi.setConfig({ testTimeout: 60_000 });

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: () => {} }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
const correio = vi.hoisted(() => ({ enviados: [] as any[] }));
vi.mock("@/lib/email", () => ({
  emailConfigAtiva: vi.fn(async () => true),
  enviarEmail: vi.fn(async (_e: string, p: any) => { correio.enviados.push(p); return { ok: true, para: p.para }; }),
  enviarEmailInterno: vi.fn(async () => ({ ok: true })),
}));

const como = (permissoes: Permissoes = permissoesTotais(), empresaId = "e1", id = empresaId === "e1" ? "uA" : "uB") => {
  sessao.atual = { user: { id, name: "Ana", email: "ana@exemplo.test", empresaId, empresaNome: "Empresa", role: "OPERADOR", permissoes, tecnicoId: null } };
};

const ROTAS = {
  lista: "api/admissoes", uma: "api/admissoes/[id]", semEmail: "api/admissoes/[id]/sem-email", config: "api/admissoes/config",
  pub: "api/publico/admissao/[token]", consentir: "api/publico/admissao/[token]/consentimento",
  rascunho: "api/publico/admissao/[token]/rascunho", codigo: "api/publico/admissao/[token]/codigo",
  conferir: "api/publico/admissao/[token]/codigo/conferir", docs: "api/publico/admissao/[token]/documentos",
  concluir: "api/publico/admissao/[token]/concluir", assinar: "api/publico/admissao/[token]/assinar",
  tecnicos: "api/tecnicos", tecnico: "api/tecnicos/[id]",
} as const;

async function chamar(rota: keyof typeof ROTAS, metodo: string, op: { id?: string; token?: string; corpo?: unknown } = {}) {
  const mod = await import(/* @vite-ignore */ `@/app/${ROTAS[rota]}/route`);
  const req = new NextRequest("https://app.exemplo.com/x", {
    method: metodo, headers: { "Content-Type": "application/json", "user-agent": "Mozilla/5.0 (iPhone)", "x-forwarded-for": "200.1.2.3" },
    body: op.corpo === undefined ? undefined : JSON.stringify(op.corpo),
  });
  const res: Response = await mod[metodo](req, { params: Promise.resolve({ id: op.id ?? "", token: op.token ?? "" }) });
  return { status: res.status, json: await res.json().catch(() => null) };
}

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0x0d, 0x49, 0x48, 0x44, 0x52, 0, 0, 0, 1, 0, 0, 0, 1, 8, 6, 0, 0, 0, 0x1f, 0x15, 0xc4, 0x89]);
const FOTO = `data:image/png;base64,${Buffer.from(PNG).toString("base64")}`;
const CPF_MARINA = "52998224725";
const MODELO = "CONTRATO: {{empresa}} admite {{nome}}, CPF {{cpf}}, no cargo de {{cargo}}, jornada {{jornada}}. {{cidade}}, {{data}}.";
const FORM = {
  nome: "Marina Alves Pereira", cpf: CPF_MARINA, rg: "33.444.555-6", dataNascimento: "1995-04-12",
  nomeMae: "Rosa Alves", nomePai: "", estadoCivil: "SOLTEIRO", escolaridade: "MEDIO", nacionalidade: "Brasileira",
  naturalidade: "Campinas/SP", sexo: "F", pis: "", ctpsNumero: "", ctpsSerie: "", ctpsUf: "", tituloEleitor: "", reservista: "",
  email: "marina@exemplo.test", telefone: "11988887777",
  cep: "13010-000", endereco: "Rua das Flores", numero: "120", complemento: "", bairro: "Centro", cidade: "Campinas", estado: "SP",
  banco: "", agencia: "", conta: "", contaTipo: "CORRENTE", pixChave: "chave-ficticia@exemplo.test", dependentes: [],
};

describe.skipIf(!URL_PG)("PJ4.2 PR C — admissão e jornada (PostgreSQL real)", () => {
  let prisma: any;
  const convidar = async () => {
    const r = await chamar("lista", "POST", { corpo: { nome: "Marina Alves", cpf: CPF_MARINA, cargoId: "g1", salario: 3200, telefone: "11988887777", email: "marina@exemplo.test" } });
    expect(r.status, JSON.stringify(r.json)).toBe(201);
    return r.json as { id: string; token: string; colaborador: { id: string } };
  };
  /** Preenche tudo (sem concluir): consentimento, rascunho e documentos */
  const preencher = async (token: string, form: Record<string, unknown>) => {
    expect((await chamar("consentir", "POST", { token })).status).toBe(200);
    expect((await chamar("rascunho", "PUT", { token, corpo: { form: { ...FORM, ...form }, etapa: "DEPENDENTES" } })).status).toBe(200);
    for (const docId of ["rg", "cpf", "comprovante_residencia", "ctps"])
      expect((await chamar("docs", "POST", { token, corpo: { docId, nome: `${docId}.png`, arquivoUrl: FOTO } })).status, docId).toBe(201);
  };
  const confirmarCodigo = async (token: string, email: string) => {
    await chamar("codigo", "POST", { token, corpo: { email } });
    expect((await chamar("conferir", "POST", { token, corpo: { email, codigo: correio.enviados.at(-1)!.variaveis.codigo } })).status).toBe(200);
  };
  const daLista = async (id: string) => ((await chamar("lista", "GET")).json as any[]).find((a) => a.id === id);

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    process.env.NEXTAUTH_SECRET ||= "segredo-de-teste-0123456789abcdef";
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await Promise.all(Object.values(ROTAS).map((r) => import(/* @vite-ignore */ `@/app/${r}/route`)));
    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Clima Exemplo LTDA", nomeFantasia: "Clima Exemplo", cnpj: "12.345.678/0001-90", email: "c@exemplo.test", cidade: "Campinas", estado: "SP" },
      { id: "e2", nome: "Outra Exemplo", cnpj: "98.765.432/0001-10", email: "o@exemplo.test" },
    ] });
    await prisma.usuario.createMany({ data: [
      { id: "uA", empresaId: "e1", nome: "Ana Souza", email: "ana@exemplo.test", senha: "x" },
      { id: "uB", empresaId: "e2", nome: "Beto Lima", email: "beto@exemplo.test", senha: "x" },
    ] });
    await prisma.cargo.create({ data: { id: "g1", empresaId: "e1", nome: "Ajudante", cbo: "9112-05" } });
  }, 180_000);
  afterAll(async () => {
    vi.useRealTimers();
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });
  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(AGORA);
    await prisma.tentativaAcesso.deleteMany({});
    await prisma.admissao.deleteMany({});
    await prisma.colaboradorDocumento.deleteMany({});
    await prisma.tecnico.deleteMany({});
    await prisma.admissaoConfig.deleteMany({});
    correio.enviados = [];
    como();
    expect((await chamar("config", "PUT", { corpo: { contratoModelo: MODELO, validadeDias: 7 } })).status).toBe(200);
  });

  /* ───────── 6 ───────── */

  it("6: modelo com {{jornada}} e ficha sem jornada → o aviso na lista e no painel; com jornada (ou escala) ou sem o campo, não", async () => {
    const a = await convidar();
    expect((await daLista(a.id)).semJornadaNoContrato).toBe(true);
    expect((await chamar("uma", "GET", { id: a.id })).json.admissao.semJornadaNoContrato).toBe(true);
    await prisma.tecnico.update({ where: { id: a.colaborador.id }, data: { jornadaEscala: "12x36" } });
    expect((await daLista(a.id)).semJornadaNoContrato).toBe(false);
    await prisma.tecnico.update({ where: { id: a.colaborador.id }, data: { jornadaEscala: null, jornadaEntrada: "08:00", jornadaSaida: "17:00", jornadaDias: ["SEG"] } });
    expect((await daLista(a.id)).semJornadaNoContrato).toBe(false);
    await prisma.tecnico.update({ where: { id: a.colaborador.id }, data: { jornadaEntrada: null, jornadaSaida: null, jornadaDias: [] } });
    expect((await daLista(a.id)).semJornadaNoContrato).toBe(true);
    await chamar("config", "PUT", { corpo: { contratoModelo: "CONTRATO de {{nome}}." } });
    expect((await daLista(a.id)).semJornadaNoContrato).toBe(false);
  });

  it("6: só avisa — sem jornada, o candidato conclui e assina; assinado, o aviso sai", async () => {
    const a = await convidar();
    await preencher(a.token, {});
    await confirmarCodigo(a.token, FORM.email);
    expect((await chamar("concluir", "POST", { token: a.token })).status).toBe(200);
    expect((await daLista(a.id)).semJornadaNoContrato).toBe(true);
    const s = await chamar("assinar", "POST", { token: a.token, corpo: { nome: "Marina Alves Pereira", selfie: FOTO } });
    expect(s.status, JSON.stringify(s.json)).toBe(200);
    expect((await daLista(a.id)).semJornadaNoContrato).toBe(false);
  });

  /* ───────── 9 ───────── */

  it("9: sem e-mail, a conclusão espera o RH; o RH confirma (quem e quando); depois conclui, sem e-mail no cadastro e sem login", async () => {
    const usuariosAntes = await prisma.usuario.count();
    const a = await convidar();
    await preencher(a.token, { semEmail: true, email: "" });
    const pub = await chamar("pub", "GET", { token: a.token });
    expect(pub.json.form).toMatchObject({ semEmail: true, email: "" });
    expect(pub.json.semEmailConfirmado).toBe(false);
    const c1 = await chamar("concluir", "POST", { token: a.token });
    expect([c1.status, c1.json.erro]).toEqual([409, MSG_SEM_EMAIL_AGUARDANDO_RH]);
    expect((await prisma.admissao.findUnique({ where: { id: a.id } })).situacao).toBe("PREENCHENDO");
    // o RH vê e confirma
    expect(await daLista(a.id)).toMatchObject({ semEmail: true, semEmailConfirmadoEm: null });
    const r = await chamar("semEmail", "POST", { id: a.id });
    expect(r.status, JSON.stringify(r.json)).toBe(200);
    expect(r.json).toMatchObject({ semEmail: true, semEmailConfirmadoEm: AGORA.toISOString(), semEmailConfirmadoPor: "Ana Souza" });
    expect((await prisma.admissao.findUnique({ where: { id: a.id } })).semEmailConfirmadoPorId).toBe("uA");
    expect((await chamar("pub", "GET", { token: a.token })).json.semEmailConfirmado).toBe(true);
    // agora conclui, sem código
    const c2 = await chamar("concluir", "POST", { token: a.token });
    expect(c2.status, JSON.stringify(c2.json)).toBe(200);
    expect(c2.json.situacao).toBe("AGUARDANDO_ASSINATURA");
    expect((await prisma.tecnico.findUnique({ where: { id: a.colaborador.id } })).email).toBeNull();
    expect(await prisma.usuario.count()).toBe(usuariosAntes);
    // depois da conclusão, não há o que confirmar
    expect((await chamar("semEmail", "POST", { id: a.id })).status).toBe(409);
  });

  it("9: o RH só confirma o que o candidato marcou, da própria empresa e com a permissão", async () => {
    const a = await convidar();
    await preencher(a.token, {});
    expect((await chamar("semEmail", "POST", { id: a.id })).status).toBe(409); // não marcou
    await chamar("rascunho", "PUT", { token: a.token, corpo: { form: { ...FORM, semEmail: true, email: "" } } });
    como(permissoesTotais(), "e2");
    expect((await chamar("semEmail", "POST", { id: a.id })).status).toBe(404);
    como(montarPermissoes({ equipes: ["visualizar", "gerenciar"] }));
    expect((await chamar("semEmail", "POST", { id: a.id })).status).toBe(403);
    expect((await prisma.admissao.findUnique({ where: { id: a.id } })).semEmailConfirmadoEm).toBeNull();
    como();
    expect((await chamar("semEmail", "POST", { id: a.id })).status).toBe(200);
  });

  it("9: desmarcar \"Não tenho e-mail\" derruba a confirmação; quem tem e-mail segue com o código, como sempre", async () => {
    const a = await convidar();
    await preencher(a.token, { semEmail: true, email: "" });
    expect((await chamar("semEmail", "POST", { id: a.id })).status).toBe(200);
    await chamar("rascunho", "PUT", { token: a.token, corpo: { form: { ...FORM, semEmail: false } } });
    expect((await prisma.admissao.findUnique({ where: { id: a.id } })).semEmailConfirmadoEm).toBeNull();
    const c = await chamar("concluir", "POST", { token: a.token });
    expect([c.status, c.json.erro]).toEqual([409, MSG_EMAIL_NAO_VERIFICADO]);
    await confirmarCodigo(a.token, FORM.email);
    expect((await chamar("concluir", "POST", { token: a.token })).status).toBe(200);
    expect((await prisma.tecnico.findUnique({ where: { id: a.colaborador.id } })).email).toBe(FORM.email);
  });

  /* ───────── 10 ───────── */

  it("10: a escala grava pela rota (as faixas saem) e vai para o contrato como escrita; a faixa noturna grava e conta", async () => {
    const a = await convidar();
    const t = await prisma.tecnico.findUnique({ where: { id: a.colaborador.id } });
    const corpo = { nome: t.nome, cpf: t.cpf, telefone: t.telefone, statusColaborador: t.statusColaborador };
    const p1 = await chamar("tecnico", "PUT", { id: t.id, corpo: { ...corpo, jornadaFaixas: [], jornadaEscala: "12x36, das 07:00 às 19:00" } });
    expect(p1.status, JSON.stringify(p1.json)).toBe(200);
    expect(await prisma.tecnico.findUnique({ where: { id: t.id }, select: { jornadaEscala: true, jornadaFaixas: true, jornadaEntrada: true } }))
      .toEqual({ jornadaEscala: "12x36, das 07:00 às 19:00", jornadaFaixas: null, jornadaEntrada: null });
    await preencher(a.token, {});
    await confirmarCodigo(a.token, FORM.email);
    const c = await chamar("concluir", "POST", { token: a.token });
    expect(c.json.contrato).toContain("jornada Escala 12x36, das 07:00 às 19:00.");
    // de volta às faixas, com a noturna: a escala sai
    const noturna = { dias: ["SEG", "TER", "QUA", "QUI", "SEX"], entrada: "22:00", saida: "06:00", intervaloInicio: "02:00", intervaloFim: "03:00" };
    const p2 = await chamar("tecnico", "PUT", { id: t.id, corpo: { ...corpo, jornadaFaixas: [noturna], jornadaEscala: null } });
    expect(p2.status, JSON.stringify(p2.json)).toBe(200);
    expect(await prisma.tecnico.findUnique({ where: { id: t.id }, select: { jornadaEscala: true, jornadaEntrada: true, jornadaSaida: true } }))
      .toEqual({ jornadaEscala: null, jornadaEntrada: "22:00", jornadaSaida: "06:00" });
    // igual (entrada = saída) continua recusado
    const p3 = await chamar("tecnico", "PUT", { id: t.id, corpo: { ...corpo, jornadaFaixas: [{ ...noturna, saida: "22:00", intervaloInicio: null, intervaloFim: null }] } });
    expect(p3.status).toBe(400);
  });
});
