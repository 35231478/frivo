/**
 * Velocidade: as Visitas da OS e o cartão do app perguntam só pelas linhas da própria visita. Antes, o `_count` fazia o
 * banco somar as tabelas inteiras (checklist, fotos, formulários), de todas as empresas, a cada OS aberta. PostgreSQL real:
 *  - cada um dos dez registros de execução tira a visita do "pendente"; material removido e registro de outra visita, não;
 *  - o cartão do app conta os equipamentos, os atendidos, os adicionais e as unidades ativas como antes;
 *  - nenhuma dessas leituras soma uma tabela inteira.
 *   PG_TESTE_URL="postgresql://…" npx vitest run tests/unit/contagem-da-os-pg
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { PrismaClient } from "@prisma/client";
import { URL_PG } from "../util/modulos-pg";

const SCHEMA = `teste_contagem_os_${process.pid}`, RAIZ = path.resolve(__dirname, "../..");
vi.setConfig({ testTimeout: 60_000 });
const AGORA = new Date("2027-01-05T12:00:00Z");

describe.skipIf(!URL_PG)("contagens da OS e do cartão do app (PostgreSQL real)", () => {
  let prisma: any, visitas: typeof import("@/lib/os/visitas-server"), dia: typeof import("@/lib/tecnico/dia");
  const consultas: string[] = [];

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=5`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    prisma = new PrismaClient({ datasources: { db: { url } }, log: [{ emit: "event", level: "query" }] });
    prisma.$on("query", (e: { query: string }) => consultas.push(e.query));
    (globalThis as any).prisma = prisma;
    visitas = await import("@/lib/os/visitas-server");
    dia = await import("@/lib/tecnico/dia");
    await prisma.empresa.create({ data: { id: "e1", nome: "Clima", cnpj: "1", email: "e1@conta.exemplo" } });
    await prisma.usuario.create({ data: { id: "u1", empresaId: "e1", nome: "Ana", email: "ana@conta.exemplo", senha: "x" } });
    await prisma.tecnico.create({ data: { id: "t1", empresaId: "e1", nome: "João", cpf: "1", telefone: "1" } });
    await prisma.cliente.createMany({ data: [{ id: "c1", empresaId: "e1", nome: "Duas unidades", cpfCnpj: "1" }, { id: "c2", empresaId: "e1", nome: "Uma ativa", cpfCnpj: "2" }] });
    await prisma.unidade.createMany({ data: [
      { id: "un1", empresaId: "e1", clienteId: "c1", nome: "Sede" }, { id: "un2", empresaId: "e1", clienteId: "c1", nome: "Filial" },
      { id: "un3", empresaId: "e1", clienteId: "c2", nome: "Sede" }, { id: "un4", empresaId: "e1", clienteId: "c2", nome: "Antiga", ativo: false },
    ] });
    await prisma.equipamento.createMany({ data: ["q1", "q2", "q3"].map((id) => ({ id, empresaId: "e1", unidadeId: "un1", tipo: "AR_CONDICIONADO_SPLIT", marca: "M", modelo: id, nome: id })) });
    await prisma.ordemServico.createMany({ data: ["os1", "os2"].map((id, i) => ({ id, empresaId: "e1", numero: id, clienteId: `c${i + 1}`, unidadeId: i ? "un3" : "un1", criadoPorId: "u1", descricao: "x" })) });
    await prisma.osPlanoVisitas.create({ data: { id: "pl1", empresaId: "e1", ordemServicoId: "os1", porDia: 3 } });
    const ativ = (id: string, ordemServicoId: string, extra: object = {}) => ({ id, empresaId: "e1", ordemServicoId, titulo: id, tecnicoId: "t1", dataAgendada: AGORA, ...extra });
    await prisma.atividadeOs.createMany({ data: [ativ("v1", "os1", { planoVisitasId: "pl1" }), ativ("v2", "os1", { planoVisitasId: "pl1" }), ativ("v3", "os2")] });
    await prisma.atividadeEquipamento.createMany({ data: [{ atividadeId: "v1", equipamentoId: "q1" }, { atividadeId: "v1", equipamentoId: "q2" }, { atividadeId: "v2", equipamentoId: "q3" }] });
    await prisma.formularioTemplate.create({ data: { id: "f1", empresaId: "e1", nome: "F" } });
    await prisma.formularioCampo.create({ data: { id: "cp1", formularioId: "f1", label: "P", tipo: "TEXTO_CURTO", ordem: 1 } });
    await prisma.tipoEquipamentoCustom.create({ data: { id: "te1", empresaId: "e1", nome: "Split" } });
    await prisma.checklistTipoItem.create({ data: { id: "i1", empresaId: "e1", tipoEquipamentoId: "te1", texto: "Filtro", ordem: 1 } });
  }, 180_000);
  afterAll(async () => {
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-w", "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });
  beforeEach(() => { consultas.length = 0; });

  const pendentes = async () => {
    const e = (await visitas.estadoDasVisitas("os1", "e1", AGORA))!;
    return e.visitas.filter((v) => v.pendente).map((v) => v.id).sort();
  };
  const daVisita = (x: object) => ({ empresaId: "e1", atividadeId: "v1", ...x });
  const REGISTROS: [string, string, () => Promise<unknown>][] = [
    ["resposta de formulário da visita", "atividadeResposta", () => prisma.atividadeResposta.create({ data: { atividadeId: "v1", campoId: "cp1", formularioId: "f1", resposta: "A" } })],
    ["resposta de formulário do equipamento", "respostaFormularioEquipamento", () => prisma.respostaFormularioEquipamento.create({ data: daVisita({ equipamentoId: "q1", formularioId: "f1", campoId: "cp1", resposta: "A", respondidoPorId: "t1" }) })],
    ["relatório", "relatorioOs", () => prisma.relatorioOs.create({ data: daVisita({ ordemServicoId: "os1", numero: "R1", mesReferencia: 1, anoReferencia: 2027, tokenPublico: "tk1" }) })],
    ["checklist", "checklistResposta", () => prisma.checklistResposta.create({ data: daVisita({ equipamentoId: "q1", itemId: "i1", status: "OK", textoItem: "Filtro", respondidoPorId: "u1" }) })],
    ["foto", "fotoAtendimento", () => prisma.fotoAtendimento.create({ data: daVisita({ equipamentoId: "q1", url: "/1.jpg" }) })],
    ["serviço adicional", "servicoAdicional", () => prisma.servicoAdicional.create({ data: daVisita({ ordemServicoId: "os1", descricao: "Dreno", criadoPorId: "u1" }) })],
    ["aviso ao cliente", "atividadeAviso", () => prisma.atividadeAviso.create({ data: daVisita({ evento: "A_CAMINHO", dia: new Date("2027-01-04"), registradoEm: new Date("2027-01-04T12:00:00Z"), usuarioId: "u1" }) })],
    ["material em campo", "atividadeMaterial", () => prisma.atividadeMaterial.create({ data: daVisita({ ordemServicoId: "os1", descricao: "Gás", clientId: "m1", unidade: "kg", quantidade: 1 }) })],
    ["despesa em campo", "despesaCampo", () => prisma.despesaCampo.create({ data: daVisita({ ordemServicoId: "os1", tecnicoId: "t1", usuarioId: "u1", clientId: "d1", categoria: "PEDAGIO", pagamento: "EMPRESA", descricao: "Pedágio", valor: 10, data: AGORA }) })],
    ["anexo", "osAnexo", () => prisma.osAnexo.create({ data: { atividadeId: "v1", ordemServicoId: "os1", nome: "a.jpg", tipo: "image/jpeg", tamanho: 1, conteudo: "x" } })],
  ];

  it.each(REGISTROS)("%s: a visita deixa de ser pendente, e a outra continua", async (_nome, modelo, criar) => {
    expect(await pendentes()).toEqual(["v1", "v2"]);
    await criar();
    expect(await pendentes()).toEqual(["v2"]);
    if (modelo === "atividadeMaterial") {
      await prisma.atividadeMaterial.updateMany({ where: { atividadeId: "v1" }, data: { removidoEm: AGORA } });
      expect(await pendentes()).toEqual(["v1", "v2"]);
    }
    await prisma[modelo].deleteMany({ where: { atividadeId: "v1" } });
    expect(await pendentes()).toEqual(["v1", "v2"]);
  });

  it("o cartão do app conta os equipamentos, os atendidos, os adicionais e as unidades ativas", async () => {
    await prisma.atividadeEquipamento.updateMany({ where: { atividadeId: "v1", equipamentoId: "q2" }, data: { feito: true } });
    await prisma.servicoAdicional.createMany({ data: ["A", "B", "C"].map((descricao) => daVisita({ ordemServicoId: "os1", descricao, criadoPorId: "u1" })) });
    const resumo = (c: any) => [c.atividadeId, c.equipamentos, c.atendidos, c.adicionais, c.variasUnidades];
    const esperado = [["v1", 2, 1, 3, true], ["v2", 1, 0, 0, true], ["v3", 0, 0, 0, false]];
    expect((await dia.meuDia("e1", "t1", AGORA)).atividades.map(resumo).sort()).toEqual(esperado);
    expect((await dia.agenda("e1", "t1", 14, AGORA)).flatMap((d) => d.atividades).map(resumo).sort()).toEqual(esperado);
    expect(resumo(await dia.cartaoDaAtividade("e1", "v1"))).toEqual(esperado[0]);
  });

  it("nenhuma leitura soma uma tabela inteira", async () => {
    await visitas.estadoDasVisitas("os1", "e1", AGORA);
    await dia.meuDia("e1", "t1", AGORA);
    await dia.agenda("e1", "t1", 14, AGORA);
    await new Promise((r) => setTimeout(r, 50));
    expect(consultas.length).toBeGreaterThan(20);
    // O `_count` do Prisma sai como LEFT JOIN (SELECT … GROUP BY) AS "aggr_selection_…", sem o filtro da visita
    expect(consultas.filter((q) => q.includes("aggr_selection"))).toEqual([]);
  });
});
