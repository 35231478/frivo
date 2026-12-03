/**
 * CONVITE DE ACESSO POR E-MAIL — rotas reais com Prisma num PostgreSQL real (dados fictícios, duas empresas). Prova:
 *  - Acesso ao app do colaborador › "Enviar convite": cria o login TECNICO SEM senha conhecida, grava só o HASH do token,
 *    manda o e-mail (modelo CONVITE_USUARIO) com o link; a ficha mostra "convite enviado" (quando, por quem, expira em);
 *  - o técnico abre o link, cria a senha e ENTRA (a senha é a dele); o link morre (uso único); reenviar substitui o
 *    anterior; vencido = "expirou"; cancelar = sem acesso e o link para de valer; bloquear encerra o convite;
 *    "Avançado › senha manual" continua e encerra o convite; quem já entrou não recebe link (só "Esqueci minha senha");
 *  - Configurações › Usuários: o MESMO convite (criar, reenviar, cancelar), com as travas da tela de Usuários;
 *  - segurança: nada de senha/hash/token em resposta, e-mail ou banco; limite de links recusados por IP; limite de
 *    convites por pessoa; RBAC (Configurações › gerenciar);
 *  - MULTIEMPRESA: a empresa B não vê, não convida, não cancela o acesso da empresa A; um convite gravado com a empresa
 *    errada não abre; o link de uma empresa nunca define a senha de login de outra.
 *   PG_TESTE_URL="postgresql://root@localhost/postgres?host=/var/run/postgresql" npx vitest run tests/unit/convite-acesso-pg
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import bcrypt from "bcryptjs";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { PRESETS, montarPermissoes, permissoesTotais, type Permissoes } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_convite_acesso_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
process.env.AUTH_SECRET = "segredo-de-teste-convite-acesso-32-caracteres!";

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
// E-mail: o que "saiu" fica guardado para conferir o conteúdo (Resend não é chamado)
const email = vi.hoisted(() => ({ ok: true, enviados: [] as any[] }));
vi.mock("@/lib/email", () => ({
  enviarEmail: vi.fn(async (_e: string, p: any) => { email.enviados.push({ empresaId: _e, ...p }); return email.ok ? { ok: true } : { ok: false, erro: "E-mail não configurado ou inativo." }; }),
}));

const logar = (id: string, empresaId: string, role = "ADMIN", permissoes: Permissoes = permissoesTotais()) => {
  sessao.atual = { user: { id, name: id, email: `${id}@ficticio.test`, empresaId, role, permissoes, tecnicoId: null } };
};
const comoAna = () => logar("uAna", "eA");          // admin da empresa A
const comoBeto = () => logar("uBeto", "eB");        // admin da empresa B
const SEM_CONFIG = montarPermissoes({ equipes: ["visualizar", "gerenciar"] });

let ip = 0;
async function chamar(rota: string, metodo: string, params: Record<string, string> = {}, corpo?: unknown, query = "", cabecalhos: Record<string, string> = {}) {
  const mod = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
  const req = new NextRequest(`http://localhost:3000/api/x${query}`, {
    method: metodo, headers: { "Content-Type": "application/json", "x-forwarded-for": `10.0.0.${ip}`, ...cabecalhos },
    body: corpo === undefined ? undefined : JSON.stringify(corpo),
  });
  const res: Response = await mod[metodo](req, { params: Promise.resolve(params) });
  const tipo = res.headers.get("content-type") ?? "";
  return { status: res.status, json: tipo.includes("json") ? await res.json() : null };
}
const acessoTec = (id: string, metodo: "GET" | "POST" | "PUT", corpo?: unknown) => chamar("tecnicos/[id]/acesso", metodo, { id }, corpo);
const acessoUsu = (id: string, metodo: "GET" | "POST", corpo?: unknown) => chamar("usuarios/[id]/acesso", metodo, { id }, corpo);
const abrirLink = (token: string) => chamar("publico/definir-senha", "GET", {}, undefined, `?token=${encodeURIComponent(token)}`);
const criarSenha = (token: string, senha: string) => chamar("publico/definir-senha", "POST", {}, { token, senha, confirmar: senha });
const tokenDe = (link: string) => new URL(link).searchParams.get("token")!;
const sha = (t: string) => createHash("sha256").update(t).digest("base64url");

describe.skipIf(!URL_PG)("Convite de acesso por e-mail (PostgreSQL real)", () => {
  let prisma: any;

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await Promise.all(["tecnicos/[id]/acesso", "usuarios/[id]/acesso", "publico/definir-senha", "cadastros/[entidade]", "esqueci-senha"].map((r) => import(/* @vite-ignore */ `@/app/api/${r}/route`).catch(() => null)));

    await prisma.empresa.createMany({ data: [
      { id: "eA", nome: "Clima Fictícia A", nomeFantasia: "Clima A", cnpj: "11111111000111", email: "a@ficticio.test" },
      { id: "eB", nome: "Frio Fictício B", nomeFantasia: "Frio B", cnpj: "22222222000122", email: "b@ficticio.test" },
    ] });
    await prisma.perfilAcesso.createMany({ data: [
      { id: "pTecA", empresaId: "eA", nome: "Técnico de Campo", tipo: "TECNICO", padraoSistema: true, permissoes: PRESETS.TECNICO as any },
      { id: "pTecB", empresaId: "eB", nome: "Técnico de Campo", tipo: "TECNICO", padraoSistema: true, permissoes: PRESETS.TECNICO as any },
      { id: "pFinA", empresaId: "eA", nome: "Financeiro", tipo: "FINANCEIRO", padraoSistema: false, permissoes: PRESETS.FINANCEIRO as any },
    ] });
    const h = await bcrypt.hash("Senha-antiga-1", 4);
    await prisma.usuario.createMany({ data: [
      { id: "uAna", empresaId: "eA", nome: "Ana Fictícia", email: "ana@ficticio.test", senha: h, role: "ADMIN", ultimoAcesso: new Date() },
      { id: "uVet", empresaId: "eA", nome: "Vera Veterana", email: "vera@ficticio.test", senha: h, role: "OPERADOR", perfilAcessoId: "pFinA", ultimoAcesso: new Date() },
      { id: "uBeto", empresaId: "eB", nome: "Beto Fictício", email: "beto@ficticio.test", senha: h, role: "ADMIN", ultimoAcesso: new Date() },
    ] });
    await prisma.tecnico.createMany({ data: [
      { id: "t1", empresaId: "eA", nome: "João Fictício", cpf: "1", telefone: "11999990001", email: "joao@ficticio.test" },
      { id: "t2", empresaId: "eA", nome: "Maria Fictícia", cpf: "2", telefone: "11999990002", email: "maria@ficticio.test" },
      { id: "t3", empresaId: "eA", nome: "Sem E-mail", cpf: "3", telefone: "11999990003", email: null },
      { id: "t4", empresaId: "eA", nome: "Paulo Fictício", cpf: "4", telefone: "11999990004", email: "paulo@ficticio.test" },
      { id: "tB", empresaId: "eB", nome: "Bruno Fictício", cpf: "9", telefone: "11999990009", email: "bruno@ficticio.test" },
    ] });
  }, 120_000);

  afterAll(async () => {
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  beforeEach(() => { email.ok = true; email.enviados = []; ip++; comoAna(); });

  describe("Acesso ao app do colaborador", () => {
    let token1 = "";

    it("sem acesso: a ficha mostra SEM_ACESSO; sem Configurações › gerenciar = 403; sem e-mail = erro no campo", async () => {
      expect((await acessoTec("t1", "GET")).json).toMatchObject({ temLogin: false, situacao: "SEM_ACESSO", convite: null, podeConvidar: true });
      logar("uSup", "eA", "OPERADOR", SEM_CONFIG);
      expect((await acessoTec("t1", "POST", { acao: "convidar" })).status).toBe(403);
      comoAna();
      const r = await acessoTec("t3", "POST", { acao: "convidar" });
      expect(r.status).toBe(400);
      expect(r.json.campos.email).toMatch(/Defina o e-mail/);
    });

    it("Enviar convite: login TECNICO sem senha conhecida, só o HASH do token no banco, e-mail com o link (sem senha)", async () => {
      const r = await acessoTec("t1", "POST", { acao: "convidar", canal: "email" });
      expect(r.status).toBe(200);
      expect(r.json).toMatchObject({ temLogin: true, acessoAtivo: true, role: "TECNICO", situacao: "CONVITE_ENVIADO", emailEnviado: true });
      expect(r.json.convite).toMatchObject({ enviadoPor: "Ana Fictícia", emailEnviado: true });
      const horas = (Date.parse(r.json.convite.expiraEm) - Date.parse(r.json.convite.enviadoEm)) / 3600_000;
      expect(horas).toBe(72);
      expect(r.json.link).toMatch(/^http:\/\/localhost:3000\/definir-senha\?token=/);
      token1 = tokenDe(r.json.link);

      const u = await prisma.usuario.findFirst({ where: { email: "joao@ficticio.test" } });
      expect(u).toMatchObject({ empresaId: "eA", role: "TECNICO", perfilAcessoId: "pTecA", ativo: true, trocarSenha: false });
      expect(u.senha).toMatch(/^\$2[aby]\$12\$/);
      const c = await prisma.conviteAcesso.findFirst({ where: { usuarioId: u.id } });
      expect(c).toMatchObject({ empresaId: "eA", enviadoPorId: "uAna", emailEnviado: true, encerradoEm: null, tokenHash: sha(token1) });
      // O token não está em lugar nenhum do banco
      expect(JSON.stringify(c)).not.toContain(token1);
      // O e-mail: modelo de convite, para o técnico, com o link e a validade — sem senha
      expect(email.enviados).toHaveLength(1);
      expect(email.enviados[0]).toMatchObject({ empresaId: "eA", tipo: "CONVITE_USUARIO", para: "joao@ficticio.test", variaveis: { usuario_nome: "João Fictício", validade_convite: "72 horas" } });
      expect(email.enviados[0].variaveis.link_definir_senha).toBe(r.json.link);
      expect(Object.keys(email.enviados[0].variaveis).sort()).toEqual(["link_definir_senha", "usuario_nome", "validade_convite"]);
      expect(JSON.stringify(email.enviados[0])).not.toMatch(/\$2[aby]\$/);
      expect(JSON.stringify(r.json)).not.toContain(u.senha);
      // A ficha, de novo: convite enviado (quando, por quem, expira em) — e o link NÃO volta no GET
      const g = await acessoTec("t1", "GET");
      expect(g.json).toMatchObject({ situacao: "CONVITE_ENVIADO", convite: { enviadoPor: "Ana Fictícia" } });
      expect(g.json.link).toBeUndefined();
    });

    it("o técnico abre o link, cria a senha e entra com ela; o link é de uso único; a ficha passa a ATIVO", async () => {
      expect((await abrirLink(token1)).json).toEqual({ nome: "João Fictício", email: "joao@ficticio.test", finalidade: "convite" });
      expect((await criarSenha(token1, "curta")).status).toBe(400);
      const r = await criarSenha(token1, "Joao-campo-2026");
      expect(r).toEqual({ status: 200, json: { ok: true, email: "joao@ficticio.test" } });
      const u = await prisma.usuario.findFirst({ where: { email: "joao@ficticio.test" } });
      expect(await bcrypt.compare("Joao-campo-2026", u.senha)).toBe(true);
      expect(u.trocarSenha).toBe(false);
      expect(await prisma.conviteAcesso.findFirst({ where: { usuarioId: u.id } })).toMatchObject({ encerradoMotivo: "USADO" });
      // Uso único
      expect((await criarSenha(token1, "Outra-senha-99")).json.erro).toMatch(/já foi usado/);
      expect((await abrirLink(token1)).status).toBe(400);
      expect(await bcrypt.compare("Joao-campo-2026", (await prisma.usuario.findUnique({ where: { id: u.id } })).senha)).toBe(true);
      expect((await acessoTec("t1", "GET")).json).toMatchObject({ situacao: "ATIVO", convite: null, podeConvidar: false });
      // Criou a senha e ainda não entrou: mesmo assim o gestor não consegue um link novo para trocar a senha dele
      expect(u.ultimoAcesso).toBeNull();
      const de = await acessoTec("t1", "POST", { acao: "convidar", canal: "link" });
      expect(de.status).toBe(409);
      expect(de.json.link).toBeUndefined();
    });

    it("depois de criar a senha, /inicio leva o técnico ao app (“Meu dia”) e o usuário do escritório à tela inicial dele", async () => {
      const { tecnicoDoUsuario } = await import("@/lib/tecnico/escopo");
      const { rotaInicialDoUsuario } = await import("@/lib/inicio/servidor");
      const { ROTA_TECNICO } = await import("@/lib/tecnico/modo");
      const u = await prisma.usuario.findFirst({ where: { email: "joao@ficticio.test" } });
      const tec = await tecnicoDoUsuario("eA", u.email);
      expect(tec?.id).toBe("t1");
      expect(await rotaInicialDoUsuario({ id: u.id, empresaId: "eA", role: "TECNICO", permissoes: PRESETS.TECNICO, tecnicoId: tec!.id } as any)).toBe(ROTA_TECNICO);
      expect(await rotaInicialDoUsuario({ id: "uAna", empresaId: "eA", role: "ADMIN", permissoes: permissoesTotais(), tecnicoId: null } as any)).not.toBe(ROTA_TECNICO);
    });

    it("quem já entrou não recebe link (nem por e-mail): só “Esqueci minha senha” ou Avançado", async () => {
      await prisma.usuario.updateMany({ where: { email: "joao@ficticio.test" }, data: { ultimoAcesso: new Date() } });
      const r = await acessoTec("t1", "POST", { acao: "convidar", canal: "link" });
      expect(r.status).toBe(409);
      expect(r.json.link).toBeUndefined();
      expect(email.enviados).toHaveLength(0);
      expect((await acessoTec("t1", "GET")).json.podeConvidar).toBe(false);
    });

    it("bloquear (PUT) inativa o login; desbloquear devolve", async () => {
      let r = await acessoTec("t1", "PUT", { acessoAtivo: false });
      expect(r.json).toMatchObject({ situacao: "BLOQUEADO", acessoAtivo: false });
      r = await acessoTec("t1", "PUT", { acessoAtivo: true });
      expect(r.json).toMatchObject({ situacao: "ATIVO", acessoAtivo: true });
    });

    it("reenviar: o convite novo substitui o anterior (o link velho diz que foi substituído)", async () => {
      const a = await acessoTec("t2", "POST", { acao: "convidar", canal: "email" });
      const b = await acessoTec("t2", "POST", { acao: "convidar", canal: "link" });
      expect(b.json).toMatchObject({ situacao: "CONVITE_ENVIADO", emailEnviado: false, convite: { emailEnviado: false } });
      expect(email.enviados).toHaveLength(1); // "Copiar link" / WhatsApp não manda e-mail
      expect((await abrirLink(tokenDe(a.json.link))).json.erro).toMatch(/substituído/);
      expect((await abrirLink(tokenDe(b.json.link))).status).toBe(200);
      expect(await prisma.conviteAcesso.count({ where: { usuario: { email: "maria@ficticio.test" }, encerradoEm: null } })).toBe(1);
    });

    it("vencido: o link diz que expirou e a ficha mostra CONVITE_EXPIRADO (reenviar gera outro)", async () => {
      const r = await acessoTec("t2", "POST", { acao: "convidar", canal: "link" });
      await prisma.conviteAcesso.updateMany({ where: { tokenHash: sha(tokenDe(r.json.link)) }, data: { expiraEm: new Date(Date.now() - 1000) } });
      expect((await abrirLink(tokenDe(r.json.link))).json.erro).toMatch(/expirou/);
      expect((await criarSenha(tokenDe(r.json.link), "Maria-campo-2026")).status).toBe(400);
      expect((await acessoTec("t2", "GET")).json).toMatchObject({ situacao: "CONVITE_EXPIRADO", podeConvidar: true });
    });

    it("cancelar: o link para de valer e, sem senha criada, o login fica SEM ACESSO (nem o “Esqueci” entra); convidar de novo reativa", async () => {
      const r = await acessoTec("t2", "POST", { acao: "convidar", canal: "link" });
      const c = await acessoTec("t2", "POST", { acao: "cancelar" });
      expect(c.json).toMatchObject({ situacao: "SEM_ACESSO", acessoAtivo: false });
      expect((await abrirLink(tokenDe(r.json.link))).json.erro).toMatch(/Link inválido/);
      const u = await prisma.usuario.findFirst({ where: { email: "maria@ficticio.test" } });
      expect(u.ativo).toBe(false);
      const d = await acessoTec("t2", "POST", { acao: "convidar", canal: "email" });
      expect(d.json).toMatchObject({ situacao: "CONVITE_ENVIADO", acessoAtivo: true });
    });

    it("bloquear com convite valendo encerra o convite (o link não abre mais)", async () => {
      const r = await acessoTec("t2", "POST", { acao: "convidar", canal: "link" });
      await acessoTec("t2", "PUT", { acessoAtivo: false });
      expect((await abrirLink(tokenDe(r.json.link))).status).toBe(400);
      expect(await prisma.conviteAcesso.findFirst({ where: { tokenHash: sha(tokenDe(r.json.link)) } })).toMatchObject({ encerradoMotivo: "BLOQUEADO" });
    });

    it("Avançado › senha manual continua: grava o hash, pede troca no 1º acesso e encerra o convite", async () => {
      const r = await acessoTec("t4", "POST", { acao: "convidar", canal: "link" });
      const m = await acessoTec("t4", "PUT", { acessoAtivo: true, senha: "Paulo-manual-1" });
      expect(m.json).toMatchObject({ situacao: "ATIVO" });
      expect(JSON.stringify(m.json)).not.toContain("Paulo-manual-1");
      const u = await prisma.usuario.findFirst({ where: { email: "paulo@ficticio.test" } });
      expect(u.trocarSenha).toBe(true);
      expect(await bcrypt.compare("Paulo-manual-1", u.senha)).toBe(true);
      expect((await abrirLink(tokenDe(r.json.link))).json.erro).toMatch(/já foi usado/);
    });

    it("e-mail não configurado: o convite existe do mesmo jeito e o link volta para copiar / WhatsApp", async () => {
      email.ok = false;
      await prisma.usuario.deleteMany({ where: { email: "paulo@ficticio.test" } });
      const r = await acessoTec("t4", "POST", { acao: "convidar", canal: "email" });
      expect(r.json).toMatchObject({ situacao: "CONVITE_ENVIADO", emailEnviado: false, erroEmail: expect.stringMatching(/não configurado/) });
      expect(r.json.convite.emailEnviado).toBe(false);
      expect((await abrirLink(tokenDe(r.json.link))).status).toBe(200);
    });
  });

  describe("Configurações › Usuários (o mesmo convite)", () => {
    it("criar usuário manda o convite e a resposta traz a situação (sem hash da senha)", async () => {
      const r = await chamar("cadastros/[entidade]", "POST", { entidade: "usuarios" }, { nome: "Nina Fictícia", email: "nina@ficticio.test" });
      expect(r.status).toBe(201);
      expect(r.json).not.toHaveProperty("senha");
      expect(r.json.acesso).toMatchObject({ situacao: "CONVITE_ENVIADO", convite: { enviadoPor: "Ana Fictícia", emailEnviado: true } });
      const ok = await criarSenha(tokenDe(r.json.convite.link), "Nina-escritorio-1");
      expect(ok.status).toBe(200);
      expect((await acessoUsu(r.json.id, "GET")).json).toMatchObject({ situacao: "ATIVO" });
    });

    it("reenviar e cancelar pelo /api/usuarios/[id]/acesso; a lista mostra a situação do convite", async () => {
      const c = await chamar("cadastros/[entidade]", "POST", { entidade: "usuarios" }, { nome: "Otto Fictício", email: "otto@ficticio.test" });
      const r = await acessoUsu(c.json.id, "POST", { acao: "convidar", canal: "link" });
      expect(r.json).toMatchObject({ situacao: "CONVITE_ENVIADO" });
      const lista = await chamar("cadastros/[entidade]", "GET", { entidade: "usuarios" }, undefined, "?pagina=1&ativo=todos");
      const linha = lista.json.itens.find((u: any) => u.id === c.json.id);
      expect(linha.acesso.situacao).toBe("CONVITE_ENVIADO");
      expect(JSON.stringify(lista.json)).not.toMatch(/\$2[aby]\$/);
      const x = await acessoUsu(c.json.id, "POST", { acao: "cancelar" });
      expect(x.json).toMatchObject({ situacao: "SEM_ACESSO", acessoAtivo: false });
      expect((await abrirLink(tokenDe(r.json.link))).status).toBe(400);
    });

    it("travas: o próprio usuário, quem já entrou e quem tem mais acesso", async () => {
      expect((await acessoUsu("uAna", "POST", { acao: "convidar" })).status).toBe(400);
      const v = await acessoUsu("uVet", "POST", { acao: "convidar" });
      expect(v.status).toBe(409);
      expect(v.json.link).toBeUndefined();
      logar("uSup", "eA", "OPERADOR", montarPermissoes({ configuracoes: ["visualizar", "gerenciar"] }));
      expect((await acessoUsu("uVet", "POST", { acao: "convidar" })).status).toBe(403);
    });
  });

  describe("Multiempresa", () => {
    it("a empresa B não vê, não convida e não cancela o acesso da empresa A (404)", async () => {
      comoBeto();
      expect((await acessoTec("t2", "GET")).status).toBe(404);
      expect((await acessoTec("t2", "POST", { acao: "convidar" })).status).toBe(404);
      expect((await acessoTec("t2", "POST", { acao: "cancelar" })).status).toBe(404);
      const maria = await prisma.usuario.findFirst({ where: { email: "maria@ficticio.test" } });
      expect((await acessoUsu(maria.id, "GET")).status).toBe(404);
      expect((await acessoUsu(maria.id, "POST", { acao: "convidar" })).status).toBe(404);
      expect(email.enviados).toHaveLength(0);
    });

    it("o convite da empresa B serve só ao login da B; um convite gravado com a empresa errada não abre", async () => {
      comoBeto();
      const r = await acessoTec("tB", "POST", { acao: "convidar", canal: "link" });
      expect(r.json.situacao).toBe("CONVITE_ENVIADO");
      const bruno = await prisma.usuario.findFirst({ where: { email: "bruno@ficticio.test" } });
      expect(bruno.empresaId).toBe("eB");
      expect(await prisma.conviteAcesso.findFirst({ where: { usuarioId: bruno.id } })).toMatchObject({ empresaId: "eB", enviadoPorId: "uBeto" });
      // Um convite (válido, no prazo) gravado para o login da A com a empresa B: não abre
      const { novoTokenConvite, hashDoToken } = await import("@/lib/acesso/convite-acesso");
      const t = novoTokenConvite();
      const maria = await prisma.usuario.findFirst({ where: { email: "maria@ficticio.test" } });
      await prisma.conviteAcesso.create({ data: { empresaId: "eB", usuarioId: maria.id, tokenHash: hashDoToken(t), expiraEm: new Date(Date.now() + 3600_000) } });
      expect((await abrirLink(t)).json.erro).toMatch(/Link inválido/);
      expect((await criarSenha(t, "Invasor-B-2026")).status).toBe(400);
      expect(await bcrypt.compare("Invasor-B-2026", (await prisma.usuario.findUnique({ where: { id: maria.id } })).senha)).toBe(false);
      // E o link verdadeiro da B define a senha do login da B, e só dele
      expect((await criarSenha(tokenDe(r.json.link), "Bruno-campo-2026")).json).toEqual({ ok: true, email: "bruno@ficticio.test" });
    });

    it("empresa inativa: o link não abre", async () => {
      comoBeto();
      const bruno = await prisma.usuario.findFirst({ where: { email: "bruno@ficticio.test" } });
      await prisma.usuario.update({ where: { id: bruno.id }, data: { ultimoAcesso: null } });
      await prisma.conviteAcesso.deleteMany({ where: { usuarioId: bruno.id } });
      const r = await acessoTec("tB", "POST", { acao: "convidar", canal: "link" });
      await prisma.empresa.update({ where: { id: "eB" }, data: { ativo: false } });
      expect((await abrirLink(tokenDe(r.json.link))).status).toBe(400);
      await prisma.empresa.update({ where: { id: "eB" }, data: { ativo: true } });
    });
  });

  describe("Segurança", () => {
    it("link recusado conta por IP: passou de 20 em 1 h, nem um link bom é conferido (429) — e o link não revela nada", async () => {
      const bom = await acessoTec("t2", "POST", { acao: "convidar", canal: "link" });
      const falso = "A".repeat(43);
      const r1 = await abrirLink(falso);
      const r2 = await abrirLink("lixo");
      expect(r1.json.erro).toBe(r2.json.erro); // não existe / malformado: a mesma resposta
      for (let i = 0; i < 18; i++) await abrirLink(`${"B".repeat(42)}${i % 10}`);
      const r = await abrirLink(tokenDe(bom.json.link));
      expect(r.status).toBe(429);
      expect(JSON.stringify(r.json)).not.toContain("maria");
      ip++; // outro IP segue normal
      expect((await abrirLink(tokenDe(bom.json.link))).status).toBe(200);
    });

    it("convites demais para a mesma pessoa em 1 h: 429 (não vira máquina de mandar e-mail)", async () => {
      for (let i = 0; i < 10; i++) await acessoTec("t4", "POST", { acao: "convidar", canal: "link" }).then((x) => x);
      const r = await acessoTec("t4", "POST", { acao: "convidar", canal: "email" });
      expect(r.status).toBe(429);
      expect(r.json.erro).toMatch(/Muitos convites/);
    });

    it("“Esqueci minha senha” (link assinado) também encerra um convite que estivesse valendo", async () => {
      const { gerarTokenSenha } = await import("@/lib/usuarios/convite");
      await prisma.tentativaAcesso.deleteMany({});
      const r = await acessoTec("t2", "POST", { acao: "convidar", canal: "link" });
      const u = await prisma.usuario.findFirst({ where: { email: "maria@ficticio.test" } });
      const rec = gerarTokenSenha(u, "recuperacao");
      expect((await criarSenha(rec, "Maria-pelo-esqueci-1")).status).toBe(200);
      expect(await prisma.conviteAcesso.findFirst({ where: { tokenHash: sha(tokenDe(r.json.link)) } })).toMatchObject({ encerradoMotivo: "SENHA_DEFINIDA" });
      expect((await acessoTec("t2", "GET")).json.situacao).toBe("ATIVO");
    });
  });
});
