/**
 * PMOC — PROPOSTA VIRA PLANO. Rotas reais, Prisma real, PostgreSQL real (schema descartável). Prova:
 *  - a proposta de contrato aprovada vira contrato (rota de sempre) e o POST /api/pmocs/do-contrato cria um plano em
 *    RASCUNHO por local do contrato, já preenchido: cliente, local, contrato ligado, vigência e frequência da proposta,
 *    o dia de execução, o RT e a ART do contrato, o texto padrão, os equipamentos (os da proposta naquele local; senão os
 *    ativos do local; nunca o inativo nem o que já está em outro plano vigente) e o item "todos os equipamentos";
 *  - rascunho não gera OS; repetir não duplica (o local com plano volta em `jaTinham`); dois pedidos juntos não duplicam;
 *  - o rascunho publica direto (RT, ART e equipamento já estão lá) e a OS nasce com o contrato;
 *  - permissão (PMOC › Criar), outra empresa (404), contrato sem local (409), o histórico do plano;
 *  - a recorrência antiga do local (tipo de OS, frequência, fim de semana) é aproveitada no contrato antigo.
 *
 *   PG_TESTE_URL="postgresql://root@localhost/postgres?host=/var/run/postgresql" npx vitest run tests/unit/pmoc-do-contrato-pg
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { montarPermissoes, permissoesTotais, type Acao, type Permissoes } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_pmoc_do_contrato_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
const AGORA = new Date("2026-12-15T15:00:00.000Z");

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
const como = (permissoes: Permissoes = permissoesTotais(), empresaId = "e1") => {
  sessao.atual = { user: { id: empresaId === "e1" ? "uA" : "uB", name: "Gabriela", email: "g@x.exemplo", empresaId, role: "OPERADOR", permissoes, tecnicoId: null } };
};
const so = (m: Record<string, Acao[]>) => como(montarPermissoes(m));

const ROTAS = { doContrato: "pmocs/do-contrato", plano: "pmocs/[id]", gerarContrato: "orcamentos/[id]/gerar-contrato" } as const;
async function chamar(rota: keyof typeof ROTAS, metodo: string, op: { id?: string; corpo?: unknown } = {}) {
  const mod = await import(/* @vite-ignore */ `@/app/api/${ROTAS[rota]}/route`);
  const req = new NextRequest("http://localhost/api/x", { method: metodo, headers: { "Content-Type": "application/json" }, body: op.corpo === undefined ? undefined : JSON.stringify(op.corpo) });
  const res: Response = await mod[metodo](req, { params: Promise.resolve({ id: op.id ?? "" }) });
  return { status: res.status, json: (res.headers.get("content-type") ?? "").includes("json") ? await res.json() : null };
}

describe.skipIf(!URL_PG)("Proposta vira plano: os planos de manutenção do contrato em rascunho (PostgreSQL real)", () => {
  let prisma: any;

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    process.env.NEXTAUTH_SECRET ||= "segredo-de-teste-0123456789abcdef";
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await Promise.all(Object.values(ROTAS).map((r) => import(/* @vite-ignore */ `@/app/api/${r}/route`)));

    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Ventura Climatização (fictícia)", cnpj: "04.252.011/0001-10", email: "e@x.exemplo" },
      { id: "e2", nome: "Outra (fictícia)", cnpj: "98.765.432/0001-10", email: "o@x.exemplo" },
    ] });
    await prisma.usuario.createMany({ data: [{ id: "uA", empresaId: "e1", nome: "Gabriela", email: "g@x.exemplo", senha: "x" }, { id: "uB", empresaId: "e2", nome: "Beto", email: "b@x.exemplo", senha: "x" }] });
    await prisma.cliente.createMany({ data: [
      { id: "c1", empresaId: "e1", nome: "Clínica Boa Saúde (fictícia)", cpfCnpj: "11222333000181", email: "c@x.exemplo" },
      { id: "c2", empresaId: "e1", nome: "Escritório Delta (fictício)", cpfCnpj: "45723174000110" },
    ] });
    await prisma.unidade.createMany({ data: [
      { id: "u1", empresaId: "e1", clienteId: "c1", nome: "Sede Centro" },
      { id: "u2", empresaId: "e1", clienteId: "c1", nome: "Anexo Norte" },
      { id: "u3", empresaId: "e1", clienteId: "c2", nome: "Delta Matriz" },
    ] });
    await prisma.tipoOs.createMany({ data: [
      { id: "toInst", empresaId: "e1", nome: "Instalação" }, { id: "toPrev", empresaId: "e1", nome: "Manutenção Preventiva" },
      { id: "toQuimica", empresaId: "e1", nome: "Limpeza química" },
    ] });
    await prisma.tipoEquipamentoCustom.createMany({ data: [{ id: "teSplit", empresaId: "e1", nome: "Split", chaveEnum: "AR_CONDICIONADO_SPLIT" }] });
    await prisma.tecnico.create({ data: { id: "tRT", empresaId: "e1", nome: "Eng. Paula Rezende (fictícia)", crea: "CREA-GO 000000", cpf: "tRT", telefone: "62900000000", tipo: "RESPONSAVEL_TECNICO" } });
    await prisma.art.create({ data: { id: "art1", empresaId: "e1", clienteId: "c1", numero: "ART-0000-FICT" } });
    await prisma.art.create({ data: { id: "artOutro", empresaId: "e1", clienteId: "c2", numero: "ART-DE-OUTRO" } });
    const eq = (id: string, unidadeId: string, nome: string, extra: Record<string, unknown> = {}) => ({ id, empresaId: "e1", unidadeId, tipo: "AR_CONDICIONADO_SPLIT", marca: "LG", modelo: "S4", tipoEquipamentoId: "teSplit", nome, ...extra });
    await prisma.equipamento.createMany({ data: [
      eq("q1", "u1", "Split recepção"), eq("q2", "u1", "Split consultório"), eq("q3", "u1", "Split copa"),
      eq("q4", "u2", "Split sala de espera"), eq("q5", "u2", "Split depósito"), eq("qInativo", "u2", "Split velho", { ativo: false }),
      eq("q6", "u3", "Split Delta"),
    ] });
  }, 180_000);

  afterAll(async () => {
    vi.useRealTimers();
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(AGORA);
    await prisma.pmoc.deleteMany({});
    await prisma.ordemServico.deleteMany({});
    await prisma.artItem.deleteMany({});
    await prisma.contrato.deleteMany({});
    await prisma.orcamento.deleteMany({});
    como();
  });

  /** A proposta aprovada (escolheu q1 e q2 da Sede e q4 do Anexo) convertida pela rota de sempre */
  async function propostaConvertida(extra: Record<string, unknown> = {}) {
    await prisma.orcamento.create({ data: {
      id: "o1", empresaId: "e1", codigo: "ORC-1", nome: "Proposta PMOC (fictícia)", clienteId: "c1", criadoPorId: "uA", tokenPublico: "tok-orc-1",
      tipo: "PROPOSTA_CONTRATO", status: "APROVADO", valorMensal: 500, frequenciaContrato: "TRIMESTRAL", diaExecucao: 10,
      dataInicioContrato: new Date("2027-02-01"), dataFimContrato: new Date("2029-01-31"),
      responsavelTecnicoId: "tRT", artId: "art1", artNumero: "ART-0000-FICT", equipamentosCobertos: ["q1", "q2", "q4"], ...extra,
    } });
    const r = await chamar("gerarContrato", "POST", { id: "o1" });
    expect(r.status, JSON.stringify(r.json)).toBe(201);
    return r.json.contratoId as string;
  }
  const planos = (contratoId: string) => prisma.pmoc.findMany({
    where: { contratoId }, orderBy: { nome: "asc" },
    select: {
      id: true, nome: true, status: true, clienteId: true, unidadeId: true, contratoId: true, dataInicio: true, dataExpiracao: true, descricao: true,
      responsavelTecnicoId: true, rtNome: true, rtCrea: true, artId: true, artNumero: true, criadoPorId: true,
      equipamentos: { select: { equipamentoId: true }, orderBy: { equipamentoId: "asc" } },
      cronograma: { select: { tipoOsId: true, tipoEquipamentoId: true, equipamentoId: true, dataInicio: true, intervaloMeses: true, diaExecucao: true, fimSemana: true } },
    },
  });
  const iso = (d: Date) => d.toISOString().slice(0, 10);

  it("a proposta de repetir a cada 4 meses leva o intervalo ao contrato, ao plano e às OS periódicas", async () => {
    const k = await propostaConvertida({ intervaloContrato: 4 });
    expect(await prisma.contrato.findUnique({ where: { id: k }, select: { periodicidade: true, intervaloMeses: true } })).toEqual({ periodicidade: "TRIMESTRAL", intervaloMeses: 4 });
    const r = await chamar("doContrato", "POST", { corpo: { contratoId: k } });
    expect(r.status, JSON.stringify(r.json)).toBe(201);
    const itens = (await planos(k)).flatMap((p: any) => p.cronograma);
    expect(itens.length).toBeGreaterThan(0);
    expect(itens.every((c: any) => c.intervaloMeses === 4)).toBe(true);
  });

  it("visitas separadas da cobrança: cobra por mês e o plano visita a cada 3 meses; vazio = segue a cobrança, como antes", async () => {
    const k = await propostaConvertida({ frequenciaContrato: "MENSAL", intervaloVisitas: 3 });
    expect(await prisma.contrato.findUnique({ where: { id: k }, select: { periodicidade: true, intervaloMeses: true, intervaloVisitas: true } })).toEqual({ periodicidade: "MENSAL", intervaloMeses: null, intervaloVisitas: 3 });
    expect((await chamar("doContrato", "POST", { corpo: { contratoId: k } })).status).toBe(201);
    const itens = (await planos(k)).flatMap((p: any) => p.cronograma);
    expect(itens.length).toBeGreaterThan(0);
    expect(itens.every((c: any) => c.intervaloMeses === 3)).toBe(true);
    await prisma.pmoc.deleteMany({});
    await prisma.contrato.update({ where: { id: k }, data: { intervaloVisitas: null } });
    await chamar("doContrato", "POST", { corpo: { contratoId: k } });
    expect((await planos(k)).flatMap((p: any) => p.cronograma).every((c: any) => c.intervaloMeses === 1)).toBe(true);
  });

  it("a proposta convertida cria um rascunho por local, já preenchido, sem gerar OS", async () => {
    const k = await propostaConvertida();
    const r = await chamar("doContrato", "POST", { corpo: { contratoId: k } });
    expect(r.status, JSON.stringify(r.json)).toBe(201);
    expect(r.json.criados.map((c: any) => [c.local, c.equipamentos, c.comCronograma])).toEqual([["Anexo Norte", 1, true], ["Sede Centro", 2, true]]);
    expect(r.json.jaTinham).toEqual([]);

    const ps = await planos(k);
    expect(ps.map((p: any) => p.nome)).toEqual(["PMOC 2027 — Anexo Norte", "PMOC 2027 — Sede Centro"]);
    for (const p of ps) {
      expect(p).toMatchObject({
        status: "RASCUNHO", clienteId: "c1", contratoId: k, criadoPorId: "uA",
        responsavelTecnicoId: "tRT", rtNome: "Eng. Paula Rezende (fictícia)", rtCrea: "CREA-GO 000000", artId: "art1", artNumero: "ART-0000-FICT",
      });
      expect([iso(p.dataInicio), iso(p.dataExpiracao)]).toEqual(["2027-02-01", "2028-01-31"]); // um ano (o contrato vai a 2029)
      expect(p.descricao).toMatch(/^Plano de Manutenção, Operação e Controle/);
      expect(p.cronograma).toEqual([{ tipoOsId: "toPrev", tipoEquipamentoId: null, equipamentoId: null, dataInicio: new Date("2027-02-01T00:00:00Z"), intervaloMeses: 3, diaExecucao: 10, fimSemana: "POSTERGAR" }]);
    }
    // Os equipamentos que a proposta escolheu em cada local (a copa da Sede e o depósito do Anexo ficam de fora)
    expect(ps.map((p: any) => p.equipamentos.map((e: any) => e.equipamentoId))).toEqual([["q4"], ["q1", "q2"]]);
    expect(await prisma.ordemServico.count()).toBe(0);
    const hist = await prisma.pmocHistorico.findMany({ where: { pmocId: ps[1].id }, select: { acao: true, detalhes: true, usuarioId: true } });
    expect(hist).toEqual([{ acao: expect.stringMatching(/^Plano criado em rascunho a partir do contrato CT-/), detalhes: expect.stringContaining("Vigência: 01/02/2027 a 31/01/2028. 2 equipamentos do local."), usuarioId: "uA" }]);
  });

  it("equipamentos de uma obra entregue: a primeira preventiva do rascunho sai um período depois da entrega", async () => {
    const obra = await prisma.projeto.create({ data: { empresaId: "e1", numero: "OBR-9", titulo: "Obra (fictícia)", clienteId: "c1", situacao: "ENTREGUE", dataEntrega: new Date("2027-02-15") } });
    await prisma.equipamento.updateMany({ where: { id: { in: ["q1", "q2"] } }, data: { projetoId: obra.id } });
    try {
      const k = await propostaConvertida({ diaExecucao: null });
      expect((await chamar("doContrato", "POST", { corpo: { contratoId: k } })).status).toBe(201);
      const por = Object.fromEntries((await planos(k)).map((p: any) => [p.unidadeId, p.cronograma[0]]));
      // Trimestral: 15/02 + 3 meses. O local sem obra continua no início do contrato
      expect([iso(por.u1.dataInicio), por.u1.diaExecucao]).toEqual(["2027-05-15", 15]);
      expect(iso(por.u2.dataInicio)).toBe("2027-02-01");
      // O dia escolhido na proposta fica, no mês sugerido
      await prisma.pmoc.deleteMany({}); await prisma.orcamento.update({ where: { id: "o1" }, data: { diaExecucao: 10 } });
      expect((await chamar("doContrato", "POST", { corpo: { contratoId: k } })).status).toBe(201);
      const u1 = (await planos(k)).find((p: any) => p.unidadeId === "u1").cronograma[0];
      expect([iso(u1.dataInicio), u1.diaExecucao]).toEqual(["2027-05-10", 10]);
    } finally { await prisma.equipamento.updateMany({ data: { projetoId: null } }); await prisma.projeto.deleteMany({}); }
  });

  it("repetir não duplica, e dois pedidos ao mesmo tempo também não", async () => {
    const k = await propostaConvertida();
    const [a, b] = await Promise.all([chamar("doContrato", "POST", { corpo: { contratoId: k } }), chamar("doContrato", "POST", { corpo: { contratoId: k } })]);
    expect([a.json.criados.length, b.json.criados.length].sort()).toEqual([0, 2]);
    expect(await prisma.pmoc.count({ where: { contratoId: k } })).toBe(2);
    const de_novo = await chamar("doContrato", "POST", { corpo: { contratoId: k } });
    expect(de_novo.status).toBe(200);
    expect(de_novo.json.criados).toEqual([]);
    expect(de_novo.json.jaTinham.map((j: any) => j.local)).toEqual(["Anexo Norte", "Sede Centro"]);
  });

  it("o local cujo plano foi inativado ganha outro; o plano de OUTRO contrato no local não conta", async () => {
    const k = await propostaConvertida();
    await chamar("doContrato", "POST", { corpo: { contratoId: k } });
    const sede = (await planos(k)).find((p: any) => p.unidadeId === "u1");
    await prisma.pmoc.update({ where: { id: sede.id }, data: { ativo: false } });
    const r = await chamar("doContrato", "POST", { corpo: { contratoId: k } });
    expect(r.json.criados.map((c: any) => c.local)).toEqual(["Sede Centro"]);
  });

  it("sem equipamento escolhido na proposta: os ativos do local; nunca o inativo nem o que está em outro plano vigente", async () => {
    // q5 já está num plano vigente (publicado) que cruza a vigência: fica de fora, e o histórico diz
    await prisma.pmoc.create({ data: {
      empresaId: "e1", clienteId: "c1", unidadeId: "u2", nome: "PMOC antigo", status: "PUBLICADO", rtNome: "x", rtCrea: "x", artNumero: "x",
      dataInicio: new Date("2026-06-01T00:00:00Z"), dataExpiracao: new Date("2027-05-31T00:00:00Z"), equipamentos: { create: [{ equipamentoId: "q5" }] },
    } });
    const k = await propostaConvertida({ equipamentosCobertos: ["q1"] }); // escolheu só na Sede: o contrato cobre só a Sede
    await prisma.contratoUnidade.create({ data: { contratoId: k, unidadeId: "u2" } });
    const r = await chamar("doContrato", "POST", { corpo: { contratoId: k } });
    expect(r.status).toBe(201);
    const anexo = (await planos(k)).find((p: any) => p.unidadeId === "u2");
    expect(anexo.equipamentos.map((e: any) => e.equipamentoId)).toEqual(["q4"]);
    const h = await prisma.pmocHistorico.findFirst({ where: { pmocId: anexo.id }, select: { detalhes: true } });
    expect(h.detalhes).toContain("1 equipamento do local (1 ficou de fora: já está em outro plano vigente).");
  });

  it("o rascunho publica direto, e a OS do cronograma nasce com o contrato", async () => {
    const k = await propostaConvertida();
    await chamar("doContrato", "POST", { corpo: { contratoId: k } });
    const p = (await planos(k)).find((x: any) => x.unidadeId === "u1");
    const r = await chamar("plano", "PUT", { id: p.id, corpo: {
      nome: p.nome, clienteId: "c1", unidadeId: "u1", dataInicio: "2027-02-01", dataExpiracao: "2028-01-31", status: "PUBLICADO",
      responsavelTecnicoId: "tRT", rtNome: p.rtNome, rtCrea: p.rtCrea, artNumero: p.artNumero, artId: "art1", contratoId: k,
    } });
    expect(r.status, JSON.stringify(r.json)).toBe(200);
    const os = await prisma.ordemServico.findMany({ where: { pmocExecucoes: { some: { pmocId: p.id } } }, select: { contratoId: true } });
    expect(os.length).toBe(4); // trimestral em um ano
    expect(new Set(os.map((o: any) => o.contratoId))).toEqual(new Set([k]));
  });

  it("o contrato antigo com a recorrência por local: o tipo de OS, a frequência e o fim de semana dela; contrato que já começou: hoje", async () => {
    await prisma.contrato.create({ data: {
      id: "kAntigo", empresaId: "e1", clienteId: "c1", numero: "CT-2025-009", tipo: "MANUTENCAO_PREVENTIVA", periodicidade: "MENSAL",
      dataInicio: new Date("2025-03-01"), unidades: { create: [{ unidadeId: "u1" }] }, artNumero: "ART-LEGADO-1",
      // um item de ART de outro cliente (dado torto): não vale para o plano; fica o número antigo do contrato
      artItens: { create: [{ empresaId: "e1", artId: "artOutro" }] },
      recorrenciasLocais: { create: [{ empresaId: "e1", unidadeId: "u1", ativa: true, frequencia: "SEMESTRAL", tipoOsId: "toQuimica", dataPrimeiraOs: new Date("2025-03-20"), fimSemana: "ADIANTAR" }] },
    } });
    const r = await chamar("doContrato", "POST", { corpo: { contratoId: "kAntigo" } });
    expect(r.status).toBe(201);
    const [p] = await planos("kAntigo");
    expect([iso(p.dataInicio), iso(p.dataExpiracao)]).toEqual(["2026-12-15", "2027-12-14"]);
    expect(p.cronograma).toEqual([expect.objectContaining({ tipoOsId: "toQuimica", intervaloMeses: 6, diaExecucao: 20, fimSemana: "ADIANTAR" })]);
    expect(p.equipamentos.map((e: any) => e.equipamentoId)).toEqual(["q1", "q2", "q3"]);
    // Sem RT no contrato: o rascunho fica sem (a pessoa preenche ao publicar); a ART só o número antigo
    expect([p.responsavelTecnicoId, p.rtNome, p.artId, p.artNumero]).toEqual([null, null, null, "ART-LEGADO-1"]);
  });

  it("sem tipo de OS de preventiva: o rascunho nasce sem cronograma (e diz por quê)", async () => {
    await prisma.tipoOs.update({ where: { id: "toPrev" }, data: { ativo: false } });
    try {
      const k = await propostaConvertida();
      const r = await chamar("doContrato", "POST", { corpo: { contratoId: k } });
      expect(r.json.criados.every((c: any) => !c.comCronograma)).toBe(true);
      const [p] = await planos(k);
      expect(p.cronograma).toEqual([]);
      expect((await prisma.pmocHistorico.findFirst({ where: { pmocId: p.id } })).detalhes).toContain("Sem cronograma");
    } finally {
      await prisma.tipoOs.update({ where: { id: "toPrev" }, data: { ativo: true } });
    }
  });

  it("contrato sem local: 409; sem contrato: 400; de outra empresa: 404; sem PMOC › Criar: 403 — nada é criado", async () => {
    await prisma.contrato.create({ data: { id: "kSem", empresaId: "e1", clienteId: "c1", numero: "CT-X", tipo: "MANUTENCAO_PREVENTIVA", dataInicio: new Date("2027-01-01") } });
    expect((await chamar("doContrato", "POST", { corpo: { contratoId: "kSem" } })).status).toBe(409);
    expect((await chamar("doContrato", "POST", { corpo: {} })).status).toBe(400);
    const k = await propostaConvertida();
    como(permissoesTotais(), "e2");
    expect((await chamar("doContrato", "POST", { corpo: { contratoId: k } })).status).toBe(404);
    so({ pmoc: ["visualizar", "editar"] });
    expect((await chamar("doContrato", "POST", { corpo: { contratoId: k } })).status).toBe(403);
    expect(await prisma.pmoc.count()).toBe(0);
  });

  it("a proposta sem equipamento escolhido: o contrato sem local usa o local da proposta", async () => {
    const k = await propostaConvertida({ equipamentosCobertos: [], unidadeId: "u2" });
    // PMOC do zero: o contrato já nasce com o local da proposta; o contrato antigo, sem local, continua usando o dela
    expect(await prisma.contratoUnidade.findMany({ where: { contratoId: k }, select: { unidadeId: true } })).toEqual([{ unidadeId: "u2" }]);
    await prisma.contratoUnidade.deleteMany({ where: { contratoId: k } });
    const r = await chamar("doContrato", "POST", { corpo: { contratoId: k } });
    expect(r.json.criados.map((c: any) => [c.local, c.equipamentos])).toEqual([["Anexo Norte", 2]]);
    const { locaisDoContrato } = await import("@/lib/pmoc-do-contrato-server");
    expect(await locaisDoContrato("e1", k)).toEqual([{ unidadeId: "u2", nome: "Anexo Norte", plano: {
      id: r.json.criados[0].id, nome: "PMOC 2027 — Anexo Norte", status: "RASCUNHO", equipamentos: 2, falta: [], semExecutor: true, assinatura: { situacao: "SEM", nome: null, em: null },
    } }]);
    expect(await locaisDoContrato("e2", k)).toBeNull();
  });
});
