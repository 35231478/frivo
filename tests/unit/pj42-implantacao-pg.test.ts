/**
 * PJ4.2 — itens 7 e 15 da Implantação, pelas rotas reais com o Prisma real num PostgreSQL real:
 *  - COLABORADOR COM LOGIN: trocar o e-mail pela planilha troca o login junto (na mesma gravação), e o novo não pode
 *    ser login de outro usuário do Frivo (de qualquer empresa) — erro já na prévia, nada gravado; quem não tem login
 *    troca o e-mail à vontade (como na ficha); o login de OUTRA empresa com o e-mail antigo nunca é renomeado;
 *  - CONTATO COM PORTAL: o e-mail novo não pode ser acesso ao portal de outro contato do Frivo; sem portal, pode;
 *  - E-MAIL REPETIDO na planilha: a 2ª linha vira erro;
 *  - a conferência é refeita perto de gravar (o e-mail tomado entre a prévia e o confirmar não passa);
 *  - responsável técnico sem CREA recusado; especialidades gravadas; função e equipe coerentes no banco.
 *   PG_TESTE_URL="postgresql://root@localhost/postgres?host=/var/run/postgresql" npx vitest run tests/unit/pj42-implantacao-pg
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { permissoesTotais } from "@/lib/permissoes";
import { gerarCsv } from "@/lib/folha/planilha";
import { MSG_RT_SEM_CREA } from "@/lib/colaborador/funcao";
import { corrigindoErros } from "../util/importacao-corrigida";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_pj42_implantacao_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.setConfig({ testTimeout: 60_000 });
const logar = (empresaId = "e1") => { sessao.atual = { user: { id: "u-admin", name: "Zé", email: "ze@clima.ficticio", empresaId, role: "ADMIN", permissoes: permissoesTotais() } }; };

function cpf(base: string) {
  const d = base.split("").map(Number);
  const dv = (n: number) => { const s = d.slice(0, n).reduce((a, x, i) => a + x * (n + 1 - i), 0) % 11; return s < 2 ? 0 : 11 - s; };
  d.push(dv(9)); d.push(dv(10)); return d.join("");
}
const fmt = (c: string) => c.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, "$1.$2.$3-$4");
const CPF_JOAO = cpf("652004501"), CPF_MARIA = cpf("652004502"), CPF_NOVO = cpf("652004503"), CPF_PEDRO = cpf("652004504");

const csv = (linhas: (string | null)[][]) => new File([gerarCsv(linhas.map((l) => l.map((c) => c ?? "")))], "dados.csv", { type: "text/csv" });
async function enviarPlanilha(entidade: string, arquivo: File, etapa: "previa" | "confirmar") {
  const fd = new FormData();
  fd.append("arquivo", arquivo);
  fd.append("etapa", etapa);
  const mod = await import("@/app/api/importacao/[entidade]/route");
  const res: Response = await mod.POST(new NextRequest(`http://localhost/api/importacao/${entidade}`, { method: "POST", body: fd }), { params: Promise.resolve({ entidade }) });
  return { status: res.status, json: (await res.json().catch(() => null)) as any };
}
const importar = corrigindoErros(enviarPlanilha);
const erroDa = (r: any, n: number) => (r.json.analise.linhas.find((l: any) => l.linha === n)?.erros ?? []).join(" ");
const statusDa = (r: any, n: number) => r.json.analise.linhas.find((l: any) => l.linha === n)?.status;

describe.skipIf(!URL_PG)("PJ4.2 — Implantação: colaboradores e e-mail único (PostgreSQL real)", () => {
  let prisma: any;
  // Lidas depois de apontar o banco (o módulo abre o Prisma ao ser importado)
  let MSG_EMAIL_LOGIN_EM_USO = "", MSG_EMAIL_PORTAL_EM_USO = "";

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    ({ MSG_EMAIL_LOGIN_EM_USO, MSG_EMAIL_PORTAL_EM_USO } = await import("@/lib/acesso/email-unico"));
    await import("@/app/api/importacao/[entidade]/route");
  }, 180_000);
  afterAll(async () => {
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });
  beforeEach(async () => {
    await prisma.importacaoLoteItem.deleteMany({});
    await prisma.importacaoLote.deleteMany({});
    await prisma.contatoCliente.deleteMany({});
    await prisma.unidade.deleteMany({});
    await prisma.cliente.deleteMany({});
    await prisma.tecnico.deleteMany({});
    await prisma.usuario.deleteMany({});
    await prisma.empresa.deleteMany({});
    await prisma.empresa.createMany({ data: [{ id: "e1", nome: "Clima Total", cnpj: "12345678000190", email: "e@clima.ficticio" }, { id: "e2", nome: "Outra", cnpj: "98765432000110", email: "o@outra.ficticio" }] });
    await prisma.usuario.createMany({ data: [
      { id: "u-admin", empresaId: "e1", nome: "Zé", email: "ze@clima.ficticio", senha: "x" },
      // O login do João (técnico) na e1, ligado pelo e-mail
      { id: "u-joao", empresaId: "e1", nome: "João", email: "joao@clima.ficticio", senha: "x", role: "TECNICO" },
      // Um usuário de OUTRA empresa: o e-mail dele é login, não pode ser tomado
      { id: "u-outra", empresaId: "e2", nome: "Carla", email: "carla@outra.ficticio", senha: "x" },
      // Na e2, um usuário com o MESMO e-mail antigo da Maria (e1): nunca é renomeado pela planilha da e1
      { id: "u-e2-maria", empresaId: "e2", nome: "Maria da outra", email: "maria@clima.ficticio", senha: "x" },
    ] });
    await prisma.tecnico.createMany({ data: [
      { id: "t-joao", empresaId: "e1", nome: "João Silva", cpf: fmt(CPF_JOAO), telefone: "31988880101", email: "joao@clima.ficticio", tipo: "TECNICO_CAMPO", tipoEquipe: "CAMPO" },
      { id: "t-maria", empresaId: "e1", nome: "Maria Souza", cpf: fmt(CPF_MARIA), telefone: "31988880102", email: "maria@clima.ficticio", tipo: "RESPONSAVEL_TECNICO", tipoEquipe: "ADMINISTRATIVO", crea: "MG-555/D" },
      { id: "t-pedro", empresaId: "e1", nome: "Pedro Lima", cpf: fmt(CPF_PEDRO), telefone: "31988880103", tipo: "TECNICO_CAMPO", tipoEquipe: "CAMPO" },
    ] });
    await prisma.cliente.createMany({ data: [
      { id: "c1", empresaId: "e1", nome: "Hospital Santa Luzia", cpfCnpj: "11.222.333/0001-81" },
      { id: "cB", empresaId: "e2", nome: "Cliente da outra", cpfCnpj: "11.444.777/0001-61" },
    ] });
    await prisma.contatoCliente.createMany({ data: [
      { id: "k-portal", empresaId: "e1", clienteId: "c1", nome: "Marta Soares", email: "marta@hospital.ficticio", senha: "hash" },
      { id: "k-sem", empresaId: "e1", clienteId: "c1", nome: "Jonas Reis", email: "jonas@hospital.ficticio" },
      // Contato com portal de OUTRA empresa: o e-mail dele é acesso ao portal
      { id: "k-outra", empresaId: "e2", clienteId: "cB", nome: "Rita", email: "rita@cliente.ficticio", senha: "hash" },
    ] });
    logar();
  });

  it("colaborador com login: a planilha troca o e-mail e o login muda junto (só o da empresa)", async () => {
    const plan = csv([["id_sistema", "nome", "cpf", "email"], ["t-maria", "Maria Souza", CPF_MARIA, "maria.souza@clima.ficticio"]]);
    // A Maria (e1) não tem usuário na e1 com o e-mail antigo… mas a e2 tem: esse não pode ser renomeado
    const p = await importar("colaboradores", plan, "previa");
    expect(statusDa(p, 2)).toBe("atualizar");
    const r = await importar("colaboradores", plan, "confirmar");
    expect(r.json).toMatchObject({ ok: true, atualizados: 1, comErro: 0 });
    expect((await prisma.tecnico.findUnique({ where: { id: "t-maria" } })).email).toBe("maria.souza@clima.ficticio");
    expect((await prisma.usuario.findUnique({ where: { id: "u-e2-maria" } })).email).toBe("maria@clima.ficticio");

    // O João tem login na e1: muda os dois
    const r2 = await importar("colaboradores", csv([["cpf", "nome", "email"], [CPF_JOAO, "João Silva", "JOAO.SILVA@clima.ficticio"]]), "confirmar");
    expect(r2.json).toMatchObject({ ok: true, atualizados: 1 });
    expect((await prisma.tecnico.findUnique({ where: { id: "t-joao" } })).email).toBe("joao.silva@clima.ficticio");
    expect((await prisma.usuario.findUnique({ where: { id: "u-joao" } })).email).toBe("joao.silva@clima.ficticio");
  });

  it("colaborador com login: o e-mail que já é login de outro usuário do Frivo é recusado na prévia; nada muda", async () => {
    const plan = csv([["cpf", "nome", "email"], [CPF_JOAO, "João Silva", "carla@outra.ficticio"]]);
    const p = await importar("colaboradores", plan, "previa");
    expect(statusDa(p, 2)).toBe("erro");
    expect(erroDa(p, 2)).toBe(`email: ${MSG_EMAIL_LOGIN_EM_USO}`);
    expect(p.json.analise.resumo).toMatchObject({ atualizar: 0, erros: 1 });
    expect((await importar("colaboradores", plan, "confirmar")).status).toBe(400);
    expect((await prisma.tecnico.findUnique({ where: { id: "t-joao" } })).email).toBe("joao@clima.ficticio");
    expect((await prisma.usuario.findUnique({ where: { id: "u-joao" } })).email).toBe("joao@clima.ficticio");
  });

  it("colaborador SEM login troca o e-mail livremente (como na ficha)", async () => {
    const r = await importar("colaboradores", csv([["cpf", "nome", "email"], [CPF_PEDRO, "Pedro Lima", "carla@outra.ficticio"]]), "confirmar");
    expect(r.json).toMatchObject({ ok: true, atualizados: 1 });
    expect((await prisma.tecnico.findUnique({ where: { id: "t-pedro" } })).email).toBe("carla@outra.ficticio");
    expect((await prisma.usuario.findUnique({ where: { id: "u-outra" } })).email).toBe("carla@outra.ficticio");
  });

  it("o e-mail tomado entre a prévia e a gravação: a gravação confere de novo e não troca nada", async () => {
    const { carregarContexto, conferirEmailsUnicos, gravarImportacao } = await import("@/lib/importacao/servidor");
    const { analisar } = await import("@/lib/importacao/motor");
    const { IMPORTACOES } = await import("@/lib/importacao/entidades");
    const tabela = [["cpf", "nome", "email"], [CPF_JOAO, "João Silva", "novo@clima.ficticio"]];
    const a = await conferirEmailsUnicos("colaboradores", analisar(tabela, IMPORTACOES.colaboradores, await carregarContexto("colaboradores", "e1", true)), "e1", { role: "ADMIN", permissoes: permissoesTotais() });
    expect(a.resumo.atualizar).toBe(1);
    // Alguém criou esse login em outra empresa enquanto isso
    await prisma.usuario.create({ data: { id: "u-tomou", empresaId: "e2", nome: "Tomou", email: "novo@clima.ficticio", senha: "x" } });
    await expect(gravarImportacao("colaboradores", a, "e1")).rejects.toThrow(`email: ${MSG_EMAIL_LOGIN_EM_USO} Nada foi gravado.`);
    expect((await prisma.tecnico.findUnique({ where: { id: "t-joao" } })).email).toBe("joao@clima.ficticio");
    expect((await prisma.usuario.findUnique({ where: { id: "u-joao" } })).email).toBe("joao@clima.ficticio");
  });

  it("contato com portal: o e-mail tomado entre a prévia e a gravação também é conferido de novo na gravação", async () => {
    const { carregarContexto, conferirEmailsUnicos, gravarImportacao } = await import("@/lib/importacao/servidor");
    const { analisar } = await import("@/lib/importacao/motor");
    const { IMPORTACOES } = await import("@/lib/importacao/entidades");
    const tabela = [["cnpj_cpf", "id_sistema", "nome", "email"], ["11.222.333/0001-81", "k-portal", "Marta Soares", "marta.nova@hospital.ficticio"]];
    const a = await conferirEmailsUnicos("contatos", analisar(tabela, IMPORTACOES.contatos, await carregarContexto("contatos", "e1", true)), "e1");
    expect(a.resumo.atualizar).toBe(1);
    // Outro contato, com portal, ganhou esse e-mail enquanto isso
    await prisma.contatoCliente.create({ data: { id: "k-tomou", empresaId: "e2", clienteId: "cB", nome: "Tomou", email: "marta.nova@hospital.ficticio", senha: "hash" } });
    await expect(gravarImportacao("contatos", a, "e1")).rejects.toThrow(`email: ${MSG_EMAIL_PORTAL_EM_USO} Nada foi gravado.`);
    expect((await prisma.contatoCliente.findUnique({ where: { id: "k-portal" } })).email).toBe("marta@hospital.ficticio");
  });

  it("contato com portal: o e-mail que já é acesso de outro contato do Frivo é recusado; sem portal, pode", async () => {
    const plan = csv([["cnpj_cpf", "id_sistema", "nome", "email"],
      ["11.222.333/0001-81", "k-portal", "Marta Soares", "rita@cliente.ficticio"],
      ["11.222.333/0001-81", "k-sem", "Jonas Reis", "jonas.reis@hospital.ficticio"]]);
    const p = await importar("contatos", plan, "previa");
    expect(erroDa(p, 2)).toBe(`email: ${MSG_EMAIL_PORTAL_EM_USO}`);
    expect(statusDa(p, 3)).toBe("atualizar");
    const r = await importar("contatos", plan, "confirmar");
    expect(r.json).toMatchObject({ ok: true, atualizados: 1, comErro: 1 });
    expect((await prisma.contatoCliente.findUnique({ where: { id: "k-portal" } })).email).toBe("marta@hospital.ficticio");
    expect((await prisma.contatoCliente.findUnique({ where: { id: "k-sem" } })).email).toBe("jonas.reis@hospital.ficticio");
    // O contato com portal pode trocar para um e-mail livre
    const r2 = await importar("contatos", csv([["cnpj_cpf", "id_sistema", "nome", "email"], ["11.222.333/0001-81", "k-portal", "Marta Soares", "marta.soares@hospital.ficticio"]]), "confirmar");
    expect(r2.json).toMatchObject({ ok: true, atualizados: 1 });
    expect((await prisma.contatoCliente.findUnique({ where: { id: "k-portal" } })).email).toBe("marta.soares@hospital.ficticio");
  });

  it("e-mail repetido na planilha: a 2ª linha é erro na prévia e não é gravada", async () => {
    const plan = csv([["nome", "cpf", "telefone", "email"], ["Lia Prado", CPF_NOVO, "31988880199", "lia@clima.ficticio"], ["Pedro Lima", CPF_PEDRO, "", "LIA@clima.ficticio"]]);
    const p = await importar("colaboradores", plan, "previa");
    expect([statusDa(p, 2), statusDa(p, 3)]).toEqual(["criar", "erro"]);
    expect(erroDa(p, 3)).toMatch(/o mesmo e-mail da linha 2/);
    const r = await importar("colaboradores", plan, "confirmar");
    expect(r.json).toMatchObject({ ok: true, criados: 1, comErro: 1 });
    expect((await prisma.tecnico.findUnique({ where: { id: "t-pedro" } })).email).toBeNull();
  });

  it("RT sem CREA recusado; função/equipe coerentes e especialidades gravadas; desfazer o lote segue funcionando", async () => {
    const plan = csv([["nome", "cpf", "telefone", "funcao", "equipe", "crea", "especialidades"],
      ["Lia Prado", CPF_NOVO, "31988880199", "Responsável técnico", "", "", "VRF; Chiller"],
      ["Pedro Lima", CPF_PEDRO, "", "", "Administrativo", "", "Split;split; Cassete"]]);
    const p = await importar("colaboradores", plan, "previa");
    expect(erroDa(p, 2)).toBe(`crea: ${MSG_RT_SEM_CREA}`);
    const r = await importar("colaboradores", plan, "confirmar");
    expect(r.json).toMatchObject({ ok: true, atualizados: 1, comErro: 1 });
    expect(await prisma.tecnico.findUnique({ where: { id: "t-pedro" }, select: { tipo: true, tipoEquipe: true, especialidades: true } }))
      .toEqual({ tipo: "ADMINISTRATIVO", tipoEquipe: "ADMINISTRATIVO", especialidades: ["Split", "Cassete"] });
    expect(await prisma.tecnico.count({ where: { cpf: fmt(CPF_NOVO) } })).toBe(0);

    const ok = await importar("colaboradores", csv([["nome", "cpf", "telefone", "funcao", "crea", "especialidades"], ["Lia Prado", CPF_NOVO, "31988880199", "RT", "MG-777/D", "VRF"]]), "confirmar");
    expect(ok.json).toMatchObject({ ok: true, criados: 1 });
    expect(await prisma.tecnico.findFirst({ where: { cpf: fmt(CPF_NOVO) }, select: { tipo: true, tipoEquipe: true, crea: true, especialidades: true } }))
      .toEqual({ tipo: "RESPONSAVEL_TECNICO", tipoEquipe: "CAMPO", crea: "MG-777/D", especialidades: ["VRF"] });
    expect(await prisma.importacaoLoteItem.count({ where: { loteId: ok.json.loteId } })).toBe(1);
  });

  it("isolamento: a planilha da e2 não acha nem mexe no colaborador da e1", async () => {
    logar("e2");
    const r = await importar("colaboradores", csv([["id_sistema", "nome", "cpf", "email"], ["t-joao", "João Silva", CPF_JOAO, "x@outra.ficticio"]]), "previa");
    expect(statusDa(r, 2)).toBe("erro");
    expect((await prisma.tecnico.findUnique({ where: { id: "t-joao" } })).email).toBe("joao@clima.ficticio");
  });
});
