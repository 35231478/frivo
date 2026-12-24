/**
 * Campos obrigatórios do cliente, portal e QR Code valem em toda tela, contra PostgreSQL real, nos dois sentidos:
 *  - "Exigir pelo menos um endereço": na planilha de clientes e na edição completa;
 *  - a etiqueta Cliente num fornecedor: os obrigatórios valem para o cliente que nasce;
 *  - o cadastro rápido manda o celular (exigido, o servidor aceita);
 *  - quem só visualiza Configurações lê os valores reais do portal, e continua sem salvar;
 *  - WhatsApp do QR Code: telefone conferido, e o botão desligado vale também com a página inativa;
 *  - as colunas sem leitor: a rota não devolve nem grava, e a tela antiga que ainda as manda continua salvando.
 *   PG_TESTE_URL=… npx vitest run tests/unit/config-clientes-portal-qr-pg --maxWorkers=1
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { NextRequest } from "next/server";
import { montarPermissoes, permissoesTotais } from "@/lib/permissoes";
import { CLIENTE } from "@/components/cadastro-rapido/definicoes";
import { MSG_WHATSAPP_QR, QR_CONFIG_PADRAO } from "@/lib/qr-config-regra";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_cfg_cli_portal_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("@/lib/auth-portal", () => ({ getPortalSession: vi.fn(async () => null) }));
vi.setConfig({ testTimeout: 60_000 });

const MORTAS = ["clienteRtObrigatorio", "clienteArtObrigatorio", "clienteExigirDocumento", "osExigirFoto", "osPermitirSemContrato", "osExigirQuestionario", "osPermitirEdicaoConcluida",
  "notifEmailAbrirOs", "notifEmailConcluirOs", "notifWhatsappAbrirOs", "notifWhatsappConcluirOs", "mostrarMapa", "mostrarDistancia", "mostrarTecnicoProximo"];
const DESLIGADAS = { clienteEmailObrigatorio: false, clienteWhatsappObrigatorio: false, clienteTelefoneObrigatorio: false, clienteCepObrigatorio: false, clienteExigirUnidade: false };

describe.skipIf(!URL_PG)("Clientes, portal e QR Code: a configuração vale em toda tela (PostgreSQL real)", () => {
  let prisma: any;
  const logar = (permissoes: unknown = permissoesTotais(), role = "ADMIN") => {
    sessao.atual = { user: { id: "uA", name: "Ana", email: "ana@x.ficticio", empresaId: "e1", role, permissoes, tecnicoId: null } };
  };
  const chamar = async (mod: any, metodo: string, corpo?: unknown, params: Record<string, string> = {}) => {
    const req = new NextRequest("http://localhost/api", { method: metodo, ...(corpo !== undefined && { headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) }) });
    const r: Response = await mod[metodo](req, { params: Promise.resolve(params) });
    return { status: r.status, json: await r.json().catch(() => null) };
  };
  const configurar = (dados: Record<string, unknown>) => prisma.configuracao.upsert({ where: { empresaId: "e1" }, create: { empresaId: "e1", ...dados }, update: dados });

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=8`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe",
    });
    process.env.DATABASE_URL = url;
    process.env.NEXTAUTH_SECRET ||= "segredo-de-teste-0123456789abcdef";
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await prisma.empresa.create({ data: { id: "e1", nome: "Polar Demo", cnpj: "11222333000181", email: "e1@polar.ficticio", celular: "(11) 98888-7777" } });
    await prisma.usuario.create({ data: { id: "uA", empresaId: "e1", nome: "Ana", email: "ana@x.ficticio", senha: "x" } });
  }, 180_000);
  beforeEach(async () => { logar(); await configurar(DESLIGADAS); });
  afterAll(async () => {
    vi.unstubAllGlobals();
    await prisma?.$disconnect();
    if (URL_PG) execFileSync("psql", [URL_PG, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  it("planilha de clientes: a linha nova sem endereço vira erro só com a exigência ligada; a cidade já basta; a que atualiza passa", async () => {
    const { carregarContexto, conferirObrigatoriosCliente } = await import("@/lib/importacao/servidor");
    const { analisar } = await import("@/lib/importacao/motor");
    const { IMPORTACOES } = await import("@/lib/importacao/entidades");
    await prisma.cliente.create({ data: { empresaId: "e1", nome: "Ja Existe", tipoPessoa: "JURIDICA" } });
    const tabela = [["nome", "cidade"], ["Sem Endereco", ""], ["Com Cidade", "Goiânia"], ["Ja Existe", ""]];
    const analise = async () => conferirObrigatoriosCliente("clientes", analisar(tabela, IMPORTACOES.clientes, await carregarContexto("clientes", "e1", true)), "e1");
    expect((await analise()).resumo).toMatchObject({ criar: 2, atualizar: 1, erros: 0 });
    await configurar({ clienteExigirUnidade: true });
    const a = await analise();
    expect(a.resumo).toMatchObject({ criar: 1, atualizar: 1, erros: 1 });
    expect(a.linhas[0]).toMatchObject({ status: "erro", erros: ["endereco: obrigatório nas preferências da empresa."] });
  });

  it("edição completa: sem endereço nem local, recusa só com a exigência ligada; com um local ativo ou o endereço, salva", async () => {
    const rota = await import("@/app/api/clientes/[id]/route");
    const c = await prisma.cliente.create({ data: { empresaId: "e1", nome: "Sem Lugar", tipoPessoa: "JURIDICA" } });
    const salvar = (extra: object = {}) => chamar(rota, "PUT", { tipoPessoa: "JURIDICA", nome: "Sem Lugar", ...extra }, { id: c.id });
    expect((await salvar()).status).toBe(200);
    await configurar({ clienteExigirUnidade: true });
    const r = await salvar();
    expect(r.status).toBe(400);
    expect(Object.keys(r.json.campos)).toEqual(["endereco"]);
    const local = await prisma.unidade.create({ data: { empresaId: "e1", clienteId: c.id, nome: "Matriz" } });
    expect((await salvar()).status).toBe(200);
    await prisma.unidade.update({ where: { id: local.id }, data: { ativo: false } });
    expect((await salvar()).status).toBe(400);
    expect((await salvar({ cidade: "Goiânia" })).status).toBe(200);
  });

  it("etiqueta Cliente num fornecedor: falta o exigido, não nasce e diz o que falta; preenchido ou com a exigência desligada, nasce", async () => {
    const rota = await import("@/app/api/cadastros-perfis/route");
    const f = async (nome: string, dados: object = {}) => (await prisma.fornecedor.create({ data: { empresaId: "e1", nome, ...dados } })).id;
    const marcar = async (id: string) => (await chamar(rota, "POST", { itens: [{ tipo: "fornecedor", id }], perfil: "cliente", marcar: true })).json;
    const livre = await f("Fornecedor Livre");
    expect((await marcar(livre)).feitos).toBe(1);
    await configurar({ clienteEmailObrigatorio: true });
    const sem = await f("Fornecedor Sem Email");
    expect(await marcar(sem)).toMatchObject({ feitos: 0, recusados: [{ nome: "Fornecedor Sem Email", motivo: "Informe o e-mail: obrigatório nas preferências da empresa." }] });
    expect(await prisma.cliente.count({ where: { nome: "Fornecedor Sem Email" } })).toBe(0);
    expect((await marcar(await f("Fornecedor Com Email", { email: "f@forn.ficticio" }))).feitos).toBe(1);
    await configurar({ clienteEmailObrigatorio: false, clienteExigirUnidade: true });
    expect((await marcar(sem)).recusados[0].motivo).toMatch(/^Informe o endereço/);
    expect((await marcar(await f("Fornecedor Com Cidade", { cidade: "Goiânia" }))).feitos).toBe(1);
  });

  it("cadastro rápido: o celular aparece, sem ser obrigatório na janela, e chega ao servidor que o exige", async () => {
    const campo = CLIENTE.campos.find((c) => c.nome === "celular");
    expect(campo).toMatchObject({ label: "Celular (WhatsApp)" });
    expect(campo?.obrigatorio).toBeFalsy();
    expect(CLIENTE.campos.find((c) => c.nome === "cpfCnpj")?.obrigatorio).toBeFalsy();
    const { POST } = await import("@/app/api/clientes/route");
    vi.stubGlobal("fetch", vi.fn(async (_url: string, init: any) => POST(new NextRequest("http://localhost/api/clientes", init))));
    await configurar({ clienteWhatsappObrigatorio: true });
    await expect(CLIENTE.criar({ tipoPessoa: "FISICA", nome: "Rapido Um" })).rejects.toThrow("Informe o celular (WhatsApp)");
    const c: any = await CLIENTE.criar({ tipoPessoa: "FISICA", nome: "Rapido Dois", celular: "(11) 97777-1111" });
    expect((await prisma.cliente.findUnique({ where: { id: c.id } })).celular).toBe("(11) 97777-1111");
    await configurar({ clienteWhatsappObrigatorio: false });
    await CLIENTE.criar({ tipoPessoa: "FISICA", nome: "Rapido Tres" });
    vi.unstubAllGlobals();
  });

  it("portal: quem só visualiza Configurações lê os valores da empresa e não salva; sem a permissão, nem lê", async () => {
    const rota = await import("@/app/api/configuracoes/route");
    await configurar({ portalAceiteObrigatorio: true, preventivaToleranciaDias: 5, portalVideosPorDia: 7, orcamentoValidadeDias: 33 });
    logar(montarPermissoes({ configuracoes: ["visualizar"] }), "OPERADOR");
    const lido = (await chamar(rota, "GET")).json;
    expect(lido).toMatchObject({ portalAceiteObrigatorio: true, preventivaToleranciaDias: 5, portalVideosPorDia: 7 });
    expect(lido).not.toHaveProperty("orcamentoValidadeDias"); // só a tela do portal
    expect((await chamar(rota, "PUT", { preventivaToleranciaDias: 0 })).status).toBe(403);
    logar(montarPermissoes({ clientes: ["visualizar"] }), "OPERADOR");
    expect((await chamar(rota, "GET")).json).not.toHaveProperty("portalAceiteObrigatorio");
  });

  it("colunas sem leitor: não saem, não gravam, e a tela antiga que as manda continua salvando", async () => {
    const rota = await import("@/app/api/configuracoes/route");
    const select = Object.fromEntries(MORTAS.map((m) => [m, true]));
    const antes = await prisma.configuracao.findUnique({ where: { empresaId: "e1" }, select });
    const invertidas = Object.fromEntries(MORTAS.map((m) => [m, !antes[m]]));
    const r = await chamar(rota, "PUT", { ...invertidas, osAndamentoAoVivo: false });
    expect(r.status).toBe(200);
    expect(await prisma.configuracao.findUnique({ where: { empresaId: "e1" }, select })).toEqual(antes);
    expect((await prisma.configuracao.findUnique({ where: { empresaId: "e1" } })).osAndamentoAoVivo).toBe(false); // a opção viva grava
    const lido = (await chamar(rota, "GET")).json;
    for (const m of MORTAS) { expect(lido).not.toHaveProperty(m); expect(r.json).not.toHaveProperty(m); }
  });

  it("QR Code, salvar: o WhatsApp sem DDD ou que não é telefone é recusado no campo; telefone e vazio gravam", async () => {
    const rota = await import("@/app/api/configuracoes/qr-code/route");
    for (const ruim of ["abc", "99999-9999"]) {
      const r = await chamar(rota, "PUT", { ...QR_CONFIG_PADRAO, whatsappNumero: ruim });
      expect([r.status, r.json.erro, r.json.campos.whatsappNumero]).toEqual([400, MSG_WHATSAPP_QR, MSG_WHATSAPP_QR]);
    }
    for (const bom of ["", "  ", "(21) 97777-6666", "+55 21 97777-6666"])
      expect((await chamar(rota, "PUT", { ...QR_CONFIG_PADRAO, whatsappNumero: bom })).status).toBe(200);
  });

  it("QR Code, página: número gravado que não é telefone usa o celular da empresa; página inativa respeita o botão do WhatsApp", async () => {
    await prisma.cliente.create({ data: { id: "cQ", empresaId: "e1", nome: "Do QR", unidades: { create: { id: "uQ", empresaId: "e1", nome: "Matriz" } } } });
    await prisma.equipamento.create({ data: { id: "eq1", empresaId: "e1", unidadeId: "uQ", nome: "Split", tipo: "AR_CONDICIONADO_SPLIT", marca: "LG", modelo: "X" } });
    await prisma.qrcode.create({ data: { empresaId: "e1", codigo: "QR-1", tokenPublico: "tokqr", equipamentoId: "eq1" } });
    const { default: Pagina } = await import("@/app/(publico)/qr/[token]/page");
    const abrir = async (qr: object) => { await configurar({ qrConfig: { ...QR_CONFIG_PADRAO, ...qr } }); return (await Pagina({ params: Promise.resolve({ token: "tokqr" }) })) as any; };
    expect((await abrir({ whatsappNumero: "abc" })).props.dados.botoes.whatsapp).toBe("https://wa.me/5511988887777");
    expect((await abrir({ whatsappNumero: "(21) 97777-6666" })).props.dados.botoes.whatsapp).toBe("https://wa.me/5521977776666");
    expect(renderToStaticMarkup(await abrir({ paginaPublicaAtiva: false, botaoWhatsapp: true }))).toContain("https://wa.me/5511988887777");
    expect(renderToStaticMarkup(await abrir({ paginaPublicaAtiva: false, botaoWhatsapp: false }))).not.toContain("wa.me");
  });
});
