/**
 * RELATÓRIOS DO OPERACIONAL › Formulários, Pontuação e Mapa de calor (PostgreSQL real; o schema é descartável). Dados
 * fictícios. O que se prova:
 *  - TODO número da tela é o total da lista que ele abre, sem filtro e com cada filtro ligado;
 *  - o formulário vale pelo dia da ÚLTIMA resposta, no relógio de Brasília, e por quem a deu;
 *  - os pontos são os da aba Formulários da OS; a pergunta sem resposta não entra no máximo;
 *  - as atividades do mapa e as sem endereço somam o total do período;
 *  - o técnico vê só o que é dele; "Ver só os próprios" vale; a outra empresa não aparece.
 *   PG_TESTE_URL="postgresql://postgres@localhost:5432/postgres" npx vitest run tests/unit/relatorios-formularios-mapa-pg --maxWorkers=1
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { NextRequest } from "next/server";
import { montarPermissoes, permissoesTotais, PRESETS } from "@/lib/permissoes";
import type { RecorteLista } from "@/lib/relatorios-operacional/abas";
import { contextoRelatorio, type UsuarioRelatorio } from "@/lib/relatorios-operacional/contexto";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_relatorios_form_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
/** Quarta-feira, 10 h em Brasília. Os últimos 7 dias: de 17 a 23/12 */
const AGORA = new Date("2026-12-23T13:00:00Z");

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));

const usuario = (extra: Partial<UsuarioRelatorio> = {}): UsuarioRelatorio => ({ id: "uA", empresaId: "e1", role: "ADMIN", permissoes: permissoesTotais(), tecnicoId: null, ...extra });
const r = (lista: RecorteLista["lista"], extra: Partial<RecorteLista> = {}): RecorteLista => ({ lista, em: null, nota: null, colab: null, tipo: null, ...extra });
const dia = (d: string, hora = "12:00") => new Date(`2026-12-${d}T${hora}:00-03:00`);

describe.skipIf(!URL_PG)("Relatórios: Formulários, Pontuação e Mapa de calor (PostgreSQL real)", () => {
  let prisma: any;
  let s: typeof import("@/lib/relatorios-operacional/servidor");
  let f: typeof import("@/lib/relatorios-operacional/formularios-server");
  let m: typeof import("@/lib/relatorios-operacional/mapa-server");
  const ctx = (sp: Record<string, string> = {}, u = usuario()) => contextoRelatorio(u, sp, AGORA);
  const total = async (c: ReturnType<typeof ctx>, x: RecorteLista) => {
    const pagina = await s.listaDoNumero(c, x, { pagina: 1, porPagina: 2 });
    const inteira = await s.listaDoNumero(c, x, null);
    expect(inteira.total).toBe(pagina.total);
    expect(new Set(inteira.linhas.map((l: any) => l.id)).size).toBe(inteira.total);
    return inteira.total;
  };

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url, DIRECT_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    s = await import("@/lib/relatorios-operacional/servidor");
    f = await import("@/lib/relatorios-operacional/formularios-server");
    m = await import("@/lib/relatorios-operacional/mapa-server");
    await import("@/app/api/relatorios/operacional/route");

    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Clima Fictícia", cnpj: "12.345.678/0001-90", email: "e1@ficticio.test" }, { id: "e2", nome: "Outra Fictícia", cnpj: "98.765.432/0001-10", email: "e2@ficticio.test" },
    ] });
    await prisma.tecnico.createMany({ data: [
      { id: "tC", empresaId: "e1", nome: "Carlos Fictício", cpf: "1", telefone: "1" }, { id: "tJ", empresaId: "e1", nome: "João Fictício", cpf: "2", telefone: "1" }, { id: "tZ", empresaId: "e2", nome: "Zeca Outra", cpf: "9", telefone: "1" },
    ] });
    await prisma.usuario.createMany({ data: [
      { id: "uA", empresaId: "e1", nome: "uA", email: "ua@ficticio.test", senha: "x" }, { id: "uV", empresaId: "e1", nome: "uV", email: "uv@ficticio.test", senha: "x" },
      { id: "uJ", empresaId: "e1", nome: "uJ", email: "uj@ficticio.test", senha: "x" }, { id: "uZ", empresaId: "e2", nome: "uZ", email: "uz@ficticio.test", senha: "x" },
    ] });
    await prisma.tecnico.update({ where: { id: "tJ" }, data: { email: "UJ@ficticio.test" } });
    await prisma.cliente.createMany({ data: [{ id: "c1", empresaId: "e1", nome: "Hospital Fictício", cpfCnpj: "1" }, { id: "c2", empresaId: "e1", nome: "Escola Fictícia", cpfCnpj: "2" }, { id: "cZ", empresaId: "e2", nome: "Loja Outra", cpfCnpj: "3" }] });
    await prisma.unidade.createMany({ data: [
      { id: "un1", empresaId: "e1", clienteId: "c1", nome: "Matriz", latitude: -23.5, longitude: -46.6 }, { id: "un2", empresaId: "e1", clienteId: "c2", nome: "Sede", latitude: -23.6, longitude: -46.7 },
      { id: "unSem", empresaId: "e1", clienteId: "c1", nome: "Sem posição" }, { id: "unZero", empresaId: "e1", clienteId: "c1", nome: "Zero", latitude: 0, longitude: 0 },
      { id: "unZ", empresaId: "e2", clienteId: "cZ", nome: "Loja", latitude: -23.5, longitude: -46.6 },
    ] });
    await prisma.tipoOs.createMany({ data: [{ id: "prev", empresaId: "e1", nome: "Preventiva" }, { id: "corr", empresaId: "e1", nome: "Corretiva" }] });
    await prisma.tipoEquipamentoCustom.createMany({ data: [{ id: "tpS", empresaId: "e1", nome: "Split" }, { id: "tpZ", empresaId: "e2", nome: "Split" }] });
    await prisma.equipamento.createMany({ data: [
      ...["q1", "q2", "q3"].map((id) => ({ id, empresaId: "e1", unidadeId: "un1", tipo: "AR_CONDICIONADO_SPLIT", marca: "Fictícia", modelo: "M1", tipoEquipamentoId: "tpS", nome: `Sala ${id}` })),
      { id: "qZ", empresaId: "e2", unidadeId: "unZ", tipo: "AR_CONDICIONADO_SPLIT", marca: "Fictícia", modelo: "M1", tipoEquipamentoId: "tpZ", nome: "Sala Z" },
    ] });
    let n = 0;
    const os = (id: string, clienteId: string, unidadeId: string | null, extra: Record<string, unknown> = {}) => prisma.ordemServico.create({ data: { id, empresaId: "e1", numero: `OS-${String(++n).padStart(4, "0")}`, clienteId, unidadeId, criadoPorId: "uA", descricao: "Serviço fictício", ...extra } });
    const at = (id: string, ordemServicoId: string, extra: Record<string, unknown> = {}) => prisma.atividadeOs.create({ data: { id, empresaId: "e1", ordemServicoId, titulo: `Visita ${id}`, tipoOsId: "prev", tecnicoId: "tC", dataAgendada: dia("20"), ...extra } });
    await os("o1", "c1", "un1"); await os("o2", "c2", "un2", { vendedorId: "uV" }); await os("o3", "c1", "unSem"); await os("o4", "c1", "unZero"); await os("o5", "c1", null);
    await prisma.ordemServico.create({ data: { id: "oZ", empresaId: "e2", numero: "OS-0001", clienteId: "cZ", unidadeId: "unZ", criadoPorId: "uZ", descricao: "x" } });
    await at("a1", "o1"); await at("a2", "o1", { tipoOsId: "corr", tecnicoId: "tJ" }); await at("a3", "o2", { tecnicoId: "tJ" }); await at("a4", "o3"); await at("a5", "o4"); await at("a6", "o5");
    await at("aPend", "o1", { tecnicoId: null }); await at("aCanc", "o1", { status: "CANCELADA" });
    await at("aConc", "o2", { status: "CONCLUIDA", iniciadaEm: dia("21", "08:00"), concluidaEm: dia("21", "09:00") });
    await prisma.atividadeOs.create({ data: { id: "aZ", empresaId: "e2", ordemServicoId: "oZ", titulo: "x", tecnicoId: "tZ", dataAgendada: dia("20") } });

    // Um formulário avaliado, um sem pontos e o da outra empresa
    const campo = (id: string, formularioId: string, ordem: number, tipo: string, extra: Record<string, unknown> = {}) => ({ id, formularioId, label: `Pergunta ${id}`, tipo, ordem, ...extra });
    await prisma.formularioTemplate.createMany({ data: [
      { id: "fA", empresaId: "e1", nome: "Qualidade", avaliado: true }, { id: "fS", empresaId: "e1", nome: "Visita simples" }, { id: "fZ", empresaId: "e2", nome: "Qualidade", avaliado: true },
    ] });
    for (const c of [
      campo("k1", "fA", 1, "SELECAO_UNICA", { opcoes: ["Bom", "Regular", "Ruim"], pontos: { Bom: 5, Regular: 3 } }),
      campo("k2", "fA", 2, "MULTIPLA_ESCOLHA", { opcoes: ["Filtro", "Dreno", "Painel"], pontos: { Filtro: 2, Dreno: 2, Painel: 1 } }),
      campo("k3", "fA", 3, "SIM_NAO"), campo("k4", "fA", 4, "NUMERO"), campo("k5", "fA", 5, "FOTO"), campo("k6", "fA", 6, "TEXTO_CURTO"),
      campo("kVelha", "fA", 7, "TEXTO_CURTO", { ativo: false }), campo("kNova", "fA", 8, "TEXTO_CURTO"),
      campo("s1", "fS", 1, "MOEDA"), campo("z1", "fZ", 1, "SELECAO_UNICA", { opcoes: ["Bom"], pontos: { Bom: 1 } }),
    ]) await prisma.formularioCampo.create({ data: c });
    const resp = (atividadeId: string, equipamentoId: string, campoId: string, resposta: string | null, em: Date, quem: string | null = "tC", formularioId = "fA", extra: Record<string, unknown> = {}) =>
      prisma.respostaFormularioEquipamento.create({ data: { empresaId: "e1", atividadeId, equipamentoId, formularioId, campoId, resposta, respondidoEm: em, respondidoPorId: quem, ...extra } });
    // a1/q1: Carlos, 5 de 5 + 3 de 5 = 8 de 10
    await resp("a1", "q1", "k1", "Bom", dia("18")); await resp("a1", "q1", "k2", '["Filtro","Painel"]', dia("18")); await resp("a1", "q1", "k3", "Sim", dia("18"));
    await resp("a1", "q1", "k4", "12,5", dia("18")); await resp("a1", "q1", "k5", null, dia("18"), "tC", "fA", { arquivoUrl: "data:image/png;base64,AAAA" }); await resp("a1", "q1", "kVelha", "antes", dia("18"));
    // a2/q1: começou antes do período e terminou nele, com o João por último: 3 de 5 (a múltipla sem resposta não entra)
    await resp("a2", "q1", "k1", "Regular", dia("10"), "tC"); await resp("a2", "q1", "k3", "Não", dia("19"), "tJ"); await resp("a2", "q1", "k4", "7.5", dia("19"), "tJ"); await resp("a2", "q1", "k2", "", dia("19"), "tJ");
    // a1/q2: 23h59 de 16/12 em Brasília (17 em UTC): fora; a1/q3: começou no período anterior e recebeu a última depois de 20/12
    await resp("a1", "q2", "k1", "Ruim", dia("16", "23:59")); await resp("a1", "q3", "k1", "Bom", dia("18")); await resp("a1", "q3", "k6", "última", dia("22"));
    // Vazio e atividade cancelada não contam; sem quem respondeu, vale o responsável (João)
    await resp("a3", "q2", "k1", " ", dia("20")); await resp("aCanc", "q1", "k1", "Bom", dia("20")); await resp("a3", "q1", "k1", "Ruim", dia("21"), null);
    await resp("a3", "q1", "s1", "1.234,50", dia("21"), "tJ", "fS");
    // O formulário da atividade (sem equipamento): o dia e o responsável são os da atividade
    await prisma.atividadeResposta.create({ data: { atividadeId: "aConc", campoId: "k1", formularioId: "fA", resposta: "Bom" } });
    await prisma.respostaFormularioEquipamento.create({ data: { empresaId: "e2", atividadeId: "aZ", equipamentoId: "qZ", formularioId: "fZ", campoId: "z1", resposta: "Bom", respondidoEm: dia("20"), respondidoPorId: "tZ" } });

    // O checklist: o geral do tipo e um modelo
    await prisma.checklistModelo.create({ data: { id: "mod", empresaId: "e1", tipoEquipamentoId: "tpS", nome: "Curto" } });
    const item = (id: string, ordem: number, extra: Record<string, unknown> = {}) => ({ id, empresaId: "e1", tipoEquipamentoId: "tpS", texto: `Item ${id}`, ordem, ...extra });
    await prisma.checklistTipoItem.createMany({ data: [item("i1", 1), item("i2", 2, { tipoResposta: "MEDICAO", unidade: "°C" }), item("i3", 3, { formatoResposta: "TEXTO_LONGO" }), item("iM", 1, { modeloId: "mod" })] });
    const chk = (atividadeId: string, equipamentoId: string, itemId: string, extra: Record<string, unknown>, em = dia("20"), quem: string | null = "uJ") =>
      prisma.checklistResposta.create({ data: { empresaId: "e1", atividadeId, equipamentoId, itemId, textoItem: "x", respondidoPorId: quem, respondidoEm: em, ...extra } });
    await chk("a1", "q1", "i1", { status: "OK" }); await chk("a1", "q1", "i2", { valor: 12.5, unidade: "°C" }); await chk("a1", "q1", "i3", { observacao: "Texto do item" });
    await chk("a1", "q2", "i1", { status: "ATENCAO", observacao: "Ruído" }); await chk("a1", "q2", "i2", { valor: 7, unidade: "°C" });
    // Pelo escritório (sem ficha de colaborador): fica com o responsável, o Carlos
    await chk("a4", "q3", "iM", { status: "NAO_SE_APLICA" }, dia("22"), "uA");
  }, 240_000);

  afterAll(async () => {
    await prisma?.$disconnect();
    if (URL_PG) execFileSync("psql", [URL_PG, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  it("os formulários respondidos: pelo dia da última resposta, sem o vazio, o cancelado e o de fora", async () => {
    const p = await f.painelFormularios(ctx(), null);
    expect(p.forms).toEqual([
      { chave: "f.fA", nome: "Qualidade", respondidos: 5 }, { chave: "g.tpS", nome: "Checklist Split", respondidos: 2 }, { chave: "m.mod", nome: "Checklist Split: Curto", respondidos: 1 }, { chave: "f.fS", nome: "Visita simples", respondidos: 1 },
    ].sort((a, b) => b.respondidos - a.respondidos || a.nome.localeCompare(b.nome, "pt-BR")));
    const ids = (await s.listaDoNumero(ctx(), r("formularios", { form: "f.fA" }), null)).linhas.map((l: any) => l.id);
    expect(ids).toEqual(["f.fA|a1|q3", "f.fA|a3|q1", "f.fA|aConc|", "f.fA|a2|q1", "f.fA|a1|q1"].sort((a, b) => ids.indexOf(a) - ids.indexOf(b)));
    // O que recebeu a última resposta depois do período não é dele
    const ate20 = (await s.listaDoNumero(ctx({ de: "2026-12-17", ate: "2026-12-20" }), r("formularios", { form: "f.fA" }), null)).linhas.map((l: any) => l.id).sort();
    expect(ate20).toEqual(["f.fA|a1|q1", "f.fA|a2|q1"]);
    // 23h59 de 16/12 em Brasília é do dia 16
    expect((await s.listaDoNumero(ctx({ de: "2026-12-16", ate: "2026-12-16" }), r("formularios"), null)).linhas.map((l: any) => l.id)).toEqual(["f.fA|a1|q2"]);
  });

  it("as respostas de cada pergunta: opções, múltipla, números, foto, versão anterior e checklist", async () => {
    const q = Object.fromEntries((await f.painelFormularios(ctx(), "f.fA")).aberto!.perguntas.map((x) => [x.id, x]));
    expect(q.k1).toMatchObject({ respostas: 5, formato: "opcoes", opcoes: [{ valor: "Bom", quantas: 3 }, { valor: "Regular", quantas: 1 }, { valor: "Ruim", quantas: 1 }] });
    expect(q.k2).toMatchObject({ respostas: 1, opcoes: [{ valor: "Filtro", quantas: 1 }, { valor: "Dreno", quantas: 0 }, { valor: "Painel", quantas: 1 }] });
    expect(q.k4).toMatchObject({ respostas: 2, formato: "numero", numeros: { media: 10, menor: 7.5, maior: 12.5 } });
    expect(q.k5).toMatchObject({ respostas: 1, formato: "arquivo", ultimas: [{ texto: "Foto anexada" }] });
    expect([q.kVelha.ativa, q.kNova.respostas]).toEqual([false, 0]);
    const chk = Object.fromEntries((await f.painelFormularios(ctx(), "g.tpS")).aberto!.perguntas.map((x) => [x.id, x]));
    expect(Object.keys(chk).sort()).toEqual(["i1", "i2", "i3"]);
    expect(chk.i1.opcoes).toEqual([{ valor: "OK", quantas: 1 }, { valor: "Atenção", quantas: 1 }, { valor: "Não se aplica", quantas: 0 }]);
    expect(chk.i2).toMatchObject({ numeros: { media: 9.75, menor: 7, maior: 12.5 }, ultimas: expect.arrayContaining([expect.objectContaining({ texto: "12,5 °C" })]) });
    expect((await f.painelFormularios(ctx(), "f.fS")).aberto!.perguntas[0].numeros).toEqual({ media: 1234.5, menor: 1234.5, maior: 1234.5 });
  });

  const FILTROS: Record<string, string>[] = [{}, { periodo: "todos" }, { clienteId: "c1" }, { tecnicoId: "tC" }, { tecnicoId: "tJ" }, { tipoOsId: "prev" }, { tipoOsId: "corr", tecnicoId: "tJ" }, { tecnicoId: "tC,tJ", tipoOsId: "prev,corr", periodo: "todos" }, { de: "2026-12-17", ate: "2026-12-20" }, { mes: "2026-11" }];
  it.each(FILTROS)("todo número é o total da lista que ele abre: %j", async (filtro) => {
    const c = ctx(filtro);
    const p = await f.painelFormularios(c, null);
    expect(await total(c, r("formularios"))).toBe(p.total);
    expect(p.forms.reduce((x, y) => x + y.respondidos, 0)).toBe(p.total);
    for (const form of p.forms) {
      expect(await total(c, r("formularios", { form: form.chave })), form.nome).toBe(form.respondidos);
      for (const q of (await f.painelFormularios(c, form.chave)).aberto!.perguntas) {
        expect(await total(c, r("formularios", { form: form.chave, campo: q.id })), q.id).toBe(q.respostas);
        for (const o of q.opcoes) expect(await total(c, r("formularios", { form: form.chave, campo: q.id, valor: o.valor })), `${q.id} ${o.valor}`).toBe(o.quantas);
      }
    }
    for (const l of (await f.painelPontuacao(c)).linhas) {
      const lista = await s.listaDoNumero(c, r("pontuados", { colab: l.id }), null) as any;
      expect([lista.total, lista.pontos, lista.maximo], l.nome).toEqual([l.formularios, l.pontos, l.maximo]);
      expect(lista.linhas.reduce((x: number, y: any) => x + y.pontos, 0)).toBe(l.pontos);
    }
    const mapa = await m.painelMapa(c);
    expect(mapa.noMapa + mapa.semEndereco).toBe(mapa.total);
    expect([await total(c, r("periodo")), await total(c, r("periodo", { local: "com" })), await total(c, r("periodo", { local: "sem" }))]).toEqual([mapa.total, mapa.noMapa, mapa.semEndereco]);
    expect((await s.painelAtividades(c)).porTipo.reduce((x, t) => x + t.quantas, 0)).toBe(mapa.total);
    for (const l of mapa.locais) expect(await total(c, r("periodo", { local: l.id })), l.local).toBe(l.quantas);
  }, 60_000);

  it("os pontos são os da aba Formulários da OS, e o percentual é sobre o máximo do que foi respondido", async () => {
    const { linhas, temAvaliado } = await f.painelPontuacao(ctx());
    expect(temAvaliado).toBe(true);
    // Carlos: 8 de 10, 5 de 5 e 5 de 5; João: 3 de 5 e 0 de 5
    expect(linhas.map((l) => [l.id, l.posicao, l.formularios, l.pontos, l.maximo, l.percentual])).toEqual([["tC", 1, 3, 18, 20, 90], ["tJ", 2, 2, 3, 10, 30]]);
    const { formulariosDaOs } = await import("@/lib/os/formularios-server");
    const daOs = new Map((await formulariosDaOs("e1", "o2")).map((x) => [x.chave, x.pontos]));
    for (const l of (await f.pontuadosDaTela(ctx())).filter((x) => x.atividadeId === "aConc")) expect(daOs.get(`fat:${l.atividadeId}:fA`)).toBe(l.pontos);
  });

  it("o mapa: um ponto por local com endereço; sem posição, 0,0 e sem local ficam de fora", async () => {
    const p = await m.painelMapa(ctx());
    expect(p.locais.map((l) => [l.id, l.quantas]).sort()).toEqual([["un1", 3], ["un2", 2]]);
    expect([p.total, p.noMapa, p.semEndereco]).toEqual([8, 5, 3]);
  });

  it("o técnico vê só o que respondeu, 'Ver só os próprios' vale, e a outra empresa não aparece", async () => {
    const tecnico = usuario({ id: "uJ", role: "TECNICO", permissoes: PRESETS.TECNICO, tecnicoId: "tJ" });
    const c = ctx({ periodo: "todos", tecnicoId: "tC" }, tecnico);
    const lista = await s.listaDoNumero(c, r("formularios"), null) as any;
    expect(lista.total).toBeGreaterThan(0);
    expect(lista.linhas.every((l: any) => l.colaborador === "João Fictício")).toBe(true);
    expect((await f.painelPontuacao(c)).linhas.map((l) => l.id)).toEqual(["tJ"]);
    expect((await m.painelMapa(c)).locais.map((l) => l.id).sort()).toEqual(["un1", "un2"]);
    const vendedor = usuario({ id: "uV", role: "OPERADOR", permissoes: { ...montarPermissoes({ ordens: ["visualizar"], relatorios: ["visualizar"] }), ordens: { visualizar: true, verSoProprios: true } } });
    const v = ctx({ periodo: "todos" }, vendedor);
    expect(new Set((await s.listaDoNumero(v, r("formularios"), null) as any).linhas.map((l: any) => l.osId))).toEqual(new Set(["o2"]));
    expect((await m.painelMapa(v)).locais.map((l) => l.id)).toEqual(["un2"]);
    const outra = ctx({ periodo: "todos" }, usuario({ empresaId: "e2" }));
    expect((await f.painelFormularios(outra, "f.fA")).forms.map((x) => x.chave)).toEqual(["f.fZ"]);
    expect((await f.painelPontuacao(outra)).linhas.map((l) => l.id)).toEqual(["tZ"]);
    // Formulário, pergunta e local de outra empresa no endereço: nada
    const e1 = ctx({ periodo: "todos" });
    for (const x of [r("formularios", { form: "f.fZ" }), r("formularios", { form: "f.fZ", campo: "z1" }), r("formularios", { form: "f.fA", campo: "z1" }), r("formularios", { form: "x'; --" }), r("periodo", { local: "unZ" })]) expect(await total(e1, x)).toBe(0);
  });

  it("o Exportar: o resumo no PDF, as respostas na planilha e a lista do número", async () => {
    const { GET } = await import("@/app/api/relatorios/operacional/route");
    const pedir = (q: string) => GET(new NextRequest(`http://localhost/api/relatorios/operacional?${q}`));
    sessao.atual = { user: { id: "uA", name: "Ana", email: "a@ficticio.test", empresaId: "e1", role: "OPERADOR", permissoes: montarPermissoes({ relatorios: ["visualizar", "exportar"] }) } };
    for (const aba of ["formularios", "pontuacao", "mapa"]) for (const formato of ["pdf", "xlsx", "csv"]) expect((await pedir(`aba=${aba}&formato=${formato}&mes=2026-12`)).status, `${aba} ${formato}`).toBe(200);
    const csv = async (q: string) => Buffer.from(await (await pedir(`${q}&formato=csv&mes=2026-12`)).arrayBuffer()).toString("utf8").trim().split(/\r?\n\r?\n/)[0].split(/\r?\n/); // o período e os filtros vêm depois, no fim
    const respostas = await csv("aba=formularios&form=f.fA");
    expect(respostas).toHaveLength(1 + (await f.respondidos(ctx({ mes: "2026-12" }), "f.fA")).length);
    expect(respostas[0]).toContain("Pergunta kVelha (versão anterior)");
    expect(respostas.join("\n")).toContain("Filtro, Painel");
    expect(await csv("aba=formularios&lista=formularios&form=f.fA&campo=k1&valor=Regular")).toHaveLength(2);
  });

  it("o SQL do arquivo cria os índices do schema e pode rodar de novo", async () => {
    const sql = readFileSync(path.join(RAIZ, "prisma/sql/2027-07-08_relatorios_formularios_indices.sql"), "utf8").replace(/^--.*$/gm, "").split(";").map((x) => x.trim()).filter(Boolean);
    const indices = async () => (await prisma.$queryRawUnsafe(`SELECT indexname FROM pg_indexes WHERE schemaname = '${SCHEMA}' AND indexname LIKE '%respondido_em_idx' ORDER BY 1`)).map((x: any) => x.indexname);
    const antes = await indices();
    for (let i = 0; i < 2; i++) for (const c of sql) await prisma.$executeRawUnsafe(c);
    expect(await indices()).toEqual(antes);
    expect(sql.every((c) => /^CREATE INDEX IF NOT EXISTS/.test(c))).toBe(true);
  });
});
