/**
 * "Visibilidade: Interno" do formulário (Configurações › Formulários), com o Prisma real num PostgreSQL real:
 *  - Interno: as respostas (da atividade e do equipamento) não saem no relatório da OS nem no do link, e a foto não é servida;
 *  - Público: saem as duas; o card marcado Privado na OS continua valendo sozinho;
 *  - a aba Formulários da OS mostra tudo ao escritório e diz que o formulário é Interno;
 *  - falha de leitura não vira "nada é privado".
 *   PG_TESTE_URL="postgresql://postgres@localhost/frivo_qa_r1" npx vitest run tests/unit/formulario-interno-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_form_interno_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
const PNG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
const TOKEN = "tokenficticiointerno01";

describe.skipIf(!URL_PG)("formulário Interno não sai para o cliente (PostgreSQL real)", () => {
  let prisma: any;
  const visibilidade = (v: "PUBLICO" | "INTERNO") => prisma.formularioTemplate.updateMany({ where: { empresaId: "e1" }, data: { visibilidade: v } });
  const relatorios = async () => {
    const { relatorioInterno, relatorioPorToken } = await import("@/lib/relatorio-os/dados");
    return [await relatorioInterno("o1", "e1"), await relatorioPorToken(TOKEN)].map((r) => JSON.stringify(r!.dados));
  };
  const foto = async () => {
    const m = await import("@/lib/relatorio-os/foto-servir");
    const { refFoto } = await import("@/lib/relatorio-os/foto-link");
    const escopo = (await m.escopoDoRelatorio(TOKEN))!;
    return (await m.respostaFotoLink(escopo, refFoto("ra", "r2"), "mini")).status;
  };

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await prisma.empresa.create({ data: { id: "e1", nome: "Refrigeração Teste (fictícia)", cnpj: "45.723.174/0001-10", email: "e1@ficticio.test" } });
    await prisma.usuario.create({ data: { id: "uA", empresaId: "e1", nome: "Ana", email: "uA@ficticio.test", senha: "x" } });
    await prisma.tecnico.create({ data: { id: "t1", empresaId: "e1", nome: "João Teste", cpf: "1", telefone: "1", email: "uT@ficticio.test" } });
    await prisma.cliente.create({ data: { id: "c1", empresaId: "e1", nome: "Cliente Teste", cpfCnpj: "1" } });
    await prisma.unidade.create({ data: { id: "un1", empresaId: "e1", clienteId: "c1", nome: "Matriz" } });
    await prisma.equipamento.create({ data: { id: "eq1", empresaId: "e1", unidadeId: "un1", tipo: "AR_CONDICIONADO_SPLIT", marca: "Marca", modelo: "Modelo" } });
    await prisma.ordemServico.create({ data: { id: "o1", empresaId: "e1", numero: "OS-1", clienteId: "c1", unidadeId: "un1", criadoPorId: "uA", descricao: "x", status: "CONCLUIDA", dataConclusao: new Date() } });
    await prisma.atividadeOs.create({ data: { id: "a1", empresaId: "e1", ordemServicoId: "o1", tecnicoId: "t1", titulo: "Visita", status: "CONCLUIDA", concluidaEm: new Date() } });
    await prisma.atividadeEquipamento.create({ data: { id: "v1", atividadeId: "a1", equipamentoId: "eq1", feito: true } });
    await prisma.formularioTemplate.createMany({ data: [{ id: "f1", empresaId: "e1", nome: "Da visita" }, { id: "f2", empresaId: "e1", nome: "Do equipamento" }] });
    await prisma.formularioCampo.createMany({ data: [
      { id: "k1", formularioId: "f1", label: "Pergunta da visita", tipo: "TEXTO_CURTO", ordem: 0 },
      { id: "k2", formularioId: "f1", label: "Foto da visita", tipo: "FOTO", ordem: 1 },
      { id: "k3", formularioId: "f2", label: "Pergunta do equipamento", tipo: "TEXTO_CURTO", ordem: 0 },
    ] });
    await prisma.atividadeResposta.createMany({ data: [
      { id: "r1", atividadeId: "a1", formularioId: "f1", campoId: "k1", resposta: "RESPOSTA-DA-VISITA" },
      { id: "r2", atividadeId: "a1", formularioId: "f1", campoId: "k2", arquivoUrl: PNG },
    ] });
    await prisma.respostaFormularioEquipamento.create({ data: { id: "r3", empresaId: "e1", atividadeId: "a1", equipamentoId: "eq1", formularioId: "f2", campoId: "k3", resposta: "RESPOSTA-DO-EQUIPAMENTO" } });
    await prisma.relatorioOs.create({ data: { empresaId: "e1", ordemServicoId: "o1", numero: "R-1", escopo: "GERAL", mesReferencia: 12, anoReferencia: 2026, tokenPublico: TOKEN } });
  }, 240_000);

  afterAll(async () => {
    await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`).catch(() => {});
    await prisma?.$disconnect();
  });

  it("Público: as duas respostas saem no relatório e no link, e a foto é servida", async () => {
    await visibilidade("PUBLICO");
    for (const r of await relatorios()) { expect(r).toContain("RESPOSTA-DA-VISITA"); expect(r).toContain("RESPOSTA-DO-EQUIPAMENTO"); }
    expect(await foto()).toBe(200);
  });

  it("Interno: nenhuma resposta sai, a foto dá 404, e a aba da OS mostra tudo como Interno", async () => {
    await visibilidade("INTERNO");
    for (const r of await relatorios()) { expect(r).not.toContain("RESPOSTA-DA-VISITA"); expect(r).not.toContain("RESPOSTA-DO-EQUIPAMENTO"); }
    expect(await foto()).toBe(404);
    const { formulariosDaOs } = await import("@/lib/os/formularios-server");
    const cards = (await formulariosDaOs("e1", "o1")).filter((f) => f.origem !== "checklist");
    expect(cards.map((c) => [c.chave, c.privado, !!c.interno]).sort()).toEqual([["fat:a1:f1", true, true], ["feq:a1:eq1:f2", true, true]]);
    expect(cards.flatMap((c) => c.perguntas.map((p) => p.resposta))).toContain("RESPOSTA-DA-VISITA");
  });

  it("de volta a Público: só o card marcado Privado na OS fica de fora", async () => {
    await visibilidade("PUBLICO");
    await prisma.osFormularioEstado.create({ data: { empresaId: "e1", ordemServicoId: "o1", chave: "fat:a1:f1", privado: true } });
    for (const r of await relatorios()) { expect(r).not.toContain("RESPOSTA-DA-VISITA"); expect(r).toContain("RESPOSTA-DO-EQUIPAMENTO"); }
  });

  it("falha ao ler o que é privado: o relatório não sai; sem a tabela do estado, segue", async () => {
    const { chavesPrivadas } = await import("@/lib/relatorio-os/privados-server");
    const espia = vi.spyOn(prisma.osFormularioEstado, "findMany").mockRejectedValueOnce(new Error("conexão caiu"));
    await expect(chavesPrivadas("o1", "e1")).rejects.toThrow("conexão caiu");
    espia.mockRejectedValueOnce(Object.assign(new Error("sem tabela"), { code: "P2021" }));
    expect([...(await chavesPrivadas("o1", "e1"))]).toEqual([]);
    espia.mockRestore();
  });
});
