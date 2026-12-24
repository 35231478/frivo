/**
 * Acesso e contador, PR 4 — o convite do contador (Configurações › Contador) em PostgreSQL real, pelas rotas de verdade.
 *
 * Convidar cria o login com o perfil do tipo Contador (o perfil nasce no primeiro convite, se a empresa não tem) e manda o
 * convite de sempre (link de uso único). No máximo 2 contadores com acesso por empresa, inclusive com dois convites ao
 * mesmo tempo. Reenviar encerra o convite anterior. Revogar deixa o login inativo e a sessão aberta cai na requisição
 * seguinte. O e-mail de um contador revogado volta a ter acesso. Multiempresa: uma empresa não vê nem mexe no contador da
 * outra. O limite também vale em Configurações › Usuários. O perfil que nasce no convite exige a verificação em duas
 * etapas (decisão do Edione, 22/12); o perfil Contador que a empresa já tinha fica como está. Pula sem PG_TESTE_URL.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { PRESETS, montarPermissoes } from "@/lib/permissoes";
import { precisaAtivarDoisFatores } from "@/lib/acesso/dois-fatores-obrigatorio";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_contador_convite_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
const emails = vi.hoisted(() => ({ enviados: [] as any[] }));
vi.mock("@/lib/email", () => ({ enviarEmail: vi.fn(async (_empresaId: string, m: any) => { emails.enviados.push(m); return { ok: true }; }) }));

const GERENCIA = montarPermissoes({ configuracoes: ["visualizar", "gerenciar"], financeiro: ["visualizar", "contasReceber", "fluxoCaixa", "fiscal"], dashboard: ["visualizar"] });
const SEM_FINANCEIRO = montarPermissoes({ configuracoes: ["visualizar", "gerenciar"] });
const como = (id: string, empresaId: string, permissoes: unknown, extra: Record<string, unknown> = {}) => {
  sessao.atual = { user: { id, name: id, email: `${id}@ficticio.test`, empresaId, role: "OPERADOR", permissoes, ...extra } };
};

describe.skipIf(!URL_PG)("convite do contador (PostgreSQL real)", () => {
  let prisma: any;
  let rotaLista: typeof import("@/app/api/contadores/route");
  let rotaUm: typeof import("@/app/api/contadores/[id]/route");

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=8`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    process.env.AUTH_SECRET = "segredo-de-teste-contador-convite-com-32-caracteres";
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    rotaLista = await import("@/app/api/contadores/route");
    rotaUm = await import("@/app/api/contadores/[id]/route");

    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Clima Total (fictícia)", cnpj: "12.345.678/0001-90", email: "c@climatotal.exemplo" },
      { id: "e2", nome: "Outra (fictícia)", cnpj: "98.765.432/0001-10", email: "o@outra.exemplo" },
    ] });
    await prisma.perfilAcesso.createMany({ data: [
      { id: "pFin", empresaId: "e1", nome: "Financeiro", tipo: "FINANCEIRO", cor: "#8B5CF6", permissoes: GERENCIA },
      { id: "pOutraCont", empresaId: "e2", nome: "Contador", tipo: "CONTADOR", cor: "#8B5CF6", permissoes: PRESETS.CONTADOR },
    ] });
    await prisma.usuario.createMany({ data: [
      { id: "uAdm", empresaId: "e1", nome: "Marina", email: "marina@climatotal.exemplo", senha: "x", role: "ADMIN" },
      { id: "uFin", empresaId: "e1", nome: "Fátima", email: "fatima@climatotal.exemplo", senha: "x", role: "OPERADOR", perfilAcessoId: "pFin" },
      { id: "uAdm2", empresaId: "e2", nome: "Otávio", email: "otavio@outra.exemplo", senha: "x", role: "ADMIN" },
      { id: "uCont2", empresaId: "e2", nome: "Contador da outra", email: "contador@outra.exemplo", senha: "x", role: "OPERADOR", perfilAcessoId: "pOutraCont" },
    ] });
  }, 180_000);

  afterAll(async () => {
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  beforeEach(() => { emails.enviados = []; como("uFin", "e1", GERENCIA); });

  const convidar = async (nome: string, email: string) => {
    const res = await rotaLista.POST(new NextRequest("http://localhost/api/contadores", { method: "POST", body: JSON.stringify({ nome, email }) }));
    return { status: res.status, d: await res.json() };
  };
  const acao = async (id: string, corpo: Record<string, unknown>) => {
    const res = await rotaUm.POST(new NextRequest(`http://localhost/api/contadores/${id}`, { method: "POST", body: JSON.stringify(corpo) }), { params: Promise.resolve({ id }) });
    return { status: res.status, d: await res.json() };
  };
  const lista = async () => (await rotaLista.GET()).json();

  let renataId = "";
  let joaoId = "";

  it("sem contador: a lista vem vazia (0 de 2) e a empresa ainda não tem perfil Contador", async () => {
    const d = await lista();
    expect(d.contadores).toEqual([]);
    expect(d.limite).toEqual({ limite: 2, usados: 0, cheio: false });
    expect(await prisma.perfilAcesso.count({ where: { empresaId: "e1", tipo: "CONTADOR" } })).toBe(0);
  });

  it("convidar: nasce o perfil Contador (pronto), o login com ele, e o convite sai por e-mail; a senha nunca", async () => {
    const { status, d } = await convidar("Renata Lima", "  Renata@Contabil.exemplo ");
    expect(status).toBe(201);
    renataId = d.contador.id;
    expect(d.contador).toMatchObject({ nome: "Renata Lima", email: "renata@contabil.exemplo", situacao: "PENDENTE" });
    expect(d.emailEnviado).toBe(true);
    expect(d.link).toMatch(/\/definir-senha\?token=/);
    expect(d.limite).toEqual({ limite: 2, usados: 1, cheio: false });
    const perfis = await prisma.perfilAcesso.findMany({ where: { empresaId: "e1", tipo: "CONTADOR" } });
    expect(perfis).toHaveLength(1);
    // o perfil que nasce no convite exige a verificação em duas etapas: o contador liga no primeiro acesso
    expect(perfis[0]).toMatchObject({ nome: "Contador", ativo: true, exigirDoisFatores: true });
    expect(perfis[0].permissoes).toEqual(JSON.parse(JSON.stringify(PRESETS.CONTADOR)));
    const u = await prisma.usuario.findUnique({ where: { id: renataId } });
    expect(u).toMatchObject({ empresaId: "e1", role: "OPERADOR", ativo: true, perfilAcessoId: perfis[0].id });
    expect(precisaAtivarDoisFatores({ ...u, perfilAcesso: perfis[0] })).toBe(true);
    expect(emails.enviados).toHaveLength(1);
    expect(emails.enviados[0]).toMatchObject({ tipo: "CONVITE_USUARIO", para: "renata@contabil.exemplo" });
    // só o nome, o link e a validade: nenhuma senha vai no e-mail
    expect(Object.keys(emails.enviados[0].variaveis).sort()).toEqual(["link_definir_senha", "usuario_nome", "validade_convite"]);
    const convites = await prisma.conviteAcesso.findMany({ where: { usuarioId: renataId } });
    expect(convites).toHaveLength(1);
    expect(convites[0]).toMatchObject({ empresaId: "e1", enviadoPorId: "uFin", emailEnviado: true, encerradoEm: null });
  });

  it("o mesmo e-mail de novo, o login de outro perfil desta empresa e o de outra empresa: recusados, sem criar nada", async () => {
    expect(await convidar("Renata", "renata@contabil.exemplo")).toMatchObject({ status: 409, d: { campos: { email: expect.stringContaining("Reenviar") } } });
    expect(await convidar("Fátima", "fatima@climatotal.exemplo")).toMatchObject({ status: 409, d: { campos: { email: expect.stringContaining("outro perfil") } } });
    expect(await convidar("Alguém", "contador@outra.exemplo")).toMatchObject({ status: 409, d: { campos: { email: expect.stringContaining("já é login em outra empresa") } } });
    expect(await convidar("", "x@y.exemplo")).toMatchObject({ status: 400, d: { campos: { nome: expect.any(String) } } });
    expect(await convidar("Nome", "nao-e-email")).toMatchObject({ status: 400, d: { campos: { email: expect.any(String) } } });
    expect(await prisma.usuario.count({ where: { empresaId: "e1", perfilAcesso: { tipo: "CONTADOR" } } })).toBe(1);
  });

  it("quem não tem os acessos do perfil Contador não convida (a trava de Usuários); sem Configurações › Gerenciar, nada", async () => {
    como("uSemFin", "e1", SEM_FINANCEIRO);
    expect((await convidar("Pedro", "pedro@contabil.exemplo")).status).toBe(403);
    como("uNada", "e1", montarPermissoes({ financeiro: ["visualizar"] }));
    expect((await convidar("Pedro", "pedro@contabil.exemplo")).status).toBe(403);
    expect((await rotaLista.GET()).status).toBe(403);
    // o próprio contador (somente leitura) não tem a permissão
    como(renataId, "e1", PRESETS.CONTADOR, { somenteLeitura: true });
    expect((await rotaLista.GET()).status).toBe(403);
    expect((await acao(renataId, { acao: "revogar" })).status).toBe(403);
  });

  it("limite de 2: o segundo usa o mesmo perfil; o terceiro é recusado; dois ao mesmo tempo na última vaga, só um passa", async () => {
    const j = await convidar("João Souza", "joao@contabil.exemplo");
    expect(j.status).toBe(201);
    joaoId = j.d.contador.id;
    expect(j.d.limite).toEqual({ limite: 2, usados: 2, cheio: true });
    expect(await prisma.perfilAcesso.count({ where: { empresaId: "e1", tipo: "CONTADOR" } })).toBe(1);
    const t = await convidar("Terceiro", "terceiro@contabil.exemplo");
    expect(t.status).toBe(409);
    expect(t.d.erro).toContain("2 contadores");
    expect(await prisma.usuario.findFirst({ where: { email: "terceiro@contabil.exemplo" } })).toBeNull();

    // libera uma vaga e manda dois convites ao mesmo tempo
    await prisma.usuario.update({ where: { id: joaoId }, data: { ativo: false } });
    const [a, b] = await Promise.all([convidar("Ana", "ana@contabil.exemplo"), convidar("Bia", "bia@contabil.exemplo")]);
    expect([a.status, b.status].sort()).toEqual([201, 409]);
    expect(await prisma.usuario.count({ where: { empresaId: "e1", ativo: true, perfilAcesso: { tipo: "CONTADOR" } } })).toBe(2);
    // desfaz: tira quem entrou e devolve o João
    const entrou = a.status === 201 ? a.d.contador.id : b.d.contador.id;
    await prisma.conviteAcesso.deleteMany({ where: { usuarioId: entrou } });
    await prisma.usuario.delete({ where: { id: entrou } });
    await prisma.usuario.update({ where: { id: joaoId }, data: { ativo: true } });
  });

  it("reenviar: um convite novo, o anterior para de valer (substituído)", async () => {
    const { status, d } = await acao(renataId, { acao: "reenviar" });
    expect(status).toBe(200);
    expect(d.contador.situacao).toBe("PENDENTE");
    expect(d.link).toMatch(/token=/);
    const convites = await prisma.conviteAcesso.findMany({ where: { usuarioId: renataId }, orderBy: { criadoEm: "asc" } });
    expect(convites).toHaveLength(2);
    expect(convites[0].encerradoMotivo).toBe("SUBSTITUIDO");
    expect(convites[1].encerradoEm).toBeNull();
  });

  it("reenviar pede os acessos do perfil Contador, como o convidar: o link dá a senha do contador", async () => {
    // Varredura 22/12: quem só tem Configurações › Gerenciar recebia o link (canal "link") e entrava como o contador
    const antes = await prisma.conviteAcesso.count({ where: { usuarioId: renataId } });
    como("uSemFin", "e1", SEM_FINANCEIRO);
    const r = await acao(renataId, { acao: "reenviar", canal: "link" });
    expect(r.status).toBe(403);
    expect(r.d.link).toBeUndefined();
    expect(r.d.erro).toContain("só um administrador");
    expect(await prisma.conviteAcesso.count({ where: { usuarioId: renataId } })).toBe(antes);
  });

  it("quem já criou a senha aparece como Ativo e não recebe link (senão quem convida entraria no lugar dela)", async () => {
    await prisma.conviteAcesso.updateMany({ where: { usuarioId: joaoId, encerradoEm: null }, data: { encerradoEm: new Date(), encerradoMotivo: "USADO" } });
    await prisma.usuario.update({ where: { id: joaoId }, data: { ultimoAcesso: new Date("2027-06-20T12:00:00Z") } });
    const d = await lista();
    expect(d.contadores.map((c: any) => [c.nome, c.situacao])).toEqual([["João Souza", "ATIVO"], ["Renata Lima", "PENDENTE"]]);
    const r = await acao(joaoId, { acao: "reenviar" });
    expect(r.status).toBe(409);
    expect(JSON.stringify(r.d)).not.toContain("token=");
  });

  it("multiempresa: a outra empresa não lista, não reenvia e não revoga o contador desta", async () => {
    como("uAdm2", "e2", PRESETS.ADMINISTRADOR, { role: "ADMIN" });
    sessao.atual.user.role = "ADMIN";
    const d = await lista();
    expect(d.contadores.map((c: any) => c.email)).toEqual(["contador@outra.exemplo"]);
    expect((await acao(renataId, { acao: "revogar" })).status).toBe(404);
    expect((await acao(renataId, { acao: "reenviar" })).status).toBe(404);
    expect((await prisma.usuario.findUnique({ where: { id: renataId } })).ativo).toBe(true);
    // e um usuário comum desta empresa não é tratado como contador
    como("uFin", "e1", GERENCIA);
    expect((await acao("uAdm", { acao: "revogar" })).status).toBe(404);
  });

  it("revogar: o login fica inativo, o convite para de valer, a vaga volta e a sessão aberta cai na requisição seguinte", async () => {
    const { conferirTokenAtivo } = await import("@/lib/sessao-ativa");
    // O token como o login emite: o perfil exige a verificação em duas etapas e o João ainda não ligou
    const token = { id: joaoId, sub: joaoId, empresaId: "e1", role: "OPERADOR", permissoes: PRESETS.CONTADOR, somenteLeitura: true, ativarDoisFatores: true };
    expect(await conferirTokenAtivo(token as any, false)).not.toBeNull();
    // Um token sem a marca (de antes da exigência) não passa: a pessoa entra de novo e cai na tela de ligar o código
    expect(await conferirTokenAtivo({ ...token, ativarDoisFatores: undefined } as any, false)).toBeNull();

    const r = await acao(renataId, { acao: "revogar" });
    expect(r).toMatchObject({ status: 200, d: { revogado: renataId, limite: { usados: 1, cheio: false } } });
    expect((await prisma.usuario.findUnique({ where: { id: renataId } })).ativo).toBe(false);
    expect(await prisma.conviteAcesso.count({ where: { usuarioId: renataId, encerradoEm: null } })).toBe(0);
    expect((await prisma.conviteAcesso.findFirst({ where: { usuarioId: renataId }, orderBy: { criadoEm: "desc" } })).encerradoMotivo).toBe("BLOQUEADO");
    expect((await lista()).contadores.map((c: any) => c.nome)).toEqual(["João Souza"]);
    expect((await acao(renataId, { acao: "revogar" })).status).toBe(409);

    const j = await acao(joaoId, { acao: "revogar" });
    expect(j.status).toBe(200);
    expect(await conferirTokenAtivo(token as any, false)).toBeNull();
  });

  it("o e-mail de um revogado volta: com convite se nunca criou a senha; só reativado se já tinha a dele", async () => {
    const r = await convidar("Renata Lima", "renata@contabil.exemplo");
    expect(r.status).toBe(201);
    expect(r.d).toMatchObject({ reativado: true, contador: { id: renataId, situacao: "PENDENTE" } });
    expect(r.d.link).toMatch(/token=/);
    const j = await convidar("João Souza", "joao@contabil.exemplo");
    expect(j.status).toBe(201);
    expect(j.d).toMatchObject({ reativado: true, contador: { id: joaoId, situacao: "ATIVO" } });
    expect(j.d.link).toBeUndefined();
    expect(await prisma.usuario.count({ where: { empresaId: "e1", perfilAcesso: { tipo: "CONTADOR" } } })).toBe(2);
  });

  it("Configurações › Usuários respeita o limite: dar o perfil Contador ou reativar um contador, só com vaga", async () => {
    const { REGRAS } = await import("@/lib/cadastros/especificos");
    const perfil = await prisma.perfilAcesso.findFirst({ where: { empresaId: "e1", tipo: "CONTADOR" } });
    const ator = { id: "uAdm", empresaId: "e1", role: "ADMIN", permissoes: PRESETS.ADMINISTRADOR, baseUrl: "http://localhost" };
    const fatima = await prisma.usuario.findUnique({ where: { id: "uFin" } });
    const r = await REGRAS.usuarios!.editar!(fatima, { perfilAcessoId: perfil.id }, ator as any);
    expect(r).toMatchObject({ ok: false, status: 409 });
    expect((await prisma.usuario.findUnique({ where: { id: "uFin" } })).perfilAcessoId).toBe("pFin");

    // revoga um; reativar o outro inativo de fora não passa se já estiver cheio
    await acao(renataId, { acao: "revogar" });
    const r2 = await REGRAS.usuarios!.editar!(fatima, { perfilAcessoId: perfil.id }, ator as any);
    expect(r2).toMatchObject({ ok: true });
    const renata = await prisma.usuario.findUnique({ where: { id: renataId } });
    expect(await REGRAS.usuarios!.bloqueioAtivo!(renata, true, ator as any)).toContain("2 contadores");
    // volta a Fátima ao perfil dela
    await prisma.usuario.update({ where: { id: "uFin" }, data: { perfilAcessoId: "pFin" } });
    expect(await REGRAS.usuarios!.bloqueioAtivo!(renata, true, ator as any)).toBeNull();
  });

  it("Perfis de acesso: virar Contador o perfil de quem passaria do limite é recusado; dentro do limite, passa", async () => {
    // Varredura 22/12: trocar o tipo de um perfil com 5 usuários para Contador deixava a empresa com 5 contadores
    const { REGRAS } = await import("@/lib/cadastros/especificos");
    const ator = { id: "uAdm", empresaId: "e1", role: "ADMIN", permissoes: PRESETS.ADMINISTRADOR, baseUrl: "http://localhost" };
    await prisma.perfilAcesso.create({ data: { id: "pVendas", empresaId: "e1", nome: "Vendas", tipo: "PERSONALIZADO", cor: "#8B5CF6", permissoes: GERENCIA } });
    await prisma.usuario.createMany({ data: [
      { id: "uV1", empresaId: "e1", nome: "Vera", email: "vera@climatotal.exemplo", senha: "x", role: "OPERADOR", perfilAcessoId: "pVendas" },
      { id: "uV2", empresaId: "e1", nome: "Vitor", email: "vitor@climatotal.exemplo", senha: "x", role: "OPERADOR", perfilAcessoId: "pVendas" },
    ] });
    const usados = await prisma.usuario.count({ where: { empresaId: "e1", ativo: true, perfilAcesso: { tipo: "CONTADOR" } } });
    expect(usados).toBe(1);
    const vendas = await prisma.perfilAcesso.findUnique({ where: { id: "pVendas" } });
    const r = await REGRAS["perfis-acesso"]!.editar!(vendas, { tipo: "CONTADOR" }, ator as any);
    expect(r).toMatchObject({ ok: false, status: 409 });
    expect((r as any).erro).toContain("2 usuários ativos usam este perfil");
    expect((await prisma.perfilAcesso.findUnique({ where: { id: "pVendas" } })).tipo).toBe("PERSONALIZADO");
    // com um só usuário ativo, cabe (1 + 1 = 2)
    await prisma.usuario.update({ where: { id: "uV2" }, data: { ativo: false } });
    expect(await REGRAS["perfis-acesso"]!.editar!(vendas, { tipo: "CONTADOR" }, ator as any)).toMatchObject({ ok: true });
    // sem trocar o tipo (já é Contador), editar o nome não confere de novo
    const ja = await prisma.perfilAcesso.findUnique({ where: { id: "pVendas" } });
    expect(await REGRAS["perfis-acesso"]!.editar!(ja, { nome: "Contabilidade" }, ator as any)).toMatchObject({ ok: true });
    await prisma.usuario.deleteMany({ where: { id: { in: ["uV1", "uV2"] } } });
    await prisma.perfilAcesso.delete({ where: { id: "pVendas" } });
  });

  it("contador com perfil próprio, com mais acessos do que quem convida: não volta nem recebe convite por esse alguém", async () => {
    const { MSG_CONTADOR_ALEM_DO_ATOR } = await import("@/lib/contador/acessos-server");
    // Perfil Contador duplicado e aumentado pelo administrador: além do que a gerência tem
    await prisma.perfilAcesso.create({ data: { id: "pContMais", empresaId: "e1", nome: "Contador completo", tipo: "CONTADOR", cor: "#8B5CF6", permissoes: PRESETS.ADMINISTRADOR, criadoEm: new Date(Date.now() + 60_000) } });
    await prisma.usuario.create({ data: { id: "uMais", empresaId: "e1", nome: "Mônica", email: "monica@contabil.exemplo", senha: "x", role: "OPERADOR", perfilAcessoId: "pContMais", ativo: false } });
    expect(await convidar("Mônica", "monica@contabil.exemplo")).toMatchObject({ status: 403, d: { erro: MSG_CONTADOR_ALEM_DO_ATOR } });
    expect((await prisma.usuario.findUnique({ where: { id: "uMais" } })).ativo).toBe(false);
    await prisma.usuario.update({ where: { id: "uMais" }, data: { ativo: true, trocarSenha: true } });
    expect(await acao("uMais", { acao: "reenviar" })).toMatchObject({ status: 403, d: { erro: MSG_CONTADOR_ALEM_DO_ATOR } });
    expect(await prisma.conviteAcesso.count({ where: { usuarioId: "uMais" } })).toBe(0);
    // o administrador tem tudo o que o perfil dá: reenvia
    como("uAdm", "e1", PRESETS.ADMINISTRADOR, { role: "ADMIN" });
    expect((await acao("uMais", { acao: "reenviar" })).status).toBe(200);
    await prisma.conviteAcesso.deleteMany({ where: { usuarioId: "uMais" } });
    await prisma.usuario.delete({ where: { id: "uMais" } });
    await prisma.perfilAcesso.delete({ where: { id: "pContMais" } });
  });

  it("dois convites do mesmo e-mail ao mesmo tempo: um entra, o outro recebe 'já é contador' (era 500)", async () => {
    await prisma.usuario.update({ where: { id: joaoId }, data: { ativo: false } });
    const [a, b] = await Promise.all([convidar("Caio", "caio@contabil.exemplo"), convidar("Caio", "caio@contabil.exemplo")]);
    expect([a.status, b.status].sort()).toEqual([201, 409]);
    expect(await prisma.usuario.count({ where: { email: "caio@contabil.exemplo" } })).toBe(1);
  });

  it("o perfil Contador que a empresa já tinha (sem a exigência) é usado como está: o convite não liga nada nele", async () => {
    como("uAdm2", "e2", PRESETS.ADMINISTRADOR, { role: "ADMIN" });
    const r = await convidar("Paulo Reis", "paulo@contabil-outra.exemplo");
    expect(r.status).toBe(201);
    const u = await prisma.usuario.findUnique({ where: { id: r.d.contador.id }, include: { perfilAcesso: true } });
    expect(u.perfilAcessoId).toBe("pOutraCont");
    expect(u.perfilAcesso.exigirDoisFatores).toBe(false);
    expect(await prisma.perfilAcesso.count({ where: { empresaId: "e2", tipo: "CONTADOR" } })).toBe(1);
    expect(precisaAtivarDoisFatores(u)).toBe(false);
  });
});
