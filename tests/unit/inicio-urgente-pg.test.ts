/**
 * O Início de quem acompanha a operação o dia todo (24/12), em PostgreSQL real (schema descartável, dados fictícios): cada
 * número de "Precisa da sua atenção" é o tamanho da lista que ele abre, dentro da empresa e do "Ver só os próprios"; e a
 * Equipe hoje diz quem está com visita na mão e o app calado.
 *
 *   PG_TESTE_URL=postgresql://postgres:postgres@localhost:5432/postgres npx vitest run tests/unit/inicio-urgente-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { HREF_ATIVIDADES_ATRASADAS, HREF_NAO_INICIADAS, HREF_PARADAS, HREF_PRAZO_HOJE } from "@/lib/dashboard/visao-geral";
import { DIAS_ORCAMENTO_PARADO, hrefSemResposta } from "@/lib/orcamentos/ciclo";
import { montarPermissoes } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_inicio_urgente_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
/** 16/12/2026, meio-dia em Brasília */
const AGORA = new Date("2026-12-16T15:00:00.000Z");
const antes = (min: number) => new Date(AGORA.getTime() - min * 60_000);
vi.setConfig({ testTimeout: 60_000 });

describe.skipIf(!URL_PG)("O Início: os números urgentes e as listas (PostgreSQL real)", () => {
  let prisma: any, servidor: typeof import("@/lib/dashboard/visao-geral-server");
  const adm = { id: "u1", role: "ADMIN", permissoes: {} } as any;
  const soDela = { id: "u2", role: "OPERADOR", permissoes: montarPermissoes({ ordens: ["visualizar", "verSoProprios"] }) } as any;

  /** Quantos registros a lista do endereço traz */
  async function naLista(href: string, quem: any): Promise<number> {
    const u = new URL(href, "http://x"), sp = Object.fromEntries(u.searchParams);
    if (u.pathname === "/atividades") return (await (await import("@/lib/atividades/lista-server")).carregarAtividades("e1", sp, AGORA, quem)).total;
    const { whereOrdensDaLista } = await import("@/lib/listas/filtros-server");
    return prisma.ordemServico.count({ where: await whereOrdensDaLista("e1", sp, AGORA, quem) });
  }

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=8`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe",
    });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    servidor = await import("@/lib/dashboard/visao-geral-server");
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(AGORA);

    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Clima Fictícia", cnpj: "12345678000190", email: "e1@ficticio.test" }, { id: "e2", nome: "Outra Fictícia", cnpj: "98765432000110", email: "e2@ficticio.test" },
    ] });
    await prisma.usuario.createMany({ data: [
      { id: "u1", empresaId: "e1", nome: "Pessoa Um", email: "u1@ficticio.test", senha: "x" }, { id: "u2", empresaId: "e1", nome: "Pessoa Dois", email: "u2@ficticio.test", senha: "x" },
      { id: "u9", empresaId: "e2", nome: "Pessoa Nove", email: "u9@ficticio.test", senha: "x" },
      { id: "ut1", empresaId: "e1", nome: "Técnico Um", email: "t1@ficticio.test", senha: "x", ultimoContatoEm: antes(80) },
      { id: "ut2", empresaId: "e1", nome: "Técnico Dois", email: "t2@ficticio.test", senha: "x", ultimoContatoEm: antes(5) },
      { id: "ut3", empresaId: "e1", nome: "Técnico Três", email: "t3@ficticio.test", senha: "x", ultimoContatoEm: antes(300) },
    ] });
    await prisma.tecnico.createMany({ data: ["t1", "t2", "t3"].map((id, i) => ({ id, empresaId: "e1", nome: `Técnico ${id}`, cpf: `0000000000${i}`, telefone: "", email: `${id}@ficticio.test` })) });
    await prisma.cliente.createMany({ data: [{ id: "c1", empresaId: "e1", nome: "Cliente Fictício" }, { id: "c9", empresaId: "e2", nome: "Outro Cliente" }] });
    const hoje = new Date("2026-12-16T00:00:00.000Z");
    const os = (id: string, extra: object = {}) => ({ id, empresaId: "e1", numero: id, clienteId: "c1", descricao: "Visita", criadoPorId: "u1", ...extra });
    await prisma.ordemServico.createMany({ data: [
      os("os1"), os("os2", { criadoPorId: "u2", prazoExecucao: hoje }), os("os3", { prazoExecucao: hoje }), os("os4", { status: "CONCLUIDA", prazoExecucao: hoje }), os("osCanc", { status: "CANCELADA", prazoExecucao: hoje }),
      os("os9", { empresaId: "e2", clienteId: "c9", criadoPorId: "u9", prazoExecucao: hoje }),
    ] });
    const at = (id: string, ordemServicoId: string, status: string, dataAgendada: Date | null, extra: object = {}) => ({ id, empresaId: ordemServicoId === "os9" ? "e2" : "e1", ordemServicoId, titulo: "Visita", status, dataAgendada, ...extra });
    await prisma.atividadeOs.createMany({ data: [
      at("ontem", "os1", "AGENDADA", antes(24 * 60)),
      at("tarde1", "os1", "AGENDADA", antes(40), { tecnicoId: "t2" }), at("tarde2", "os2", "AGENDADA", antes(60)), at("tardeCanc", "osCanc", "AGENDADA", antes(40)),
      at("semHora", "os1", "AGENDADA", antes(40), { semHorario: true }), at("depois", "os1", "AGENDADA", antes(-60), { tecnicoId: "t3" }),
      at("peca", "os1", "EM_ANDAMENTO", antes(120), { tecnicoId: "t1", iniciadaEm: antes(100) }), at("acesso", "os2", "EM_ANDAMENTO", antes(120)), at("almoco", "os3", "EM_ANDAMENTO", antes(120)),
      at("fora", "os9", "AGENDADA", antes(40)), at("foraPeca", "os9", "EM_ANDAMENTO", antes(40)),
    ] });
    const pausa = (atividadeId: string, motivo: string, impedimento: boolean, extra: object = {}) =>
      ({ empresaId: atividadeId === "foraPeca" ? "e2" : "e1", atividadeId, motivo, impedimento, inicio: antes(30), pausadoPorId: "u1", clientId: `p-${atividadeId}-${impedimento}-${motivo.length}`, ...extra });
    await prisma.atividadePausa.createMany({ data: [
      pausa("peca", "Falta de peça/material", true), pausa("acesso", "Sem acesso", true), pausa("almoco", "Almoço", false), pausa("foraPeca", "Falta de peça/material", true),
      pausa("almoco", "Já resolvido", true, { fim: antes(10) }),
    ] });
  }, 300_000);
  afterAll(async () => { vi.useRealTimers(); await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`); await prisma?.$disconnect(); });

  it("cada número é o tamanho da lista que ele abre", async () => {
    const d = await servidor.dadosAtencao("e1", adm, AGORA);
    expect([d.atrasadas, d.naoIniciadas, d.paradas.total, d.prazoHoje]).toEqual([1, 2, 2, 2]);
    expect(d.paradas.motivos.map((m) => m.motivo).sort()).toEqual(["Falta de peça/material", "Sem acesso"]);
    expect(await Promise.all([HREF_ATIVIDADES_ATRASADAS, HREF_NAO_INICIADAS, HREF_PARADAS, HREF_PRAZO_HOJE].map((h) => naLista(h, adm)))).toEqual([1, 2, 2, 2]);
  });

  it("com 'Ver só os próprios', os números são os das OS da pessoa, iguais à lista dela", async () => {
    const d = await servidor.dadosAtencao("e1", soDela, AGORA);
    expect([d.atrasadas, d.naoIniciadas, d.paradas.total, d.prazoHoje]).toEqual([0, 1, 1, 1]);
    expect(d.paradas.motivos).toEqual([{ motivo: "Sem acesso", quantidade: 1 }]);
    expect(await Promise.all([HREF_ATIVIDADES_ATRASADAS, HREF_NAO_INICIADAS, HREF_PARADAS, HREF_PRAZO_HOJE].map((h) => naLista(h, soDela)))).toEqual([0, 1, 1, 1]);
  });

  it("orçamento parado: enviado há 7 dias ou mais sem resposta, igual à lista; só os da pessoa e só para quem vê Orçamentos", async () => {
    const orc = (id: string, dias: number, extra: object = {}) => ({ id, empresaId: "e1", codigo: id, nome: id, clienteId: "c1", criadoPorId: "u1", vendedorId: "u1", tokenPublico: id, status: "ENVIADO", enviadoEm: antes(dias * 24 * 60), ...extra });
    await prisma.orcamento.createMany({ data: [
      orc("o7", 7), orc("o30", 30, { vendedorId: "u2", criadoPorId: "u2", validadeEm: new Date("2026-12-01T00:00:00.000Z") }), orc("o6", 6), orc("oAprovado", 30, { status: "APROVADO" }),
      orc("oRascunho", 30, { status: "RASCUNHO", enviadoEm: null }), orc("oOutra", 30, { empresaId: "e2", clienteId: "c9", criadoPorId: "u9", vendedorId: "u9" }),
    ] });
    const vendeSo = { id: "u2", role: "OPERADOR", permissoes: montarPermissoes({ ordens: ["visualizar"], orcamentos: ["visualizar", "verSoProprios"] }) } as any;
    const { whereListaOrcamentos } = await import("@/lib/listas/filtros");
    const { lerPeriodo } = await import("@/lib/periodo");
    const { comEscopo, filtroOrcamentos } = await import("@/lib/escopo/proprios");
    const sp = Object.fromEntries(new URL(hrefSemResposta(DIAS_ORCAMENTO_PARADO), "http://x").searchParams);
    for (const [quem, total] of [[adm, 2], [vendeSo, 1]] as const) {
      expect((await servidor.dadosAtencao("e1", quem, AGORA, null, true)).orcamentosParados).toBe(total);
      expect(await prisma.orcamento.count({ where: comEscopo(whereListaOrcamentos("e1", sp, lerPeriodo(sp, AGORA, { permitirTodos: true }), AGORA) as any, filtroOrcamentos(quem)) })).toBe(total);
    }
    expect((await servidor.dadosAtencao("e1", adm, AGORA)).orcamentosParados).toBe(0);
  });

  it("sem sinal: só quem tem visita na mão e o app calado há mais de uma hora, e só para quem vê Conversas", async () => {
    const sinais = async (ver: boolean) => Object.fromEntries((await servidor.dadosEquipe("e1", AGORA, {}, ver)).linhas.filter((l) => l.chave.startsWith("t")).map((l) => [l.chave, l.semSinal]));
    expect(await sinais(true)).toEqual({ t1: "Sem sinal há 1 h 20 min", t2: null, t3: null });
    expect(await sinais(false)).toEqual({ t1: null, t2: null, t3: null });
  });

  it("Equipe hoje diz há quanto tempo a visita devia ter começado; quem já saiu, sem horário ou em execução, não", async () => {
    const atrasos = async () => Object.fromEntries((await servidor.dadosEquipe("e1", AGORA)).linhas.filter((l) => l.chave.startsWith("t")).map((l) => [l.chave, l.atraso]));
    expect(await atrasos()).toEqual({ t1: null, t2: "Não iniciada há 40 min", t3: null });
    await prisma.atividadeAviso.create({ data: { id: "indo", empresaId: "e1", atividadeId: "tarde1", evento: "A_CAMINHO", dia: new Date("2026-12-16T00:00:00.000Z"), registradoEm: antes(5), usuarioId: "u1" } });
    expect(await atrasos()).toEqual({ t1: null, t2: null, t3: null });
    await prisma.atividadeAviso.delete({ where: { id: "indo" } });
  });

  it("quem está em outra visita, ou a caminho dela, mostra também a seguinte que já devia ter começado", async () => {
    const seguintes = async () => Object.fromEntries((await servidor.dadosEquipe("e1", AGORA)).linhas.filter((l) => l.chave.startsWith("t")).map((l) => [l.chave, l.seguinteAtrasada]));
    expect(await seguintes()).toEqual({ t1: null, t2: null, t3: null });
    const nova = (id: string, tecnicoId: string, min: number, extra: object = {}) => ({ id, empresaId: "e1", ordemServicoId: "os3", titulo: "Visita", status: "AGENDADA", dataAgendada: antes(min), tecnicoId, ...extra }) as any;
    await prisma.atividadeOs.createMany({ data: [
      nova("s-hora", "t1", 50, { semHorario: true }), nova("s-adiante", "t1", -30),
      // t3: a próxima ainda não passou da hora; nada a dizer
      nova("s-t3", "t3", -90),
    ] });
    expect(await seguintes()).toEqual({ t1: null, t2: null, t3: null });
    await prisma.atividadeOs.createMany({ data: [nova("s-20", "t1", 20), nova("s-35", "t1", 35)] });
    // t1 em execução: a mais antiga das atrasadas
    expect((await seguintes()).t1).toEqual({ osId: "os3", numero: "os3", cliente: "Cliente Fictício", atraso: "Não iniciada há 35 min" });
    // t2: a visita atual já diz o próprio atraso; a segunda não entra
    await prisma.atividadeOs.create({ data: nova("s-t2", "t2", 10) });
    expect((await seguintes()).t2).toBeNull();
    // t2 a caminho da atual: a seguinte aparece
    const indo = { empresaId: "e1", evento: "A_CAMINHO", dia: new Date("2026-12-16T00:00:00.000Z"), registradoEm: antes(5), usuarioId: "u1" };
    await prisma.atividadeAviso.create({ data: { id: "indo2", atividadeId: "tarde1", ...indo } });
    expect((await seguintes()).t2).toMatchObject({ numero: "os3", atraso: "Não iniciada há 10 min" });
    await prisma.atividadeAviso.deleteMany({ where: { id: "indo2" } });
    await prisma.atividadeOs.deleteMany({ where: { id: { startsWith: "s-" } } });
  });

  it("com mais técnicos do que o bloco mostra, quem está sem sinal vem primeiro e não fica escondido no \"+ N\"", async () => {
    const ids = Array.from({ length: 9 }, (_, i) => `x${i}`);
    await prisma.tecnico.createMany({ data: ids.map((id, i) => ({ id, empresaId: "e1", nome: `Reforço ${i}`, cpf: `1111111110${i}`, telefone: "", email: `${id}@ficticio.test` })) });
    await prisma.atividadeOs.createMany({ data: ids.flatMap((id) => [1, 2, 3].map((n) => ({ id: `${id}-${n}`, empresaId: "e1", ordemServicoId: "os1", titulo: "Visita", status: "CONCLUIDA", dataAgendada: antes(60), tecnicoId: id }))) });
    const com = await servidor.dadosEquipe("e1", AGORA, {}, true);
    expect([com.linhas[0].chave, com.linhas.length, com.outros]).toEqual(["t1", 8, 5]);
    const sem = await servidor.dadosEquipe("e1", AGORA, {}, false);
    expect(sem.linhas.map((l) => l.chave)).not.toContain("t1");
  });
});
