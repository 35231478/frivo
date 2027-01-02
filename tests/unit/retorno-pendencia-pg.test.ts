/**
 * Retorno programado (PR 3 de 4): a pendência "Confirmar manutenção" e as ações, com PostgreSQL real.
 *  - entra o retorno em aberto com a data até hoje + os dias de aviso (padrão 30); o atrasado também; nunca o fechado,
 *    o de cliente com contrato ativo nem o de outra empresa;
 *  - a lista traz local, equipamentos, serviço, última visita (OS concluída, com o valor), contato e a mensagem pronta;
 *  - Adiar guarda a primeira data; Cliente desistiu fecha com o motivo e, se pedir, cria o retorno do próximo ciclo;
 *  - Cliente confirmou: a Nova OS vem preenchida e, ao salvar, o retorno fica Confirmado e ligado à OS;
 *  - sem Retorno › gerenciar ou com o módulo desligado: 403, e a OS criada não mexe no retorno.
 *
 *   PG_TESTE_URL=postgresql://postgres:postgres@localhost:5432/postgres npx vitest run tests/unit/retorno-pendencia-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { permissoesTotais, type Permissoes } from "@/lib/permissoes";
import { MSG_DATA_PASSADA, MSG_RETORNO_FECHADO, MSG_RETORNO_NAO_ENCONTRADO, dataDoRetorno, somarDias } from "@/lib/retornos/regras";
import { dataISO, hojeISO } from "@/lib/pmoc";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_retorno_pendencia_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: () => {} }));
const logar = (permissoes: Permissoes = permissoesTotais(), empresaId = "e1") => {
  sessao.atual = { user: { id: empresaId === "e1" ? "uA" : "uB", name: "Ana", email: "a@x.test", empresaId, role: "OPERADOR", permissoes, tecnicoId: null } };
};
const semGerenciar = () => {
  const p = permissoesTotais() as any;
  p.retornos = { ...p.retornos, gerenciar: false };
  return p as Permissoes;
};

vi.setConfig({ testTimeout: 60_000 });

describe.skipIf(!URL_PG)("Retorno programado: pendência Confirmar manutenção (PostgreSQL real)", () => {
  let prisma: any;
  let servidor: typeof import("@/lib/retornos/pendencia-server");
  let lista: typeof import("@/app/api/retornos/a-confirmar/route");
  let adiar: typeof import("@/app/api/retornos/[id]/adiar/route");
  let desistir: typeof import("@/app/api/retornos/[id]/desistir/route");
  let preencher: typeof import("@/app/api/retornos/[id]/preenchimento/route");
  let ordens: typeof import("@/app/api/ordens/route");
  let modulos: typeof import("@/lib/modulos/servidor");
  const hoje = hojeISO();
  const dia = (iso: string) => new Date(`${iso}T00:00:00.000Z`);

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe",
    });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    servidor = await import("@/lib/retornos/pendencia-server");
    lista = await import("@/app/api/retornos/a-confirmar/route");
    adiar = await import("@/app/api/retornos/[id]/adiar/route");
    desistir = await import("@/app/api/retornos/[id]/desistir/route");
    preencher = await import("@/app/api/retornos/[id]/preenchimento/route");
    ordens = await import("@/app/api/ordens/route");
    modulos = await import("@/lib/modulos/servidor");

    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Clima Fictício", nomeFantasia: "Clima", cnpj: "12.345.678/0001-90", email: "e@x.test" },
      { id: "e2", nome: "Outra Fictícia", cnpj: "98.765.432/0001-10", email: "o@x.test" },
    ] });
    await prisma.usuario.createMany({ data: [
      { id: "uA", empresaId: "e1", nome: "Ana (fictícia)", email: "ana@exemplo.com", senha: "x" },
      { id: "uB", empresaId: "e2", nome: "Beto (fictício)", email: "beto@exemplo.com", senha: "x" },
    ] });
    await prisma.cliente.createMany({ data: [
      { id: "c1", empresaId: "e1", nome: "Marina Souza (fictícia)", cpfCnpj: "000.000.001-00", celular: "11900000001" },
      { id: "c2", empresaId: "e1", nome: "Condomínio Aurora (fictício)", cpfCnpj: "00.000.000/0002-00" },
      { id: "c3", empresaId: "e1", nome: "Padaria Sol (fictícia)", cpfCnpj: "00.000.000/0003-00", email: "sol@exemplo.com" },
      { id: "cOutra", empresaId: "e2", nome: "Cliente de outra (fictício)", cpfCnpj: "00.000.000/0009-00" },
    ] });
    await prisma.contatoCliente.createMany({ data: [
      { empresaId: "e1", clienteId: "c1", nome: "Marina Souza", whatsapp: "11988887777", email: "marina@exemplo.com", principal: true },
      { empresaId: "e1", clienteId: "c1", nome: "Zé Portaria", telefone: "1133334444" },
    ] });
    await prisma.unidade.createMany({ data: [
      { id: "un1", empresaId: "e1", clienteId: "c1", nome: "Casa", logradouro: "Rua das Acácias", numero: "120", cidade: "São Paulo", estado: "SP" },
      { id: "unC2", empresaId: "e1", clienteId: "c2", nome: "Torre A" },
      { id: "unC3", empresaId: "e1", clienteId: "c3", nome: "Loja" },
    ] });
    const eq = (id: string, nome: string, unidadeId: string) => ({ id, empresaId: "e1", unidadeId, tipo: "AR_CONDICIONADO_SPLIT", marca: "Marca", modelo: "M1", nome });
    await prisma.equipamento.createMany({ data: [eq("eqSala", "Split sala", "un1"), eq("eqQuarto", "Split quarto 1", "un1"), eq("eqLoja", "Split balcão", "unC3")] });
    await prisma.tecnico.create({ data: { id: "t1", empresaId: "e1", nome: "João Silva", cpf: "11122233344", telefone: "11999990000" } });
    await prisma.tipoOs.create({ data: { id: "tPrev", empresaId: "e1", nome: "Manutenção preventiva", colaboradoresCompetentes: { connect: { id: "t1" } } } });
    await prisma.contrato.create({ data: { id: "k1", empresaId: "e1", clienteId: "c2", numero: "CT-1", tipo: "MANUTENCAO_PREVENTIVA", status: "ATIVO", dataInicio: new Date("2026-01-01"), dataFim: new Date("2028-12-31") } });

    // A última visita da Casa: OS concluída com R$ 380
    await prisma.ordemServico.create({ data: { id: "osV", empresaId: "e1", numero: "OS-1188", clienteId: "c1", unidadeId: "un1", criadoPorId: "uA", descricao: "Preventiva", status: "CONCLUIDA", dataConclusao: new Date("2026-01-08T15:00:00.000Z") } });
    await prisma.osItemOrcamento.create({ data: { ordemServicoId: "osV", descricao: "Limpeza", quantidade: 2, valorUnitario: 190, valorTotal: 380 } });

    const ret = (id: string, empresaId: string, clienteId: string, data: string, extra: Record<string, unknown> = {}) => ({
      id, empresaId, clienteId, dataPrevista: dia(data), criadoPorNome: "Ana", ...extra,
    });
    await prisma.retornoProgramado.createMany({ data: [
      ret("rCasa", "e1", "c1", somarDias(hoje, 10), { unidadeId: "un1", tipoOsId: "tPrev", valorEstimado: 380 }),
      ret("rAtrasado", "e1", "c3", somarDias(hoje, -5), { unidadeId: "unC3", situacao: "ADIADO", dataOriginal: dia(somarDias(hoje, -40)) }),
      ret("rLonge", "e1", "c3", somarDias(hoje, 31), { unidadeId: "unC3" }),
      ret("rContrato", "e1", "c2", somarDias(hoje, 3), { unidadeId: "unC2" }),
      ret("rFechado", "e1", "c1", somarDias(hoje, 2), { situacao: "CONFIRMADO" }),
      ret("rOutra", "e2", "cOutra", somarDias(hoje, 2)),
    ] });
    await prisma.retornoProgramadoEquipamento.createMany({ data: [
      { retornoId: "rCasa", equipamentoId: "eqSala" }, { retornoId: "rCasa", equipamentoId: "eqQuarto" },
      { retornoId: "rLonge", equipamentoId: "eqLoja" },
    ] });
  }, 240_000);

  afterAll(async () => {
    await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await prisma?.$disconnect();
  });

  const ctx = (id: string) => ({ params: Promise.resolve({ id }) });
  const post = (url: string, corpo: unknown) => new NextRequest(`http://localhost${url}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) });
  const json = async (r: Response) => ({ status: r.status, json: await r.json() });
  const situacao = async (id: string) => (await prisma.retornoProgramado.findUnique({ where: { id } })) as any;

  it("conta só o em aberto dentro dos dias de aviso (o atrasado também), sem contrato e da empresa", async () => {
    expect(await servidor.contarRetornosAConfirmar("e1")).toEqual({ retornosAConfirmar: 2, retornoAConfirmarId: null });
    expect(await servidor.contarRetornosAConfirmar("e2")).toEqual({ retornosAConfirmar: 1, retornoAConfirmarId: "rOutra" });
    // 31 dias: entra com o aviso de 31
    await prisma.configuracao.create({ data: { empresaId: "e1", retornoAvisoDias: 31 } });
    expect((await servidor.contarRetornosAConfirmar("e1")).retornosAConfirmar).toBe(3);
    await prisma.configuracao.update({ where: { empresaId: "e1" }, data: { retornoAvisoDias: 30 } });
  });

  it("Início, Vence nos próximos dias: os da pendência que ainda não passaram da data, abrindo em Confirmar manutenção", async () => {
    const { dadosVencimentos } = await import("@/lib/dashboard/visao-geral-server");
    const { itens } = await dadosVencimentos("e1", new Set(["retornos"] as const));
    const aConfirmar = (await servidor.retornosAConfirmar("e1")).filter((r) => r.dataPrevista >= hoje);
    expect(aConfirmar.length).toBeGreaterThan(0);
    expect(itens.map((i) => [i.data, i.href])).toEqual(aConfirmar.map((r) => [r.dataPrevista, `/retornos/confirmar?id=${r.id}`]));
    expect((await dadosVencimentos("e1", new Set(["contratos"] as const))).itens.filter((i) => i.fonte === "retornos")).toEqual([]);
  });

  it("a lista traz o cartão do rascunho: local, equipamentos, serviço, última visita, contato e a mensagem pronta", async () => {
    logar();
    const r = await json(await lista.GET());
    expect(r.status).toBe(200);
    expect(r.json.retornos.map((x: any) => x.id)).toEqual(["rAtrasado", "rCasa"]);
    const casa = r.json.retornos[1];
    expect(casa).toMatchObject({
      dias: 10, servico: "Manutenção preventiva", equipamentos: ["Split quarto 1", "Split sala"], valorEstimado: 380,
      cliente: { id: "c1", nome: "Marina Souza (fictícia)" },
      local: { id: "un1", nome: "Casa", endereco: "Rua das Acácias, 120 · São Paulo/SP" },
      ultimaVisita: { osId: "osV", numero: "OS-1188", data: "2026-01-08", valor: 380 },
      contato: { nome: "Marina Souza", whatsapp: "11988887777", email: "marina@exemplo.com" },
    });
    expect(casa.mensagem).toContain("Marina");
    expect(casa.mensagem).toContain(somarDias(hoje, 10).split("-").reverse().join("/"));
    // Sem contato cadastrado: o do cliente; atrasado: dias negativos e a primeira data guardada
    expect(r.json.retornos[0]).toMatchObject({ dias: -5, contato: { nome: "Padaria Sol (fictícia)", whatsapp: null, email: "sol@exemplo.com" }, ultimaVisita: null });
    expect(r.json.retornos[0].dataOriginal).toBe(somarDias(hoje, -40));
  });

  it("sem Retorno › gerenciar ou com o módulo desligado: 403", async () => {
    logar(semGerenciar());
    expect((await lista.GET()).status).toBe(403);
    expect((await adiar.POST(post("/api/retornos/rCasa/adiar", { dataPrevista: somarDias(hoje, 40) }), ctx("rCasa"))).status).toBe(403);
    logar();
    await prisma.empresaModulo.create({ data: { empresaId: "e1", modulo: "retornos", ativo: false } });
    modulos.esquecerModulos("e1");
    expect((await lista.GET()).status).toBe(403);
    await prisma.empresaModulo.deleteMany({ where: { empresaId: "e1" } });
    modulos.esquecerModulos("e1");
  });

  it("Adiar: nova data, a primeira fica guardada (adiar de novo não a perde); data passada, outra empresa e fechado recusam", async () => {
    logar();
    const original = somarDias(hoje, 10);
    let r = await json(await adiar.POST(post("/api/retornos/rCasa/adiar", { dataPrevista: somarDias(hoje, -1) }), ctx("rCasa")));
    expect(r.status).toBe(400);
    expect(JSON.stringify(r.json)).toContain(MSG_DATA_PASSADA);
    r = await json(await adiar.POST(post("/api/retornos/rCasa/adiar", { dataPrevista: somarDias(hoje, 45), observacao: "Cliente viajando" }), ctx("rCasa")));
    expect(r).toEqual({ status: 200, json: { ok: true, dataPrevista: somarDias(hoje, 45) } });
    await adiar.POST(post("/api/retornos/rCasa/adiar", { dataPrevista: somarDias(hoje, 20) }), ctx("rCasa"));
    const casa = await situacao("rCasa");
    expect([casa.situacao, dataISO(casa.dataPrevista), dataISO(casa.dataOriginal), casa.observacao]).toEqual(["ADIADO", somarDias(hoje, 20), original, "Cliente viajando"]);
    expect((await adiar.POST(post("/api/retornos/rOutra/adiar", { dataPrevista: somarDias(hoje, 20) }), ctx("rOutra"))).status).toBe(404);
    r = await json(await adiar.POST(post("/api/retornos/rFechado/adiar", { dataPrevista: somarDias(hoje, 20) }), ctx("rFechado")));
    expect(r).toEqual({ status: 409, json: { erro: MSG_RETORNO_FECHADO } });
  });

  it("Cliente desistiu: pede o motivo; fecha; com 12 meses cria o retorno do próximo ciclo com o mesmo local e equipamentos", async () => {
    logar();
    expect((await desistir.POST(post("/api/retornos/rLonge/desistir", { motivo: "" }), ctx("rLonge"))).status).toBe(400);
    const r = await json(await desistir.POST(post("/api/retornos/rLonge/desistir", { motivo: "Vendeu o imóvel", avisarDeNovoEmMeses: 12 }), ctx("rLonge")));
    expect(r.status).toBe(200);
    expect(r.json.novaData).toBe(dataDoRetorno(somarDias(hoje, 31), 12));
    const velho = await situacao("rLonge");
    expect([velho.situacao, velho.motivo, velho.fechadoPorNome]).toEqual(["DESISTIU", "Vendeu o imóvel", "Ana"]);
    const novo = await prisma.retornoProgramado.findUnique({ where: { id: r.json.novoId }, include: { equipamentos: true } });
    expect([novo.situacao, novo.clienteId, novo.unidadeId, novo.equipamentos.map((e: any) => e.equipamentoId)]).toEqual(["PREVISTO", "c3", "unC3", ["eqLoja"]]);
    // Sem avisar de novo: só fecha; o atrasado conta a partir de hoje se avisar de novo
    const s = await json(await desistir.POST(post("/api/retornos/rAtrasado/desistir", { motivo: "Trocou de empresa", avisarDeNovoEmMeses: 6 }), ctx("rAtrasado")));
    expect(s.json.novaData).toBe(dataDoRetorno(hoje, 6));
    expect((await desistir.POST(post("/api/retornos/rAtrasado/desistir", { motivo: "De novo" }), ctx("rAtrasado"))).status).toBe(409);
  });

  it("Cliente confirmou: a Nova OS vem preenchida e, ao salvar, o retorno fica Confirmado e ligado à OS", async () => {
    logar();
    const p = await json(await preencher.GET(new NextRequest("http://localhost/api/retornos/rCasa/preenchimento"), ctx("rCasa")));
    expect(p.json).toMatchObject({ id: "rCasa", clienteId: "c1", unidadeId: "un1", tipoOsId: "tPrev", equipamentoIds: expect.arrayContaining(["eqSala", "eqQuarto"]) });
    expect(p.json.descricao).toContain("Manutenção preventiva programada");
    // O dia combinado vai junto: a visita nasce nele, não em hoje
    expect(p.json.dataPrevista).toBe((await situacao("rCasa")).dataPrevista.toISOString().slice(0, 10));
    expect((await preencher.GET(new NextRequest("http://localhost/x"), ctx("rFechado"))).status).toBe(409);
    expect((await json(await preencher.GET(new NextRequest("http://localhost/x"), ctx("rOutra")))).json).toEqual({ erro: MSG_RETORNO_NAO_ENCONTRADO });

    const corpo = (retornoId: string, clienteId = "c1") => ({
      clienteId, unidadeId: clienteId === "c1" ? "un1" : "unC3", descricao: p.json.descricao, prioridade: "NORMAL", retornoId,
      execucao: { tipoOsId: "tPrev", dataAgendada: null, semHorario: true, tecnicoIds: ["t1"], responsavelId: "t1" },
    });
    // Outro cliente: a OS é criada e o retorno fica como estava
    const outra = await json(await ordens.POST(post("/api/ordens", corpo("rCasa", "c3"))));
    expect(outra.status).toBe(201);
    expect((await situacao("rCasa")).situacao).toBe("ADIADO");
    // Sem a permissão: idem
    logar(semGerenciar());
    expect((await ordens.POST(post("/api/ordens", corpo("rCasa")))).status).toBe(201);
    expect((await situacao("rCasa")).situacao).toBe("ADIADO");
    logar();
    const os = await json(await ordens.POST(post("/api/ordens", corpo("rCasa"))));
    expect(os.status).toBe(201);
    const casa = await situacao("rCasa");
    expect([casa.situacao, casa.osGeradaId, casa.fechadoPorNome]).toEqual(["CONFIRMADO", os.json.id, "Ana"]);
    expect(await servidor.contarRetornosAConfirmar("e1")).toEqual({ retornosAConfirmar: 0, retornoAConfirmarId: null });
  });

  it("confirmar pelo orçamento: liga o orçamento; nunca confirma o fechado", async () => {
    await prisma.retornoProgramado.create({ data: { id: "rOrc", empresaId: "e1", clienteId: "c3", dataPrevista: dia(somarDias(hoje, 5)), criadoPorNome: "Ana" } });
    await prisma.orcamento.create({ data: { id: "orc1", empresaId: "e1", clienteId: "c3", codigo: "ORC-1", nome: "Manutenção", criadoPorId: "uA", tokenPublico: "tok-ficticio-1" } });
    expect(await servidor.confirmarRetorno("e1", "rOrc", { orcamentoId: "orc1", clienteId: "c3" }, "Ana")).toBe(true);
    expect((await situacao("rOrc")).orcamentoGeradoId).toBe("orc1");
    expect(await servidor.confirmarRetorno("e1", "rOrc", { orcamentoId: "orc1", clienteId: "c3" }, "Ana")).toBe(false);
  });
});
