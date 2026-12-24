/**
 * Ensaio de venda: assinatura em atraso com o técnico no meio da OS, nas rotas de verdade (PostgreSQL real). O que ele
 * fez sobe e a OS é concluída; o escritório e a OS nova pelo app continuam recusados.
 *   PG_TESTE_URL=... npx vitest run tests/unit/assinatura-campo-pg
 */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { PRESETS, comMarcaSomenteLeitura } from "@/lib/permissoes";
import { URL_PG } from "../util/modulos-pg";
import { bancoComDuasEmpresas, daEmpresa, entrar, pedir } from "../util/varredura-pg";

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: () => {} }));

const banco = bancoComDuasEmpresas("teste_ass_campo");
const A = daEmpresa("a", "Empresa"), T = daEmpresa("a", "Tecnico");

describe.skipIf(!URL_PG)("assinatura em atraso: o técnico termina a OS que começou", () => {
  let atividade = "";
  const op = (tipo: string, dados?: unknown) => ({ id: randomUUID(), tipo, atividadeId: atividade, ...(dados ? { dados } : {}) });
  const travar = () => { entrar(sessao, "a", "tecnico"); sessao.atual.user.assinaturaBloqueada = true; sessao.atual.user.permissoes = comMarcaSomenteLeitura(PRESETS.TECNICO); };
  beforeAll(async () => {
    await banco.subir();
    const os = await banco.prisma.ordemServico.findFirst({ where: { empresaId: A } });
    const tipo = await banco.prisma.tipoOs.create({ data: { empresaId: A, nome: "Visita (ensaio)", cor: "#0F766E", exigeEquipamento: false, materiaisAoConcluir: "NAO_USA", fotosAntesMinimo: 0, fotosDepoisMinimo: 0 } });
    atividade = (await banco.prisma.atividadeOs.create({ data: { empresaId: A, ordemServicoId: os.id, tipoOsId: tipo.id, tecnicoId: T, titulo: "Visita", status: "AGENDADA", dataAgendada: new Date() } })).id;
  }, 180_000);
  afterAll(() => banco.descer());

  it("começou em dia, bloqueou no meio: comentário, conclusão e retrato continuam", async () => {
    entrar(sessao, "a", "tecnico");
    const antes = await pedir("tecnico/sync", "POST", { corpo: { operacoes: [op("iniciar")] } });
    expect(antes.json.resultados.map((r: any) => r.ok), antes.texto).toEqual([true]);
    travar();
    const tela = await pedir("tecnico/atividades/[atividadeId]", "GET", { params: { atividadeId: atividade } });
    expect(tela.status, tela.texto.slice(0, 200)).toBe(200);
    const r = await pedir("tecnico/sync", "POST", { corpo: { operacoes: [op("comentario", { clientId: randomUUID(), texto: "Serviço pronto" }), op("concluir", { resumo: "Visita concluída.", semEquipamentoMotivo: "Vistoria geral do prédio" })] } });
    expect(r.status, r.texto).toBe(200);
    expect(r.json.resultados.map((x: any) => [x.ok, x.erro]), r.texto).toEqual([[true, undefined], [true, undefined]]);
    expect((await banco.prisma.atividadeOs.findUnique({ where: { id: atividade } })).status).toBe("CONCLUIDA");
  });

  it("criar OS pelo app e gravar pelo escritório continuam recusados", async () => {
    travar();
    expect((await pedir("tecnico/ordens", "POST", { corpo: {} })).status).toBe(403);
    expect((await pedir("clientes", "POST", { corpo: { nome: "Cliente novo", tipoPessoa: "JURIDICA" } })).status).toBe(403);
  });
});
