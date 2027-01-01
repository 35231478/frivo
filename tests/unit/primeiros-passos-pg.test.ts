/**
 * EMPRESA NOVA, PostgreSQL real e código real: a empresa criada já nasce com a conta "Caixa" padrão e com a categoria de
 * cada operação; os Primeiros passos contam do cadastro, somem quando a pessoa fecha e NUNCA aparecem para a empresa que
 * já usava o Frivo.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { permissoesTotais } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_primeiros_passos_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.setConfig({ testTimeout: 90_000 });

describe.skipIf(!URL_PG)("Empresa nova (PostgreSQL real)", () => {
  let prisma: any, criarEmpresa: any, carregar: any, fichaDoLogin: any, rotaCadastro: any, rotaPref: any;
  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    ({ criarEmpresa } = await import("@/lib/empresa/criar-empresa"));
    ({ carregarPrimeirosPassos: carregar } = await import("@/lib/implantacao/primeiros-passos-servidor"));
    ({ fichaDoLogin } = await import("@/lib/tecnico/ficha-do-login"));
    rotaCadastro = await import("@/app/api/cadastros/[entidade]/route");
    rotaPref = await import("@/app/api/preferencias/[chave]/route");
  }, 180_000);
  afterAll(async () => {
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  let empresaId: string, u: any;
  beforeEach(async () => {
    await prisma.empresa.deleteMany({});
    const r = await criarEmpresa({ razaoSocial: "Brisa Teste Ltda", cnpj: "11222333000181", email: "dono@brisa.exemplo", admin: { nome: "Rafael Lima", email: "dono@brisa.exemplo", senha: "Senha-forte-1" } });
    expect(r.ok).toBe(true);
    const dono = await prisma.usuario.findFirst({ where: { email: "dono@brisa.exemplo" } });
    empresaId = dono.empresaId;
    u = { id: dono.id, empresaId, email: dono.email, name: dono.nome, role: "ADMIN", permissoes: permissoesTotais() };
    sessao.atual = { user: u };
  });
  const corte = (criadoEm: Date) => prisma.empresa.update({ where: { id: empresaId }, data: { criadoEm } });
  const DEPOIS = new Date("2026-12-24T12:00:00Z"), ANTES = new Date("2026-06-01T12:00:00Z");

  it("nasce com o Caixa como conta padrão e com a categoria das operações", async () => {
    const contas = await prisma.contaBancaria.findMany({ where: { empresaId } });
    expect(contas).toHaveLength(1);
    expect(contas[0]).toMatchObject({ nome: "Caixa", tipo: "CAIXINHA", padrao: true, ativo: true });
    const padroes = await prisma.categoriaPadrao.findMany({ where: { empresaId }, include: { categoria: { select: { nome: true, tipo: true } } } });
    const da = (op: string) => padroes.find((p: any) => p.operacao === op)?.categoria;
    expect(da("ORCAMENTO")).toEqual({ nome: "Receitas de Serviços", tipo: "RECEITA" });
    expect(da("CONTRATO")?.nome).toBe("Receitas de Serviços");
    expect(da("COMISSAO")?.tipo).toBe("DESPESA");
  });

  it("nasce com os cinco formulários de split, iguais aos do Importar da biblioteca", async () => {
    const { BIBLIOTECA } = await import("@/lib/formularios/biblioteca");
    const rota = await import("@/app/api/formularios/biblioteca/route");
    const ler = (onde: any) => prisma.formularioTemplate.findMany({
      where: { empresaId, ...onde }, orderBy: { nome: "asc" },
      include: { historico: true, campos: { orderBy: { ordem: "asc" }, include: { condicoes: { include: { campoOrigem: { select: { label: true } } } } } } },
    });
    const semIds = (f: any) => ({
      origem: f.origemBiblioteca, descricao: f.descricao, ativo: f.ativo, visibilidade: f.visibilidade, tipoOsId: f.tipoOsId, antesDepois: f.historico[0].depois,
      campos: f.campos.map(({ id: _i, formularioId: _f, condicoes, ...c }: any) => ({ ...c, condicoes: condicoes.map((x: any) => [x.campoOrigem.label, x.operador, x.valor]) })),
    });
    const prontos = await ler({});
    expect(prontos.map((f: any) => f.nome)).toEqual(["corretiva", "higienizacao", "instalacao", "preventiva-mensal", "vistoria"].map((s) => BIBLIOTECA.find((m) => m.id === `split/${s}`)!.nome).sort());
    for (const f of prontos) {
      const r = await rota.POST(new NextRequest("http://localhost/api/formularios/biblioteca", { method: "POST", body: JSON.stringify({ modelo: f.origemBiblioteca.replace(/@.*/, "") }) }));
      expect(r.status).toBe(201);
      const [importado] = await ler({ id: (await r.json()).id });
      expect(importado.nome).toBe(`${f.nome} (2)`);
      expect(semIds(f)).toEqual(semIds(importado));
      expect(f.campos.length).toBeGreaterThan(3);
    }
  });

  it("nasce com os tipos de equipamento de fábrica, cada um com o checklist da preventiva, editável e excluível", async () => {
    const { TIPOS_DE_FABRICA, ITEM_FLUIDO } = await import("@/lib/checklist/padrao");
    const { modelosDaAtividade, SEM_CHECKLIST } = await import("@/lib/checklist/modelos-server");
    const { itensDoChecklist } = await import("@/lib/formularios/checklist-novo");
    const { resolverTipoEquipamentoId } = await import("@/lib/tipo-equipamento");
    const rota = await import("@/app/api/tipos-equipamento/[id]/checklist/route");
    const tipos = await prisma.tipoEquipamentoCustom.findMany({ where: { empresaId }, include: { checklistItens: { orderBy: { ordem: "asc" } } } });
    expect(tipos.map((t: any) => t.nome).sort()).toEqual(TIPOS_DE_FABRICA.map((t) => t.nome).sort());
    for (const f of TIPOS_DE_FABRICA) {
      const t = tipos.find((x: any) => x.chaveEnum === f.chave);
      expect(t.checklistItens.map((i: any) => i.texto)).toEqual(f.itens.map((i) => (/gás refrigerante/.test(i.texto) ? ITEM_FLUIDO.texto : i.texto)));
      expect(t.checklistItens.every((i: any) => i.modeloId === null && i.ativo && (i.tipoResposta !== "MEDICAO" || i.unidade))).toBe(true);
    }
    const split = tipos.find((t: any) => t.chaveEnum === "AR_CONDICIONADO_SPLIT");
    expect(split.checklistItens.find((i: any) => i.texto === "Pressão de sucção")).toMatchObject({ unidade: "psi", grandeza: "SUCCAO" });
    // O equipamento novo usa o tipo que já nasceu, sem criar outro
    expect(await resolverTipoEquipamentoId(empresaId, "AR_CONDICIONADO_SPLIT")).toBe(split.id);

    // Só a manutenção programada responde: a instalação e a corretiva seguem sem checklist
    const doApp = async (nome: string) => {
      const tipoOs = await prisma.tipoOs.findFirst({ where: { empresaId, nome } });
      const m = await modelosDaAtividade({ id: "x", empresaId, tipoOsId: tipoOs.id, status: "AGENDADA" }, [split.id]);
      return m.get(split.id) === SEM_CHECKLIST ? null : (await itensDoChecklist(empresaId, m)).length;
    };
    for (const nome of ["Manutenção Preventiva", "PMOC"]) expect(await doApp(nome), nome).toBe(split.checklistItens.length);
    for (const nome of ["Instalação", "Manutenção Corretiva", "Visita Técnica", "Orçamento/Vistoria"]) expect(await doApp(nome), nome).toBeNull();

    // A empresa edita e exclui: é dela
    const p = { params: Promise.resolve({ id: split.id }) };
    const gravar = (itens: any[]) => rota.PUT(new NextRequest(`http://localhost/api/tipos-equipamento/${split.id}/checklist`, { method: "PUT", body: JSON.stringify({ itens }) }), p);
    const r = await gravar([{ id: split.checklistItens[0].id, texto: "Filtros lavados", tipoResposta: "OK_ATENCAO_NA", pedirFoto: false, pedirObservacao: false }]);
    expect(r.status).toBe(200);
    expect((await r.json()).itens.map((i: any) => i.texto)).toEqual(["Filtros lavados"]);
    expect((await (await gravar([])).json()).itens).toEqual([]);
    expect(await doApp("Manutenção Preventiva")).toBe(0);
  });

  it("o tipo que nasceu pronto sai com o checklist dele; com equipamento ou resposta gravada, não", async () => {
    const { excluirCadastro } = await import("@/lib/cadastros/servidor");
    const tipo = async (chaveEnum: any) => (await prisma.tipoEquipamentoCustom.findFirst({ where: { empresaId, chaveEnum }, include: { checklistItens: true } }))!;
    const excluir = (id: string) => excluirCadastro("tipos-equipamento", id, empresaId);

    const livre = await tipo("CHILLER");
    expect(await excluir(livre.id)).toEqual({ ok: true });
    expect(await prisma.checklistTipoItem.count({ where: { tipoEquipamentoId: livre.id } })).toBe(0);

    // Equipamento que já foi do tipo e respondeu: a resposta é histórico e segura o tipo
    const split = await tipo("AR_CONDICIONADO_SPLIT"), cassete = await tipo("CASSETE");
    const u = await prisma.usuario.create({ data: { empresaId, nome: "Lia Prado", email: "lia@tipos.exemplo", senha: "x", role: "ADMIN" } });
    const c = await prisma.cliente.create({ data: { empresaId, nome: "Mercado Fictício", unidades: { create: { empresaId, nome: "Loja" } } }, include: { unidades: true } });
    const eq = await prisma.equipamento.create({ data: { empresaId, unidadeId: c.unidades[0].id, tipo: "AR_CONDICIONADO_SPLIT", tipoEquipamentoId: split.id, marca: "", modelo: "" } });
    expect(await excluir(split.id)).toMatchObject({ ok: false, status: 409, erro: expect.stringContaining("Em uso: 1 equipamento ativo") });
    const os = await prisma.ordemServico.create({ data: { empresaId, numero: "OS-9", clienteId: c.id, descricao: "Preventiva", criadoPorId: u.id, atividades: { create: { empresaId, titulo: "Preventiva" } } }, include: { atividades: true } });
    await prisma.checklistResposta.create({ data: { empresaId, atividadeId: os.atividades[0].id, equipamentoId: eq.id, itemId: split.checklistItens[0].id, textoItem: split.checklistItens[0].texto, status: "OK" } });
    // Iniciar a visita guarda o checklist de todos os tipos: a marca, com modelo próprio ou não, não segura o tipo que ninguém usa
    const vrf = await tipo("VRF");
    const modelo = await prisma.checklistModelo.create({ data: { empresaId, tipoEquipamentoId: vrf.id, nome: "Semestral" } });
    await prisma.atividadeChecklistModelo.create({ data: { empresaId, atividadeId: os.atividades[0].id, tipoEquipamentoId: vrf.id, modeloId: modelo.id } });
    expect(await excluir(vrf.id)).toEqual({ ok: true });
    await prisma.equipamento.update({ where: { id: eq.id }, data: { tipoEquipamentoId: cassete.id } });
    expect(await excluir(split.id)).toMatchObject({ ok: false, status: 409, erro: expect.stringContaining("resposta de checklist") });
    expect(await prisma.checklistTipoItem.count({ where: { tipoEquipamentoId: split.id } })).toBe(split.checklistItens.length);
  });

  it("empresa que já existe não ganha tipo nem checklist (nem ao completar os tipos de OS)", async () => {
    const { completarPadroesDaEmpresa } = await import("@/lib/empresa/criar-empresa");
    const outra = await prisma.empresa.create({ data: { nome: "Antiga Teste", cnpj: "11444777000161", email: "a@antiga.exemplo" } });
    await completarPadroesDaEmpresa(prisma, outra.id);
    expect(await prisma.tipoEquipamentoCustom.count({ where: { empresaId: outra.id } })).toBe(0);
    expect(await prisma.checklistTipoItem.count({ where: { empresaId: outra.id } })).toBe(0);
    expect(await prisma.tipoOs.count({ where: { empresaId: outra.id, checklistGeral: false } })).toBe(0);
  });

  it("a primeira conta corrente vira a padrão na empresa nova; na que já existia, a escolha fica", async () => {
    const criar = async (nome: string) => {
      const r = await rotaCadastro.POST(new NextRequest("http://localhost/api/cadastros/contas-bancarias", { method: "POST", body: JSON.stringify({ nome, tipo: "CORRENTE", codigoBanco: "077", agencia: "0001", conta: "12345-6", modalidade: "PJ", saldoInicial: 0, saldoInicialEm: "2026-12-01" }) }), { params: Promise.resolve({ entidade: "contas-bancarias" }) });
      expect(r.status, JSON.stringify(await r.clone().json())).toBeLessThan(300);
    };
    const padrao = async () => (await prisma.contaBancaria.findMany({ where: { empresaId, padrao: true } })).map((c: any) => c.nome);
    await corte(ANTES);
    await criar("Banco antigo");
    expect(await padrao()).toEqual(["Caixa"]);
    await corte(DEPOIS);
    await criar("Banco novo");
    expect(await padrao()).toEqual(["Banco novo"]);
  });

  it("a empresa que já usava o Frivo nunca vê os Primeiros passos", async () => {
    await corte(ANTES);
    expect(await carregar(u)).toBeNull();
  });

  it("conta do cadastro e some quando a pessoa fecha (só para ela)", async () => {
    await corte(DEPOIS);
    expect(await carregar(u)).toMatchObject({ feitos: 0, total: 6, proximo: { id: "empresa" } });
    await prisma.empresa.update({ where: { id: empresaId }, data: { endereco: "Rua 10", cidade: "Goiânia" } });
    await prisma.tecnico.create({ data: { empresaId, nome: "Rafael Lima", cpf: "52998224725", telefone: "62999990001", email: "DONO@brisa.exemplo", especialidades: [] } });
    expect(await carregar(u)).toMatchObject({ feitos: 2, proximo: { id: "orcamento" } });

    const put = (corpo: unknown) => rotaPref.PUT(new NextRequest("http://localhost/api/preferencias/primeirosPassos", { method: "PUT", body: JSON.stringify(corpo) }), { params: Promise.resolve({ chave: "primeirosPassos" }) });
    expect((await put({ fechado: false })).status).toBe(400);
    expect((await put({ fechado: true })).status).toBe(200);
    expect(await carregar(u)).toBeNull();
    expect(await carregar({ ...u, id: "outra-pessoa" })).not.toBeNull();
  });

  it("entra no Início enquanto houver passo por fazer, mesmo depois da primeira OS; a OS concluída leva à cobrança dela", async () => {
    const { rotaInicialDoUsuario } = await import("@/lib/inicio/servidor");
    await corte(DEPOIS);
    const cliente = await prisma.cliente.create({ data: { empresaId, nome: "Dona Marta" } });
    const os = await prisma.ordemServico.create({ data: { empresaId, numero: "OS-1", clienteId: cliente.id, criadoPorId: u.id, descricao: "Split pingando" } });
    expect(await rotaInicialDoUsuario(u)).toBe("/dashboard"); // antes: a Agenda, com o cartão pela metade
    const passo = async (id: string) => (await carregar(u)).passos.find((p: any) => p.id === id);
    expect((await passo("empresa")).falta).toBe("Falta: endereço, cidade");
    expect((await passo("receber")).botao).toBe("Contas a receber");
    await prisma.ordemServico.update({ where: { id: os.id }, data: { status: "CONCLUIDA", dataConclusao: new Date() } });
    expect(await passo("receber")).toMatchObject({ botao: "Cobrar a OS", href: `/ordens/${os.id}?aba=cobranca` });
    const fatura = await prisma.medicao.create({ data: { empresaId, clienteId: cliente.id, numero: "1", tokenPublico: "fatura-da-aprovacao", avulsa: true, status: "APROVADA", valorLiquido: 100 } });
    expect(await passo("receber")).toMatchObject({ botao: "Abrir a fatura", href: `/financeiro/faturas/${fatura.id}` });
    await prisma.medicao.update({ where: { id: fatura.id }, data: { status: "CANCELADA" } });
    expect((await passo("receber")).botao).toBe("Cobrar a OS");
    await prisma.ordemServico.update({ where: { id: os.id }, data: { emGarantia: true } });
    expect((await passo("receber")).botao).toBe("Contas a receber");
    await prisma.preferenciaUsuario.create({ data: { usuarioId: u.id, chave: "primeirosPassos", valor: { fechado: true } } });
    expect(await rotaInicialDoUsuario(u)).toBe("/calendario");
    await corte(ANTES);
    expect(await rotaInicialDoUsuario(u)).toBe("/calendario");
  });

  it("a ficha de quem está logado: pelo e-mail, ou pelo nome quando ela ainda está sem e-mail", async () => {
    expect(await fichaDoLogin(empresaId, u)).toBeNull();
    const t = await prisma.tecnico.create({ data: { empresaId, nome: "rafael lima", cpf: "52998224725", telefone: "62999990001", especialidades: [] } });
    expect(await fichaDoLogin(empresaId, u)).toEqual({ id: t.id });
    await prisma.tecnico.update({ where: { id: t.id }, data: { email: "outro@brisa.exemplo" } });
    expect(await fichaDoLogin(empresaId, u)).toBeNull();
  });

  it("técnico novo no cadastro curto nasce com todos os tipos de OS; na empresa que já existia, com nenhum", async () => {
    const rota = await import("@/app/api/tecnicos/route");
    const criar = async (cpf: string, extra = {}) => {
      const r = await rota.POST(new NextRequest("http://localhost/api/tecnicos", { method: "POST", body: JSON.stringify({ nome: "Marcos Silva", cpf, telefone: "62988880001", tipo: "TECNICO_CAMPO", tipoEquipe: "CAMPO", ...extra }) }));
      expect(r.status, JSON.stringify(await r.clone().json())).toBe(201);
      return (await prisma.tecnico.findUnique({ where: { id: (await r.json()).id }, include: { competencias: true } })).competencias.length;
    };
    const tipos = await prisma.tipoOs.count({ where: { empresaId, ativo: true } });
    expect(tipos).toBeGreaterThan(0);
    await corte(DEPOIS);
    expect(await criar("52998224725")).toBe(tipos);
    expect(await criar("11144477735", { competenciaIds: [] })).toBe(0); // desmarcou na ficha: vale a escolha
    // Cadastrado dentro da OS (manda só o tipo dela): na empresa nova, nasce habilitado em todos
    const um = (await prisma.tipoOs.findFirst({ where: { empresaId, ativo: true } })).id;
    expect(await criar("12345678909", { competenciaIds: [um], cadastroCurto: true })).toBe(tipos);
    await corte(ANTES);
    expect(await criar("39053344705")).toBe(0);
  });
});
