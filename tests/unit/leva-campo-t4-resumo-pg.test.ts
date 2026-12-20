/**
 * Leva campo 05/12 — "Detalhe do T4", no PostgreSQL real (rotas de verdade): o RESUMO PARA O ESCRITÓRIO.
 *  - o retrato da atividade leva ao aparelho o que o resumo precisa (sala, setor, a identificação do relatório, o item
 *    em atenção com o texto do técnico, o não atendido com o motivo, a situação e o que precisa quando informados, o
 *    modelo do relatório): montado NO APARELHO, sem sinal, pela mesma montagem do relatório da atividade;
 *  - a conclusão pela fila (sync) grava o resumo de várias linhas como veio, inteiro, na atividade;
 *  - o relatório da atividade (o link) tem as mesmas linhas e grupos que o app montou.
 *   PG_TESTE_URL="postgresql://postgres@localhost:5433/frivo" npx vitest run tests/unit/leva-campo-t4-resumo-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import path from "node:path";
import { NextRequest } from "next/server";
import { PRESETS } from "@/lib/permissoes";
import { resumoAutomatico, resumoDoAparelho } from "@/lib/tecnico/conclusao-os";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_resumo_t4_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
vi.setConfig({ testTimeout: 60_000 });

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: () => {} }));
const comoTecnico = () => { sessao.atual = { user: { id: "uT", name: "João", email: "joao@clima.com", empresaId: "e1", role: "TECNICO", permissoes: PRESETS.TECNICO, tecnicoId: "t1" } }; };
async function chamar(carregar: () => Promise<any>, metodo: string, params: Record<string, string>, corpo?: unknown) {
  const mod = await carregar();
  const req = new NextRequest("http://localhost/api/x", { method: metodo, headers: { "Content-Type": "application/json" }, body: corpo === undefined ? undefined : JSON.stringify(corpo) });
  const res: Response = await mod[metodo](req, { params: Promise.resolve(params) });
  return { status: res.status, json: await res.json().catch(() => null) };
}
const op = (tipo: string, atividadeId: string, extra: Record<string, unknown> = {}) => ({ id: randomUUID(), tipo, atividadeId, em: new Date().toISOString(), ...extra });
const sync = async (operacoes: unknown[]) => (await chamar(() => import("@/app/api/tecnico/sync/route"), "POST", {}, { operacoes, agora: new Date().toISOString() })).json.resultados as any[];
const retrato = async (id: string) => (await chamar(() => import("@/app/api/tecnico/atividades/[atividadeId]/route"), "GET", { atividadeId: id })).json;

describe.skipIf(!URL_PG)("Resumo para o escritório na conclusão (PostgreSQL real)", () => {
  let prisma: any;

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await Promise.all([import("@/app/api/tecnico/sync/route"), import("@/app/api/tecnico/atividades/[atividadeId]/route")]);
    await prisma.empresa.create({ data: { id: "e1", nome: "Clima Total", cnpj: "12.345.678/0001-90", email: "e@x.com" } });
    await prisma.configuracao.create({ data: { empresaId: "e1", appOsSimultaneas: "LIVRE" } });
    await prisma.usuario.createMany({ data: [
      { id: "uT", empresaId: "e1", nome: "João", email: "joao@clima.com", senha: "x", role: "TECNICO" },
      { id: "uG", empresaId: "e1", nome: "Ana", email: "ana@clima.com", senha: "x", role: "OPERADOR" },
    ] });
    await prisma.tecnico.create({ data: { id: "t1", empresaId: "e1", nome: "João Silva", cpf: "1", telefone: "1", email: "joao@clima.com" } });
    await prisma.cliente.create({ data: { id: "c1", empresaId: "e1", nome: "Hospital Exemplo", cpfCnpj: "1" } });
    await prisma.unidade.create({ data: { id: "un1", empresaId: "e1", clienteId: "c1", nome: "Sede" } });
    await prisma.tipoEquipamentoCustom.create({ data: { id: "tSplit", empresaId: "e1", nome: "Split Hi-Wall", chaveEnum: "AR_CONDICIONADO_SPLIT" } });
    await prisma.checklistTipoItem.createMany({ data: [
      { id: "iFiltro", empresaId: "e1", tipoEquipamentoId: "tSplit", texto: "Limpeza dos filtros de ar", ordem: 1 },
      { id: "iDreno", empresaId: "e1", tipoEquipamentoId: "tSplit", texto: "Dreno e bandeja", ordem: 2 },
    ] });
    const eq = (id: string, nome: string, localizacao: string | null, setor: string | null) => ({
      id, empresaId: "e1", unidadeId: "un1", tipo: "AR_CONDICIONADO_SPLIT", tipoEquipamentoId: "tSplit", marca: "LG", modelo: "S4", capacidade: "12000", nome, localizacao, setor,
    });
    await prisma.equipamento.createMany({ data: [
      eq("eq1", "Split 1", "Sala 101", "Bloco B"), eq("eq2", "Split 2", "Sala 102", "Bloco A"), eq("eq3", "Split 3", "Recepção", null), eq("eq4", "Split 4", "Sala 104", "Bloco B"),
    ] });
    await prisma.ordemServico.create({ data: { id: "osA", empresaId: "e1", numero: "OS-1", clienteId: "c1", unidadeId: "un1", criadoPorId: "uG", descricao: "Preventiva" } });
    await prisma.atividadeOs.create({ data: { id: "aA", empresaId: "e1", ordemServicoId: "osA", titulo: "Preventiva", tecnicoId: "t1", dataAgendada: new Date(), status: "EM_ANDAMENTO", iniciadaEm: new Date(Date.now() - 3_600_000) } });
    await prisma.atividadeEquipamento.createMany({ data: [
      { atividadeId: "aA", equipamentoId: "eq1", feito: true, feitoEm: new Date() },
      { atividadeId: "aA", equipamentoId: "eq2", feito: true, feitoEm: new Date() },
      { atividadeId: "aA", equipamentoId: "eq3", feito: true, feitoEm: new Date() },
      { atividadeId: "aA", equipamentoId: "eq4", feito: false, observacao: "sala trancada" },
    ] });
    const resp = (equipamentoId: string, itemId: string, textoItem: string, status: string, observacao: string | null = null) => ({ empresaId: "e1", atividadeId: "aA", equipamentoId, itemId, textoItem, status, observacao });
    await prisma.checklistResposta.createMany({ data: [
      resp("eq1", "iFiltro", "Limpeza dos filtros de ar", "OK"), resp("eq1", "iDreno", "Dreno e bandeja", "OK"),
      resp("eq2", "iFiltro", "Limpeza dos filtros de ar", "OK"), resp("eq2", "iDreno", "Dreno e bandeja", "ATENCAO", "Dreno e bandeja: bandeja com lodo, limpar"),
      resp("eq3", "iFiltro", "Limpeza dos filtros de ar", "OK"), resp("eq3", "iDreno", "Dreno e bandeja", "OK"),
    ] });
    // a foto que o item em atenção pede
    await prisma.fotoAtendimento.create({ data: { empresaId: "e1", atividadeId: "aA", equipamentoId: "eq2", itemId: "iDreno", url: "data:image/jpeg;base64,/9j/FOTO", criadoPorId: "uT" } });
  }, 180_000);
  afterAll(async () => {
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  it("o retrato basta para montar o resumo no aparelho; a conclusão pela fila grava o texto inteiro, várias linhas", async () => {
    comoTecnico();
    const r = await retrato("aA");
    expect(r.execucao.conclusao.ok).toBe(true);
    const resumo = resumoAutomatico(r.execucao);
    // G1: o resumo escrito para o cliente (lib/relatorio-os/resumo-cliente); a lista técnica fica na tabela do relatório
    expect(resumo.split("\n")).toEqual([
      "3 equipamentos atendidos nos locais Recepção, Bloco A e Bloco B.",
      "2 equipamentos sem problema registrado.",
      "1 equipamento em atenção: Sala 102, Bloco A (bandeja com lodo, limpar).",
      "1 equipamento não atendido: Sala 104, Bloco B (sala trancada).",
    ]);
    expect(resumo).not.toMatch(/BTU|LG S4|Hi-Wall/);
    expect(resumo).not.toMatch(/Atenção em|Dreno e bandeja/);
    const [res] = await sync([op("concluir", "aA", { dados: { resumo } })]);
    expect(res).toMatchObject({ ok: true });
    const a = await prisma.atividadeOs.findUnique({ where: { id: "aA" } });
    expect(a.status).toBe("CONCLUIDA");
    expect(a.resumo).toBe(resumo);

    // Um jeito só: o relatório da atividade (o link do cliente), montado no servidor, tem as MESMAS linhas e grupos
    // que o app montou no aparelho com o retrato
    const { carregarAtividade } = await import("@/lib/relatorio-server");
    const rel = await carregarAtividade("aA", a.tokenRelatorio, { fotos: "referencia" });
    const app = resumoDoAparelho(r.execucao);
    expect(rel!.conteudo.linhas).toEqual(app.linhas);
    expect(rel!.conteudo.grupos).toEqual(app.grupos);
    expect(app.contagem).toBe(`${rel!.conteudo.contagem} · 1 não atendido`);
  });

  it("a situação e o que precisa informados pelo escritório vão no retrato e no resumo, como no relatório", async () => {
    comoTecnico();
    await prisma.atividadeEquipamento.updateMany({ where: { atividadeId: "aA", equipamentoId: "eq1" }, data: { situacao: "PARADO", necessidade: "Troca do compressor" } });
    await prisma.tipoOs.create({ data: { id: "tVist", empresaId: "e1", nome: "Vistoria", modeloRelatorio: "VISTORIA" } });
    await prisma.atividadeOs.update({ where: { id: "aA" }, data: { tipoOsId: "tVist" } });
    const r = await retrato("aA");
    const e1 = r.execucao.equipamentos.find((e: any) => e.equipamento.id === "eq1");
    expect([e1.situacao, e1.necessidade]).toEqual(["PARADO", "Troca do compressor"]);
    // não informado: o campo nem vai (o retrato não cresce à toa)
    expect(r.execucao.equipamentos.find((e: any) => e.equipamento.id === "eq3")).not.toHaveProperty("situacao");
    expect(r.execucao.atividade.tipoOs.modeloRelatorio).toBe("VISTORIA");
    // G1: o serviço, o resultado, o parado primeiro (como no relatório) e a recomendação registrada
    expect(resumoAutomatico(r.execucao).split("\n")).toEqual([
      "Vistoria de 3 equipamentos nos locais Recepção, Bloco A e Bloco B.",
      "1 equipamento funcionando normalmente após o serviço.",
      "1 equipamento parado: Sala 101, Bloco B. 1 em atenção: Sala 102, Bloco A (bandeja com lodo, limpar).",
      "1 equipamento não atendido: Sala 104, Bloco B (sala trancada).",
      "Recomendação: troca do compressor (Sala 101, Bloco B).",
    ]);
  });
});
