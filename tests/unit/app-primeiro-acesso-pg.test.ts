/**
 * A13 — primeiro acesso guiado, no PostgreSQL real (rotas de verdade):
 *  - a fila (sync) grava o registro (conferido, aviso, ciência da LGPD com o texto lido); reenviar não duplica; o
 *    registro é sempre da pessoa da sessão (o aparelho não escolhe de quem é); fora de "sem OS" é recusado; a recusa
 *    não trava nada;
 *  - as marcas que vão para a página (situacaoPrimeiroAcesso): o que já foi registrado, a assinatura vigente, o Pix só
 *    para quem tem reembolso ou comissão; com o guia desligado, nada é lido;
 *  - "Confira seus dados" (GET /api/tecnico/primeiro-acesso): só os dados do PRÓPRIO colaborador, sem cache; sem
 *    permissão de ver OS, 403;
 *  - a configuração por empresa (PUT /api/configuracoes): grava as regras, nulo volta ao padrão, recusa item
 *    desconhecido; quem não gerencia configurações não muda; a outra empresa não é afetada.
 * Dados fictícios.
 *   PG_TESTE_URL="postgresql://postgres@localhost:5433/postgres" npx vitest run tests/unit/app-primeiro-acesso-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import path from "node:path";
import { NextRequest } from "next/server";
import { PRESETS, montarPermissoes } from "@/lib/permissoes";
import { CONFIG_APP_PADRAO, normalizarConfigApp, SELECT_CONFIG_APP } from "@/lib/tecnico/config-app";
import { REGRAS_PRIMEIRO_ACESSO_PADRAO } from "@/lib/tecnico/primeiro-acesso";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_a13_primeiro_acesso_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
vi.setConfig({ testTimeout: 60_000 });

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: () => {} }));
const comoTecnico = (empresaId = "e1", id = "uT", tecnicoId: string | null = "t1", permissoes: unknown = PRESETS.TECNICO) => {
  sessao.atual = { user: { id, name: "Técnico Demo", email: `${id}@demo.test`, empresaId, role: "TECNICO", permissoes, tecnicoId } };
};
const comoGestor = (empresaId = "e1", permissoes: unknown = montarPermissoes({ configuracoes: ["visualizar", "gerenciar"] })) => {
  sessao.atual = { user: { id: "uG", name: "Gestora Demo", email: "uG@demo.test", empresaId, role: "GERENTE", permissoes } };
};

async function chamar(carregar: () => Promise<any>, metodo: string, corpo?: unknown) {
  const mod = await carregar();
  const req = new NextRequest("http://localhost/api/x", { method: metodo, headers: { "Content-Type": "application/json" }, body: corpo === undefined ? undefined : JSON.stringify(corpo) });
  const res: Response = await mod[metodo](req, { params: Promise.resolve({}) });
  return { status: res.status, json: await res.json().catch(() => null), cache: res.headers.get("cache-control") };
}
const op = (dados: Record<string, unknown>, atividadeId = "sem-os") => ({ id: randomUUID(), tipo: "primeiroAcesso", atividadeId, em: new Date().toISOString(), dados });
const sync = async (operacoes: unknown[]) => (await chamar(() => import("@/app/api/tecnico/sync/route"), "POST", { operacoes, agora: new Date().toISOString() })).json.resultados as any[];
const conferir = () => chamar(() => import("@/app/api/tecnico/primeiro-acesso/route"), "GET");
const configuracoes = (metodo: "GET" | "PUT", corpo?: unknown) => chamar(() => import("@/app/api/configuracoes/route"), metodo, corpo);

describe.skipIf(!URL_PG)("A13: primeiro acesso guiado (PostgreSQL real)", () => {
  let prisma: any;
  let situacaoPrimeiroAcesso: typeof import("@/lib/tecnico/primeiro-acesso-server").situacaoPrimeiroAcesso;
  const registros = (usuarioId = "uT") => prisma.appPrimeiroAcessoRegistro.findMany({ where: { usuarioId }, orderBy: { criadoEm: "asc" } });
  const config = async (empresaId = "e1") => normalizarConfigApp(await prisma.configuracao.findUnique({ where: { empresaId }, select: SELECT_CONFIG_APP }));

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    ({ situacaoPrimeiroAcesso } = await import("@/lib/tecnico/primeiro-acesso-server"));
    await Promise.all([import("@/app/api/tecnico/sync/route"), import("@/app/api/tecnico/primeiro-acesso/route"), import("@/app/api/configuracoes/route")]);
    for (const e of ["e1", "e2"]) {
      await prisma.empresa.create({ data: { id: e, nome: `Empresa Demo ${e}`, cnpj: `00.000.000/000${e === "e1" ? 1 : 2}-00`, email: `${e}@demo.test` } });
      await prisma.configuracao.create({ data: { empresaId: e } });
    }
    await prisma.usuario.createMany({ data: [
      { id: "uT", empresaId: "e1", nome: "João Demo", email: "uT@demo.test", senha: "x", role: "TECNICO", telefone: "(11) 90000-0001" },
      { id: "uT2", empresaId: "e1", nome: "Bruno Demo", email: "uT2@demo.test", senha: "x", role: "TECNICO" },
      { id: "uSem", empresaId: "e1", nome: "Sem Colaborador Demo", email: "uSem@demo.test", senha: "x", role: "TECNICO", telefone: "(11) 90000-0003" },
      { id: "uG", empresaId: "e1", nome: "Gestora Demo", email: "uG@demo.test", senha: "x", role: "GERENTE" },
      { id: "uX", empresaId: "e2", nome: "Outro Demo", email: "uX@demo.test", senha: "x", role: "TECNICO" },
    ] });
    await prisma.cargo.create({ data: { id: "cg1", empresaId: "e1", nome: "Técnico de refrigeração" } });
    await prisma.tecnico.createMany({ data: [
      { id: "t1", empresaId: "e1", nome: "João Demo", cpf: "52998224725", telefone: "1", celular: "(11) 90000-0001", email: "uT@demo.test", cargoId: "cg1",
        dataNascimento: new Date("1990-05-20T00:00:00Z"), endereco: "Rua Exemplo", numero: "10", bairro: "Centro", cidade: "Santos", estado: "SP", cep: "11000-000" },
      { id: "t2", empresaId: "e1", nome: "Bruno Demo", cpf: "2", telefone: "2", email: "uT2@demo.test" },
      { id: "tX", empresaId: "e2", nome: "Outro Demo", cpf: "3", telefone: "3", email: "uX@demo.test" },
    ] });
  }, 180_000);
  afterAll(async () => {
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  it("a fila grava o registro da pessoa da sessão; reenviar o mesmo client_id não duplica", async () => {
    comoTecnico();
    const o = op({ clientId: "pa-1", item: "DADOS", resultado: "CONFERIDO" });
    expect((await sync([o]))[0]).toMatchObject({ ok: true, status: 201 });
    expect((await sync([{ ...o, id: randomUUID() }]))[0]).toMatchObject({ ok: true, status: 200 });
    const r = await registros();
    expect(r).toHaveLength(1);
    expect(r[0]).toMatchObject({ empresaId: "e1", usuarioId: "uT", item: "DADOS", resultado: "CONFERIDO", clientId: "pa-1", versao: null, texto: null });
  });

  it("aviso ao escritório e ciência da LGPD (com a versão e o texto lido); o mesmo client_id de outra pessoa é outro registro", async () => {
    comoTecnico();
    const res = await sync([
      op({ clientId: "pa-2", item: "PIX", resultado: "AVISOU", texto: "A chave mudou" }),
      op({ clientId: "pa-3", item: "LGPD", resultado: "CIENTE", versao: "0a1b2c3d", texto: "Quem usa: Empresa Demo e1" }),
    ]);
    expect(res.map((x) => x.ok)).toEqual([true, true]);
    expect((await registros()).map((x: any) => `${x.item}:${x.resultado}:${x.versao ?? "-"}:${x.texto ?? "-"}`)).toEqual([
      "DADOS:CONFERIDO:-:-", "PIX:AVISOU:-:A chave mudou", "LGPD:CIENTE:0a1b2c3d:Quem usa: Empresa Demo e1",
    ]);
    comoTecnico("e1", "uT2", "t2");
    expect((await sync([op({ clientId: "pa-1", item: "DADOS", resultado: "CONFERIDO" })]))[0]).toMatchObject({ ok: true, status: 201 });
    expect(await registros("uT2")).toHaveLength(1);
  });

  it("recusas: dados inválidos (400), registro numa OS (400), campo para escolher o usuário (400); nenhuma trava a fila", async () => {
    comoTecnico();
    const antes = (await registros()).length;
    const [semTexto, numaOs, outroUsuario, certo] = await sync([
      op({ clientId: "pa-x1", item: "DADOS", resultado: "AVISOU" }),
      op({ clientId: "pa-x2", item: "DADOS", resultado: "CONFERIDO" }, "atividade-qualquer"),
      op({ clientId: "pa-x3", item: "DADOS", resultado: "CONFERIDO", usuarioId: "uT2" }),
      op({ clientId: "pa-x4", item: "PIX", resultado: "CONFERIDO" }),
    ]);
    expect([semTexto.ok, numaOs.ok, outroUsuario.ok]).toEqual([false, false, false]);
    expect(numaOs.status).toBe(400);
    expect(certo).toMatchObject({ ok: true, status: 201 });
    expect((await registros()).length).toBe(antes + 1);
    const { NAO_TRAVAM } = await import("@/lib/tecnico/offline/trava");
    expect(NAO_TRAVAM.has("primeiroAcesso")).toBe(true);
  });

  it("sem nenhuma permissão de OS: a fila não grava (RBAC de sempre)", async () => {
    comoTecnico("e1", "uT", "t1", montarPermissoes({ clientes: ["visualizar"] }));
    const res = await chamar(() => import("@/app/api/tecnico/sync/route"), "POST", { operacoes: [op({ clientId: "pa-rbac", item: "DADOS", resultado: "CONFERIDO" })], agora: new Date().toISOString() });
    expect(res.status).toBe(403);
    expect(await prisma.appPrimeiroAcessoRegistro.count({ where: { clientId: "pa-rbac" } })).toBe(0);
  });

  // Varredura do app (22/12): o técnico só de consulta (OS › Visualizar) via o guia, tocava "Está tudo certo", a tela
  // dizia "Conferido" e a fila inteira voltava 403 — a ciência da LGPD e a assinatura nunca chegavam ao escritório.
  // O que é da PRÓPRIA pessoa passa (a mesma porta do PUT /api/tecnico/assinatura); o que é de OS continua recusado.
  it("só consulta (OS › Visualizar): o registro da própria pessoa grava; a gravação numa OS, no mesmo envio, é recusada", async () => {
    comoTecnico("e1", "uT", "t1", montarPermissoes({ ordens: ["visualizar"] }));
    const pessoa = op({ clientId: "pa-consulta", item: "DADOS", resultado: "CONFERIDO" });
    const naOs = { id: randomUUID(), tipo: "visualizada", atividadeId: "atividade-qualquer", em: new Date().toISOString(), dados: {} };
    const res = await chamar(() => import("@/app/api/tecnico/sync/route"), "POST", { operacoes: [naOs, pessoa], agora: new Date().toISOString() });
    expect(res.status).toBe(200);
    const porId = new Map((res.json.resultados as any[]).map((r) => [r.id, r]));
    expect(porId.get(pessoa.id)).toMatchObject({ ok: true, status: 201 });
    expect(porId.get(naOs.id)).toMatchObject({ ok: false, status: 403 });
    expect(await prisma.appPrimeiroAcessoRegistro.count({ where: { clientId: "pa-consulta", usuarioId: "uT" } })).toBe(1);
  });

  // PR 1315: sem nada da própria pessoa, o envio volta recusado por inteiro (403) e nada fica gravado
  it("só consulta: envio só com gravação de OS é recusado por inteiro e não deixa nada no banco", async () => {
    comoTecnico("e1", "uT", "t1", montarPermissoes({ ordens: ["visualizar"] }));
    const antes = await prisma.syncOperacao.count();
    const ops = ["visualizada", "iniciar"].map((tipo) => ({ id: randomUUID(), tipo, atividadeId: "atividade-qualquer", em: new Date().toISOString(), dados: {} }));
    const res = await chamar(() => import("@/app/api/tecnico/sync/route"), "POST", { operacoes: ops, agora: new Date().toISOString() });
    expect(res.status).toBe(403);
    expect(res.json.erro).toBe("Sem permissão para esta ação. Fale com o administrador.");
    expect(await prisma.syncOperacao.count()).toBe(antes);
  });

  it("as marcas da página: o que já foi registrado e a assinatura vigente; nenhum dado pessoal", async () => {
    const cfg = await config();
    let s = await situacaoPrimeiroAcesso({ empresaId: "e1", usuarioId: "uT", tecnicoId: "t1", config: cfg });
    expect(s).toEqual({ dados: true, lgpdVersao: "0a1b2c3d", pix: true, assinatura: false, trocarSenha: false, pixAplica: true, temColaborador: true });
    await prisma.tecnicoAssinatura.create({ data: { empresaId: "e1", tecnicoId: "t1", url: "data:image/png;base64,AAAA" } });
    s = await situacaoPrimeiroAcesso({ empresaId: "e1", usuarioId: "uT", tecnicoId: "t1", config: cfg });
    expect(s.assinatura).toBe(true);
    // a mais recente vale: removida (linha vazia) = sem assinatura
    await prisma.tecnicoAssinatura.create({ data: { empresaId: "e1", tecnicoId: "t1", url: null, criadoEm: new Date(Date.now() + 1000) } });
    s = await situacaoPrimeiroAcesso({ empresaId: "e1", usuarioId: "uT", tecnicoId: "t1", config: cfg });
    expect(s.assinatura).toBe(false);
    // sem colaborador ligado
    s = await situacaoPrimeiroAcesso({ empresaId: "e1", usuarioId: "uSem", tecnicoId: null, config: cfg });
    expect(s).toMatchObject({ dados: false, lgpdVersao: null, assinatura: false, temColaborador: false });
  });

  it("Pix: com reembolso de despesas pelo app, aplica; sem reembolso, só com comissão (regra ativa que vale para a pessoa)", async () => {
    const semDespesas = { ...(await config()), lancarDespesas: false };
    expect((await situacaoPrimeiroAcesso({ empresaId: "e1", usuarioId: "uT2", tecnicoId: "t2", config: semDespesas })).pixAplica).toBe(false);
    await prisma.comissaoRegra.create({ data: { id: "rg1", empresaId: "e1", quemTipo: "PESSOA", usuarioId: "uT2", papel: "EXECUTOR", sobreTipo: "TODOS_SERVICOS", base: "PERC_VENDA", valor: 5 } });
    expect((await situacaoPrimeiroAcesso({ empresaId: "e1", usuarioId: "uT2", tecnicoId: "t2", config: semDespesas })).pixAplica).toBe(true);
    expect((await situacaoPrimeiroAcesso({ empresaId: "e1", usuarioId: "uT", tecnicoId: "t1", config: semDespesas })).pixAplica).toBe(false); // a regra é de outra pessoa
    await prisma.comissaoRegra.update({ where: { id: "rg1" }, data: { ativo: false } });
    expect((await situacaoPrimeiroAcesso({ empresaId: "e1", usuarioId: "uT2", tecnicoId: "t2", config: semDespesas })).pixAplica).toBe(false);
  });

  it("guia desligado pela empresa: nada é lido (as marcas vazias)", async () => {
    const desligado = { ...(await config()), primeiroAcesso: { ...REGRAS_PRIMEIRO_ACESSO_PADRAO, ativo: false } };
    const s = await situacaoPrimeiroAcesso({ empresaId: "e1", usuarioId: "uT", tecnicoId: "t1", config: desligado });
    expect(s).toMatchObject({ dados: false, lgpdVersao: null, pix: false, assinatura: false, pixAplica: false });
  });

  it("Confira seus dados: só os do próprio colaborador, sem cache; sem colaborador, os do login; sem ver OS, 403", async () => {
    comoTecnico();
    const r = await conferir();
    expect(r.status).toBe(200);
    expect(r.cache).toContain("no-store");
    expect(r.json.dados).toEqual([
      { rotulo: "Nome", valor: "João Demo" },
      { rotulo: "CPF", valor: "529.982.247-25" },
      { rotulo: "Nascimento", valor: "20/05/1990" },
      { rotulo: "Celular", valor: "(11) 90000-0001" },
      { rotulo: "E-mail", valor: "uT@demo.test" },
      { rotulo: "Endereço", valor: "Rua Exemplo, 10, Centro, Santos/SP, 11000-000" },
      { rotulo: "Cargo", valor: "Técnico de refrigeração" },
    ]);
    // a sessão de outra empresa nunca alcança o colaborador desta (mesmo com o id dele na sessão)
    comoTecnico("e2", "uX", "t1");
    const outra = await conferir();
    expect(outra.json.dados.find((l: any) => l.rotulo === "Nome").valor).toBe("Outro Demo");
    expect(JSON.stringify(outra.json)).not.toContain("João Demo");
    comoTecnico("e1", "uSem", null);
    expect((await conferir()).json.dados).toEqual([
      { rotulo: "Nome", valor: "Sem Colaborador Demo" }, { rotulo: "E-mail", valor: "uSem@demo.test" }, { rotulo: "Telefone", valor: "(11) 90000-0003" },
    ]);
    comoTecnico("e1", "uT", "t1", montarPermissoes({}));
    expect((await conferir()).status).toBe(403);
  });

  it("a configuração por empresa (PUT /api/configuracoes): grava, ida e volta, nulo volta ao padrão; recusa item desconhecido; RBAC; a outra empresa não muda", async () => {
    comoGestor();
    const lido = (await configuracoes("GET")).json;
    expect(lido.appPrimeiroAcesso).toBeNull(); // empresa que nunca configurou: o padrão de fábrica
    // ida e volta do formulário inteiro (o que a tela de Configurações faz) não quebra
    expect((await configuracoes("PUT", lido)).status).toBe(200);
    const regras = { ativo: true, itens: { camera: "RECOMENDADO", foto: "DESLIGADO" }, textoLgpd: "Dúvidas: fale com o RH." };
    const salvo = await configuracoes("PUT", { appPrimeiroAcesso: regras });
    expect(salvo.status, JSON.stringify(salvo.json)).toBe(200);
    const cfg = await config();
    expect(cfg.primeiroAcesso).toEqual({ ...REGRAS_PRIMEIRO_ACESSO_PADRAO, itens: { ...REGRAS_PRIMEIRO_ACESSO_PADRAO.itens, camera: "RECOMENDADO", foto: "DESLIGADO" }, textoLgpd: "Dúvidas: fale com o RH." });
    // item desconhecido, a senha (regra do sistema) e modo inválido: 400, nada muda
    for (const ruim of [{ ativo: true, itens: { senha: "DESLIGADO" } }, { ativo: true, itens: { foto: "TALVEZ" } }, { ativo: "sim", itens: {} }]) {
      expect((await configuracoes("PUT", { appPrimeiroAcesso: ruim })).status).toBe(400);
    }
    expect((await config()).primeiroAcesso.itens.foto).toBe("DESLIGADO");
    // desligar o guia
    expect((await configuracoes("PUT", { appPrimeiroAcesso: { ativo: false, itens: {} } })).status).toBe(200);
    expect((await config()).primeiroAcesso.ativo).toBe(false);
    // sem "Configurações > Gerenciar": 403
    comoGestor("e1", montarPermissoes({ configuracoes: ["visualizar"] }));
    expect((await configuracoes("PUT", { appPrimeiroAcesso: null })).status).toBe(403);
    expect((await config()).primeiroAcesso.ativo).toBe(false);
    // nulo: volta ao padrão de fábrica (a coluna fica vazia)
    comoGestor();
    expect((await configuracoes("PUT", { appPrimeiroAcesso: null })).status).toBe(200);
    expect((await prisma.configuracao.findUnique({ where: { empresaId: "e1" }, select: { appPrimeiroAcesso: true } })).appPrimeiroAcesso).toBeNull();
    expect((await config()).primeiroAcesso).toEqual(CONFIG_APP_PADRAO.primeiroAcesso);
    // a outra empresa nunca mudou
    expect((await prisma.configuracao.findUnique({ where: { empresaId: "e2" }, select: { appPrimeiroAcesso: true } })).appPrimeiroAcesso).toBeNull();
  });

  it("apagar o usuário leva os registros dele (a chave da tabela nova)", async () => {
    await prisma.usuario.delete({ where: { id: "uT2" } });
    expect(await prisma.appPrimeiroAcessoRegistro.count({ where: { usuarioId: "uT2" } })).toBe(0);
    expect(await prisma.appPrimeiroAcessoRegistro.count({ where: { usuarioId: "uT" } })).toBeGreaterThan(0);
  });
});
