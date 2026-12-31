/**
 * Impressão da OS no PDF, de ponta a ponta: a configuração gravada pela rota da tela, o PDF baixado pela rota do link e o
 * PDF guardado no armazenamento (falso, na memória). Prova:
 *  - o que o PDF não trazia (valores, não atendidos, previstos, observações, formulário da atividade e veículo) sai ligado
 *    e some desligado; "Horários e duração" idem;
 *  - o relatório já emitido não muda ao salvar (31/12): aqui cada caso volta a ler a configuração, como o que ainda não saiu;
 *  - mudar uma opção invalida o PDF guardado e gera outro; salvar o mesmo reaproveita o guardado;
 *  - a configuração de uma empresa não muda o PDF da outra.
 *   PG_TESTE_URL=postgresql://postgres:postgres@localhost:5432/frivo_teste npx vitest run tests/unit/config-impressao-os-pdf-pg
 */
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { Prisma } from "@prisma/client";
import { permissoesTotais } from "@/lib/permissoes";
import { definirArmazenamento } from "@/lib/arquivos/armazenamento";
import { armazenamentoEmMemoria } from "@/lib/arquivos/memoria";
import { CONFIG_RELATORIO_PADRAO, type ConfigRelatorioOs, type SecaoRelatorioId } from "@/lib/relatorio-os/config";
import { textoDoPdf } from "./pmoc-pdf-util";

const sessao = vi.hoisted(() => ({ atual: null as unknown }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_impressao_pdf_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
vi.setConfig({ testTimeout: 180_000 });

describe.skipIf(!URL_PG)("Impressão da OS no PDF (PostgreSQL real)", () => {
  let prisma: any;
  const token = async (os: string) => (await prisma.relatorioOs.findFirst({ where: { ordemServicoId: os, escopo: "GERAL" }, select: { tokenPublico: true } })).tokenPublico as string;
  async function pdf(os: string, extra = "") {
    const mod = await import("@/app/(publico)/relatorio/os/[token]/pdf/route");
    const t = await token(os);
    return mod.GET(new NextRequest(`http://localhost/relatorio/os/${t}/pdf${extra}`), { params: Promise.resolve({ token: t }) });
  }
  const texto = async (os = "os1") => (await textoDoPdf(new Uint8Array(await (await pdf(os)).arrayBuffer()))).replace(/\u00a0/g, " ").replace(/Emitido em [^\n]*/g, ""); // sem a hora da emissão, que muda a cada rodada
  const guardado = async (os = "os1") => (await (await pdf(os, "?etapa=estado")).json()).guardado as boolean;
  /** Salva pela rota da tela: o padrão com as seções pedidas ligadas ou desligadas */
  async function salvar(ligar: Partial<Record<SecaoRelatorioId, boolean>>, e = "e1", emitido = false) {
    sessao.atual = { user: { id: `u${e}`, empresaId: e, name: "Ana", permissoes: permissoesTotais(), perfilNome: "Teste" } };
    const { PUT } = await import("@/app/api/configuracoes/impressao-os/route");
    const corpo = { ...CONFIG_RELATORIO_PADRAO } as ConfigRelatorioOs;
    for (const [id, v] of Object.entries(ligar)) corpo[id as SecaoRelatorioId] = { ativo: v!, cliente: v! };
    const r = await PUT(new NextRequest("http://localhost/api/configuracoes/impressao-os", { method: "PUT", body: JSON.stringify(corpo) }));
    expect(r.status).toBe(200);
    if (!emitido) await semFoto(e);
  }
  /** O relatório sem a configuração guardada (o de antes dos modelos): segue a da empresa */
  const semFoto = (e: string) => prisma.relatorioOs.updateMany({ where: { empresaId: e }, data: { modeloAplicado: Prisma.DbNull } });

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    const dia = (h: number) => new Date(Date.UTC(2026, 11, 19, h));
    for (const [n, e] of [["1", "e1"], ["2", "e2"]]) {
      await prisma.empresa.create({ data: { id: e, nome: `Clima ${e}`, cnpj: `12.345.678/000${n}-90`, email: `${e}@x.com` } });
      await prisma.configuracao.create({ data: { empresaId: e } });
      await prisma.usuario.create({ data: { id: `u${e}`, empresaId: e, nome: "Ana", email: `ana@${e}.com`, senha: "x" } });
      await prisma.tecnico.create({ data: { id: `t${e}`, empresaId: e, nome: "Rafael Moura", cpf: e, telefone: "1", email: `rafael@${e}.com` } });
      await prisma.cliente.create({ data: { id: `c${e}`, empresaId: e, nome: "Colégio Exemplo", cpfCnpj: `1234567800019${n}` } });
      await prisma.unidade.create({ data: { id: `un${e}`, empresaId: e, clienteId: `c${e}`, nome: "Bloco A" } });
      await prisma.veiculo.create({ data: { id: `v${e}`, empresaId: e, placa: "ABC1D23", marca: "Fiat", modelo: "Fiorino" } });
      const eq = (id: string, nome: string) => ({ id, empresaId: e, unidadeId: `un${e}`, tipo: "AR_CONDICIONADO_SPLIT", marca: "Daikin", modelo: "FTXS", nome });
      await prisma.equipamento.createMany({ data: [eq(`qa${n}`, "Split sala 1"), eq(`qb${n}`, "Split do depósito")] });
      await prisma.ordemServico.create({ data: {
        id: `os${n}`, empresaId: e, numero: "OS-1287", clienteId: `c${e}`, unidadeId: `un${e}`, criadoPorId: `u${e}`, descricao: "Preventiva", status: "CONCLUIDA", observacoes: "Acesso pela rua de trás.", quantidadePrevista: 5,
        itensOrcamento: { create: [{ descricao: "Limpeza", quantidade: 1, valorUnitario: 1000, valorTotal: 1000 }, { descricao: "Filtro", tipo: "PRODUTO", quantidade: 1, valorUnitario: 250.5, valorTotal: 250.5 }] },
      } });
      await prisma.atividadeOs.create({ data: { id: `a${n}`, empresaId: e, ordemServicoId: `os${n}`, titulo: "Visita mensal", tecnicoId: `t${e}`, veiculoId: `v${e}`, status: "CONCLUIDA", criadoEm: dia(11), iniciadaEm: dia(12), concluidaEm: dia(14) } });
      await prisma.atividadeEquipamento.createMany({ data: [{ atividadeId: `a${n}`, equipamentoId: `qa${n}`, feito: true, feitoEm: dia(13) }, { atividadeId: `a${n}`, equipamentoId: `qb${n}`, feito: false }] });
      await prisma.formularioTemplate.create({ data: { id: `f${n}`, empresaId: e, nome: "Abertura da visita", campos: { create: [{ id: `k${n}b`, label: "Segunda pergunta", tipo: "TEXTO_CURTO", ordem: 2 }, { id: `k${n}a`, label: "Primeira pergunta", tipo: "TEXTO_CURTO", ordem: 1 }] } } });
      await prisma.atividadeResposta.createMany({ data: [{ atividadeId: `a${n}`, campoId: `k${n}b`, formularioId: `f${n}`, resposta: "Área isolada" }, { atividadeId: `a${n}`, campoId: `k${n}a`, formularioId: `f${n}`, resposta: "Portaria avisada" }] });
      const { gerarRelatoriosDaOs } = await import("@/lib/relatorio-server");
      await gerarRelatoriosDaOs(`os${n}`, e);
      await semFoto(e);
    }
  }, 300_000);
  afterEach(() => definirArmazenamento(undefined));
  afterAll(async () => {
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`]);
  });

  /** O que cada seção escreve no PDF desta OS */
  const CASOS: [SecaoRelatorioId, string[]][] = [
    ["totais", ["Valores da OS", "R$ 1.000,00", "R$ 250,50", "R$ 1.250,50"]],
    ["naoAtendidos", ["Equipamentos não atendidos (1)", "Split do depósito"]],
    ["previstoVinculado", ["Equipamentos: Previstos 5, vinculados 2"]],
    ["observacoes", ["Observações", "Acesso pela rua de trás."]],
    ["checklistGeral", ["Formulário da atividade", "ABERTURA DA VISITA", "Portaria avisada", "Área isolada"]],
    ["equipe", ["ABC1D23"]],
    ["tempos", ["INÍCIO", "09:00", "TEMPO EM SERVIÇO"]],
    ["clienteLocal", ["Colégio Exemplo", "Bloco A"]],
  ];

  it.each(CASOS)("%s: ligada na tela, sai no PDF; desligada, não", async (id, trechos) => {
    await salvar({ [id]: true });
    const com = (await texto()).toLowerCase();
    for (const s of trechos) expect(com.includes(s.toLowerCase()), `ligada: ${s}`).toBe(true);
    await salvar({ [id]: false });
    const sem = (await texto()).toLowerCase();
    for (const s of trechos) expect(sem.includes(s.toLowerCase()), `desligada: ${s}`).toBe(false);
  });

  it("as perguntas do formulário saem na ordem dele", async () => {
    await salvar({ checklistGeral: true });
    const t = await texto();
    expect(t.indexOf("Primeira pergunta")).toBeLessThan(t.indexOf("Segunda pergunta"));
  });

  it("empresa que nunca salvou a tela: o PDF segue com as horas da visita", async () => {
    await prisma.configuracao.update({ where: { empresaId: "e2" }, data: { relatorioOsConfig: null } });
    expect(await texto("os2")).toContain("09:00");
  });

  it("empresa que nunca salvou a tela, ou nova só com os horários: o PDF segue sem valores; salvou, vale a escolha", async () => {
    const gravar = (v: unknown) => prisma.configuracao.update({ where: { empresaId: "e2" }, data: { relatorioOsConfig: v } });
    for (const nunca of [null, {}, { tempos: { ativo: true, cliente: true } }]) {
      await gravar(nunca);
      const t = await texto("os2");
      for (const s of ["Valores da OS", "ABC1D23"]) expect(t, `${JSON.stringify(nunca)}: ${s}`).not.toContain(s);
    }
    // salva antes de existir a seção Valores: as outras valem, e os valores seguem fora
    const { totais: _t, ...semValores } = CONFIG_RELATORIO_PADRAO;
    await gravar(semValores);
    expect(await texto("os2")).toContain("ABC1D23");
    expect(await texto("os2")).not.toContain("Valores da OS");
    await salvar({ totais: true }, "e2");
    expect(await texto("os2")).toContain("Valores da OS");
    await salvar({ totais: false }, "e2");
    expect(await texto("os2")).not.toContain("Valores da OS");
    await salvar({ totais: true }, "e2");
  });

  it("formulário Interno não sai no PDF do cliente, nem com a seção ligada; Público volta a sair", async () => {
    await salvar({ checklistGeral: true });
    await prisma.formularioTemplate.update({ where: { id: "f1" }, data: { visibilidade: "INTERNO" } });
    const interno = await texto();
    for (const s of ["Primeira pergunta", "Segunda pergunta", "Área isolada"]) expect(interno, s).not.toContain(s);
    await prisma.formularioTemplate.update({ where: { id: "f1" }, data: { visibilidade: "PUBLICO" } });
    expect(await texto()).toContain("Área isolada");
  });

  it("o relatório já emitido não muda: salvar outra configuração vale só para os próximos", async () => {
    await salvar({ totais: true });
    await salvar({ totais: false }, "e1", true);
    expect(await texto("os1")).toContain("Valores da OS");
    await semFoto("e1");
    expect(await texto("os1")).not.toContain("Valores da OS");
  });

  it("mudar a opção refaz o PDF guardado; salvar o mesmo reaproveita; a outra empresa não muda", async () => {
    await salvar({ totais: true }, "e2");
    const m = armazenamentoEmMemoria();
    definirArmazenamento(m);
    await salvar({ totais: true });
    await texto("os1"); await texto("os2");
    expect([await guardado("os1"), await guardado("os2")]).toEqual([true, true]);
    await salvar({ totais: true });
    expect(await guardado("os1")).toBe(true);
    await salvar({ totais: false });
    expect([await guardado("os1"), await guardado("os2")]).toEqual([false, true]);
    expect(await texto("os1")).not.toContain("Valores da OS");
    expect(await texto("os2")).toContain("Valores da OS");
    expect(await guardado("os1")).toBe(true);
    expect(m.arquivos.size).toBe(2); // o anterior apagado, nenhum órfão
  });
});
