/**
 * O formulário vinculado ao TIPO DE OS, com o Prisma real num PostgreSQL real: uma vez por atividade, sem equipamento.
 *  - Configurações: vincular, obrigações, repetido (409), desvincular, histórico, outra empresa (404/400) e permissão;
 *  - iniciar: a chegada fica registrada e a atividade só começa depois das respostas (pela fila do app e pelo escritório);
 *  - impedir: "Encerrar sem concluir" espera o formulário;
 *  - concluir: trava com e sem equipamento exigido; a resposta sai na aba Formulários, no relatório e no modelo novo;
 *  - o vínculo novo não liga o modelo novo na empresa que ainda usa as tabelas de antes.
 *   PG_TESTE_URL="postgresql://frivo:frivo@localhost:5432/frivo_qa" npx vitest run tests/unit/formulario-tipo-os-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import path from "node:path";
import { NextRequest } from "next/server";
import { permissoesTotais, permissoesVazias, type Permissoes } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_form_tipo_os_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.setConfig({ testTimeout: 60_000 });
const logar = (empresaId = "e1", permissoes: Permissoes = permissoesTotais()) => {
  sessao.atual = { user: { id: empresaId === "e1" ? "uA" : "uB", name: "Ana", email: "ana@ficticio.test", empresaId, role: "OPERADOR", permissoes } };
};

describe.skipIf(!URL_PG)("formulário do tipo de OS (PostgreSQL real)", () => {
  let prisma: any;
  let processarLote: typeof import("@/lib/tecnico/sync").processarLote;
  const tecnico = { empresaId: "e1", usuarioId: "uT", escopo: { restrito: true, tecnicoId: "t1" } };
  const op = (tipo: string, atividadeId: string, dados?: unknown) => ({ id: randomUUID(), tipo, atividadeId, em: new Date().toISOString(), ...(dados !== undefined && { dados }) });
  const lote = (...ops: unknown[]) => processarLote(tecnico as never, ops, { agoraAparelho: new Date().toISOString() });
  const responder = (a: string, campoId: string, resposta: string, formularioId = "f1") => op("formularioAtividade", a, { formularioId, campoId, resposta });
  const status = async (id: string) => (await prisma.atividadeOs.findUnique({ where: { id }, select: { status: true } })).status;
  const chamar = async (modulo: () => Promise<any>, metodo: string, params: Record<string, string>, corpo?: unknown) => {
    const m = await modulo();
    const r = await m[metodo](new NextRequest("http://localhost/x", { method: metodo, ...(corpo !== undefined && { headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) }) }), { params: Promise.resolve(params) });
    return { status: r.status, json: await r.json() };
  };
  const cfg = () => import("@/app/api/formularios/[id]/tipos-os/route");
  const cfgItem = () => import("@/app/api/formularios/[id]/tipos-os/[vinculoId]/route");
  const execForm = () => import("@/app/api/ordens/[id]/atividades/[atividadeId]/execucao/formulario/route");
  const atividade = () => import("@/app/api/ordens/[id]/atividades/[atividadeId]/route");
  let vinculoId = "";
  const obrigar = (f: Record<string, boolean>) => prisma.formularioVinculo.update({ where: { id: vinculoId }, data: { obrigatorioIniciar: false, obrigatorioConcluir: false, obrigatorioImpedir: false, ...f } });

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    ({ processarLote } = await import("@/lib/tecnico/sync"));
    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Refrigeração Teste (fictícia)", cnpj: "45.723.174/0001-10", email: "e1@ficticio.test" },
      { id: "e2", nome: "Outra (fictícia)", cnpj: "98.765.432/0001-10", email: "e2@ficticio.test" },
    ] });
    await prisma.usuario.createMany({ data: [
      { id: "uA", empresaId: "e1", nome: "Ana do escritório", email: "ua@ficticio.test", senha: "x" },
      { id: "uB", empresaId: "e2", nome: "Bia", email: "ub@ficticio.test", senha: "x" },
      { id: "uT", empresaId: "e1", nome: "João", email: "ut@ficticio.test", senha: "x", role: "TECNICO" },
    ] });
    await prisma.tecnico.create({ data: { id: "t1", empresaId: "e1", nome: "João Teste", cpf: "1", telefone: "1", email: "ut@ficticio.test" } });
    await prisma.cliente.create({ data: { id: "c1", empresaId: "e1", nome: "Cliente Teste", cpfCnpj: "1" } });
    await prisma.unidade.create({ data: { id: "un1", empresaId: "e1", clienteId: "c1", nome: "Matriz" } });
    await prisma.tipoOs.createMany({ data: [
      { id: "tosI", empresaId: "e1", nome: "Instalação", exigeEquipamento: false }, { id: "tosE", empresaId: "e1", nome: "Corretiva" }, { id: "tosB", empresaId: "e2", nome: "Instalação" },
    ] });
    await prisma.ordemServico.create({ data: { id: "o1", empresaId: "e1", numero: "OS-1", clienteId: "c1", unidadeId: "un1", criadoPorId: "uA", descricao: "x" } });
    const at = (id: string, tipoOsId: string, st = "AGENDADA") => ({ id, empresaId: "e1", ordemServicoId: "o1", tecnicoId: "t1", titulo: `Serviço ${id}`, tipoOsId, status: st, dataAgendada: new Date() });
    await prisma.atividadeOs.createMany({ data: [at("aApp", "tosI"), at("aEsc", "tosI"), at("aImp", "tosI", "EM_ANDAMENTO"), at("aEq", "tosE", "EM_ANDAMENTO"), at("aOutro", "tosE")] });
    await prisma.formularioTemplate.createMany({ data: [{ id: "f1", empresaId: "e1", nome: "Laudo (fictício)" }, { id: "f2", empresaId: "e1", nome: "Interno (fictício)", visibilidade: "INTERNO" }] });
    await prisma.formularioCampo.createMany({ data: [
      { id: "k1", formularioId: "f1", label: "Instalação conforme?", tipo: "SIM_NAO", obrigatorio: true, ordem: 0 },
      { id: "k2", formularioId: "f1", label: "Pressão de teste", tipo: "TEXTO_CURTO", obrigatorio: true, ordem: 1 },
      { id: "k3", formularioId: "f1", label: "Observação", tipo: "TEXTO_CURTO", obrigatorio: false, ordem: 2 },
      { id: "m1", formularioId: "f2", label: "Nota interna", tipo: "TEXTO_CURTO", obrigatorio: false, ordem: 0 },
    ] });
    logar();
  }, 180_000);
  afterAll(async () => {
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-w", "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  it("Configurações: vincula, recusa o repetido, liga as obrigações e guarda no histórico; outra empresa e sem permissão, não", async () => {
    const criado = await chamar(cfg, "POST", { id: "f1" }, { tipoOsId: "tosI" });
    expect(criado).toMatchObject({ status: 201, json: { tipoOs: { nome: "Instalação" }, obrigatorioIniciar: false, obrigatorioConcluir: false, obrigatorioImpedir: false } });
    vinculoId = criado.json.id;
    expect((await chamar(cfg, "POST", { id: "f1" }, { tipoOsId: "tosI" })).status).toBe(409);
    expect((await chamar(cfg, "POST", { id: "f1" }, { tipoOsId: "tosB" })).status).toBe(400);
    expect((await chamar(cfgItem, "PUT", { id: "f1", vinculoId }, { obrigatorioIniciar: true })).json).toMatchObject({ obrigatorioIniciar: true, obrigatorioConcluir: false });
    expect((await chamar(cfg, "GET", { id: "f1" })).json).toHaveLength(1);
    logar("e2");
    expect((await chamar(cfg, "GET", { id: "f1" })).status).toBe(404);
    expect((await chamar(cfgItem, "PUT", { id: "f1", vinculoId }, { obrigatorioIniciar: false })).status).toBe(404);
    expect((await chamar(cfgItem, "DELETE", { id: "f1", vinculoId })).status).toBe(404);
    logar("e1", permissoesVazias());
    expect((await chamar(cfg, "POST", { id: "f1" }, { tipoOsId: "tosE" })).status).toBe(403);
    logar();
    const h = await prisma.formularioHistorico.findMany({ where: { formularioId: "f1" }, orderBy: { criadoEm: "asc" }, select: { descricao: true, depois: true } });
    expect(h.map((x: any) => x.descricao)).toEqual(["vinculou o tipo de OS Instalação", "alterou o vínculo do tipo de OS Instalação"]);
    expect(h[1].depois).toContain("Obrigatório ao iniciar: Sim");
    // O vínculo novo não liga o modelo novo sozinho
    expect(await (await import("@/lib/formularios/modelo-novo")).modeloNovoAtivo("e1")).toBe(false);
    // daqui em diante, a cópia para o modelo novo já rodou nesta empresa
    await prisma.formularioTemplate.update({ where: { id: "f2" }, data: { origemLegado: "formulario_templates:f2" } });
  });

  it("iniciar pelo app: a chegada não começa a atividade; o início vem depois das respostas", async () => {
    expect((await lote(op("avisoCliente", "aApp", { evento: "CHEGOU" })))[0]).toMatchObject({ ok: true });
    expect(await status("aApp")).toBe("AGENDADA");
    const r = await lote(responder("aApp", "k1", "Sim"), responder("aApp", "k2", "550 psi"), op("iniciar", "aApp"));
    expect(r.map((x) => x.ok)).toEqual([true, true, true]);
    expect(await status("aApp")).toBe("EM_ANDAMENTO");
    const g = await prisma.atividadeResposta.findMany({ where: { atividadeId: "aApp" }, select: { resposta: true, respondidoPorId: true, respondidoEm: true } });
    expect(g).toHaveLength(2);
    expect(g.every((x: any) => x.respondidoPorId === "uT" && x.respondidoEm)).toBe(true);
    // a pergunta de um formulário que não é deste tipo de OS é recusada
    expect((await lote(responder("aOutro", "k1", "Sim")))[0].ok).toBe(false);
  });

  it("iniciar pelo escritório: recusa dizendo o que falta; respondido, começa", async () => {
    const recusa = await chamar(atividade, "PUT", { id: "o1", atividadeId: "aEsc" }, { status: "EM_ANDAMENTO" });
    expect(recusa).toMatchObject({ status: 422, json: { faltaFormulario: true } });
    expect(recusa.json.erro).toBe("Para iniciar, falta: formulário “Laudo (fictício)”: “Instalação conforme?”, “Pressão de teste”.");
    for (const [campoId, resposta] of [["k1", "Sim"], ["k2", "600 psi"]]) expect((await chamar(execForm, "PUT", { id: "o1", atividadeId: "aEsc" }, { formularioId: "f1", campoId, resposta })).status).toBe(200);
    expect((await chamar(atividade, "PUT", { id: "o1", atividadeId: "aEsc" }, { status: "EM_ANDAMENTO" })).status).toBe(200);
    logar("e2");
    expect((await chamar(execForm, "PUT", { id: "o1", atividadeId: "aEsc" }, { formularioId: "f1", campoId: "k1", resposta: "Não" })).status).toBe(404);
    logar();
  });

  it("impedir: encerrar sem concluir espera o formulário", async () => {
    await obrigar({ obrigatorioImpedir: true });
    const pausa = randomUUID();
    expect((await lote(op("pausar", "aImp", { clientId: pausa, motivoId: null, motivo: "Falta de peça", impedimento: true })))[0]).toMatchObject({ ok: true });
    const [r] = await lote(op("naoConcluida", "aImp", { pausaClientId: pausa }));
    expect(r.ok).toBe(false);
    expect(JSON.stringify(r)).toContain("Para encerrar sem concluir, falta: formulário");
    const fim = await lote(responder("aImp", "k1", "Não"), responder("aImp", "k2", "0"), op("naoConcluida", "aImp", { pausaClientId: pausa }));
    expect(fim.map((x) => x.ok)).toEqual([true, true, true]);
  });

  it("concluir: trava sem equipamento exigido; respondido, conclui; a aba, o relatório e o modelo novo têm a resposta", async () => {
    await obrigar({ obrigatorioConcluir: true });
    await prisma.formularioVinculo.create({ data: { empresaId: "e1", formularioId: "f2", alvo: "TIPO_OS", tipoOsId: "tosI" } });
    await prisma.atividadeResposta.deleteMany({ where: { atividadeId: "aEsc", campoId: "k2" } });
    const { formulariosDaOs, contarFormulariosDaOs } = await import("@/lib/os/formularios-server");
    const antes = await formulariosDaOs("e1", "o1");
    expect(antes.length).toBe(await contarFormulariosDaOs("e1", "o1"));
    const cartao = antes.find((f) => f.chave === "fat:aEsc:f1")!;
    expect(cartao).toMatchObject({ situacao: "EM_ANDAMENTO", editavel: true, equipamentoId: null, respondido: { nome: "Ana do escritório" } });
    expect(cartao.perguntas).toHaveLength(3);
    expect(antes.find((f) => f.chave === "fat:aEsc:f2")).toMatchObject({ situacao: "NAO_RESPONDIDO", interno: true });

    const recusa = await chamar(atividade, "PUT", { id: "o1", atividadeId: "aEsc" }, { status: "CONCLUIDA" });
    expect(recusa).toMatchObject({ status: 422, json: { formularios: [{ formularioId: "f1", campos: ["Pressão de teste"] }] } });
    // responde pela aba Formulários
    const salvar = () => import("@/app/api/ordens/[id]/formularios/respostas/route");
    expect(await chamar(salvar, "PUT", { id: "o1" }, { chave: "fat:aEsc:f1", respostas: [{ id: "k2", resposta: "610 psi" }] })).toMatchObject({ status: 200, json: { salvas: 1 } });
    expect(await chamar(salvar, "PUT", { id: "o1" }, { chave: "fat:aEsc:f2", respostas: [{ id: "m1", resposta: "segredo" }] })).toMatchObject({ status: 200 });
    expect((await chamar(atividade, "PUT", { id: "o1", atividadeId: "aEsc" }, { status: "CONCLUIDA" })).status).toBe(200);
    expect(await status("aEsc")).toBe("CONCLUIDA");
    // a pergunta opcional ficou em branco: o cartão segue Em andamento (regra de todos os formulários), sem travar a conclusão
    expect((await formulariosDaOs("e1", "o1")).find((f) => f.chave === "fat:aEsc:f1")).toMatchObject({ situacao: "EM_ANDAMENTO", editavel: false });

    const { formulariosLidosDaOs } = await import("@/lib/formularios/relatorio");
    const lidos = (await formulariosLidosDaOs("o1", "e1")).filter((f) => f.atividadeId === "aEsc");
    expect(lidos.map((f) => f.nome)).toEqual(["Laudo (fictício)"]); // o Interno não sai para o cliente
    expect(JSON.stringify(lidos)).toContain("610 psi");
    const p = await prisma.formularioPreenchimento.findMany({ where: { atividadeId: "aEsc", formularioId: "f1" }, select: { equipamentoId: true, respostas: { select: { valor: true } } } });
    expect(p).toHaveLength(1);
    expect(p[0].equipamentoId).toBeNull();
    expect(p[0].respostas.map((x: any) => x.valor).sort()).toEqual(["610 psi", "Sim"]);
    // a empresa sem a cópia lê as respostas de hoje: o vínculo por tipo de OS criado na tela não conta como cópia
    await prisma.formularioTemplate.update({ where: { id: "f2" }, data: { origemLegado: null } });
    const semCopia = (await formulariosLidosDaOs("o1", "e1")).filter((f) => f.atividadeId === "aEsc");
    expect(semCopia.flatMap((f) => f.campos.map((c) => c.valor)).sort()).toEqual(["610 psi", "Sim"]);
    await prisma.formularioTemplate.update({ where: { id: "f2" }, data: { origemLegado: "formulario_templates:f2" } });
  });

  it("o tipo que exige equipamento cobra os dois; desvinculado, o respondido fica e o não respondido some", async () => {
    await prisma.formularioVinculo.update({ where: { id: vinculoId }, data: { tipoOsId: "tosE" } });
    const r = await chamar(atividade, "PUT", { id: "o1", atividadeId: "aEq" }, { status: "CONCLUIDA" });
    expect(r).toMatchObject({ status: 422, json: { semEquipamento: true, formularios: [{ formularioId: "f1" }] } });
    expect(r.json.erro).toContain("Falta também: formulário “Laudo (fictício)”");
    expect((await chamar(cfgItem, "DELETE", { id: "f1", vinculoId })).status).toBe(200);
    const { formulariosDaOs, contarFormulariosDaOs } = await import("@/lib/os/formularios-server");
    const chaves = (await formulariosDaOs("e1", "o1")).filter((f) => f.chave.endsWith(":f1"));
    expect(chaves.map((f) => f.chave).sort()).toEqual(["fat:aApp:f1", "fat:aEsc:f1", "fat:aImp:f1"]);
    expect(chaves.every((f) => !f.editavel)).toBe(true);
    expect((await formulariosDaOs("e1", "o1")).length).toBe(await contarFormulariosDaOs("e1", "o1"));
  });
});
