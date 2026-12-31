/**
 * REABRIR OS (pedido do Edione, 19/12; caso da OS-4479) — rotas reais, Prisma real, PostgreSQL real:
 *  - reabrir permitido: a atividade volta para Em andamento, a OS sai de Concluída e segue o automático, o relatório em
 *    rascunho e o aceite pendente nunca enviado são descartados, o histórico guarda o motivo, quem e quando;
 *  - bloqueado (409, com o que impede e onde resolver) por: relatório enviado (status e envio), aceite colhido, pedido
 *    de aceite já enviado, fatura avulsa, medição, comissão liberada e NFS-e; nada muda no banco;
 *  - sem a permissão "Reabrir OS": 403 no servidor (GET e POST); motivo curto: 400; outra empresa: 404;
 *  - a edição da atividade não tira mais de Concluída (409: "use Reabrir").
 *   PG_TESTE_URL="postgresql://root@localhost/postgres?host=/var/run/postgresql" npx vitest run tests/unit/reabrir-os-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import path from "node:path";
import { NextRequest } from "next/server";
import { PRESETS, permissoesTotais, type Permissoes } from "@/lib/permissoes";
import { MSG_MOTIVO_CURTO, MSG_USE_REABRIR, impedimentosDaReabertura, lerMotivoReabrir, textoDescartados } from "@/lib/os/reabrir";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_reabrir_os_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
vi.setConfig({ testTimeout: 60_000 });

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: () => {} }));

const entrar = (permissoes: Permissoes, o: { empresaId?: string; id?: string; role?: string } = {}) => {
  const empresaId = o.empresaId ?? "e1";
  const id = o.id ?? "uA";
  sessao.atual = { user: { id, name: "Ana", email: `${id}@x.com`, empresaId, role: o.role ?? "OPERADOR", permissoes, tecnicoId: null } };
};
/** Tudo, menos "Reabrir OS" (um perfil gravado antes da permissão nova) */
const semReabrir = (): Permissoes => {
  const p = permissoesTotais();
  return { ...p, ordens: { ...p.ordens, reabrir: false } };
};

async function chamar(rota: string, metodo: string, params: Record<string, string> = {}, corpo?: unknown, query = "") {
  const mod = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
  const req = new NextRequest(`http://localhost/api/x${query}`, { method: metodo, headers: { "Content-Type": "application/json" }, body: corpo === undefined ? undefined : JSON.stringify(corpo) });
  const res: Response = await mod[metodo](req, { params: Promise.resolve(params) });
  return { status: res.status, json: await res.json().catch(() => null) as any };
}
const MOTIVO = "Concluída por engano no app: 1 de 6 aparelhos feito";
const reabrir = (os: string, corpo: Record<string, unknown> = {}) => chamar("ordens/[id]/reabrir", "POST", { id: os }, { motivo: MOTIVO, ...corpo });

describe("REABRIR OS: regras puras", () => {
  it("motivo: obrigatório, 10 a 500 caracteres, sem espaços sobrando", () => {
    expect(lerMotivoReabrir("  curto ")).toEqual({ ok: false, erro: MSG_MOTIVO_CURTO });
    expect(lerMotivoReabrir(undefined).ok).toBe(false);
    expect(lerMotivoReabrir("x".repeat(501)).ok).toBe(false);
    expect(lerMotivoReabrir("  concluída   por engano ")).toEqual({ ok: true, motivo: "concluída por engano" });
  });
  it("cada impedimento diz o que é e onde resolver; sem fatos, nenhum", () => {
    expect(impedimentosDaReabertura({})).toEqual([]);
    const imp = impedimentosDaReabertura({
      relatorioEnviado: { numero: "REL-7", quando: "2026-12-18T15:00:00Z", destino: "Maria" },
      aceite: { situacao: "CONFIRMADO", nome: "Carlos", confirmadoEm: "2026-12-18T16:00:00Z" },
      fatura: { id: "m1", numero: "2026-0003", avulsa: true },
      comissaoLiberada: { valor: 50, pessoas: ["João"] },
      nfse: { numero: "123" },
    });
    expect(imp.map((i) => i.codigo)).toEqual(["RELATORIO_ENVIADO", "ACEITE_COLHIDO", "FATURADA", "COMISSAO", "NFSE"]);
    expect(imp[0].mensagem).toBe("O relatório REL-7 já foi enviado ao cliente para Maria em 18/12/2026.");
    expect(imp[2]).toMatchObject({ href: "/financeiro/faturas/m1" });
    expect(imp[3].mensagem).toContain("João");
    expect(imp[4]).toMatchObject({ href: "/financeiro/notas-fiscais" });
    for (const i of imp) expect(i.onde.length).toBeGreaterThan(10);
    // Medição (não avulsa): leva à lista de medições
    expect(impedimentosDaReabertura({ fatura: { id: "m1", numero: "MED-21", avulsa: true } })[0].mensagem).toContain("na fatura 21");
    expect(impedimentosDaReabertura({ fatura: { id: "m2", numero: "MED-1", avulsa: false } })[0]).toMatchObject({ href: "/financeiro/medicoes" });
    // Aceite pendente já enviado bloqueia; o nunca enviado não
    expect(impedimentosDaReabertura({ aceite: { situacao: "PENDENTE", envios: 1, enviadoEm: "2026-12-18T16:00:00Z", enviadoCanal: "WHATSAPP" } })[0].codigo).toBe("ACEITE_ENVIADO");
    expect(impedimentosDaReabertura({ aceite: { situacao: "PENDENTE", envios: 0, enviadoEm: null } })).toEqual([]);
  });
  it("o histórico diz o que foi descartado", () => {
    expect(textoDescartados({ relatorios: 2, aceite: true })).toBe("Descartado: 2 relatórios em rascunho e o aceite pendente.");
    expect(textoDescartados({ relatorios: 1, aceite: false })).toBe("Descartado: 1 relatório em rascunho.");
    expect(textoDescartados({ relatorios: 0, aceite: false })).toBeNull();
  });
});

describe.skipIf(!URL_PG)("REABRIR OS (PostgreSQL real)", () => {
  let prisma: any;
  let seq = 0;

  /** Uma OS concluída como a OS-4479: a atividade concluída, 2 relatórios em rascunho e o aceite pendente */
  async function concluida(extra: { aceite?: Record<string, unknown> | null; empresaId?: string } = {}) {
    const n = ++seq;
    const empresaId = extra.empresaId ?? "e1";
    const os = `os${n}`, at = `at${n}`;
    await prisma.ordemServico.create({ data: {
      id: os, empresaId, numero: `OS-${4478 + n}`, clienteId: empresaId === "e1" ? "c1" : "c2", criadoPorId: empresaId === "e1" ? "uA" : "uB",
      descricao: "Preventiva", status: "CONCLUIDA", dataInicio: new Date("2026-12-18T12:00:00Z"), dataConclusao: new Date("2026-12-18T15:00:00Z"),
    } });
    await prisma.atividadeOs.create({ data: {
      id: at, empresaId, ordemServicoId: os, titulo: "Preventiva dos splits", tipoOsId: empresaId === "e1" ? "tVis" : null, status: "CONCLUIDA",
      iniciadaEm: new Date("2026-12-18T12:00:00Z"), concluidaEm: new Date("2026-12-18T15:00:00Z"),
    } });
    const rel = (escopo: string, atividadeId: string | null, status = "RASCUNHO") => ({
      empresaId, ordemServicoId: os, atividadeId, numero: `REL-${n}-${escopo}`, tipo: "MANUTENCAO", escopo, status,
      mesReferencia: 12, anoReferencia: 2026, tokenPublico: randomUUID(),
    });
    await prisma.relatorioOs.createMany({ data: [rel("ATIVIDADE", at), rel("GERAL", null)] });
    if (extra.aceite !== null) await prisma.osAceite.create({ data: { empresaId, ordemServicoId: os, token: randomUUID(), situacao: "PENDENTE", ...extra.aceite } });
    return { os, at };
  }
  const intacta = async (c: { os: string; at: string }) => {
    expect((await prisma.atividadeOs.findUnique({ where: { id: c.at } })).status).toBe("CONCLUIDA");
    expect((await prisma.ordemServico.findUnique({ where: { id: c.os } })).status).toBe("CONCLUIDA");
    expect(await prisma.relatorioOs.count({ where: { ordemServicoId: c.os } })).toBe(2);
    expect(await prisma.osHistorico.count({ where: { ordemServicoId: c.os, acao: "OS reaberta" } })).toBe(0);
  };
  async function bloqueada(c: { os: string; at: string }, codigo: string) {
    entrar(permissoesTotais());
    const g = await chamar("ordens/[id]/reabrir", "GET", { id: c.os });
    expect(g.status).toBe(200);
    expect(g.json.impedimentos.map((i: any) => i.codigo)).toContain(codigo);
    const r = await reabrir(c.os);
    expect(r.status).toBe(409);
    expect(r.json.impedimentos.map((i: any) => i.codigo)).toContain(codigo);
    expect(r.json.erro).toMatch(/^Esta OS não pode ser reaberta:/);
    await intacta(c);
    return r.json.impedimentos.find((i: any) => i.codigo === codigo);
  }

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await Promise.all(["ordens/[id]/reabrir", "ordens/[id]/atividades/[atividadeId]"].map((r) => import(/* @vite-ignore */ `@/app/api/${r}/route`)));
    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Clima Total", cnpj: "12.345.678/0001-90", email: "e@x.com" },
      { id: "e2", nome: "Outra", cnpj: "98.765.432/0001-10", email: "o@x.com" },
    ] });
    await prisma.configuracao.createMany({ data: [{ empresaId: "e1" }, { empresaId: "e2" }] });
    await prisma.usuario.createMany({ data: [
      { id: "uA", empresaId: "e1", nome: "Ana Escritório", email: "ana@x.com", senha: "x", role: "OPERADOR" },
      { id: "uB", empresaId: "e2", nome: "Beto", email: "beto@x.com", senha: "x", role: "OPERADOR" },
    ] });
    await prisma.cliente.createMany({ data: [
      { id: "c1", empresaId: "e1", nome: "Hospital Santa Luzia", cpfCnpj: "1" },
      { id: "c2", empresaId: "e2", nome: "Cliente da outra", cpfCnpj: "2" },
    ] });
    await prisma.tipoOs.create({ data: { id: "tVis", empresaId: "e1", nome: "Visita técnica", exigeEquipamento: false } });
  });
  afterAll(async () => {
    await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await prisma?.$disconnect();
  });

  it("reabrir no dia seguinte: o início fica, a espera vira pausa e as horas são só as trabalhadas", async () => {
    const { tempoDeExecucaoMs } = await import("@/lib/pausas/regras");
    const c = await concluida();
    entrar(permissoesTotais());
    expect((await reabrir(c.os, { atividadeId: c.at })).status).toBe(200);
    const ler = () => prisma.atividadeOs.findUnique({ where: { id: c.at }, include: { pausas: true } });
    const a = await ler();
    expect(a.iniciadaEm).toEqual(new Date("2026-12-18T12:00:00Z"));
    expect(a.pausas).toMatchObject([{ motivo: "Reabertura da OS", impedimento: false, inicio: new Date("2026-12-18T15:00:00Z"), fim: null }]);
    // Sem ninguém retomar, as horas são as 3 h da visita; retomada às 9 h do dia seguinte por 30 min, 3 h 30
    const horas = (fim: string, pausas: any[]) => tempoDeExecucaoMs(a.iniciadaEm, new Date(fim), pausas) / 3_600_000;
    expect(horas("2026-12-19T12:30:00Z", a.pausas)).toBe(3);
    expect(horas("2026-12-19T12:30:00Z", [{ ...a.pausas[0], fim: new Date("2026-12-19T12:00:00Z") }])).toBe(3.5);
  });

  it("atividade concluída sem início: reabre parada, e a contagem só começa ao retomar", async () => {
    const c = await concluida();
    await prisma.atividadeOs.update({ where: { id: c.at }, data: { iniciadaEm: null } });
    entrar(permissoesTotais());
    expect((await reabrir(c.os, { atividadeId: c.at })).status).toBe(200);
    const a = await prisma.atividadeOs.findUnique({ where: { id: c.at }, include: { pausas: true } });
    expect(a.pausas).toHaveLength(1);
    expect(a.pausas[0]).toMatchObject({ inicio: a.iniciadaEm, fim: null });
  });

  it("reabrir permitido: atividade Em andamento, OS fora de Concluída, rascunhos e aceite descartados, motivo no histórico", async () => {
    const c = await concluida();
    entrar(permissoesTotais());
    const g = await chamar("ordens/[id]/reabrir", "GET", { id: c.os });
    expect(g.status).toBe(200);
    expect(g.json).toMatchObject({ atividade: { id: c.at }, impedimentos: [] });
    expect(g.json.concluidas.map((a: any) => a.id)).toEqual([c.at]);

    const antes = Date.now();
    const r = await reabrir(c.os, { atividadeId: c.at });
    expect(r.status).toBe(200);
    expect(r.json).toMatchObject({ ok: true, status: "EM_ANDAMENTO", descartados: { relatorios: 2, aceite: true }, atividade: { id: c.at, status: "EM_ANDAMENTO", concluidaEm: null } });

    const a = await prisma.atividadeOs.findUnique({ where: { id: c.at } });
    expect(a.status).toBe("EM_ANDAMENTO");
    expect(a.concluidaEm).toBeNull();
    const os = await prisma.ordemServico.findUnique({ where: { id: c.os } });
    expect(os).toMatchObject({ status: "EM_ANDAMENTO", statusManual: false, dataConclusao: null });
    expect(await prisma.relatorioOs.count({ where: { ordemServicoId: c.os } })).toBe(0);
    expect(await prisma.osAceite.count({ where: { ordemServicoId: c.os } })).toBe(0);
    const h = await prisma.osHistorico.findFirst({ where: { ordemServicoId: c.os, acao: "OS reaberta" } });
    expect(h.usuarioId).toBe("uA");
    expect(h.criadoEm.getTime()).toBeGreaterThanOrEqual(antes - 1000);
    expect(h.detalhes).toContain(`Motivo: ${MOTIVO}`);
    expect(h.detalhes).toContain("Descartado: 2 relatórios em rascunho e o aceite pendente.");
    expect(h.alteracoes).toMatchObject({ atividadeId: c.at, motivo: MOTIVO, mudancas: [{ campo: "Status", antes: expect.any(String), depois: expect.any(String) }] });

    // Concluir de novo pelo caminho de sempre continua valendo
    expect((await chamar("ordens/[id]/atividades/[atividadeId]", "PUT", { id: c.os, atividadeId: c.at }, { status: "CONCLUIDA" })).status).toBe(200);
    expect((await prisma.atividadeOs.findUnique({ where: { id: c.at } })).status).toBe("CONCLUIDA");
  });

  it("sem atividadeId (o menu da OS): reabre a última atividade concluída; com OS de ajuste manual, volta ao automático", async () => {
    const c = await concluida({ aceite: null });
    await prisma.ordemServico.update({ where: { id: c.os }, data: { statusManual: true } });
    await prisma.atividadeOs.create({ data: {
      id: `${c.at}b`, empresaId: "e1", ordemServicoId: c.os, titulo: "Primeira visita", tipoOsId: "tVis", status: "CONCLUIDA",
      concluidaEm: new Date("2026-12-17T15:00:00Z"),
    } });
    entrar(permissoesTotais());
    const r = await reabrir(c.os);
    expect(r.status).toBe(200);
    expect((await prisma.atividadeOs.findUnique({ where: { id: c.at } })).status).toBe("EM_ANDAMENTO");
    expect((await prisma.atividadeOs.findUnique({ where: { id: `${c.at}b` } })).status).toBe("CONCLUIDA");
    expect((await prisma.ordemServico.findUnique({ where: { id: c.os } })).statusManual).toBe(false);
  });

  it("bloqueado: relatório já enviado (o relatório saiu do rascunho)", async () => {
    const c = await concluida();
    await prisma.relatorioOs.updateMany({ where: { ordemServicoId: c.os, escopo: "ATIVIDADE" }, data: { status: "ENVIADO" } });
    const i = await bloqueada(c, "RELATORIO_ENVIADO");
    // Relatório único (d): a mensagem cita o número da OS, não o REL-n
    expect(i.mensagem).toContain(`OS-${4478 + seq}`);
    expect(i.mensagem).not.toContain("REL-");
  });

  it("bloqueado: relatório da atividade mandado ao cliente (envio por WhatsApp/e-mail); o que falhou não bloqueia", async () => {
    const c = await concluida();
    const link = await prisma.relatorioLink.create({ data: { empresaId: "e1", atividadeId: c.at, codigo: randomUUID().slice(0, 12) } });
    const envio = await prisma.relatorioEnvio.create({ data: {
      empresaId: "e1", ordemServicoId: c.os, atividadeId: c.at, linkId: link.id, canal: "WHATSAPP", destino: "(11) 98888-7777", destinatarioNome: "Maria", situacao: "FALHOU",
    } });
    entrar(permissoesTotais());
    expect((await chamar("ordens/[id]/reabrir", "GET", { id: c.os })).json.impedimentos).toEqual([]);
    await prisma.relatorioEnvio.update({ where: { id: envio.id }, data: { situacao: "ENVIADO" } });
    const i = await bloqueada(c, "RELATORIO_ENVIADO");
    expect(i.mensagem).toContain("Maria");
  });

  it("bloqueado: aceite já colhido", async () => {
    const c = await concluida({ aceite: { situacao: "CONFIRMADO", nome: "Carlos", confirmadoEm: new Date("2026-12-18T16:00:00Z"), metodo: "ASSINATURA" } });
    const i = await bloqueada(c, "ACEITE_COLHIDO");
    expect(i.mensagem).toContain("Carlos");
    expect(await prisma.osAceite.count({ where: { ordemServicoId: c.os } })).toBe(1);
  });

  it("bloqueado: pedido de aceite já enviado ao cliente (pendente, mas o cliente tem o link)", async () => {
    const c = await concluida({ aceite: { envios: 1, enviadoEm: new Date("2026-12-18T16:00:00Z"), enviadoCanal: "WHATSAPP" } });
    await bloqueada(c, "ACEITE_ENVIADO");
    expect(await prisma.osAceite.count({ where: { ordemServicoId: c.os } })).toBe(1);
  });

  it("bloqueado: OS numa fatura avulsa (e na medição, com o lugar certo para resolver); medição cancelada não bloqueia", async () => {
    const fat = await concluida();
    const m = await prisma.medicao.create({ data: { empresaId: "e1", clienteId: "c1", numero: "2026-0003", tokenPublico: randomUUID(), avulsa: true } });
    await prisma.medicaoItem.create({ data: { medicaoId: m.id, ordemServicoId: fat.os, descricao: "Preventiva", valorUnitario: 300, valorTotal: 300 } });
    expect(await bloqueada(fat, "FATURADA")).toMatchObject({ href: `/financeiro/faturas/${m.id}` });

    const med = await concluida();
    const m2 = await prisma.medicao.create({ data: { empresaId: "e1", clienteId: "c1", numero: "MED-0001", tokenPublico: randomUUID(), avulsa: false } });
    await prisma.medicaoItem.create({ data: { medicaoId: m2.id, ordemServicoId: med.os, descricao: "Preventiva", valorUnitario: 300, valorTotal: 300 } });
    const i = await bloqueada(med, "FATURADA");
    expect(i).toMatchObject({ href: "/financeiro/medicoes" });
    expect(i.mensagem).toContain("fatura 0001");

    await prisma.medicao.update({ where: { id: m2.id }, data: { status: "CANCELADA" } });
    entrar(permissoesTotais());
    expect((await chamar("ordens/[id]/reabrir", "GET", { id: med.os })).json.impedimentos).toEqual([]);
  });

  it("bloqueado: comissão já liberada; a estornada por inteiro não bloqueia", async () => {
    const c = await concluida();
    const com = await prisma.comissao.create({ data: {
      empresaId: "e1", ordemServicoId: c.os, atividadeId: c.at, beneficiarioNome: "João Silva", papel: "TECNICO", itemTipo: "SERVICO", itemId: "s1",
      descricao: "Preventiva", quantidade: 1, regraDescricao: "10%", base: "VALOR", baseValor: 500, taxa: 10, valor: 50, quando: "CONCLUSAO",
    } });
    await prisma.comissaoLancamento.create({ data: { empresaId: "e1", comissaoId: com.id, tipo: "LIBERACAO", valor: 50, data: new Date(), motivo: "Liberada" } });
    const i = await bloqueada(c, "COMISSAO");
    expect(i.mensagem).toContain("João Silva");
    expect(i.href).toBe("/desempenho/fechamento");

    await prisma.comissaoLancamento.create({ data: { empresaId: "e1", comissaoId: com.id, tipo: "ESTORNO", valor: -50, data: new Date(), motivo: "Estorno" } });
    entrar(permissoesTotais());
    expect((await chamar("ordens/[id]/reabrir", "GET", { id: c.os })).json.impedimentos).toEqual([]);
  });

  it("bloqueado: NFS-e emitida; a rejeitada não bloqueia", async () => {
    const c = await concluida();
    const nota = await prisma.notaFiscal.create({ data: {
      empresaId: "e1", ordemServicoId: c.os, clienteId: "c1", origem: "OS", ambiente: "HOMOLOGACAO", status: "REJEITADO", grupo: "g1",
      valorServicos: 300, discriminacao: "Preventiva", tomadorCpfCnpj: "12345678000190", tomadorNome: "Hospital", numero: "123",
    } });
    entrar(permissoesTotais());
    expect((await chamar("ordens/[id]/reabrir", "GET", { id: c.os })).json.impedimentos).toEqual([]);
    await prisma.notaFiscal.update({ where: { id: nota.id }, data: { status: "CONCLUIDO" } });
    const i = await bloqueada(c, "NFSE");
    expect(i.mensagem).toContain("nº 123");
  });

  it("sem a permissão \"Reabrir OS\": 403 no servidor (GET e POST); o preset Técnico também não tem, o Supervisor tem", async () => {
    const c = await concluida();
    for (const p of [semReabrir(), PRESETS.TECNICO]) {
      entrar(p);
      expect((await chamar("ordens/[id]/reabrir", "GET", { id: c.os })).status).toBe(403);
      expect((await reabrir(c.os, { atividadeId: c.at })).status).toBe(403);
    }
    await intacta(c);
    expect(await prisma.osAceite.count({ where: { ordemServicoId: c.os } })).toBe(1);
    // O administrador master (role ADMIN) passa mesmo sem a chave gravada
    entrar(semReabrir(), { role: "ADMIN" });
    expect((await chamar("ordens/[id]/reabrir", "GET", { id: c.os })).status).toBe(200);
    // Decisão de 24/12: o Supervisor pronto reabre a OS concluída
    entrar(PRESETS.SUPERVISOR);
    expect((await chamar("ordens/[id]/reabrir", "GET", { id: c.os })).status).toBe(200);
    expect((await reabrir(c.os, { atividadeId: c.at })).status).toBe(200);
  });

  it("motivo curto: 400; outra empresa: 404; atividade não concluída: 409", async () => {
    const c = await concluida();
    entrar(permissoesTotais());
    const r = await reabrir(c.os, { motivo: "engano" });
    expect(r.status).toBe(400);
    expect(r.json.erro).toBe(MSG_MOTIVO_CURTO);
    await intacta(c);

    const outra = await concluida({ empresaId: "e2" });
    expect((await reabrir(outra.os)).status).toBe(404);
    expect((await chamar("ordens/[id]/reabrir", "GET", { id: outra.os })).status).toBe(404);
    expect((await prisma.atividadeOs.findUnique({ where: { id: outra.at } })).status).toBe("CONCLUIDA");

    await prisma.atividadeOs.create({ data: { id: `${c.at}x`, empresaId: "e1", ordemServicoId: c.os, titulo: "Outra", status: "AGENDADA" } });
    expect((await reabrir(c.os, { atividadeId: `${c.at}x` })).status).toBe(409);
  });

  it("a edição da atividade não tira mais de Concluída: 409 com o caminho do Reabrir", async () => {
    const c = await concluida();
    entrar(permissoesTotais());
    for (const status of ["EM_ANDAMENTO", "AGENDADA", "CANCELADA"]) {
      const r = await chamar("ordens/[id]/atividades/[atividadeId]", "PUT", { id: c.os, atividadeId: c.at }, { status });
      expect(r.status, status).toBe(409);
      expect(r.json.erro).toBe(MSG_USE_REABRIR);
    }
    await intacta(c);
  });
});
