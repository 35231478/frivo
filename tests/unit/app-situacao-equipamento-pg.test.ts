/**
 * App do técnico — a SITUAÇÃO e O QUE PRECISA do equipamento, no PostgreSQL real (rotas de verdade):
 *  - a fila (sync) grava nas colunas do R4 (atividade_equipamentos.situacao/necessidade), sem marcar o atendido;
 *  - o retrato e o relatório da atividade leem o valor gravado;
 *  - multiempresa (outra empresa não alcança), escopo do técnico e permissão (as travas da observação do equipamento);
 *  - quem prevalece: o escritório corrige depois do que o técnico via → fica a do escritório (o app é avisado); o
 *    técnico muda de novo depois de ver a correção → vale a dele; o escritório corrige depois → vale a do escritório;
 *  - recusada não trava a atividade; a seguinte do mesmo equipamento espera; atividade concluída: recusa dizendo quem
 *    concluiu (a regra da observação).
 *   PG_TESTE_URL="postgresql://postgres@localhost:5433/frivo" npx vitest run tests/unit/app-situacao-equipamento-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import path from "node:path";
import { NextRequest } from "next/server";
import { PRESETS, permissoesVazias } from "@/lib/permissoes";
import { MSG_ESCRITORIO_CORRIGIU } from "@/lib/tecnico/situacao-equipamento";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_situacao_app_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
vi.setConfig({ testTimeout: 60_000 });

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: () => {} }));
/** 23/12: quantas vezes a gravação da situação cai (erro do servidor) antes de voltar a gravar */
const falhaNaSituacao = vi.hoisted(() => ({ vezes: 0 }));
vi.mock("@/lib/execucao/situacao-equipamento", async (orig) => {
  const m = await orig<typeof import("@/lib/execucao/situacao-equipamento")>();
  return { ...m, gravarSituacaoEquipamento: (async (...a: Parameters<typeof m.gravarSituacaoEquipamento>) => {
    if (falhaNaSituacao.vezes > 0) { falhaNaSituacao.vezes -= 1; throw new Error("sem conexão livre no banco"); }
    return m.gravarSituacaoEquipamento(...a);
  }) as typeof m.gravarSituacaoEquipamento };
});
const comoTecnico = (empresaId = "e1", id = "uT", tecnicoId = "t1", permissoes: unknown = PRESETS.TECNICO) => {
  sessao.atual = { user: { id, name: "João Demo", email: `${id}@demo.test`, empresaId, role: "TECNICO", permissoes, tecnicoId } };
};
const comoEscritorio = () => { sessao.atual = { user: { id: "uG", name: "Ana Demo", email: "ana@demo.test", empresaId: "e1", role: "ADMIN", permissoes: permissoesVazias() } }; };

async function chamar(carregar: () => Promise<any>, metodo: string, params: Record<string, string>, corpo?: unknown) {
  const mod = await carregar();
  const req = new NextRequest("http://localhost/api/x", { method: metodo, headers: { "Content-Type": "application/json" }, body: corpo === undefined ? undefined : JSON.stringify(corpo) });
  const res: Response = await mod[metodo](req, { params: Promise.resolve(params) });
  return { status: res.status, json: await res.json().catch(() => null) };
}
const op = (tipo: string, atividadeId: string, extra: Record<string, unknown> = {}) => ({ id: randomUUID(), tipo, atividadeId, em: new Date().toISOString(), ...extra });
const sit = (atividadeId: string, equipamentoId: string, dados: Record<string, unknown>) => op("situacaoEquipamento", atividadeId, { equipamentoId, dados });
const NADA = { situacao: null, necessidade: null };
const syncBruto = (operacoes: unknown[]) => chamar(() => import("@/app/api/tecnico/sync/route"), "POST", {}, { operacoes, agora: new Date().toISOString() });
const sync = async (operacoes: unknown[]) => (await syncBruto(operacoes)).json.resultados as any[];
const retrato = async (id: string) => (await chamar(() => import("@/app/api/tecnico/atividades/[atividadeId]/route"), "GET", { atividadeId: id })).json;
const escritorioCorrige = (equipamentos: unknown[]) => chamar(() => import("@/app/api/ordens/[id]/atividades/[atividadeId]/relatorio-conteudo/route"), "PUT", { id: "osA", atividadeId: "aA" }, { equipamentos });

describe.skipIf(!URL_PG)("Situação do equipamento pelo app (PostgreSQL real)", () => {
  let prisma: any;
  const vinculo = (atividadeId: string, equipamentoId: string) => prisma.atividadeEquipamento.findFirst({ where: { atividadeId, equipamentoId }, select: { situacao: true, necessidade: true, feito: true } });

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await Promise.all([
      import("@/app/api/tecnico/sync/route"), import("@/app/api/tecnico/atividades/[atividadeId]/route"),
      import("@/app/api/ordens/[id]/atividades/[atividadeId]/relatorio-conteudo/route"),
    ]);
    for (const e of ["e1", "e2"]) {
      await prisma.empresa.create({ data: { id: e, nome: `Empresa Demo ${e}`, cnpj: `00.000.000/000${e === "e1" ? 1 : 2}-00`, email: `${e}@demo.test` } });
      await prisma.configuracao.create({ data: { empresaId: e, appOsSimultaneas: "LIVRE" } });
    }
    await prisma.usuario.createMany({ data: [
      { id: "uT", empresaId: "e1", nome: "João Demo", email: "uT@demo.test", senha: "x", role: "TECNICO" },
      { id: "uT2", empresaId: "e1", nome: "Bruno Demo", email: "uT2@demo.test", senha: "x", role: "TECNICO" },
      { id: "uG", empresaId: "e1", nome: "Ana Demo", email: "ana@demo.test", senha: "x", role: "ADMIN" },
      { id: "uX", empresaId: "e2", nome: "Outro Demo", email: "uX@demo.test", senha: "x", role: "TECNICO" },
    ] });
    await prisma.tecnico.createMany({ data: [
      { id: "t1", empresaId: "e1", nome: "João Demo", cpf: "1", telefone: "1", email: "uT@demo.test" },
      { id: "t2", empresaId: "e1", nome: "Bruno Demo", cpf: "2", telefone: "2", email: "uT2@demo.test" },
      { id: "tX", empresaId: "e2", nome: "Outro Demo", cpf: "3", telefone: "3", email: "uX@demo.test" },
    ] });
    await prisma.cliente.create({ data: { id: "c1", empresaId: "e1", nome: "Cliente Demo", cpfCnpj: "1" } });
    await prisma.unidade.create({ data: { id: "un1", empresaId: "e1", clienteId: "c1", nome: "Sede" } });
    await prisma.tipoEquipamentoCustom.create({ data: { id: "tSplit", empresaId: "e1", nome: "Split Hi-Wall", chaveEnum: "AR_CONDICIONADO_SPLIT" } });
    await prisma.checklistTipoItem.createMany({ data: [
      { id: "iFiltro", empresaId: "e1", tipoEquipamentoId: "tSplit", texto: "Limpeza dos filtros de ar", ordem: 1 },
      { id: "iDreno", empresaId: "e1", tipoEquipamentoId: "tSplit", texto: "Dreno e bandeja", ordem: 2 },
    ] });
    const eq = (id: string, nome: string, localizacao: string) => ({ id, empresaId: "e1", unidadeId: "un1", tipo: "AR_CONDICIONADO_SPLIT", tipoEquipamentoId: "tSplit", marca: "LG", modelo: "S4", capacidade: "12000", nome, localizacao });
    await prisma.equipamento.createMany({ data: [eq("eq1", "Split 1", "Sala 101"), eq("eq2", "Split 2", "Sala 102"), eq("eq3", "Split 3", "Sala 103")] });
    await prisma.ordemServico.create({ data: { id: "osA", empresaId: "e1", numero: "OS-1", clienteId: "c1", unidadeId: "un1", criadoPorId: "uG", descricao: "Preventiva" } });
    const atv = (id: string, tecnicoId: string, status = "EM_ANDAMENTO") => ({ id, empresaId: "e1", ordemServicoId: "osA", titulo: "Preventiva", tecnicoId, dataAgendada: new Date(), status, iniciadaEm: new Date(Date.now() - 3_600_000) });
    await prisma.atividadeOs.createMany({ data: [atv("aA", "t1"), atv("aOutro", "t2"), atv("aFim", "t1", "CONCLUIDA")] });
    await prisma.atividadeOs.update({ where: { id: "aFim" }, data: { concluidaEm: new Date() } });
    await prisma.atividadeEquipamento.createMany({ data: [
      { atividadeId: "aA", equipamentoId: "eq1", feito: true, feitoEm: new Date() },
      { atividadeId: "aA", equipamentoId: "eq2", feito: false },
      { atividadeId: "aOutro", equipamentoId: "eq1" },
      { atividadeId: "aFim", equipamentoId: "eq1", feito: true, feitoEm: new Date() },
    ] });
    await prisma.checklistResposta.createMany({ data: [
      { empresaId: "e1", atividadeId: "aA", equipamentoId: "eq1", itemId: "iFiltro", textoItem: "Limpeza dos filtros de ar", status: "OK" },
      { empresaId: "e1", atividadeId: "aA", equipamentoId: "eq1", itemId: "iDreno", textoItem: "Dreno e bandeja", status: "ATENCAO", observacao: "bandeja com lodo" },
    ] });
  }, 180_000);
  afterAll(async () => {
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  it("a fila grava a situação e o que precisa nas colunas; o retrato traz; o atendido não muda; reenviar não grava de novo", async () => {
    comoTecnico();
    const o1 = sit("aA", "eq2", { situacao: "PARADO", antes: NADA });
    const o2 = sit("aA", "eq2", { necessidade: "  troca do compressor ", antes: { situacao: "PARADO", necessidade: null } });
    const res = await sync([o1, o2]);
    expect(res.map((r) => [r.ok, r.dados])).toEqual([
      [true, { situacao: "PARADO", necessidade: null }],
      [true, { situacao: "PARADO", necessidade: "troca do compressor" }],
    ]);
    expect(await vinculo("aA", "eq2")).toEqual({ situacao: "PARADO", necessidade: "troca do compressor", feito: false });
    const r = await retrato("aA");
    const e2 = r.execucao.equipamentos.find((e: any) => e.equipamento.id === "eq2");
    expect([e2.situacao, e2.necessidade]).toEqual(["PARADO", "troca do compressor"]);
    const [rep] = await sync([o1]);
    expect(rep).toMatchObject({ ok: true, repetida: true });
    expect((await vinculo("aA", "eq2"))!.situacao).toBe("PARADO");
    // desmarcar volta a "não informada" (o relatório calcula pelo checklist)
    await sync([sit("aA", "eq2", { situacao: null, necessidade: "", antes: { situacao: "PARADO", necessidade: "troca do compressor" } })]);
    expect(await vinculo("aA", "eq2")).toEqual({ situacao: null, necessidade: null, feito: false });
  });

  it("o relatório da atividade usa o valor gravado; sem valor, a sugestão do checklist (Atenção)", async () => {
    comoTecnico();
    const { carregarAtividade } = await import("@/lib/relatorio-server");
    const a = await prisma.atividadeOs.findUnique({ where: { id: "aA" }, select: { tokenRelatorio: true } });
    let rel = await carregarAtividade("aA", a.tokenRelatorio, { fotos: "referencia" });
    expect(rel!.conteudo.linhas.find((l: any) => l.id === "eq1")).toMatchObject({ situacao: "COM_RESTRICAO", precisa: null });
    await sync([sit("aA", "eq1", { situacao: "PARADO", antes: NADA }), sit("aA", "eq1", { necessidade: "troca do capacitor", antes: { situacao: "PARADO", necessidade: null } })]);
    rel = await carregarAtividade("aA", a.tokenRelatorio, { fotos: "referencia" });
    expect(rel!.conteudo.linhas.find((l: any) => l.id === "eq1")).toMatchObject({ situacao: "PARADO", precisa: "troca do capacitor" });
    // e o editor do escritório mostra o que o técnico gravou
    comoEscritorio();
    const lido = await chamar(() => import("@/app/api/ordens/[id]/atividades/[atividadeId]/relatorio-conteudo/route"), "GET", { id: "osA", atividadeId: "aA" });
    expect(lido.json.equipamentos.find((e: any) => e.equipamentoId === "eq1")).toMatchObject({ situacao: "PARADO", necessidade: "troca do capacitor" });
  });

  it("quem prevalece: o escritório corrigiu depois do que o técnico via → fica a do escritório (com aviso); depois, cada um corrige por cima", async () => {
    await prisma.atividadeEquipamento.updateMany({ where: { atividadeId: "aA", equipamentoId: "eq1" }, data: { situacao: null, necessidade: null } });
    // o técnico (sem sinal) viu "não informada" e escolheu Parado; antes de subir, o escritório marcou Atenção
    comoEscritorio();
    expect((await escritorioCorrige([{ equipamentoId: "eq1", situacao: "COM_RESTRICAO", necessidade: null }])).status).toBe(200);
    comoTecnico();
    const [r1] = await sync([sit("aA", "eq1", { situacao: "PARADO", necessidade: "troca do capacitor", antes: NADA })]);
    expect(r1).toMatchObject({ ok: true, dados: { situacao: "COM_RESTRICAO", necessidade: "troca do capacitor", aviso: MSG_ESCRITORIO_CORRIGIU } });
    expect(await vinculo("aA", "eq1")).toMatchObject({ situacao: "COM_RESTRICAO", necessidade: "troca do capacitor" });
    // o técnico vê a correção (retrato novo) e muda de novo: vale a dele
    const [r2] = await sync([sit("aA", "eq1", { situacao: "PARADO", antes: { situacao: "COM_RESTRICAO", necessidade: "troca do capacitor" } })]);
    expect(r2.dados).toEqual({ situacao: "PARADO", necessidade: "troca do capacitor" });
    // o escritório corrige depois do técnico: vale a do escritório (a correção do escritório é direta)
    comoEscritorio();
    await escritorioCorrige([{ equipamentoId: "eq1", situacao: "FUNCIONANDO", necessidade: "" }]);
    expect(await vinculo("aA", "eq1")).toMatchObject({ situacao: "FUNCIONANDO", necessidade: null });
  });

  it("outra empresa não alcança; o técnico fora da atividade e sem permissão de OS também não", async () => {
    await prisma.atividadeEquipamento.updateMany({ where: { atividadeId: { in: ["aA", "aOutro"] } }, data: { situacao: null } });
    comoTecnico("e2", "uX", "tX");
    const [x] = await sync([sit("aA", "eq1", { situacao: "PARADO", antes: NADA })]);
    expect([x.ok, x.status]).toEqual([false, 404]);
    // escopo: a atividade de outro técnico
    comoTecnico();
    const [y] = await sync([sit("aOutro", "eq1", { situacao: "PARADO", antes: NADA })]);
    expect([y.ok, y.status]).toEqual([false, 403]);
    // equipamento fora da atividade
    const [z] = await sync([sit("aA", "eq3", { situacao: "PARADO", antes: NADA })]);
    expect([z.ok, z.status]).toEqual([false, 404]);
    // sem "OS › Editar" nem "OS › Concluir": a fila inteira é recusada
    comoTecnico("e1", "uT", "t1", { ...permissoesVazias(), ordens: { visualizar: true } });
    expect((await syncBruto([sit("aA", "eq1", { situacao: "PARADO", antes: NADA })])).status).toBe(403);
    expect((await prisma.atividadeEquipamento.findMany({ where: { situacao: { not: null } } })).length).toBe(0);
  });

  it("recusada não trava a atividade; a seguinte do MESMO equipamento espera; concluída: a que estava vazia entra, a já registrada não muda", async () => {
    comoTecnico();
    const res = await sync([
      sit("aA", "eq3", { situacao: "PARADO", antes: NADA }), // fora da atividade: recusada
      sit("aA", "eq3", { situacao: "FUNCIONANDO", antes: { situacao: "PARADO", necessidade: null } }), // espera a anterior
      op("resposta", "aA", { equipamentoId: "eq2", itemId: "iFiltro", dados: { status: "OK" } }), // o serviço segue
      sit("aA", "eq2", { situacao: "COM_RESTRICAO", antes: NADA }), // outro equipamento: segue
    ]);
    expect(res.map((r) => [r.ok, r.status, !!r.adiada])).toEqual([[false, 404, false], [false, 0, true], [true, 200, false], [true, 200, false]]);
    expect((await vinculo("aA", "eq2"))!.situacao).toBe("COM_RESTRICAO");
    const [fim] = await sync([sit("aFim", "eq1", { situacao: "PARADO", antes: NADA })]);
    expect([fim.ok, fim.status]).toEqual([true, 200]);
    expect((await vinculo("aFim", "eq1"))!.situacao).toBe("PARADO");
    // o que o cliente pode ter assinado fica: outra gravação atrasada, feita sem ver a situação, não troca a que está lá
    await sync([sit("aFim", "eq1", { situacao: "FUNCIONANDO", antes: NADA })]);
    expect((await vinculo("aFim", "eq1"))!.situacao).toBe("PARADO");
    // a observação do equipamento continua recusada
    const [obs] = await sync([op("equipamento", "aFim", { equipamentoId: "eq1", dados: { observacao: "x" } })]);
    expect(obs.status).toBe(410);
  });

  it("23/12: o servidor falhou por um instante na situação: o Concluir e a assinatura do mesmo envio esperam; na volta, nada se perde", async () => {
    comoTecnico();
    const envio = [
      sit("aA", "eq2", { situacao: "FUNCIONANDO", antes: { situacao: "COM_RESTRICAO", necessidade: null } }), op("concluir", "aA", { dados: { resumo: "Feito" } }),
      op("aceite", "aA", { dados: { nome: "Maria Souza", assinatura: `data:image/png;base64,${"QUJD".repeat(60)}` } }),
    ];
    falhaNaSituacao.vezes = 1;
    const res = await sync(envio);
    expect(res.map((r) => [r.ok, r.status, !!r.adiada])).toEqual([[false, 500, false], [false, 0, true], [false, 0, true]]);
    expect((await prisma.atividadeOs.findUnique({ where: { id: "aA" } })).status).not.toBe("CONCLUIDA");
    const [de] = await sync(envio);
    expect([de.ok, de.status]).toEqual([true, 200]);
    expect((await vinculo("aA", "eq2"))!.situacao).toBe("FUNCIONANDO");
  });
});
