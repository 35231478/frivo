/**
 * O que o plano da assinatura do Frivo permite, em PostgreSQL real (valores do plano vindos do cadastro, nada fixo):
 *
 *  - recursos: o plano sem a Frivo IA / Licitações deixa o módulo fora (e ninguém liga); o plano com eles os liga por
 *    padrão (a empresa ainda pode desligar); sem assinatura ou isenta, nada muda;
 *  - vagas: no limite de técnicos ou de usuários de escritório, o cadastro NOVO e a reativação são recusados com o aviso
 *    de mudar de plano; quem já está cadastrado continua (inativar e editar seguem); o contador não conta;
 *  - IA no teste: o limite de usos do plano vale só no teste sem pagamento;
 *  - fim do teste: somente leitura no dia seguinte, sem apagar nada; avisos por e-mail faltando 7, 3 e 1 dia, um de
 *    cada, mesmo com o cron rodando duas vezes;
 *  - mudar o preço do plano não muda o de quem já assinou (nem ao trocar a forma de pagamento).
 * Pula sem PG_TESTE_URL.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { MSG_CORREIO_SEM_RESPOSTA } from "@/lib/email-provedor";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_assinatura_plano_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
const como = (id: string, empresaId: string, role = "ADMIN") => { sessao.atual = { user: { id, name: id, email: `${id}@ficticio.test`, empresaId, role, permissoes: {} } }; };

describe.skipIf(!URL_PG)("o que o plano permite (PostgreSQL real)", () => {
  let prisma: any;
  let mod: typeof import("@/lib/modulos/servidor");
  let plano: typeof import("@/lib/assinatura/plano-da-empresa");
  let avisos: typeof import("@/lib/assinatura/avisos-teste");
  let srv: typeof import("@/lib/assinatura/servidor");
  let regras: typeof import("@/lib/acoes-massa/regras");
  let cadastros: typeof import("@/lib/cadastros/especificos");
  let rotaTecnicos: typeof import("@/app/api/tecnicos/route");
  let rotaIa: typeof import("@/app/api/ia/chat/route");

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=8`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    delete process.env.ASAAS_API_KEY;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    mod = await import("@/lib/modulos/servidor");
    plano = await import("@/lib/assinatura/plano-da-empresa");
    avisos = await import("@/lib/assinatura/avisos-teste");
    srv = await import("@/lib/assinatura/servidor");
    regras = await import("@/lib/acoes-massa/regras");
    cadastros = await import("@/lib/cadastros/especificos");
    rotaTecnicos = await import("@/app/api/tecnicos/route");
    rotaIa = await import("@/app/api/ia/chat/route");

    await prisma.planoFrivo.createMany({ data: [
      { id: "pE", ordem: 1, nome: "Essencial", valorCentavos: 39700, diasTeste: 0, limiteTecnicos: 2, limiteUsuariosEscritorio: 1 },
      { id: "pC", ordem: 2, nome: "Completo", valorCentavos: 69700, diasTeste: 30, limiteTecnicos: 15, frivoIa: true, licitacoes: true, limiteIaTeste: 2 },
    ] });
    await prisma.empresa.createMany({ data: [
      { id: "eE", nome: "Empresa no Essencial (fictícia)", cnpj: "12.345.678/0001-90", email: "e@e.exemplo" },
      { id: "eC", nome: "Empresa no teste do Completo (fictícia)", nomeFantasia: "Gelo Fino", cnpj: "98.765.432/0001-10", email: "c@c.exemplo" },
      { id: "eLivre", nome: "Empresa sem assinatura (fictícia)", cnpj: "11.222.333/0001-44", email: "l@l.exemplo" },
      { id: "eIsenta", nome: "Empresa da casa (fictícia)", cnpj: "22.333.444/0001-55", email: "i@i.exemplo" },
    ] });
    await prisma.usuario.createMany({ data: [
      { id: "uE", empresaId: "eE", nome: "Ana", email: "ana@e.exemplo", senha: "x", role: "ADMIN" },
      { id: "uEInativo", empresaId: "eE", nome: "Bia", email: "bia@e.exemplo", senha: "x", role: "OPERADOR", ativo: false },
      { id: "uETec", empresaId: "eE", nome: "Caio", email: "caio@e.exemplo", senha: "x", role: "TECNICO" },
      { id: "uC", empresaId: "eC", nome: "Davi", email: "davi@c.exemplo", senha: "x", role: "ADMIN" },
      { id: "uC2", empresaId: "eC", nome: "Eva", email: "eva@c.exemplo", senha: "x", role: "ADMIN" },
    ] });
    await prisma.assinaturaFrivo.createMany({ data: [
      { empresaId: "eE", planoId: "pE", situacao: "ATIVA", valorCentavos: 39700, formaPagamento: "BOLETO", asaasAssinaturaId: "sim_sub_e", primeiroPagamentoEm: new Date("2027-01-02T12:00:00Z") },
      { empresaId: "eC", planoId: "pC", situacao: "TESTE", valorCentavos: 69700, testeAte: new Date("2027-01-31T03:00:00Z"), criadoEm: new Date("2027-01-02T12:00:00Z") },
      { empresaId: "eIsenta", situacao: "ISENTA" },
    ] });
    const tec = (id: string, empresaId: string, cpf: string, o: object = {}) => ({ id, empresaId, nome: `Técnico ${id}`, cpf, telefone: "11999990000", tipo: "TECNICO_CAMPO", tipoEquipe: "CAMPO", ...o });
    await prisma.tecnico.createMany({ data: [
      tec("t1", "eE", "111.111.111-11"), tec("t2", "eE", "222.222.222-22"),
      tec("t3", "eE", "333.333.333-33", { ativo: false, statusColaborador: "INATIVO" }),
      tec("tAdm", "eE", "444.444.444-44", { tipo: "ADMINISTRATIVO", tipoEquipe: "ADMINISTRATIVO" }),
    ] });
  }, 180_000);

  afterAll(async () => {
    vi.useRealTimers();
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  beforeEach(() => { vi.useRealTimers(); mod.esquecerModulos(); como("uE", "eE"); });
  const quando = (s: string) => { vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(new Date(s)); };

  it("recursos: fora do plano, desligados e ninguém liga; no plano, ligados por padrão; sem assinatura ou isenta, como antes", async () => {
    const tem = async (e: string, m: string) => mod.temModulo(e, m);
    expect([await tem("eE", "frivoIa"), await tem("eE", "licitacoes")]).toEqual([false, false]);
    expect(await mod.definirModulo("eE", "frivoIa", true, "uE")).toEqual({ ok: false, erro: expect.stringMatching(/não faz parte do plano Essencial\. Para usar, mude de plano/) });
    expect(await mod.empresasComModulo(["eE", "eC", "eLivre"], "frivoIa")).toEqual(["eC"]);

    expect([await tem("eC", "frivoIa"), await tem("eC", "licitacoes")]).toEqual([true, true]);
    expect((await mod.estadoDosModulos("eC", ["frivoIa"]))[0].ativo).toBe(true);
    // A empresa ainda pode desligar o recurso do plano
    expect((await mod.definirModulo("eC", "licitacoes", false, "uC")).ok).toBe(true);
    expect(await tem("eC", "licitacoes")).toBe(false);
    expect(await mod.empresasComModulo(["eC"], "licitacoes")).toEqual([]);
    expect((await mod.definirModulo("eC", "licitacoes", true, "uC")).ok).toBe(true);

    // Sem assinatura ou isenta: o padrão do catálogo (desligado, liga quem quiser)
    expect(await tem("eLivre", "frivoIa")).toBe(false);
    expect((await mod.definirModulo("eLivre", "frivoIa", true, null)).ok).toBe(true);
    expect((await mod.definirModulo("eIsenta", "licitacoes", true, null)).ok).toBe(true);
    mod.esquecerModulos();
    expect([await tem("eLivre", "frivoIa"), await tem("eIsenta", "licitacoes")]).toEqual([true, true]);
  });

  it("vagas de técnico: no limite, o novo e a reativação são recusados com o aviso; quem está fica, e o administrativo não conta", async () => {
    expect(await plano.vagasDaEmpresa("eE")).toEqual({ tecnicos: { usados: 2, limite: 2 }, usuarios: { usados: 1, limite: 1 } });
    const novo = (corpo: object) => rotaTecnicos.POST(new NextRequest("http://localhost/api/tecnicos", { method: "POST", body: JSON.stringify(corpo) }));
    const r = await novo({ nome: "Novo Técnico", cpf: "555.555.555-55", telefone: "11988887777" });
    expect(r.status).toBe(409);
    expect((await r.json()).erro).toBe("O plano Essencial vai até 2 técnicos. Quem já está cadastrado continua; para cadastrar mais, mude de plano em Configurações › Plano e faturamento.");
    expect(await prisma.tecnico.count({ where: { empresaId: "eE" } })).toBe(4);
    // O administrativo não ocupa vaga de técnico
    expect((await novo({ nome: "Nova Auxiliar", cpf: "666.666.666-66", telefone: "11988887777", tipo: "ADMINISTRATIVO" })).status).toBe(201);

    const ctx = { empresaId: "eE", usuarioId: "uE", usuarioNome: "Ana" } as any;
    expect(await regras.reativarColaborador("t3", ctx)).toMatchObject({ ok: false, motivo: expect.stringMatching(/vai até 2 técnicos/) });
    // Inativar um libera a vaga: aí a reativação passa
    await prisma.tecnico.update({ where: { id: "t2" }, data: { ativo: false } });
    expect((await regras.reativarColaborador("t3", ctx)).ok).toBe(true);
    // Passou do limite por fora (o plano mudou): ninguém sai, só não entra mais
    await prisma.tecnico.update({ where: { id: "t2" }, data: { ativo: true } });
    expect((await plano.vagasDaEmpresa("eE")).tecnicos).toEqual({ usados: 3, limite: 2 });
    expect(await prisma.tecnico.count({ where: { empresaId: "eE", ativo: true, tipoEquipe: "CAMPO" } })).toBe(3);
  });

  it("vagas de escritório: o novo e a reativação esperam vaga; o login do app do técnico e o contador não contam", async () => {
    const ator = { id: "uE", nome: "Ana", empresaId: "eE", role: "ADMIN", permissoes: {} } as any;
    const usuarios = cadastros.REGRAS.usuarios!;
    const r = await usuarios.criar!({ nome: "Novo Usuário", email: "novo@e.exemplo", perfilAcessoId: null }, ator);
    expect(r).toMatchObject({ ok: false, status: 409, erro: expect.stringMatching(/^O plano Essencial vai até 1 usuário de escritório\./) });
    const inativo = await prisma.usuario.findUnique({ where: { id: "uEInativo" } });
    expect(await usuarios.bloqueioAtivo!(inativo, true, ator)).toMatch(/vai até 1 usuário de escritório/);
    // Inativar alguém continua livre (não pede vaga)
    expect(await usuarios.bloqueioAtivo!(await prisma.usuario.findUnique({ where: { id: "uETec" } }), false, ator)).toBeNull();
    // O contador tem as vagas próprias: não conta nem é barrado pelo plano
    const perfil = await prisma.perfilAcesso.create({ data: { empresaId: "eE", nome: "Contador", tipo: "CONTADOR", permissoes: {} } });
    await prisma.usuario.create({ data: { id: "uCont", empresaId: "eE", nome: "Contador", email: "cont@e.exemplo", senha: "x", role: "OPERADOR", perfilAcessoId: perfil.id } });
    expect((await plano.vagasDaEmpresa("eE")).usuarios.usados).toBe(1);
  });

  it("IA no teste: o limite do plano vale só no teste sem pagamento", async () => {
    quando("2027-01-10T13:00:00Z");
    const limite = await import("@/lib/ia/limite-server");
    expect(await plano.iaNoTeste("eC")).toEqual({ usados: 0, limite: 2, fase: "livre" });
    const uso = (usuarioId: string, sucesso: boolean, quando: string, pergunta = "?") => ({ empresaId: "eC", usuarioId, modelo: "ficticio", pergunta, sucesso, criadoEm: new Date(quando) });
    await prisma.iaUso.createMany({ data: [
      uso("uC", true, "2027-01-03T12:00:00Z"), uso("uC2", false, "2027-01-04T12:00:00Z"),
      // Antes do teste começar: não conta
      uso("uC", true, "2026-12-20T12:00:00Z"),
      // O que a IA faz sozinha não conta: a empresa não pediu
      uso("uC", true, "2027-01-05T12:00:00Z", "[os] resumo IA — conclusão da OS"),
      uso("uC", true, "2027-01-05T13:00:00Z", "[os] resumo IA — link do cliente"),
      uso("uC", true, "2027-01-05T14:00:00Z", "[os] resumo IA — ao abrir"),
      uso("uC2", true, "2027-01-05T15:00:00Z", "[app] antes de começar IA"),
      uso("uC2", true, "2027-01-05T16:00:00Z", "[app] resumo da conclusão IA"),
      { ...uso("uC", true, "2027-01-05T17:00:00Z", "Sua semana: 6 cartões"), modelo: "regra", origem: "sua_semana" },
      { ...uso("uC", true, "2027-01-05T18:00:00Z", "Feito pela rotina (nível 3): lembrete"), modelo: "rotina", origem: "ia_automatica" },
    ] });
    expect(await plano.iaNoTeste("eC")).toEqual({ usados: 1, limite: 2, fase: "livre" });
    expect(await plano.conferirIaNoTeste("eC")).toBeNull();
    expect(await limite.situacaoDoLimite("eC")).toEqual({ fase: "livre", texto: null });
    // Refazer o resumo é pedido da pessoa: conta
    await prisma.iaUso.create({ data: uso("uC2", true, "2027-01-06T12:00:00Z", "[os] resumo IA — refazer") });
    expect(await plano.iaNoTeste("eC")).toEqual({ usados: 2, limite: 2, fase: "acabou" });
    const acabou = "Os 2 pedidos à Frivo IA do teste grátis acabaram. Para continuar, assine em Configurações › Plano e faturamento.";
    expect(await plano.conferirIaNoTeste("eC")).toBe(acabou);
    expect(await limite.situacaoDoLimite("eC")).toEqual({ fase: "acabou", texto: acabou });
    // O resumo automático não é pedido da pessoa: o fim do teste não o recusa (só o limite de gasto recusa)
    expect(await limite.conferirLimiteIa("eC")).toBe(acabou);
    expect(await limite.conferirLimiteIa("eC", { automatica: true })).toBeNull();
    // Pela rota: recusa antes de chamar a IA (nada sai para a rede)
    process.env.ANTHROPIC_API_KEY = "chave-ficticia-nao-usada";
    como("uC", "eC");
    const r = await rotaIa.POST(new NextRequest("http://localhost/api/ia/chat", { method: "POST", body: JSON.stringify({ pergunta: "Quantas OS abertas?" }) }));
    delete process.env.ANTHROPIC_API_KEY;
    expect(r.status).toBe(429);
    expect((await r.json()).erro).toBe(acabou);
    // Outro teste grátis dado depois: os pedidos feitos antes dele não gastam os pedidos deste
    const { testeDesde } = await prisma.assinaturaFrivo.findUnique({ where: { empresaId: "eC" } });
    await prisma.assinaturaFrivo.update({ where: { empresaId: "eC" }, data: { testeDesde: new Date("2027-01-08") } });
    expect(await plano.iaNoTeste("eC")).toEqual({ usados: 0, limite: 2, fase: "livre" });
    await prisma.assinaturaFrivo.update({ where: { empresaId: "eC" }, data: { testeDesde } });
    // Empresa sem assinatura e a do Essencial pago: sem esse limite
    expect([await plano.iaNoTeste("eLivre"), await plano.iaNoTeste("eE")]).toEqual([null, null]);
  });

  it("avisos do fim do teste: 7, 3 e 1 dia, um e-mail de cada para os administradores, mesmo com o cron rodando duas vezes", async () => {
    const enviados: { para: string; assunto: string; html: string }[] = [];
    const enviar = vi.fn(async (_e: string, para: string, assunto: string, html: string) => { enviados.push({ para, assunto, html }); return { ok: true }; });
    // O teste vai até 31/01 (o último dia)
    expect(await avisos.avisarFimDoTeste(new Date("2027-01-24T13:00:00Z"), enviar)).toEqual({ avisosEnviados: 0, avisosSoNoSistema: 0 });
    // O correio fora do ar não gasta o aviso: sai na rodada seguinte
    expect(await avisos.avisarFimDoTeste(new Date("2027-01-25T12:00:00Z"), async () => ({ ok: false, erro: MSG_CORREIO_SEM_RESPOSTA }))).toEqual({ avisosEnviados: 0, avisosSoNoSistema: 1 });
    expect(await avisos.avisarFimDoTeste(new Date("2027-01-25T13:00:00Z"), enviar)).toEqual({ avisosEnviados: 1, avisosSoNoSistema: 0 });
    expect(enviados.map((e) => e.para).sort()).toEqual(["davi@c.exemplo", "eva@c.exemplo"]);
    expect(enviados[0].assunto).toBe("Frivo: o teste grátis termina em 7 dias");
    expect(enviados[0].html).toContain("O teste grátis da Gelo Fino no Frivo vai até 31/01/2027.");
    expect(enviados[0].html).toContain("Nenhum dado é apagado.");
    // De novo no mesmo dia (dois crons): nada
    expect(await avisos.avisarFimDoTeste(new Date("2027-01-25T20:00:00Z"), enviar)).toEqual({ avisosEnviados: 0, avisosSoNoSistema: 0 });
    await avisos.avisarFimDoTeste(new Date("2027-01-29T13:00:00Z"), enviar);
    await avisos.avisarFimDoTeste(new Date("2027-01-31T13:00:00Z"), enviar);
    expect(enviados.map((e) => e.assunto)).toEqual([
      "Frivo: o teste grátis termina em 7 dias", "Frivo: o teste grátis termina em 7 dias",
      "Frivo: o teste grátis termina em 3 dias", "Frivo: o teste grátis termina em 3 dias",
      "Frivo: o teste grátis termina hoje", "Frivo: o teste grátis termina hoje",
    ]);
    expect((await prisma.assinaturaFrivo.findUnique({ where: { empresaId: "eC" } })).avisosTeste).toEqual([7, 3, 1]);
    // Sem e-mail que funcione: o aviso fica só no sistema (a faixa), e é contado
    await prisma.assinaturaFrivo.update({ where: { empresaId: "eC" }, data: { avisosTeste: [7] } });
    const falha = vi.fn(async () => ({ ok: false, erro: "E-mail não configurado ou inativo." }));
    expect(await avisos.avisarFimDoTeste(new Date("2027-01-29T13:00:00Z"), falha)).toEqual({ avisosEnviados: 0, avisosSoNoSistema: 1 });
  });

  it("o cron não rodou no dia do aviso: ele sai na rodada seguinte, uma vez, com os dias que faltam de verdade", async () => {
    const antes = await prisma.assinaturaFrivo.findUnique({ where: { empresaId: "eC" } });
    const assuntos: string[] = [];
    const enviar = vi.fn(async (_e: string, para: string, assunto: string) => { if (para === "davi@c.exemplo") assuntos.push(assunto); return { ok: true }; });
    const rodar = (dia: string) => avisos.avisarFimDoTeste(new Date(`${dia}T13:00:00Z`), enviar);
    const marcas = async () => (await prisma.assinaturaFrivo.findUnique({ where: { empresaId: "eC" } })).avisosTeste;
    // Sem cron em 25/01 (7 dias): sai no dia 26, e só nele, mesmo com duas rodadas juntas
    await prisma.assinaturaFrivo.update({ where: { empresaId: "eC" }, data: { avisosTeste: [] } });
    await Promise.all([rodar("2027-01-26"), rodar("2027-01-26")]);
    await rodar("2027-01-27");
    expect(assuntos).toEqual(["Frivo: o teste grátis termina em 6 dias"]);
    // Sem cron de 28 a 30/01: no último dia, um e-mail só, o de hoje; o dos 3 dias fica dado como avisado
    await rodar("2027-01-31"); await rodar("2027-01-31");
    expect(assuntos.slice(1)).toEqual(["Frivo: o teste grátis termina hoje"]);
    expect((await marcas()).sort()).toEqual([1, 3, 7]);
    // O teste acabou sem cron no último dia: nenhum "termina" atrasado
    await prisma.assinaturaFrivo.update({ where: { empresaId: "eC" }, data: { avisosTeste: [7, 3] } });
    expect(await rodar("2027-02-01")).toEqual({ avisosEnviados: 0, avisosSoNoSistema: 0 });
    // Volta como estava para os próximos casos
    await prisma.assinaturaFrivo.update({ where: { empresaId: "eC" }, data: { avisosTeste: antes.avisosTeste } });
  });

  it("quais avisos estão devidos: o teste curto nunca teve o dos 7, e o que já saiu não volta", () => {
    const d = avisos.avisosDevidos;
    expect([d(8, [], 30), d(7, [], 30), d(6, [], 30), d(6, [7], 30), d(3, [7], 30), d(2, [7], 30), d(2, [], 30), d(1, [7, 3], 30), d(0, [], 30)])
      .toEqual([[], [7], [7], [], [3], [3], [7, 3], [1], []]);
    // Teste de 5 dias: começa sem aviso; 3 e 1 normalmente.
    expect([d(5, [], 5), d(3, [], 5), d(2, [], 5)]).toEqual([[], [3], [3]]);
    // O dos 3 saiu e o dos 7 não: o dos 7 não volta atrasado
    expect([d(3, [3], 30), d(2, [3], 30)]).toEqual([[], []]);
  });

  it("fim do teste sem assinatura: somente leitura no dia seguinte, sem apagar nada", async () => {
    quando("2027-01-31T13:00:00Z");
    expect((await srv.estadoDaEmpresa("eC")).estado).toMatchObject({ fase: "TESTE", diasDeTeste: 1 });
    quando("2027-02-01T13:00:00Z");
    const { estado } = await srv.estadoDaEmpresa("eC");
    expect(estado).toMatchObject({ fase: "LEITURA", testeAcabou: true });
    expect(await prisma.usuario.count({ where: { empresaId: "eC" } })).toBe(2);
    expect(await prisma.iaUso.count({ where: { empresaId: "eC" } })).toBe(11);
  });

  it("mudar o preço do plano não muda o de quem já assinou, nem ao trocar a forma de pagamento", async () => {
    await prisma.planoFrivo.update({ where: { id: "pE" }, data: { valorCentavos: 45000 } });
    await prisma.cobrancaFrivo.create({ data: {
      assinaturaId: (await prisma.assinaturaFrivo.findUnique({ where: { empresaId: "eE" } })).id, empresaId: "eE",
      asaasCobrancaId: "sim_pay_e1", valorCentavos: 39700, vencimento: new Date("2027-02-02"), forma: "BOLETO",
    } });
    const t = await srv.assinar("eE", { planoId: "pE", forma: "PIX" });
    expect(t.assinatura).toMatchObject({ valorCentavos: 39700, formaPagamento: "PIX" });
    // Quem assina agora paga o preço novo
    const novo = await prisma.empresa.create({ data: { id: "eNova", nome: "Empresa nova (fictícia)", cnpj: "33.444.555/0001-66", email: "n@n.exemplo" } });
    expect((await srv.assinar(novo.id, { planoId: "pE", forma: "BOLETO" })).assinatura).toMatchObject({ valorCentavos: 45000 });
  });
});
