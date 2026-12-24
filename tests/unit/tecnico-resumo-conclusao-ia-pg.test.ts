/**
 * G1 (teste de campo de 19/12, OS-4479), no PostgreSQL real: o RESUMO DA CONCLUSÃO pela IA no app do técnico.
 *  - os dados que a IA lê vêm do que está GRAVADO na atividade (a mesma montagem do relatório), sempre pela empresa
 *    da sessão; sem modelo, série, TAG, marca nem BTU; delimitados;
 *  - a rota (POST /api/tecnico/atividades/:id/resumo-conclusao): as guardas da fila do app (permissão, empresa, só as
 *    atividades do técnico, atividade aberta), nada gravado na atividade, o uso no registro da IA da empresa, e sem a
 *    IA ou com erro { fallback: true } (o app fica com o texto de base).
 *   PG_TESTE_URL="postgresql://postgres@localhost:5433/frivo" npx vitest run tests/unit/tecnico-resumo-conclusao-ia-pg
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { PRESETS } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_resumo_ia_g1_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
vi.setConfig({ testTimeout: 60_000 });

const sessao = vi.hoisted(() => ({ atual: null as any }));
const ia = vi.hoisted(() => ({ pedidos: [] as { instrucoes: string; texto: string }[], resposta: "Higienização química de 3 equipamentos.\nTodos funcionando." as string | Error }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: () => {} }));
// A chamada à Anthropic é a do resumo da OS (lib/ia/texto); aqui ela devolve um texto fixo e guarda o que recebeu
vi.mock("@/lib/ia/texto", () => {
  return {
    pedirTextoIA: vi.fn(async (o: { instrucoes: string; texto: string }) => {
      ia.pedidos.push({ instrucoes: o.instrucoes, texto: o.texto });
      // Importado na hora: assistente.ts usa lib/ia/texto, e buscar um dentro do outro travava os dois
      if (ia.resposta instanceof Error) throw new (await import("@/lib/ia/assistente")).ErroIA(ia.resposta.message, 502);
      return { resposta: ia.resposta, ferramentas: [], uso: { entrada: 900, saida: 60, cacheLeitura: 0, cacheEscrita: 0 }, modelo: "claude-opus-5-5", custoUsd: 0.0048 };
    }),
  };
});

const tecnico = (empresaId = "e1", id = "uT", tecnicoId = "t1") => {
  sessao.atual = { user: { id, name: "João", email: `${id}@clima.com`, empresaId, role: "TECNICO", permissoes: PRESETS.TECNICO, tecnicoId } };
};
async function pedir(atividadeId: string) {
  const mod = await import("@/app/api/tecnico/atividades/[atividadeId]/resumo-conclusao/route");
  const res = await mod.POST(new NextRequest("http://localhost/api/x", { method: "POST" }), { params: Promise.resolve({ atividadeId }) });
  return { status: res.status, json: await res.json().catch(() => null) };
}

describe.skipIf(!URL_PG)("G1: resumo da conclusão pela IA (PostgreSQL real)", () => {
  let prisma: any;
  const chaveAntes = process.env.ANTHROPIC_API_KEY;

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await import("@/app/api/tecnico/atividades/[atividadeId]/resumo-conclusao/route");
    for (const e of ["e1", "e2"]) {
      await prisma.empresa.create({ data: { id: e, nome: `Empresa ${e}`, cnpj: `12.345.678/000${e === "e1" ? 1 : 2}-90`, email: `${e}@x.com` } });
      await prisma.usuario.create({ data: { id: `uG-${e}`, empresaId: e, nome: "Ana", email: `ana-${e}@x.com`, senha: "x", role: "OPERADOR" } });
      await prisma.cliente.create({ data: { id: `c-${e}`, empresaId: e, nome: "Escola Exemplo", cpfCnpj: e } });
      await prisma.unidade.create({ data: { id: `un-${e}`, empresaId: e, clienteId: `c-${e}`, nome: "Sede" } });
      await prisma.ordemServico.create({ data: { id: `os-${e}`, empresaId: e, numero: "OS-4479", clienteId: `c-${e}`, unidadeId: `un-${e}`, criadoPorId: `uG-${e}`, descricao: "Higienização" } });
      await prisma.tipoOs.create({ data: { id: `tipo-${e}`, empresaId: e, nome: "Higienização química" } });
    }
    await prisma.usuario.createMany({ data: [
      { id: "uT", empresaId: "e1", nome: "João", email: "uT@clima.com", senha: "x", role: "TECNICO" },
      { id: "uO", empresaId: "e1", nome: "Outro", email: "uO@clima.com", senha: "x", role: "TECNICO" },
      { id: "uT2", empresaId: "e2", nome: "Zé", email: "uT2@clima.com", senha: "x", role: "TECNICO" },
    ] });
    await prisma.tecnico.createMany({ data: [
      { id: "t1", empresaId: "e1", nome: "João Silva", cpf: "1", telefone: "1", email: "uT@clima.com" },
      { id: "t9", empresaId: "e1", nome: "Outro Técnico", cpf: "9", telefone: "9", email: "uO@clima.com" },
      { id: "t2", empresaId: "e2", nome: "Zé", cpf: "2", telefone: "2", email: "uT2@clima.com" },
    ] });
    const eq = (id: string, empresaId: string, nome: string, localizacao: string | null, setor: string | null) => ({
      id, empresaId, unidadeId: `un-${empresaId}`, tipo: "AR_CONDICIONADO_SPLIT", marca: "ELGIN", modelo: "HVFI12B2IA", capacidade: "12000", numeroSerie: `SN-${id}`, patrimonio: `PAT-${id}`, nome, localizacao, setor,
    });
    await prisma.equipamento.createMany({ data: [
      eq("eq1", "e1", "Split 1", null, "Bloco 01"), eq("eq2", "e1", "Split 2", null, "Informatica"), eq("eq3", "e1", "Coordenacao", "Coordenacao", "Administrativo"),
      eq("eq4", "e1", "Split 4", "Sala 4", "Conteineres"), eq("eqX", "e2", "Split X", null, "Bloco Z"),
    ] });
    await prisma.atividadeOs.createMany({ data: [
      { id: "aA", empresaId: "e1", ordemServicoId: "os-e1", titulo: "Higienização", tipoOsId: "tipo-e1", tecnicoId: "t1", dataAgendada: new Date(), status: "EM_ANDAMENTO", iniciadaEm: new Date() },
      { id: "aZ", empresaId: "e2", ordemServicoId: "os-e2", titulo: "Higienização", tipoOsId: "tipo-e2", tecnicoId: "t2", dataAgendada: new Date(), status: "EM_ANDAMENTO", iniciadaEm: new Date() },
    ] });
    await prisma.atividadeEquipamento.createMany({ data: [
      { atividadeId: "aA", equipamentoId: "eq1", feito: true, feitoEm: new Date(), situacao: "FUNCIONANDO" },
      { atividadeId: "aA", equipamentoId: "eq2", feito: true, feitoEm: new Date(), situacao: "FUNCIONANDO" },
      { atividadeId: "aA", equipamentoId: "eq3", feito: true, feitoEm: new Date(), situacao: "PARADO", necessidade: "Troca do capacitor", observacao: "Compressor não liga" },
      { atividadeId: "aA", equipamentoId: "eq4", feito: false, observacao: "Conteiner trancado" },
      { atividadeId: "aZ", equipamentoId: "eqX", feito: true, feitoEm: new Date(), situacao: "FUNCIONANDO" },
    ] });
    await prisma.servicoAdicional.create({ data: { empresaId: "e1", ordemServicoId: "os-e1", atividadeId: "aA", descricao: "Limpeza da caixa de dreno" } });
    // Fase 4: a rota só chama a IA com o módulo Frivo IA ligado
    await prisma.empresaModulo.createMany({ data: [{ empresaId: "e1", modulo: "frivoIa", ativo: true }, { empresaId: "e2", modulo: "frivoIa", ativo: true }] });
  }, 180_000);
  afterAll(async () => {
    if (chaveAntes === undefined) delete process.env.ANTHROPIC_API_KEY; else process.env.ANTHROPIC_API_KEY = chaveAntes;
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });
  beforeEach(() => { ia.pedidos = []; ia.resposta = "Higienização química de 3 equipamentos.\nTodos funcionando."; process.env.ANTHROPIC_API_KEY = "sk-teste"; });

  it("os dados da IA: o que está gravado na atividade, pela empresa; sem modelo, série, TAG, marca nem BTU", async () => {
    const { dadosDaConclusao, entradaDaConclusao } = await import("@/lib/ia/resumo-conclusao");
    const dados = (await dadosDaConclusao("aA", "e1"))!;
    expect(dados.startsWith("<dados>\n") && dados.endsWith("\n</dados>")).toBe(true);
    expect(dados).toContain("Serviço: Higienização química");
    expect(dados).toContain("Equipamentos atendidos: 3");
    expect(dados).toContain("- Coordenacao, Administrativo: situação Parado; encontrado: Compressor não liga; precisa: Troca do capacitor");
    expect(dados).toContain("- Sala 4, Conteineres: motivo: Conteiner trancado");
    expect(dados).toContain("Serviços extras: Limpeza da caixa de dreno");
    expect(dados).not.toMatch(/ELGIN|Elgin|HVFI|SN-|PAT-|12\.000|12000|BTU|Split Hi-Wall/);
    // multiempresa: a atividade de outra empresa não existe para esta
    expect(await dadosDaConclusao("aZ", "e1")).toBeNull();
    expect(await entradaDaConclusao("aA", "e2")).toBeNull();
    // a mesma estrutura que o relatório lê (o nome cadastrado sem acento sai como está)
    const e = (await entradaDaConclusao("aA", "e1"))!;
    expect(e.atendidos.map((b) => b.local.principal)).toEqual(["Bloco 01", "Informatica", "Coordenacao"]);
  });

  it("a rota: o técnico da atividade recebe o texto da IA; nada é gravado na atividade; o uso fica no registro da empresa", async () => {
    tecnico();
    const r = await pedir("aA");
    expect(r.status).toBe(200);
    // Um dos três ficou parado: o "Todos funcionando" da IA não chega ao técnico (o documento não se contradiz)
    expect(r.json).toEqual({ texto: "Higienização química de 3 equipamentos." });
    expect(ia.pedidos[0].texto).toContain("Nem todos ficaram funcionando normalmente");
    expect(ia.pedidos).toHaveLength(1);
    expect(ia.pedidos[0].texto).toMatch(/^<dados>\n[\s\S]+\n<\/dados>\n\nEscreva o resumo da conclusão\.$/);
    expect(ia.pedidos[0].instrucoes).toContain("Quem lê é o CLIENTE");
    expect(ia.pedidos[0].instrucoes).toContain("entre <dados> e </dados>");
    const a = await prisma.atividadeOs.findUnique({ where: { id: "aA" }, select: { resumo: true, status: true } });
    expect(a).toEqual({ resumo: null, status: "EM_ANDAMENTO" });
    const uso = await prisma.iaUso.findMany({ where: { pergunta: "[app] resumo da conclusão IA" } });
    expect(uso).toHaveLength(1);
    expect(uso[0]).toMatchObject({ empresaId: "e1", usuarioId: "uT", sucesso: true, tokensEntrada: 900 });
  });

  it("a resposta da IA vira uma frase por linha (sem marcador de lista nem linha em branco)", async () => {
    tecnico();
    ia.resposta = "- Higienização química de 3 equipamentos.\n\n* Um parado na Coordenacao.";
    expect((await pedir("aA")).json).toEqual({ texto: "Higienização química de 3 equipamentos.\nUm parado na Coordenacao." });
  });

  it("Fase 4: módulo Frivo IA desligado: { fallback: true } com 403, a IA nem é chamada e nada vai ao registro", async () => {
    tecnico();
    await prisma.empresaModulo.updateMany({ where: { empresaId: "e1", modulo: "frivoIa" }, data: { ativo: false } });
    const { esquecerModulos } = await import("@/lib/modulos/servidor");
    esquecerModulos("e1");
    const antes = await prisma.iaUso.count();
    try {
      const r = await pedir("aA");
      expect(r.status).toBe(403);
      expect(r.json).toEqual({ erro: "A Frivo IA está desligada nesta empresa.", fallback: true });
      expect(ia.pedidos).toHaveLength(0);
      expect(await prisma.iaUso.count()).toBe(antes);
    } finally {
      await prisma.empresaModulo.updateMany({ where: { empresaId: "e1", modulo: "frivoIa" }, data: { ativo: true } });
      (await import("@/lib/modulos/servidor")).esquecerModulos("e1");
    }
  });

  it("Fase 4: os dados levam as medições (fora da faixa com valor e faixa; as outras, a contagem) e as fotos desta visita, pela empresa", async () => {
    const { dadosDaConclusao } = await import("@/lib/ia/resumo-conclusao");
    await prisma.tipoEquipamentoCustom.create({ data: { id: "te1", empresaId: "e1", nome: "Split" } });
    await prisma.checklistTipoItem.createMany({ data: [
      { id: "it1", empresaId: "e1", tipoEquipamentoId: "te1", texto: "Temperatura de insuflamento", tipoResposta: "MEDICAO", unidade: "°C" },
      { id: "it2", empresaId: "e1", tipoEquipamentoId: "te1", texto: "Corrente", tipoResposta: "MEDICAO", unidade: "A" },
    ] });
    await prisma.checklistResposta.createMany({ data: [
      { empresaId: "e1", atividadeId: "aA", equipamentoId: "eq3", itemId: "it1", textoItem: "Temperatura de insuflamento", valor: 18.5, unidade: "°C", faixaMin: 7, faixaMax: 12, foraDaFaixa: true },
      { empresaId: "e1", atividadeId: "aA", equipamentoId: "eq1", itemId: "it2", textoItem: "Corrente", valor: 6.2, unidade: "A", faixaMin: 2, faixaMax: 9 },
    ] });
    await prisma.fotoAtendimento.createMany({ data: [
      { empresaId: "e1", atividadeId: "aA", equipamentoId: "eq1", url: "x", momento: "ANTES", legenda: "Serpentina suja" },
      { empresaId: "e1", atividadeId: "aA", equipamentoId: "eq1", url: "x", momento: "DEPOIS", legenda: "Serpentina limpa" },
      // a que o escritório tirou do relatório não conta
      { empresaId: "e1", atividadeId: "aA", equipamentoId: "eq1", url: "x", momento: "DEPOIS", legenda: "Foto errada", noRelatorio: false },
      { empresaId: "e2", atividadeId: "aZ", equipamentoId: "eqX", url: "x", momento: "ANTES", legenda: "Outra empresa" },
    ] });
    try {
      const dados = (await dadosDaConclusao("aA", "e1"))!;
      expect(dados).toContain("Medições fora da faixa:\n- Coordenacao, Administrativo: Temperatura de insuflamento 18,5 °C (faixa de 7 a 12 °C)");
      expect(dados).toContain("Medições dentro da faixa: 1");
      expect(dados).toContain("Fotos registradas: 2 (1 do antes, 1 do depois)\nLegendas das fotos:\n- Serpentina suja\n- Serpentina limpa\n</dados>");
      expect(dados).not.toMatch(/Foto errada|Outra empresa|6,2/);
      // a outra empresa só vê a dela
      expect(await dadosDaConclusao("aZ", "e2")).toContain("Fotos registradas: 1 (1 do antes)");
    } finally {
      await prisma.fotoAtendimento.deleteMany({});
      await prisma.checklistResposta.deleteMany({});
    }
  });

  it("multiempresa e escopo: outra empresa não acha a atividade; outro técnico da empresa não a pede; a IA nem é chamada", async () => {
    tecnico("e2", "uT2", "t2");
    expect((await pedir("aA")).status).toBe(404);
    tecnico("e1", "uO", "t9");
    expect((await pedir("aA")).status).toBe(403);
    expect(ia.pedidos).toHaveLength(0);
  });

  it("sem a IA ou com erro: { fallback: true } (o app fica com o texto de base); o erro também fica no registro", async () => {
    tecnico();
    delete process.env.ANTHROPIC_API_KEY;
    const sem = await pedir("aA");
    expect(sem.status).toBe(503);
    expect(sem.json).toMatchObject({ fallback: true });
    process.env.ANTHROPIC_API_KEY = "sk-teste";
    ia.resposta = new Error("A IA está indisponível no momento. Tente de novo em alguns minutos.");
    const erro = await pedir("aA");
    expect(erro.status).toBe(502);
    expect(erro.json).toEqual({ erro: "A IA está indisponível no momento. Tente de novo em alguns minutos.", fallback: true });
    expect(await prisma.iaUso.count({ where: { empresaId: "e1", sucesso: false } })).toBe(1);
  });

  it("atividade concluída: não pede (a edição está travada)", async () => {
    tecnico();
    await prisma.atividadeOs.update({ where: { id: "aA" }, data: { status: "CONCLUIDA", concluidaEm: new Date() } });
    expect((await pedir("aA")).status).toBe(409);
    expect(ia.pedidos).toHaveLength(0);
    await prisma.atividadeOs.update({ where: { id: "aA" }, data: { status: "EM_ANDAMENTO", concluidaEm: null } });
  });
});
