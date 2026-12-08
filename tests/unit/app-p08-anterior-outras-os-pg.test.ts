/**
 * P-08 (propostas do app, 08/12): o "Atendimento anterior" do app procura também em OUTRAS OS da mesma unidade, no
 * PostgreSQL REAL e pela rota real do retrato da atividade (dados fictícios):
 *  - a OS sem anterior própria traz a última atividade CONCLUÍDA de outra OS da mesma unidade, dos últimos 90 dias, com
 *    algum dos mesmos equipamentos: quem fez, o resumo, o recado para a próxima equipe e o número da outra OS;
 *  - fora: outra unidade, outro equipamento, mais de 90 dias, cancelada, em andamento, outra empresa, concluída depois
 *    desta (quando esta já foi concluída);
 *  - a anterior da MESMA OS continua na frente (sem o número da outra OS);
 *  - a opção da empresa desligada: só a mesma OS, como antes; o escritório (continuidadeDaOs) não muda.
 *   PG_TESTE_URL="postgresql://postgres@localhost:5433/frivo" npx vitest run tests/unit/app-p08-anterior-outras-os-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { PRESETS } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_app_p08_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
vi.setConfig({ testTimeout: 60_000 });

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: () => {} }));
vi.mock("@/lib/push/servidor", async (orig) => ({
  ...(await orig<typeof import("@/lib/push/servidor")>()),
  usuariosComAparelho: vi.fn(async () => []),
  enviarPush: vi.fn(async () => ({ enviados: 0 })),
}));

const TEC = { ana: ["uAna", "tAna"], beto: ["uBeto", "tBeto"] } as const;
const comoTec = (quem: keyof typeof TEC) => {
  const [id, tecnicoId] = TEC[quem];
  sessao.atual = { user: { id, name: id, email: `${id.toLowerCase()}@exemplo.test`, empresaId: "e1", role: "TECNICO", permissoes: PRESETS.TECNICO, tecnicoId } };
};

async function retrato(atividadeId: string) {
  const mod = await import("@/app/api/tecnico/atividades/[atividadeId]/route");
  const res: Response = await mod.GET(new NextRequest("http://localhost/api/x"), { params: Promise.resolve({ atividadeId }) });
  expect(res.status).toBe(200);
  return (await res.json()).continuidade;
}

describe.skipIf(!URL_PG)("P-08: atendimento anterior de outras OS da mesma unidade (PostgreSQL real)", () => {
  let prisma: any;
  let n = 0;
  const agora = new Date();
  const dias = (d: number) => new Date(agora.getTime() - d * 86_400_000);

  async function os(empresaId: string, unidadeId: string | null, extra: Record<string, unknown> = {}) {
    const id = `os${++n}`;
    await prisma.ordemServico.create({ data: { id, empresaId, numero: `OS-${8000 + n}`, clienteId: empresaId === "e1" ? "c1" : "c2", unidadeId, criadoPorId: empresaId === "e1" ? "uAna" : "uOutra", descricao: "Manutenção", status: "EM_ANDAMENTO", ...extra } });
    return id;
  }
  async function atividade(osId: string, status: string, eqs: string[], extra: Record<string, unknown> = {}, empresaId = "e1") {
    const id = `a${++n}`;
    const tecnicoId = (extra.tecnicoId as string | undefined) ?? (empresaId === "e1" ? "tAna" : null);
    await prisma.atividadeOs.create({ data: {
      id, empresaId, ordemServicoId: osId, titulo: `Atividade ${n}`, tipoOsId: empresaId === "e1" ? "tpCorr" : null, status, dataAgendada: dias(200), criadoEm: dias(200),
      ...(tecnicoId && { tecnicoId, tecnicosEquipe: { create: [{ tecnicoId }] } }), ...extra,
    } });
    if (eqs.length) await prisma.atividadeEquipamento.createMany({ data: eqs.map((equipamentoId) => ({ atividadeId: id, equipamentoId, feito: status === "CONCLUIDA" })) });
    return id;
  }
  /** A atividade do Beto, agendada, numa OS nova da unidade (sem anterior própria), com os equipamentos dados */
  async function doBeto(eqs: string[], unidadeId: string | null = "un1") {
    const o = await os("e1", unidadeId);
    return { os: o, a: await atividade(o, "AGENDADA", eqs, { tecnicoId: "tBeto", dataAgendada: dias(-1), criadoEm: dias(0) }) };
  }
  const limpar = async () => {
    await prisma.atividadeOs.deleteMany({});
    await prisma.ordemServico.deleteMany({});
  };

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    process.env.NEXTAUTH_SECRET ||= "segredo-de-teste-0123456789abcdef";
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await import("@/app/api/tecnico/atividades/[atividadeId]/route");

    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Empresa Exemplo", cnpj: "12.345.678/0001-90", email: "contato@exemplo.test" },
      { id: "e2", nome: "Outra Empresa", cnpj: "98.765.432/0001-10", email: "outra@exemplo.test" },
    ] });
    const usuario = (id: string, nome: string, empresaId = "e1") => ({ id, empresaId, nome, email: `${id.toLowerCase()}@exemplo.test`, senha: "x", role: "TECNICO" });
    await prisma.usuario.createMany({ data: [usuario("uAna", "Ana Lima"), usuario("uBeto", "Beto Souza"), usuario("uOutra", "Outra Pessoa", "e2")] });
    await prisma.configuracao.createMany({ data: [{ empresaId: "e1", appOsSimultaneas: "LIVRE" }, { empresaId: "e2" }] });
    await prisma.tipoOs.create({ data: { id: "tpCorr", empresaId: "e1", nome: "Corretiva", exigeEquipamento: false } });
    for (const [id, nome, cpf, email] of [["tAna", "Ana Lima", "1", "uana"], ["tBeto", "Beto Souza", "2", "ubeto"]]) {
      await prisma.tecnico.create({ data: { id, empresaId: "e1", nome, cpf, telefone: "1", email: `${email}@exemplo.test`, competencias: { connect: { id: "tpCorr" } } } });
    }
    await prisma.cliente.createMany({ data: [{ id: "c1", empresaId: "e1", nome: "Mercado Exemplo", cpfCnpj: "1" }, { id: "c2", empresaId: "e2", nome: "Cliente da Outra", cpfCnpj: "2" }] });
    await prisma.unidade.createMany({ data: [
      { id: "un1", empresaId: "e1", clienteId: "c1", nome: "Loja Centro" },
      { id: "un2", empresaId: "e1", clienteId: "c1", nome: "Loja Norte" },
      { id: "unX", empresaId: "e2", clienteId: "c2", nome: "Loja da Outra" },
    ] });
    const eq = (id: string, unidadeId: string, empresaId = "e1") => ({ id, empresaId, unidadeId, tipo: "AR_CONDICIONADO_SPLIT", marca: "Marca", modelo: "M1", nome: id });
    await prisma.equipamento.createMany({ data: [eq("eq1", "un1"), eq("eq2", "un1"), eq("eq9", "un2"), eq("eqX", "unX", "e2")] });
  }, 180_000);

  afterAll(async () => {
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  it("a OS sem anterior própria traz a última concluída de outra OS da unidade com o mesmo equipamento: quem, resumo, recado e o número da outra OS", async () => {
    await limpar();
    const velha = await os("e1", "un1");
    const aVelha = await atividade(velha, "CONCLUIDA", ["eq1"], {
      concluidaEm: dias(10), resumo: "  Capacitor fraco.  ", recadoProxima: "Trocar o capacitor do Split Sala", recadoProximaPorId: "uAna", recadoProximaEm: dias(10),
    });
    const b = await doBeto(["eq1", "eq2"]);
    comoTec("beto");
    const c = await retrato(b.a);
    expect(c.anterior).toEqual({
      id: aVelha, titulo: expect.any(String), concluidaEm: dias(10).toISOString(), executores: "Ana Lima", resumo: "Capacitor fraco.",
      recado: "Trocar o capacitor do Split Sala", recadoPor: "Ana Lima", recadoEm: dias(10).toISOString(),
      outraOs: (await prisma.ordemServico.findUnique({ where: { id: velha } })).numero, souEu: false,
    });
    // a Ana, numa OS nova dela: a anterior foi só dela
    const o = await os("e1", "un1");
    const daAna = await atividade(o, "AGENDADA", ["eq1"]);
    comoTec("ana");
    expect((await retrato(daAna)).anterior).toMatchObject({ id: aVelha, souEu: true });
  });

  it("vale a mais recente; fora: outra unidade, outro equipamento, mais de 90 dias, cancelada, em andamento e outra empresa", async () => {
    await limpar();
    const valida = await atividade(await os("e1", "un1"), "CONCLUIDA", ["eq1"], { concluidaEm: dias(30) });
    await atividade(await os("e1", "un1"), "CONCLUIDA", ["eq1"], { concluidaEm: dias(60) }); // mais antiga
    await atividade(await os("e1", "un1"), "CONCLUIDA", ["eq1"], { concluidaEm: dias(91) }); // fora dos 90 dias
    await atividade(await os("e1", "un1"), "CONCLUIDA", ["eq2"], { concluidaEm: dias(1) }); // outro equipamento
    await atividade(await os("e1", "un2"), "CONCLUIDA", ["eq1"], { concluidaEm: dias(2) }); // outra unidade
    await atividade(await os("e1", "un1"), "CANCELADA", ["eq1"], { concluidaEm: dias(3) });
    await atividade(await os("e1", "un1"), "EM_ANDAMENTO", ["eq1"], { iniciadaEm: dias(0) });
    await atividade(await os("e2", "unX"), "CONCLUIDA", ["eq1"], { concluidaEm: dias(4) }, "e2"); // outra empresa
    const b = await doBeto(["eq1"]);
    comoTec("beto");
    expect((await retrato(b.a)).anterior).toMatchObject({ id: valida, concluidaEm: dias(30).toISOString() });
    // só com as de fora: nenhuma
    await prisma.atividadeOs.delete({ where: { id: valida } });
    await prisma.atividadeOs.updateMany({ where: { concluidaEm: dias(60) }, data: { status: "CANCELADA" } });
    expect((await retrato(b.a)).anterior).toBeNull();
  });

  it("o equipamento principal da OS também conta; OS sem equipamento nenhum: nada; OS sem unidade: o mesmo cliente, também sem unidade", async () => {
    await limpar();
    const aPrincipal = await atividade(await os("e1", "un1"), "CONCLUIDA", ["eq2"], { concluidaEm: dias(5) });
    const o = await os("e1", "un1", { equipamentoId: "eq2" });
    const semVinculo = await atividade(o, "AGENDADA", [], { tecnicoId: "tBeto" });
    comoTec("beto");
    expect((await retrato(semVinculo)).anterior).toMatchObject({ id: aPrincipal });
    const vazia = await doBeto([]);
    expect((await retrato(vazia.a)).anterior).toBeNull();
    // sem unidade: casa com a OS do mesmo cliente também sem unidade (não com a da unidade)
    const aSemUn = await atividade(await os("e1", null), "CONCLUIDA", ["eq1"], { concluidaEm: dias(8) });
    await atividade(await os("e1", "un1"), "CONCLUIDA", ["eq1"], { concluidaEm: dias(1) });
    const b = await doBeto(["eq1"], null);
    expect((await retrato(b.a)).anterior).toMatchObject({ id: aSemUn });
  });

  it("a anterior da MESMA OS continua na frente (sem o número da outra OS); a atividade já concluída só vê as concluídas antes dela", async () => {
    await limpar();
    await atividade(await os("e1", "un1"), "CONCLUIDA", ["eq1"], { concluidaEm: dias(1) });
    const b = await doBeto(["eq1"]);
    const mesma = await atividade(b.os, "CONCLUIDA", ["eq2"], { concluidaEm: dias(20) });
    comoTec("beto");
    const c = await retrato(b.a);
    expect(c.anterior).toMatchObject({ id: mesma });
    expect(c.anterior).not.toHaveProperty("outraOs");
    // concluída há 15 dias: a de ontem (outra OS) veio depois e não é "anterior"; a de 40 dias é
    await limpar();
    const antiga = await atividade(await os("e1", "un1"), "CONCLUIDA", ["eq1"], { concluidaEm: dias(40) });
    await atividade(await os("e1", "un1"), "CONCLUIDA", ["eq1"], { concluidaEm: dias(1) });
    const o = await os("e1", "un1");
    const feita = await atividade(o, "CONCLUIDA", ["eq1"], { tecnicoId: "tBeto", concluidaEm: dias(15) });
    expect((await retrato(feita)).anterior).toMatchObject({ id: antiga });
  });

  it("a empresa desligou a opção: só a mesma OS, como antes; o escritório (continuidadeDaOs) nunca procura em outra OS", async () => {
    await limpar();
    await atividade(await os("e1", "un1"), "CONCLUIDA", ["eq1"], { concluidaEm: dias(3) });
    const b = await doBeto(["eq1"]);
    comoTec("beto");
    expect((await retrato(b.a)).anterior).not.toBeNull();
    const { continuidadeDaOs } = await import("@/lib/os/continuidade-server");
    expect((await continuidadeDaOs("e1", b.os, b.a))!.anterior).toBeNull();
    await prisma.configuracao.update({ where: { empresaId: "e1" }, data: { appAnteriorOutrasOs: false } });
    try {
      expect((await retrato(b.a)).anterior).toBeNull();
    } finally {
      await prisma.configuracao.update({ where: { empresaId: "e1" }, data: { appAnteriorOutrasOs: true } });
    }
  });
});
