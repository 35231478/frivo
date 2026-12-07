/**
 * Decisão N9 — gravação ATRASADA do colega, pelas rotas reais com o Prisma real num PostgreSQL real. Maria e João
 * estão na mesma atividade; Maria conclui; o aparelho do João, sem sinal até agora, manda o que ele fez depois:
 *  - as FOTOS do equipamento e as RESPOSTAS do checklist entram (nada do que ele fez se perde);
 *  - o resto volta recusado (STATUS_JA_CONCLUIDA) com quem concluiu e quando; atrás da recusa, no mesmo envio, o resto
 *    da atividade espera (adiado) — a foto e a resposta não;
 *  - a atividade NÃO reabre e nada muda de status (atividade, data da conclusão, OS); no relatório, o equipamento que
 *    ganhou a foto/resposta passa a sair como atendido (com o que foi feito nele);
 *  - só o app ganha a exceção: o escritório continua recusando a gravação na atividade concluída ("reabra");
 *  - OS CANCELADA continua recusando tudo; atividade cancelada também.
 *   PG_TESTE_URL="postgresql://postgres@localhost:5433/frivo" npx vitest run tests/unit/decisoes-n9-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import path from "node:path";
import { NextRequest } from "next/server";
import { PRESETS, permissoesTotais } from "@/lib/permissoes";
import { horaBR } from "@/lib/fuso";
import { PNG, dataUrl } from "./arquivos-exemplo";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_n9_atrasada_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
vi.setConfig({ testTimeout: 60_000 });

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: () => {} }));

const comoTecnico = (tecnicoId: string, id: string, nome: string) => {
  sessao.atual = { user: { id, name: nome, email: `${id}@x.com`, empresaId: "e1", role: "TECNICO", permissoes: PRESETS.TECNICO, tecnicoId } };
};
const maria = () => comoTecnico("t2", "uT2", "Maria");
const joao = () => comoTecnico("t1", "uT", "João");
const escritorio = () => { sessao.atual = { user: { id: "uA", name: "Ana", email: "uA@x.com", empresaId: "e1", role: "OPERADOR", permissoes: permissoesTotais(), tecnicoId: null } }; };

async function chamar(rota: string, metodo: string, params: Record<string, string>, corpo?: unknown) {
  const mod = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
  const req = new NextRequest("http://localhost/api/x", { method: metodo, headers: { "Content-Type": "application/json" }, body: corpo === undefined ? undefined : JSON.stringify(corpo) });
  const res: Response = await mod[metodo](req, { params: Promise.resolve(params) });
  return { status: res.status, json: (res.headers.get("content-type") ?? "").includes("json") ? await res.json() : null };
}
const sync = async (operacoes: unknown[]) => (await chamar("tecnico/sync", "POST", {}, { operacoes })).json.resultados as any[];
const op = (tipo: string, atividadeId: string, extra: Record<string, unknown> = {}) => ({ id: randomUUID(), tipo, atividadeId, em: new Date().toISOString(), ...extra });
const FOTO = dataUrl("image/png", PNG);
const ITEM = "ordens/[id]/atividades/[atividadeId]/execucao/equipamentos/[equipamentoId]/itens/[itemId]";
const EXEC = "ordens/[id]/atividades/[atividadeId]/execucao";

describe.skipIf(!URL_PG)("N9: gravação atrasada do colega depois da conclusão (PostgreSQL real)", () => {
  let prisma: any;
  let n = 0;
  /** OS com 1 atividade de João (t1) com Maria (t2) na equipe, em andamento, com 2 equipamentos vinculados */
  async function osDosDois() {
    const id = `os${++n}`, a = `${id}a`;
    await prisma.ordemServico.create({ data: { id, empresaId: "e1", numero: `OS-${100 + n}`, clienteId: "c1", unidadeId: "un1", criadoPorId: "uA", descricao: "Preventiva", status: "EM_ANDAMENTO" } });
    await prisma.atividadeOs.create({ data: { id: a, empresaId: "e1", ordemServicoId: id, titulo: "Preventiva mensal", tipoOsId: "tManut", tecnicoId: "t1", status: "EM_ANDAMENTO", iniciadaEm: new Date(Date.now() - 3_600_000) } });
    await prisma.atividadeTecnico.create({ data: { atividadeId: a, tecnicoId: "t2" } });
    await prisma.atividadeEquipamento.createMany({ data: [{ atividadeId: a, equipamentoId: "eqA" }, { atividadeId: a, equipamentoId: "eqB" }] });
    return { os: id, a };
  }
  /** Maria atende o Split Sala 1 e conclui (com sinal) */
  async function mariaConclui(a: string) {
    maria();
    const r = await sync([op("tudoOk", a, { equipamentoId: "eqA" }), op("concluir", a, { dados: {} })]);
    expect(r.map((x) => x.ok), JSON.stringify(r)).toEqual([true, true]);
  }

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=8`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await Promise.all(["tecnico/sync", ITEM, EXEC].map((r) => import(/* @vite-ignore */ `@/app/api/${r}/route`)));
    await Promise.all([import("@/lib/relatorio-os/dados"), import("@/lib/os/sincronizar-status")]);
    await prisma.empresa.create({ data: { id: "e1", nome: "Clima Total", cnpj: "1", email: "e@x.com" } });
    await prisma.usuario.createMany({ data: [
      { id: "uA", empresaId: "e1", nome: "Ana", email: "uA@x.com", senha: "x" },
      { id: "uT", empresaId: "e1", nome: "João", email: "uT@x.com", senha: "x", role: "TECNICO" },
      { id: "uT2", empresaId: "e1", nome: "Maria", email: "uT2@x.com", senha: "x", role: "TECNICO" },
    ] });
    await prisma.tecnico.createMany({ data: [
      { id: "t1", empresaId: "e1", nome: "João Silva", cpf: "1", telefone: "1", email: "uT@x.com" },
      { id: "t2", empresaId: "e1", nome: "Maria Souza", cpf: "2", telefone: "2", email: "uT2@x.com" },
    ] });
    await prisma.cliente.create({ data: { id: "c1", empresaId: "e1", nome: "Hospital Santa Luzia", cpfCnpj: "1" } });
    await prisma.unidade.create({ data: { id: "un1", empresaId: "e1", clienteId: "c1", nome: "Matriz" } });
    await prisma.tipoEquipamentoCustom.create({ data: { id: "te1", empresaId: "e1", nome: "Split", chaveEnum: "AR_CONDICIONADO_SPLIT" } });
    await prisma.checklistTipoItem.createMany({ data: [
      { id: "i1", empresaId: "e1", tipoEquipamentoId: "te1", texto: "Limpeza dos filtros", ordem: 0 },
      { id: "i2", empresaId: "e1", tipoEquipamentoId: "te1", texto: "Teste de funcionamento", ordem: 1 },
    ] });
    const eq = (id: string, nome: string) => ({ id, empresaId: "e1", unidadeId: "un1", tipo: "AR_CONDICIONADO_SPLIT", tipoEquipamentoId: "te1", marca: "Daikin", modelo: "FTXS", nome });
    await prisma.equipamento.createMany({ data: [eq("eqA", "Split Sala 1"), eq("eqB", "Split Sala 2")] });
    // Item 16 (fotos mínimas): o assunto aqui é a gravação atrasada, não as fotos — o tipo com mínimo 0 e 0 (desligado)
    await prisma.tipoOs.create({ data: { id: "tManut", empresaId: "e1", nome: "Manutenção Preventiva", fotosAntesMinimo: 0, fotosDepoisMinimo: 0 } });
  }, 180_000);
  afterAll(async () => {
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  it("fotos e respostas do João entram depois da conclusão da Maria; o resto volta com quem concluiu e quando; nada reabre", async () => {
    const { os, a } = await osDosDois();
    await mariaConclui(a);
    const antes = await prisma.atividadeOs.findUnique({ where: { id: a }, select: { status: true, concluidaEm: true } });
    const osAntes = (await prisma.ordemServico.findUnique({ where: { id: os } })).status;
    expect([antes.status, osAntes]).toEqual(["CONCLUIDA", "CONCLUIDA"]);
    const historicoAntes = await prisma.osHistorico.count({ where: { ordemServicoId: os, acao: "Status da atividade alterado" } });

    // O aparelho do João (sem sinal até agora) manda o que ele fez no Split Sala 2, na ordem em que gravou
    joao();
    const r = await sync([
      op("resposta", a, { equipamentoId: "eqB", itemId: "i1", dados: { status: "OK" } }),
      op("equipamento", a, { equipamentoId: "eqB", dados: { observacao: "Ruído no motor" } }),
      op("foto", a, { equipamentoId: "eqB", dados: { dataUrl: FOTO, momento: "DEPOIS", clientId: "foto-n9-joao-01" } }),
      op("adicional", a, { dados: { clientId: "extra-n9-joao-01", descricao: "Troca do controle remoto" } }),
      op("resposta", a, { equipamentoId: "eqB", itemId: "i2", dados: { status: "ATENCAO", observacao: "Desarmou uma vez" } }),
      op("concluir", a, { dados: {} }),
    ]);
    const msg = `Atividade concluída por Maria às ${horaBR(antes.concluidaEm)}: a marcação do equipamento não entra mais. Fotos e respostas do checklist entram.`;
    expect(r.map((x) => [x.ok, x.status, x.adiada ?? false])).toEqual([
      [true, 200, false], [false, 410, false], [true, 201, false], [false, 0, true], [true, 200, false], [false, 0, true],
    ]);
    expect(r[1].erro).toBe(msg);

    // Entrou: as respostas (do João) e a foto
    const respostas = await prisma.checklistResposta.findMany({ where: { atividadeId: a, equipamentoId: "eqB" }, orderBy: { itemId: "asc" } });
    expect(respostas.map((x: any) => [x.itemId, x.status, x.respondidoPorId])).toEqual([["i1", "OK", "uT"], ["i2", "ATENCAO", "uT"]]);
    expect(await prisma.fotoAtendimento.count({ where: { atividadeId: a, equipamentoId: "eqB", criadoPorId: "uT" } })).toBe(1);
    // Não entrou: a observação do equipamento e o serviço extra
    expect((await prisma.atividadeEquipamento.findFirst({ where: { atividadeId: a, equipamentoId: "eqB" } })).observacao).toBeNull();
    expect(await prisma.servicoAdicional.count({ where: { atividadeId: a } })).toBe(0);

    // Nada reabre nem muda de status
    const depois = await prisma.atividadeOs.findUnique({ where: { id: a }, select: { status: true, concluidaEm: true } });
    expect(depois).toEqual(antes);
    expect((await prisma.ordemServico.findUnique({ where: { id: os } })).status).toBe(osAntes);
    expect(await prisma.osHistorico.count({ where: { ordemServicoId: os, acao: "Status da atividade alterado" } })).toBe(historicoAntes);
    escritorio();
    expect((await chamar(EXEC, "GET", { id: os, atividadeId: a })).json).toMatchObject({ bloqueada: true, atividade: { status: "CONCLUIDA" } });

    // Relatório: o Split Sala 2 passa a sair como atendido, com o que o João fez nele (a foto e as respostas)
    const { carregarOsParaRelatorio, montarRelatorioOs } = await import("@/lib/relatorio-os/dados");
    const rel = montarRelatorioOs((await carregarOsParaRelatorio(os, "e1"))!, null);
    expect(rel.equipamentos.map((e) => e.id).sort()).toEqual(["eqA", "eqB"]);
    expect(rel.naoAtendidos).toEqual([]);
    expect(rel.equipamentos.find((e) => e.id === "eqB")!.resumoChecklist).toMatchObject({ ok: 1, atencao: 1 });
  });

  it("só o app ganha a exceção: pelo escritório, a gravação na atividade concluída continua recusada (reabra)", async () => {
    const { os, a } = await osDosDois();
    await mariaConclui(a);
    escritorio();
    const { MSG_BLOQUEADA } = await import("@/lib/execucao/contexto");
    const r = await chamar(ITEM, "PUT", { id: os, atividadeId: a, equipamentoId: "eqB", itemId: "i1" }, { status: "OK" });
    expect(r).toMatchObject({ status: 409, json: { erro: MSG_BLOQUEADA } });
    expect(await prisma.checklistResposta.count({ where: { atividadeId: a, equipamentoId: "eqB" } })).toBe(0);
  });

  it("OS CANCELADA continua recusando tudo (também a foto e a resposta); atividade cancelada também", async () => {
    const { MSG_OS_CANCELADA, MSG_CANCELADA } = await import("@/lib/execucao/contexto");
    const x = await osDosDois();
    await mariaConclui(x.a);
    await prisma.ordemServico.update({ where: { id: x.os }, data: { status: "CANCELADA" } });
    joao();
    const r = await sync([
      op("foto", x.a, { equipamentoId: "eqB", dados: { dataUrl: FOTO, clientId: "foto-n9-cancel-1" } }),
      op("resposta", x.a, { equipamentoId: "eqB", itemId: "i1", dados: { status: "OK" } }),
    ]);
    expect(r.map((o) => [o.ok, o.status, o.erro ?? null])).toEqual([[false, 409, MSG_OS_CANCELADA], [false, 0, "Aguardando a gravação anterior desta OS."]]);
    const y = await osDosDois();
    await prisma.atividadeOs.update({ where: { id: y.a }, data: { status: "CANCELADA" } });
    const r2 = await sync([op("resposta", y.a, { equipamentoId: "eqB", itemId: "i1", dados: { status: "OK" } })]);
    expect(r2[0]).toMatchObject({ ok: false, status: 409, erro: MSG_CANCELADA });
    expect(await prisma.checklistResposta.count({ where: { atividadeId: { in: [x.a, y.a] }, equipamentoId: "eqB" } })).toBe(0);
    expect(await prisma.fotoAtendimento.count({ where: { atividadeId: { in: [x.a, y.a] } } })).toBe(0);
  });

  it("uma recusa comum (não é 'já concluída') continua segurando a foto e a resposta seguintes no mesmo envio", async () => {
    const { a } = await osDosDois();
    joao();
    const r = await sync([
      op("resposta", a, { equipamentoId: "eqB", itemId: "nao-existe", dados: { status: "OK" } }),
      op("foto", a, { equipamentoId: "eqB", dados: { dataUrl: FOTO, clientId: "foto-n9-trava-01" } }),
      op("resposta", a, { equipamentoId: "eqB", itemId: "i1", dados: { status: "OK" } }),
    ]);
    expect(r.map((o) => [o.ok, o.status, o.adiada ?? false])).toEqual([[false, 400, false], [false, 0, true], [false, 0, true]]);
  });
});
