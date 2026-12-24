/**
 * CADASTRO ÚNICO (tela única Clientes e fornecedores, 22/12) e EXCLUIR — rotas reais, Prisma real, PostgreSQL real.
 * Prova:
 *  - mesmo CPF/CNPJ (de cliente ou de quem é só fornecedor, com outra pontuação) abre o que já existe: 409 com o
 *    link, nada criado; o da outra empresa não conta;
 *  - quem é só fornecedor ganha a etiqueta Cliente: o cliente nasce LIGADO a ele (um cadastro só);
 *  - desmarcar Fornecedor tira a etiqueta e mantém a ligação e as contas; tirar com conta a pagar em aberto pergunta
 *    antes (409) e só grava com a confirmação; pelo menos uma etiqueta; sem a permissão de fornecedores = 403;
 *  - troca na lista em lote (cliente e só fornecedor juntos), com Desfazer; outra empresa recusada; histórico;
 *  - as abas da lista e a permissão (quem não vê fornecedores não vê a aba nem os só fornecedores);
 *  - Excluir: só o cliente sem histórico (com OS = 409, só Inativar); o fornecedor ligado só se desliga.
 *
 *   PG_TESTE_URL="postgresql://root@localhost/postgres?host=/var/run/postgresql" npx vitest run tests/unit/cadastro-unico-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { montarPermissoes, permissoesTotais } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_cadunico_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));

const logar = (empresaId = "e1", permissoes: any = permissoesTotais(), role = "ADMIN") => {
  sessao.atual = { user: { id: empresaId === "e1" ? "uA" : "uB", name: "Ana", email: "ana@x.com", empresaId, role, permissoes, tecnicoId: null } };
};

async function chamar(rota: string, metodo: string, params: Record<string, string> = {}, corpo?: unknown, busca = "") {
  const mod = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
  const req = new NextRequest(`http://localhost/api/x${busca}`, {
    method: metodo, headers: { "Content-Type": "application/json" }, body: corpo === undefined ? undefined : JSON.stringify(corpo),
  });
  const res: Response = await mod[metodo](req, { params: Promise.resolve(params) });
  return { status: res.status, json: (res.headers.get("content-type") ?? "").includes("json") ? await res.json().catch(() => null) : null };
}

vi.setConfig({ testTimeout: 60_000 });
const novo = (cpfCnpj: string, extra: Record<string, unknown> = {}) => ({ tipoPessoa: "JURIDICA", nome: "Cliente Teste", cpfCnpj, ...extra });

describe.skipIf(!URL_PG)("Cadastro único com etiquetas e Excluir (PostgreSQL real)", () => {
  let prisma: any;
  let whereClientes: typeof import("@/lib/listas/filtros").whereClientes;

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe",
    });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    ({ whereClientes } = await import("@/lib/listas/filtros"));
    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Clima Exemplo", cnpj: "12.345.678/0001-90", email: "e@x.com" },
      { id: "e2", nome: "Outra", cnpj: "98.765.432/0001-10", email: "o@x.com" },
    ] });
    await prisma.usuario.createMany({ data: [
      { id: "uA", empresaId: "e1", nome: "Ana", email: "ana@x.com", senha: "x", role: "ADMIN" },
      { id: "uB", empresaId: "e2", nome: "Bia", email: "bia@x.com", senha: "x", role: "ADMIN" },
    ] });
    // Quem existe só como fornecedor: o da e1 gravado só com dígitos; o da e2 com o CNPJ de outro teste
    await prisma.fornecedor.createMany({ data: [
      { id: "fExist", empresaId: "e1", nome: "Peças Exemplo Ltda", documento: "11222333000181" },
      { id: "fOutra", empresaId: "e2", nome: "Da outra", documento: "45723174000110" },
    ] });
    logar();
  }, 240_000);

  afterAll(async () => {
    await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await prisma?.$disconnect();
  });

  it("mesmo CNPJ de quem é só fornecedor: 409 com o cadastro que existe; nada é criado", async () => {
    const r = await chamar("clientes", "POST", {}, { ...novo("11.222.333/0001-81"), perfilFornecedor: true });
    expect(r.status).toBe(409);
    expect(r.json.existente).toMatchObject({ tipo: "fornecedor", id: "fExist", nome: "Peças Exemplo Ltda", href: "/clientes/fornecedor/fExist", etiquetas: ["Fornecedor"] });
    expect(r.json.erro).toBe("Já existe o cadastro Peças Exemplo Ltda com este CPF/CNPJ.");
    expect(await prisma.cliente.count({ where: { empresaId: "e1" } })).toBe(0);
    // o mesmo pela consulta do formulário (ao sair do campo)
    const e = await chamar("cadastros-perfis/existe", "GET", {}, undefined, "?documento=11222333000181");
    expect(e.json.existente).toMatchObject({ tipo: "fornecedor", id: "fExist" });
    // a tela "só fornecedor" também não repete
    const f = await chamar("cadastros-perfis/fornecedor", "POST", {}, { nome: "Outro", tipoPessoa: "JURIDICA", cpfCnpj: "11.222.333/0001-81" });
    expect(f.status).toBe(409);
  });

  it("quem é só fornecedor ganha a etiqueta Cliente no formulário: o cliente nasce ligado a ele (um cadastro só)", async () => {
    const r = await chamar("clientes", "POST", {}, { ...novo("11.222.333/0001-81", { nome: "Peças Exemplo Ltda" }), perfilCliente: true, perfilFornecedor: true, fornecedorId: "fExist" });
    expect(r.status).toBe(201);
    expect(await prisma.fornecedor.findUnique({ where: { id: "fExist" } })).toMatchObject({ clienteId: r.json.id, perfilFornecedor: true });
    expect(await prisma.fornecedor.count({ where: { empresaId: "e1" } })).toBe(1);
    // outra empresa: o fornecedor dela não serve
    const outra = await chamar("clientes", "POST", {}, { ...novo("45.723.174/0001-10"), fornecedorId: "fOutra" });
    expect(outra.status).toBe(404);
  });

  it("sem fornecedor de mesmo CNPJ na empresa (o da outra empresa não conta): a etiqueta Fornecedor cria o fornecedor ligado", async () => {
    const r = await chamar("clientes", "POST", {}, { ...novo("45.723.174/0001-10", { telefone: "6233334444", email: "a@b.com" }), perfilFornecedor: true });
    expect(r.status).toBe(201);
    expect(r.json.perfilFornecedor.acao).toBe("criado");
    const f = await prisma.fornecedor.findUnique({ where: { id: r.json.perfilFornecedor.fornecedorId } });
    expect(f).toMatchObject({ empresaId: "e1", clienteId: r.json.id, documento: "45723174000110", nome: "Cliente Teste", email: "a@b.com", perfilFornecedor: true });
    expect((await prisma.fornecedor.findUnique({ where: { id: "fOutra" } })).clienteId).toBeNull();
  });

  it("desmarcar Fornecedor: a etiqueta sai e a ligação fica; conta a pagar em aberto pergunta antes; pelo menos uma; 403 sem permissão", async () => {
    const c = await prisma.fornecedor.findUnique({ where: { id: "fExist" } });
    const atual = await chamar("clientes/[id]", "GET", { id: c.clienteId });
    expect(atual.json.fornecedor).toEqual({ id: "fExist", nome: "Peças Exemplo Ltda", perfilFornecedor: true });
    const base = { tipoPessoa: "JURIDICA", nome: atual.json.nome, cpfCnpj: atual.json.cpfCnpj };

    logar("e1", montarPermissoes({ clientes: ["visualizar", "editar"] }), "OPERADOR");
    expect((await chamar("clientes/[id]", "PUT", { id: c.clienteId }, { ...base, perfilFornecedor: false })).status).toBe(403);
    expect((await chamar("clientes/[id]", "PUT", { id: c.clienteId }, { ...base, perfilFornecedor: true })).status).toBe(200);
    logar();
    // nenhuma etiqueta: recusado
    expect((await chamar("clientes/[id]", "PUT", { id: c.clienteId }, { ...base, perfilCliente: false, perfilFornecedor: false })).status).toBe(400);
    // conta a pagar em aberto: 409 e nada muda; com a confirmação, a etiqueta sai e a conta continua
    await prisma.contaPagar.create({ data: { id: "cp1", empresaId: "e1", numero: "CP-1", fornecedor: "Peças Exemplo Ltda", fornecedorId: "fExist", descricao: "Compra", valorTotal: 50, saldoRestante: 50, status: "PENDENTE" } });
    const aviso = await chamar("clientes/[id]", "PUT", { id: c.clienteId }, { ...base, perfilFornecedor: false });
    expect(aviso.status).toBe(409);
    expect(aviso.json.precisaConfirmar).toBe(true);
    expect((await prisma.fornecedor.findUnique({ where: { id: "fExist" } })).perfilFornecedor).toBe(true);
    const r = await chamar("clientes/[id]", "PUT", { id: c.clienteId }, { ...base, perfilFornecedor: false, confirmarPerfil: true });
    expect(r.status).toBe(200);
    expect(r.json.perfilFornecedor).toEqual({ acao: "desligado", fornecedorId: "fExist" });
    expect(await prisma.fornecedor.findUnique({ where: { id: "fExist" } })).toMatchObject({ clienteId: c.clienteId, perfilFornecedor: false, ativo: true });
    expect(await prisma.contaPagar.count({ where: { id: "cp1" } })).toBe(1);
    // marcar de novo religa o mesmo, sem criar outro
    const de = await chamar("clientes/[id]", "PUT", { id: c.clienteId }, { ...base, perfilFornecedor: true });
    expect(de.json.perfilFornecedor).toEqual({ acao: "religado", fornecedorId: "fExist" });
    expect(await prisma.fornecedor.count({ where: { empresaId: "e1" } })).toBe(2);
    // o histórico do cadastro registra a etiqueta
    const hist = await prisma.clienteAlteracao.findMany({ where: { clienteId: c.clienteId } });
    expect(JSON.stringify(hist)).toContain("perfilFornecedor");

    const est = await chamar("clientes", "POST", {}, { tipoPessoa: "ESTRANGEIRA", nome: "Importadora Sur", cpfCnpj: "PY-80012345", pais: "Paraguai" });
    expect(est.status).toBe(201);
    expect(est.json).toMatchObject({ tipoPessoa: "ESTRANGEIRA", cpfCnpj: "PY-80012345", pais: "Paraguai", perfilCliente: true });
    // CPF/CNPJ não é obrigatório (tela única, 22/12): sem documento também grava
    expect((await chamar("clientes", "POST", {}, { tipoPessoa: "ESTRANGEIRA", nome: "Sem doc", cpfCnpj: "  " })).status).toBe(201);
    expect((await chamar("clientes", "POST", {}, novo("11.111.111/1111-11"))).status).toBe(400);
  });

  it("troca na lista em lote (cliente e só fornecedor juntos), Desfazer, outra empresa e permissão", async () => {
    await prisma.cliente.create({ data: { id: "kLote", empresaId: "e1", tipoPessoa: "JURIDICA", nome: "Cliente Lote", cpfCnpj: "06.990.590/0001-23" } });
    await prisma.fornecedor.create({ data: { id: "fLote", empresaId: "e1", nome: "Fornecedor Lote", documento: null } });
    await prisma.fornecedor.create({ data: { id: "fE2", empresaId: "e2", nome: "Fornecedor da e2" } });
    // Cliente em lote: o cliente já tem (nada); o só fornecedor (sem CNPJ) vira cliente ligado; o da e2 é recusado
    const r = await chamar("cadastros-perfis", "POST", {}, { itens: [{ tipo: "cliente", id: "kLote" }, { tipo: "fornecedor", id: "fLote" }, { tipo: "fornecedor", id: "fE2" }], perfil: "cliente", marcar: true });
    expect(r.status).toBe(200);
    expect(r.json.feitos).toBe(1);
    expect(r.json.recusados).toEqual([{ nome: "Cadastro", motivo: "Cadastro não encontrado. Atualize a página." }]);
    const lig = await prisma.fornecedor.findUnique({ where: { id: "fLote" }, include: { cliente: true } });
    expect(lig.cliente).toMatchObject({ empresaId: "e1", nome: "Fornecedor Lote", perfilCliente: true });
    expect((await prisma.fornecedor.findUnique({ where: { id: "fE2" } })).clienteId).toBeNull();
    // Fornecedor em lote nos dois (o cliente sem fornecedor ganha um, ligado)
    const f = await chamar("cadastros-perfis", "POST", {}, { itens: [{ tipo: "cliente", id: "kLote" }, { tipo: "cliente", id: lig.clienteId }], perfil: "fornecedor", marcar: true });
    expect(f.json.feitos).toBe(1);
    expect(await prisma.fornecedor.findFirst({ where: { clienteId: "kLote" } })).toMatchObject({ perfilFornecedor: true });
    // Desfazer volta ao que era (a etiqueta sai; nada se apaga)
    const d = await chamar("cadastros-perfis", "POST", {}, { desfazer: f.json.desfazer });
    expect(d.json.desfeitos).toBe(1);
    expect(await prisma.fornecedor.findFirst({ where: { clienteId: "kLote" } })).toMatchObject({ perfilFornecedor: false });
    // tirar Cliente de quem só tem Cliente: recusado (pelo menos uma)
    const um = await chamar("cadastros-perfis", "POST", {}, { itens: [{ tipo: "cliente", id: "kLote" }], perfil: "cliente", marcar: false });
    expect(um.json.recusados[0].motivo).toBe("Marque pelo menos um: Cliente ou Fornecedor.");
    // sem a permissão de fornecedores: a etiqueta Fornecedor é recusada; sem nenhuma, 403
    logar("e1", montarPermissoes({ clientes: ["visualizar", "editar"] }), "OPERADOR");
    const sem = await chamar("cadastros-perfis", "POST", {}, { itens: [{ tipo: "cliente", id: "kLote" }], perfil: "fornecedor", marcar: true });
    expect(sem.json.recusados[0].motivo).toContain("Sem permissão");
    logar("e1", montarPermissoes({ clientes: ["visualizar"] }), "OPERADOR");
    expect((await chamar("cadastros-perfis", "POST", {}, { itens: [{ tipo: "cliente", id: "kLote" }], perfil: "cliente", marcar: true })).status).toBe(403);
    logar();
  });

  it("lista: as abas Todos, Clientes e Fornecedores; quem não vê fornecedores fica só em Clientes", async () => {
    await prisma.empresa.create({ data: { id: "e3", nome: "Base importada", cnpj: "11.444.777/0001-61", email: "b@x.com" } });
    await prisma.cliente.createMany({ data: [
      { id: "kNovo", empresaId: "e3", tipoPessoa: "JURIDICA", nome: "Atacado Novo", cpfCnpj: "11.111.111/0001-91" },
      { id: "kAmbos", empresaId: "e3", tipoPessoa: "JURIDICA", nome: "Aços Fornecedora", cpfCnpj: "22.222.222/0001-91" },
      { id: "kSoForn", empresaId: "e3", tipoPessoa: "JURIDICA", nome: "Ar Frio Peças", cpfCnpj: "33.333.333/0001-91", perfilCliente: false },
    ] });
    await prisma.fornecedor.createMany({ data: [
      { id: "gAmbos", empresaId: "e3", nome: "Aços Fornecedora", documento: "22222222000191", clienteId: "kAmbos" },
      { id: "gSoForn", empresaId: "e3", nome: "Ar Frio Peças", documento: "33333333000191", clienteId: "kSoForn" },
    ] });
    const nomes = async (sp: Record<string, string>, ve?: { clientes: boolean; fornecedores: boolean }) =>
      (await prisma.cliente.findMany({ where: whereClientes("e3", sp, [], ve).where, select: { id: true } })).map((c: any) => c.id).sort();
    // todo cadastro atual continua Cliente (coluna com padrão true): nada some de Clientes
    expect(await nomes({})).toEqual(["kAmbos", "kNovo"]);
    expect(await nomes({ perfil: "fornecedores" })).toEqual(["kAmbos", "kSoForn"]);
    expect(await nomes({ perfil: "todos" })).toEqual(["kAmbos", "kNovo", "kSoForn"]);
    expect(await nomes({ perfil: "todos", busca: "aços" })).toEqual(["kAmbos"]);
    // quem não vê fornecedores: a aba Fornecedores e Todos viram Clientes
    const soClientes = { clientes: true, fornecedores: false };
    expect(await nomes({ perfil: "fornecedores" }, soClientes)).toEqual(["kAmbos", "kNovo"]);
    expect(await nomes({ perfil: "todos" }, soClientes)).toEqual(["kAmbos", "kNovo"]);
    // outra empresa: nada daqui
    const doE1 = await prisma.cliente.findMany({ where: whereClientes("e1", { perfil: "todos" }).where, select: { empresaId: true } });
    expect(doE1.length).toBeGreaterThan(0);
    expect(doE1.every((c: any) => c.empresaId === "e1")).toBe(true);
    // a tela do só fornecedor: outra empresa = 404 no salvar
    logar("e2");
    expect((await chamar("cadastros-perfis/fornecedor/[id]", "PUT", { id: "fLote" }, { nome: "X", tipoPessoa: "JURIDICA", cpfCnpj: "" })).status).toBe(404);
    logar();
  });

  it("CPF/CNPJ não é obrigatório: dois clientes sem documento na mesma empresa; o boleto pede na hora de emitir", async () => {
    logar();
    const a = await chamar("clientes", "POST", {}, { tipoPessoa: "FISICA", nome: "Maria Sem Documento", cpfCnpj: "" });
    expect(a.status).toBe(201);
    const b = await chamar("clientes", "POST", {}, { tipoPessoa: "JURIDICA", nome: "Padaria Sem Documento" });
    expect(b.status).toBe(201);
    const sem = await prisma.cliente.findMany({ where: { empresaId: "e1", cpfCnpj: null }, select: { id: true } });
    expect(sem.map((c: any) => c.id)).toEqual(expect.arrayContaining([a.json.id, b.json.id]));
    // documento informado continua conferido
    expect((await chamar("clientes", "POST", {}, novo("11.111.111/1111-11"))).status).toBe(400);
    // editar sem documento grava; apagar o documento de quem tinha também
    expect((await chamar("clientes/[id]", "PUT", { id: a.json.id }, { tipoPessoa: "FISICA", nome: "Maria Sem Documento", cpfCnpj: "" })).status).toBe(200);
    // o boleto recusa antes de chamar o banco
    await prisma.contaReceber.create({ data: { id: "crSemDoc", empresaId: "e1", clienteId: a.json.id, numero: "CR-SD1", descricao: "Visita", valor: 100, status: "A_RECEBER", dataVencimento: new Date("2026-12-30T00:00:00Z") } });
    const boleto = await chamar("contas-receber/[id]/boleto", "POST", { id: "crSemDoc" }, {});
    expect(boleto.status).toBe(422);
    expect(boleto.json.erro).toBe("Informe o CPF/CNPJ do cliente para emitir o boleto.");
    // a nota mostra a pendência
    const { pendenciasTomador } = await import("@/lib/nfse/nota");
    expect(pendenciasTomador({ id: a.json.id, nome: "Maria", cpfCnpj: "", codigoCidade: null }).map((p) => p.texto)).toContain("CPF/CNPJ do cliente: informe para emitir a nota.");
  });

  // Fase 2 (22/12): a despesa para quem é só Cliente (o grupo "Outros cadastros" do seletor de Fornecedor)
  it("conta a pagar para quem é só Cliente: marca Fornecedor ao salvar (histórico); sem CNPJ; inativo; outra empresa; permissão", async () => {
    logar();
    await prisma.cliente.createMany({ data: [
      { id: "soCli", empresaId: "e1", nome: "Padaria Só Cliente", tipoPessoa: "JURIDICA", cpfCnpj: "04252011000110" },
      { id: "soCliSemDoc", empresaId: "e1", nome: "Seu Joaquim", tipoPessoa: "FISICA", cpfCnpj: null },
      { id: "soCliInativo", empresaId: "e1", nome: "Antigo Inativo", tipoPessoa: "FISICA", cpfCnpj: null, ativo: false },
      { id: "soCliOutra", empresaId: "e2", nome: "Cliente da Outra", tipoPessoa: "FISICA", cpfCnpj: null },
    ] });
    // A lista do seletor: só a empresa de quem pede, só ativos, só quem não tem a etiqueta Fornecedor
    const lista = await chamar("contas-pagar/outros-cadastros", "GET");
    expect(lista.status).toBe(200);
    const ids = lista.json.map((c: { id: string }) => c.id);
    expect(ids).toEqual(expect.arrayContaining(["soCli", "soCliSemDoc"]));
    expect(ids).not.toContain("soCliInativo");
    expect(ids).not.toContain("soCliOutra");
    const despesa = (corpo: Record<string, unknown>) => chamar("contas-pagar", "POST", {}, { descricao: "Troca de forno", valorTotal: 350, dataVencimento: "2099-12-10", dataCompetencia: "2099-12-01", contaBancariaId: null, ...corpo });
    // Cliente vira fornecedor: a conta grava o fornecedor ligado ao cadastro, com a etiqueta; o histórico registra
    const r = await despesa({ cadastroClienteId: "soCli" });
    expect(r.status).toBe(201);
    const f = await prisma.fornecedor.findFirst({ where: { empresaId: "e1", clienteId: "soCli" } });
    expect(f).toMatchObject({ perfilFornecedor: true, documento: "04252011000110", nome: "Padaria Só Cliente" });
    expect(r.json.fornecedorId).toBe(f.id);
    const hist = await prisma.clienteAlteracao.findMany({ where: { clienteId: "soCli" } });
    expect(hist.length).toBeGreaterThan(0);
    // Saiu dos "Outros cadastros" (já é Fornecedor); a segunda despesa usa o fornecedor de sempre, sem criar outro
    const depois = (await chamar("contas-pagar/outros-cadastros", "GET")).json.map((c: { id: string }) => c.id);
    expect(depois).not.toContain("soCli");
    expect((await despesa({ cadastroClienteId: "soCli" })).status).toBe(201);
    expect(await prisma.fornecedor.count({ where: { empresaId: "e1", clienteId: "soCli" } })).toBe(1);
    // Sem CPF/CNPJ: cria o fornecedor ligado, sem documento
    const s2 = await despesa({ cadastroClienteId: "soCliSemDoc" });
    expect(s2.status).toBe(201);
    expect(await prisma.fornecedor.findFirst({ where: { clienteId: "soCliSemDoc" } })).toMatchObject({ documento: null, perfilFornecedor: true });
    // Inativo: recusa, nada criado
    const ina = await despesa({ cadastroClienteId: "soCliInativo" });
    expect(ina.status).toBe(400);
    expect(JSON.stringify(ina.json)).toContain("inativo");
    expect(await prisma.fornecedor.count({ where: { clienteId: "soCliInativo" } })).toBe(0);
    // Outra empresa: não encontra, nada criado, nenhuma conta
    const antes = await prisma.contaPagar.count();
    const outra = await despesa({ cadastroClienteId: "soCliOutra" });
    expect(outra.status).toBe(400);
    expect(await prisma.fornecedor.count({ where: { clienteId: "soCliOutra" } })).toBe(0);
    expect(await prisma.contaPagar.count()).toBe(antes);
    // Um cadastro só: fornecedor e cliente juntos não
    expect((await despesa({ cadastroClienteId: "soCliSemDoc", fornecedorId: "fExist" })).status).toBe(400);
    // Sem Financeiro › Fluxo de caixa: nem a lista nem a despesa
    logar("e1", montarPermissoes({ financeiro: ["visualizar"], clientes: ["visualizar"] }), "OPERADOR");
    expect((await chamar("contas-pagar/outros-cadastros", "GET")).status).toBe(403);
    expect((await despesa({ cadastroClienteId: "soCliSemDoc" })).status).toBe(403);
    logar();
  });

  it("Excluir: sem histórico sai de vez (com locais e contatos; o fornecedor só desliga); com OS = 409; outra empresa = 404; RBAC", async () => {
    const r = await chamar("clientes", "POST", {}, {
      ...novo("27.865.757/0001-02", { endereco: "Rua A", numero: "1", cidade: "Goiânia", estado: "GO", cep: "74000-000" }),
      perfilFornecedor: true, contatos: [{ nome: "Rui", email: "rui@x.com", principal: true }],
    });
    expect(r.status).toBe(201);
    const id = r.json.id;
    expect(await prisma.unidade.count({ where: { clienteId: id } })).toBe(1);
    expect((await chamar("clientes/[id]/excluir", "GET", { id })).json).toEqual({ excluivel: true, historico: [] });

    // outra empresa e sem a permissão
    logar("e2");
    expect((await chamar("clientes/[id]/excluir", "DELETE", { id })).status).toBe(404);
    logar("e1", montarPermissoes({ clientes: ["visualizar", "editar"] }), "OPERADOR");
    expect((await chamar("clientes/[id]/excluir", "DELETE", { id })).status).toBe(403);
    logar();

    // com uma OS (no local dele): histórico, só Inativar
    const local = await prisma.unidade.findFirst({ where: { clienteId: id } });
    await prisma.ordemServico.create({ data: { id: "os1", empresaId: "e1", numero: "OS-1", clienteId: id, unidadeId: local.id, criadoPorId: "uA", descricao: "x" } });
    const recusa = await chamar("clientes/[id]/excluir", "DELETE", { id });
    expect(recusa.status).toBe(409);
    expect(recusa.json.historico).toContain("ordens de serviço");
    expect((await chamar("clientes/[id]/excluir", "GET", { id })).json.excluivel).toBe(false);
    await prisma.ordemServico.delete({ where: { id: "os1" } });

    // um equipamento no local também é histórico
    await prisma.equipamento.create({ data: { id: "eq1", empresaId: "e1", unidadeId: local.id, nome: "Split", tipo: "AR_CONDICIONADO_SPLIT", marca: "Exemplo", modelo: "X1" } });
    expect((await chamar("clientes/[id]/excluir", "GET", { id })).json.historico).toContain("equipamentos");
    await prisma.equipamento.delete({ where: { id: "eq1" } });

    const fornecedorId = r.json.perfilFornecedor.fornecedorId;
    const ok = await chamar("clientes/[id]/excluir", "DELETE", { id });
    expect(ok.status).toBe(200);
    expect(await prisma.cliente.count({ where: { id } })).toBe(0);
    expect(await prisma.unidade.count({ where: { clienteId: id } })).toBe(0);
    expect(await prisma.contatoCliente.count({ where: { clienteId: id } })).toBe(0);
    expect(await prisma.fornecedor.findUnique({ where: { id: fornecedorId } })).toMatchObject({ clienteId: null });
  });

  // Tela como no Conta Azul (23/12): Inativar e Excluir pela seleção e pela linha, cliente e só fornecedor juntos
  describe("Inativar e Excluir pela lista", () => {
    const massa = (acao: string, ids: string[]) => chamar("acoes-massa", "POST", {}, { entidade: "clientes", acao, ids });
    const fornecedor = (id: string, empresaId = "e1") => prisma.fornecedor.create({ data: { id, empresaId, nome: `Fornecedor ${id}` } });
    const cliente = (id: string, empresaId = "e1") => prisma.cliente.create({ data: { id, empresaId, nome: `Cliente ${id}`, tipoPessoa: "JURIDICA" } });
    const existe = async (id: string) => (await prisma.fornecedor.count({ where: { id } })) + (await prisma.cliente.count({ where: { id } }));

    it("Excluir em lote: os sem histórico saem; com conta a pagar ou OS ficam, com o motivo; de outra empresa, nunca", async () => {
      await Promise.all([fornecedor("fxLivre"), fornecedor("fxConta"), fornecedor("fxOutra", "e2"), cliente("cxLivre"), cliente("cxOS"), cliente("cxOutra", "e2")]);
      await prisma.contaPagar.create({ data: { id: "cpx", empresaId: "e1", numero: "CP-X", descricao: "Peças", fornecedor: "Fornecedor fxConta", fornecedorId: "fxConta", valorTotal: 10, saldoRestante: 10, dataVencimento: new Date("2026-12-30T12:00:00Z") } });
      await prisma.ordemServico.create({ data: { id: "osx", empresaId: "e1", numero: "OS-X", clienteId: "cxOS", criadoPorId: "uA", descricao: "x" } });
      const r = await massa("excluir", ["cxLivre", "cxOS", "cxOutra", "f:fxLivre", "f:fxConta", "f:fxOutra"]);
      expect(r.status).toBe(200);
      const itens = Object.fromEntries((r.json.resultados ?? r.json.itens).map((i: any) => [i.id, i]));
      expect(Object.entries(itens).filter(([, i]: any) => i.ok).map(([id]) => id).sort()).toEqual(["cxLivre", "f:fxLivre"]);
      expect(itens["cxOS"].motivo).toContain("ordens de serviço");
      expect(itens["f:fxConta"].motivo).toContain("contas a pagar");
      expect(await Promise.all(["cxLivre", "fxLivre", "cxOS", "fxConta", "cxOutra", "fxOutra"].map(existe))).toEqual([0, 0, 1, 1, 1, 1]);
    });

    it("Inativar e Reativar em lote com os dois tipos; sem a permissão de fornecedor, só o cliente muda; sem Excluir, 403", async () => {
      await Promise.all([fornecedor("fxI"), cliente("cxI")]);
      logar("e1", montarPermissoes({ clientes: ["visualizar", "editar", "excluir"] }), "OPERADOR");
      await massa("inativar", ["cxI", "f:fxI"]);
      const ativos = async () => [(await prisma.cliente.findUnique({ where: { id: "cxI" } })).ativo, (await prisma.fornecedor.findUnique({ where: { id: "fxI" } })).ativo];
      expect(await ativos()).toEqual([false, true]);
      expect((await massa("excluir", ["f:fxI"])).json).toBeTruthy();
      expect(await existe("fxI")).toBe(1);
      logar("e1", montarPermissoes({ clientes: ["visualizar", "editar"] }), "OPERADOR");
      expect((await massa("excluir", ["cxI"])).status).toBe(403);
      logar();
      await massa("inativar", ["f:fxI"]);
      expect(await ativos()).toEqual([false, false]);
      await massa("reativar", ["cxI", "f:fxI"]);
      expect(await ativos()).toEqual([true, true]);
    });

    it("Excluir da linha do só fornecedor: 409 com o histórico; outra empresa e ligado a cliente = 404; sem permissão = 403", async () => {
      await Promise.all([fornecedor("fxL"), fornecedor("fxLO", "e2"), cliente("cxL")]);
      await prisma.fornecedor.create({ data: { id: "fxLigado", empresaId: "e1", nome: "Ligado", clienteId: "cxL" } });
      const del = (id: string) => chamar("cadastros-perfis/fornecedor/[id]", "DELETE", { id });
      expect((await del("fxLO")).status).toBe(404);
      expect((await del("fxLigado")).status).toBe(404);
      const com = await del("fxConta");
      expect([com.status, com.json.historico]).toEqual([409, ["contas a pagar"]]);
      logar("e1", montarPermissoes({ clientes: ["visualizar", "editar", "excluir"] }), "OPERADOR");
      expect((await del("fxL")).status).toBe(403);
      logar();
      expect((await del("fxL")).status).toBe(200);
      expect(await existe("fxL")).toBe(0);
    });
  });

  it("Atualizar contratos: os reajustes em aberto são só os da empresa da sessão; sem Contratos › Editar = 403", async () => {
    logar("e1", montarPermissoes({ contratos: ["visualizar"] }), "OPERADOR");
    expect((await chamar("contratos/reajustes", "GET")).status).toBe(403);
    logar("e2");
    const r = await chamar("contratos/reajustes", "GET");
    expect([r.status, r.json]).toEqual([200, []]);
    logar();
  });
});
