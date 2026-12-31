/**
 * O app pede o que o modelo de relatório exige (PostgreSQL real, rotas de verdade, dados fictícios): o retrato e a fila
 * dizem o mesmo; sem modelo, tudo como antes; o modelo só acrescenta ao tipo de OS.
 *   PG_TESTE_URL=postgresql://postgres:postgres@localhost:5432/frivo_teste npx vitest run tests/unit/relatorio-modelos-app-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import path from "node:path";
import { NextRequest } from "next/server";
import { PRESETS } from "@/lib/permissoes";
import { MSG_TRAVA_MATERIAIS } from "@/lib/tecnico/materiais-concluir";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_relmod_app_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
vi.setConfig({ testTimeout: 60_000 });
const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: () => {} }));
vi.mock("@/lib/push/eventos", async (orig) => ({ ...(await orig<typeof import("@/lib/push/eventos")>()), agendarPush: () => {} }));

async function chamar(rota: string, metodo: string, params: Record<string, string> = {}, corpo?: unknown) {
  const mod = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
  const req = new NextRequest("http://localhost/api/x", { method: metodo, headers: { "Content-Type": "application/json" }, body: corpo === undefined ? undefined : JSON.stringify(corpo) });
  const res: Response = await mod[metodo](req, { params: Promise.resolve(params) });
  return { status: res.status, json: await res.json().catch(() => null) };
}
const enviar = async (tipo: string, atividadeId: string, extra: Record<string, unknown>) => {
  const em = new Date().toISOString();
  return (await chamar("tecnico/sync", "POST", {}, { operacoes: [{ id: randomUUID(), tipo, atividadeId, em, ...extra }], agora: em })).json.resultados[0];
};
const concluir = (id: string) => enviar("concluir", id, { dados: { resumo: "Serviço feito." } });
const retrato = async (id: string) => (await chamar("tecnico/atividades/[atividadeId]", "GET", { atividadeId: id })).json;

describe.skipIf(!URL_PG)("O app pede o que o modelo de relatório exige (PostgreSQL real)", () => {
  let prisma: any, n = 0;
  const itens = { fotos: false, checklist: false, leituras: false, materiais: false, assinatura: false };
  const modelo = (id: string, dados: Partial<typeof itens>) => prisma.relatorioModelo.create({ data: { id, empresaId: "e1", nome: id, ...itens, ...dados } });
  const doCliente = (relatorioModeloId: string | null) => prisma.cliente.update({ where: { id: "c1" }, data: { relatorioModeloId } });
  async function atividade(tipoOsId: string | null = "livre") {
    const id = `a${++n}`, osId = `os${n}`;
    await prisma.ordemServico.create({ data: { id: osId, empresaId: "e1", numero: `OS-${n}`, clienteId: "c1", unidadeId: "un1", criadoPorId: "uT", descricao: "Preventiva" } });
    await prisma.atividadeOs.create({ data: { id, empresaId: "e1", ordemServicoId: osId, titulo: "Preventiva", tipoOsId, tecnicoId: "t1", dataAgendada: new Date(), status: "EM_ANDAMENTO", iniciadaEm: new Date(Date.now() - 3_600_000) } });
    await prisma.atividadeEquipamento.create({ data: { atividadeId: id, equipamentoId: "eq1", feito: true, feitoEm: new Date() } });
    return { id, osId };
  }

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=5`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await prisma.empresa.create({ data: { id: "e1", nome: "Clima Demo", cnpj: "11.111.111/0001-11", email: "e1@demo.test" } });
    await prisma.configuracao.create({ data: { empresaId: "e1", appOsSimultaneas: "LIVRE" } });
    await prisma.usuario.create({ data: { id: "uT", empresaId: "e1", nome: "João Demo", email: "uT@demo.test", senha: "x", role: "TECNICO" } });
    await prisma.tecnico.create({ data: { id: "t1", empresaId: "e1", nome: "João Demo", cpf: "1", telefone: "1", email: "uT@demo.test" } });
    await prisma.cliente.create({ data: { id: "c1", empresaId: "e1", nome: "Escola Demo" } });
    await prisma.unidade.create({ data: { id: "un1", empresaId: "e1", clienteId: "c1", nome: "Bloco A" } });
    await prisma.equipamento.create({ data: { id: "eq1", empresaId: "e1", unidadeId: "un1", tipo: "AR_CONDICIONADO_SPLIT", marca: "Marca", modelo: "M", nome: "Sala 101" } });
    const semFotos = { empresaId: "e1", fotosAntesMinimo: 0, fotosDepoisMinimo: 0 };
    await prisma.tipoOs.createMany({ data: [
      { ...semFotos, id: "livre", nome: "Livre", materiaisAoConcluir: "OPCIONAL" },
      { ...semFotos, id: "semMaterial", nome: "Sem material", materiaisAoConcluir: "NAO_USA" },
      { empresaId: "e1", id: "duas", nome: "Duas de antes", materiaisAoConcluir: "OPCIONAL", fotosAntesMinimo: 2, fotosDepoisMinimo: 0 },
    ] });
    await modelo("materiais", { materiais: true });
    await modelo("fotos", { fotos: true, assinatura: true });
    sessao.atual = { user: { id: "uT", name: "João Demo", email: "uT@demo.test", empresaId: "e1", role: "TECNICO", permissoes: PRESETS.TECNICO, tecnicoId: "t1" } };
  }, 120_000);
  afterAll(async () => {
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  it("sem modelo: nada muda no retrato nem na conclusão", async () => {
    const { id } = await atividade(), r = await retrato(id);
    expect(r.execucao.atividade.tipoOs).toMatchObject({ materiaisAoConcluir: "OPCIONAL", fotosMinimas: { antes: 0, depois: 0 } });
    expect(r.aceite.noRelatorio).toBeUndefined();
    expect((await concluir(id)).ok).toBe(true);
  });

  it("modelo com materiais: o app e a fila pedem o material; \"Não usei material\" libera", async () => {
    await doCliente("materiais");
    const { id } = await atividade();
    expect((await retrato(id)).execucao.atividade.tipoOs.materiaisAoConcluir).toBe("OBRIGATORIO");
    expect(await concluir(id)).toMatchObject({ ok: false, erro: MSG_TRAVA_MATERIAIS });
    expect((await enviar("semMaterial", id, { dados: { marcar: true } })).ok).toBe(true);
    expect((await concluir(id)).ok).toBe(true);
    // o tipo que não usa material, e a atividade sem tipo, seguem como estavam
    expect((await concluir((await atividade("semMaterial")).id)).ok).toBe(true);
    expect((await concluir((await atividade(null)).id)).ok).toBe(true);
  });

  it("modelo com fotos e assinatura: pede uma foto por equipamento e avisa que a assinatura sai no relatório", async () => {
    await doCliente("fotos");
    const { id } = await atividade(), r = await retrato(id);
    expect(r.execucao.atividade.tipoOs).toMatchObject({ materiaisAoConcluir: "OPCIONAL", fotosMinimas: { antes: 0, depois: 1 } });
    expect(r.aceite.noRelatorio).toBe(true);
    expect((await concluir(id)).ok).toBe(false);
    await prisma.fotoAtendimento.create({ data: { empresaId: "e1", atividadeId: id, equipamentoId: "eq1", url: "data:image/jpeg;base64,AA", momento: "DEPOIS" } });
    expect((await concluir(id)).ok).toBe(true);
    // o mínimo que a empresa já configurou no tipo de OS não muda
    expect((await retrato((await atividade("duas")).id)).execucao.atividade.tipoOs.fotosMinimas).toEqual({ antes: 2, depois: 0 });
  });

  it("OS com relatório já emitido: vale o modelo da emissão, não o que o cliente tem agora", async () => {
    await doCliente(null);
    const { id, osId } = await atividade();
    // emitido com a OS aberta (o escritório registrou antes da última visita)
    const { aplicadoParaNovo } = await import("@/lib/relatorio-os/modelo-server");
    await prisma.relatorioOs.create({ data: { empresaId: "e1", ordemServicoId: osId, numero: "REL-T9", mesReferencia: 12, anoReferencia: 2026, tokenPublico: "tk1", modeloAplicado: await aplicadoParaNovo(osId, "e1", prisma) } });
    await doCliente("materiais");
    expect((await retrato(id)).execucao.atividade.tipoOs.materiaisAoConcluir).toBe("OPCIONAL");
    expect((await concluir(id)).ok).toBe(true);
  });
});
