/**
 * Leva campo 05/12 — T4, item 23, no PostgreSQL real (rota de sincronização de verdade): "Precisa de orçamento" vindo
 * da fila do aparelho. Marca e desmarca com a observação; o histórico da OS diz quem e quando (a hora do toque); a mesma
 * marca de novo não repete a linha; marcado junto com a conclusão passa (vai antes), depois de concluída o servidor
 * recusa com a mensagem do N9 (410, "o pedido de orçamento não entra mais"); tipo de OS que pede orçamento (R5:
 * `pedirOrcamento`) recusa a marca; outra empresa e atividade de outro técnico não mudam nada; o retrato leva a marca
 * para o app. Um jeito só com o R5: as colunas são as dele (com `precisaOrcamentoEm`), a marcação abre a pendência
 * "Orçamento a fazer" dele (origem TECNICO) e a OS do tipo que pede abre a dela ao concluir (origem CONCLUSAO).
 *   PG_TESTE_URL="postgresql://postgres@localhost:5433/frivo" npx vitest run tests/unit/leva-campo-t4-orcamento-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import path from "node:path";
import { NextRequest } from "next/server";
import { PRESETS } from "@/lib/permissoes";
import { MSG_ORCAMENTO_DO_TIPO, OBS_ORCAMENTO_MAX } from "@/lib/tecnico/precisa-orcamento";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_orcamento_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
vi.setConfig({ testTimeout: 60_000 });

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: () => {} }));
const comoTecnico = () => { sessao.atual = { user: { id: "uT", name: "João", email: "joao@clima.com", empresaId: "e1", role: "TECNICO", permissoes: PRESETS.TECNICO, tecnicoId: "t1" } }; };
async function chamar(rota: string, metodo: string, corpo?: unknown) {
  const mod = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
  const req = new NextRequest("http://localhost/api/x", { method: metodo, headers: { "Content-Type": "application/json" }, body: corpo === undefined ? undefined : JSON.stringify(corpo) });
  const res: Response = await mod[metodo](req, { params: Promise.resolve({}) });
  return { status: res.status, json: await res.json().catch(() => null) };
}
const op = (tipo: string, atividadeId: string, extra: Record<string, unknown> = {}) => ({ id: randomUUID(), tipo, atividadeId, em: new Date().toISOString(), ...extra });
const orc = (atividadeId: string, marcado: boolean, observacao: string | null = null, em?: string) =>
  op("precisaOrcamento", atividadeId, { dados: { marcado, observacao }, ...(em ? { em } : {}) });
const sync = async (operacoes: unknown[]) => (await chamar("tecnico/sync", "POST", { operacoes, agora: new Date().toISOString() })).json.resultados as any[];

describe.skipIf(!URL_PG)("Precisa de orçamento no servidor (PostgreSQL real)", () => {
  let prisma: any;
  const ativ = (id: string) => prisma.atividadeOs.findUnique({ where: { id }, select: { precisaOrcamento: true, precisaOrcamentoObs: true, precisaOrcamentoEm: true, status: true } });
  const pendencia = (osId: string) => prisma.osPendenciaOrcamento.findUnique({ where: { ordemServicoId: osId } });
  const historico = (osId: string) => prisma.osHistorico.findMany({ where: { ordemServicoId: osId, acao: { in: ["Precisa de orçamento", "Pedido de orçamento desmarcado"] } }, orderBy: { criadoEm: "asc" } });

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await import(/* @vite-ignore */ "@/app/api/tecnico/sync/route");
    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Clima Total", cnpj: "12.345.678/0001-90", email: "e@x.com" },
      { id: "e2", nome: "Outra", cnpj: "98.765.432/0001-10", email: "o@x.com" },
    ] });
    await prisma.configuracao.createMany({ data: [{ empresaId: "e1" }, { empresaId: "e2" }] });
    await prisma.usuario.createMany({ data: [
      { id: "uT", empresaId: "e1", nome: "João", email: "joao@clima.com", senha: "x", role: "TECNICO" },
      { id: "uX", empresaId: "e2", nome: "Ana", email: "ana@outra.com", senha: "x", role: "ADMIN" },
    ] });
    await prisma.tecnico.createMany({ data: [
      { id: "t1", empresaId: "e1", nome: "João Silva", cpf: "1", telefone: "1", email: "joao@clima.com" },
      { id: "t2", empresaId: "e1", nome: "Rosa", cpf: "2", telefone: "2", email: "rosa@clima.com" },
      { id: "t9", empresaId: "e2", nome: "Pedro", cpf: "9", telefone: "9", email: "pedro@outra.com" },
    ] });
    await prisma.cliente.createMany({ data: [
      { id: "c1", empresaId: "e1", nome: "Mercado Bom Preço", cpfCnpj: "1" },
      { id: "c9", empresaId: "e2", nome: "Cliente da outra", cpfCnpj: "9" },
    ] });
    await prisma.tipoOs.createMany({ data: [
      { id: "tVis", empresaId: "e1", nome: "Visita técnica", exigeEquipamento: false },
      { id: "tVist", empresaId: "e1", nome: "Vistoria", exigeEquipamento: false, pedirOrcamento: true },
      { id: "tOutra", empresaId: "e2", nome: "Visita", exigeEquipamento: false },
    ] });
    const os = (id: string, numero: string, empresaId = "e1", clienteId = "c1", criadoPorId = "uT") => ({ id, empresaId, numero, clienteId, criadoPorId, descricao: "Ar pingando" });
    await prisma.ordemServico.createMany({ data: [os("osA", "OS-1"), os("osB", "OS-2"), os("osC", "OS-3"), os("osD", "OS-4"), os("osX", "OS-9", "e2", "c9", "uX")] });
    const a = (id: string, ordemServicoId: string, tipoOsId: string, extra: Record<string, unknown> = {}) =>
      ({ id, empresaId: "e1", ordemServicoId, titulo: "Visita", tipoOsId, tecnicoId: "t1", dataAgendada: new Date(), status: "EM_ANDAMENTO", iniciadaEm: new Date(Date.now() - 3_600_000), ...extra });
    await prisma.atividadeOs.createMany({ data: [
      a("aA", "osA", "tVis"), a("aB", "osB", "tVis"), a("aC", "osC", "tVist"), a("aD", "osD", "tVis", { tecnicoId: "t2" }),
      a("aX", "osX", "tOutra", { empresaId: "e2", tecnicoId: "t9" }),
    ] });
  }, 180_000);
  afterAll(async () => {
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  it("as colunas nascem desmarcadas (nada muda nas OS e nos tipos que já existem)", async () => {
    expect(await ativ("aA")).toMatchObject({ precisaOrcamento: false, precisaOrcamentoObs: null, precisaOrcamentoEm: null });
    // o tipo sem escolha (R5): vazio = não pede
    expect((await prisma.tipoOs.findUnique({ where: { id: "tVis" } })).pedirOrcamento).toBeNull();
    expect(await prisma.osPendenciaOrcamento.count()).toBe(0);
  });

  it("marca com a observação: grava na atividade e no histórico (quem e a hora do toque); a mesma marca de novo não repete", async () => {
    comoTecnico();
    const toque = new Date(Date.now() - 5 * 60_000).toISOString();
    const [r] = await sync([orc("aA", true, "  Trocar o compressor  ", toque)]);
    expect(r).toMatchObject({ ok: true });
    expect(await ativ("aA")).toMatchObject({ precisaOrcamento: true, precisaOrcamentoObs: "Trocar o compressor" });
    const h = await historico("osA");
    expect(h).toHaveLength(1);
    expect(h[0]).toMatchObject({ usuarioId: "uT", acao: "Precisa de orçamento" });
    expect(h[0].detalhes).toContain("Observação: Trocar o compressor");
    // a hora do toque (corrigida pelo relógio do aparelho no envio), não a da chegada ao servidor
    expect(Math.abs(h[0].criadoEm.getTime() - Date.parse(toque))).toBeLessThan(2_000);
    // R5: quando marcou (a hora do toque) e a pendência "Orçamento a fazer" já aberta, pedida pelo técnico nesta atividade
    expect(Math.abs((await ativ("aA")).precisaOrcamentoEm.getTime() - Date.parse(toque))).toBeLessThan(2_000);
    expect(await pendencia("osA")).toMatchObject({ empresaId: "e1", origem: "TECNICO", atividadeId: "aA", situacao: "ABERTA" });
    const [de2] = await sync([orc("aA", true, "Trocar o compressor")]);
    expect(de2).toMatchObject({ ok: true });
    expect(await historico("osA")).toHaveLength(1);
    expect(await prisma.osPendenciaOrcamento.count({ where: { ordemServicoId: "osA" } })).toBe(1);
  });

  it("desmarca antes de concluir: limpa a observação e deixa o registro no histórico", async () => {
    comoTecnico();
    const [r] = await sync([orc("aA", false)]);
    expect(r).toMatchObject({ ok: true });
    expect(await ativ("aA")).toMatchObject({ precisaOrcamento: false, precisaOrcamentoObs: null, precisaOrcamentoEm: null });
    expect((await historico("osA")).map((x: any) => x.acao)).toEqual(["Precisa de orçamento", "Pedido de orçamento desmarcado"]);
    // a pendência que já nasceu fica (regra do R5: o escritório dispensa com motivo)
    expect(await pendencia("osA")).toMatchObject({ situacao: "ABERTA" });
  });

  it("marcado no 'Concluir' (no mesmo envio, antes da conclusão): passa; depois de concluída, recusado com a mensagem clara", async () => {
    comoTecnico();
    const rs = await sync([orc("aB", true, "Isolamento"), op("concluir", "aB", { dados: { resumo: "Visita feita." } })]);
    expect(rs.map((x) => x.ok)).toEqual([true, true]);
    expect(await ativ("aB")).toMatchObject({ status: "CONCLUIDA", precisaOrcamento: true, precisaOrcamentoObs: "Isolamento" });
    expect(await pendencia("osB")).toMatchObject({ origem: "TECNICO", atividadeId: "aB", situacao: "ABERTA" });
    const [desmarcar] = await sync([orc("aB", false)]);
    // N9 (#418): gravação que chega depois da conclusão = 410 com o texto do que ficou de fora (OQUE_ATRASADA)
    expect(desmarcar).toMatchObject({ ok: false, status: 410 });
    expect(desmarcar.erro).toContain("o pedido de orçamento não entra mais");
    expect(await ativ("aB")).toMatchObject({ precisaOrcamento: true });
    expect((await historico("osB")).map((x: any) => x.acao)).toEqual(["Precisa de orçamento"]);
  });

  it("tipo que pede orçamento ao concluir (R5 pedirOrcamento = Sim): a marca sem nada escrito nem medido é recusada (o app nem mostra o botão)", async () => {
    comoTecnico();
    const [r] = await sync([orc("aC", true)]);
    expect(r).toMatchObject({ ok: false, status: 409, erro: MSG_ORCAMENTO_DO_TIPO });
    expect(await ativ("aC")).toMatchObject({ precisaOrcamento: false });
    expect(await historico("osC")).toHaveLength(0);
    expect(await pendencia("osC")).toBeNull();
  });

  it("atividade de outro técnico e de outra empresa: recusada, nada muda", async () => {
    comoTecnico();
    const [deOutro] = await sync([orc("aD", true)]);
    expect(deOutro.ok).toBe(false);
    expect(await ativ("aD")).toMatchObject({ precisaOrcamento: false });
    const [deOutraEmpresa] = await sync([orc("aX", true)]);
    expect(deOutraEmpresa.ok).toBe(false);
    expect(await ativ("aX")).toMatchObject({ precisaOrcamento: false });
    expect(await prisma.osHistorico.count({ where: { ordemServicoId: { in: ["osD", "osX"] } } })).toBe(0);
  });

  it("observação maior que o limite: recusada pela validação (nada gravado)", async () => {
    comoTecnico();
    const [r] = await sync([orc("aA", true, "x".repeat(OBS_ORCAMENTO_MAX + 1))]);
    expect(r.ok).toBe(false);
    expect(await ativ("aA")).toMatchObject({ precisaOrcamento: false });
  });

  it("o retrato da atividade leva a marca e o aviso do tipo para o app", async () => {
    comoTecnico();
    const mod = await import("@/app/api/tecnico/atividades/[atividadeId]/route");
    const ler = async (id: string) => (await (await mod.GET(new NextRequest(`http://localhost/api/tecnico/atividades/${id}`), { params: Promise.resolve({ atividadeId: id }) })).json()).execucao.orcamento;
    // Item 4: o retrato leva também "orçamento pela situação" do tipo (padrão de fábrica ligado)
    expect(await ler("aB")).toEqual({ precisa: true, observacao: "Isolamento", medidas: [], aoConcluir: false, pelaSituacao: true });
    expect(await ler("aC")).toEqual({ precisa: false, observacao: null, medidas: [], aoConcluir: true, pelaSituacao: true });
  });

  it("a OS do tipo que pede, concluída pelo app: a pendência do R5 nasce pela conclusão (origem CONCLUSAO)", async () => {
    comoTecnico();
    const [r] = await sync([op("concluir", "aC", { dados: { resumo: "Vistoria feita." } })]);
    expect(r).toMatchObject({ ok: true });
    expect(await pendencia("osC")).toMatchObject({ origem: "CONCLUSAO", situacao: "ABERTA" });
    expect(await prisma.osPendenciaOrcamento.count({ where: { empresaId: "e2" } })).toBe(0);
  });
});
