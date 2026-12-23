/**
 * Varredura do operacional, lista de clientes, contra PostgreSQL real (a página e a rota de verdade):
 *  - "Só inadimplentes" filtra no banco e o total bate (o filtro antigo lia todos os clientes e calculava um por um);
 *  - o status financeiro aparece só como o aviso "Inadimplente" ao lado do nome; a coluna saiu;
 *  - "Mostrar inativos" mostra só os inativos;
 *  - a coluna Locais conta só os locais ativos (CLI-09);
 *  - o telefone do contato principal abre o WhatsApp (celular) ou a ligação (fixo); o número de OS abre as OS do cliente;
 *  - a visualização rápida (/api/clientes/[id]/resumo) traz contatos, locais ativos, OS em aberto e contratos, e o
 *    valor vencido só para quem vê o financeiro.
 *   PG_TESTE_URL="postgresql://postgres:postgres@localhost:5432/postgres" npx vitest run tests/unit/clientes-lista-varredura-pg
 */
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { renderToStaticMarkup } from "react-dom/server";
import { permissoesTotais, type Permissoes } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_cli_lista_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
const url = vi.hoisted(() => ({ atual: "" }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: () => {}, push: () => {}, refresh: () => {} }),
  usePathname: () => "/clientes", useSearchParams: () => new URLSearchParams(url.atual),
  redirect: (u: string) => { throw new Error(`REDIRECT ${u}`); },
}));
vi.setConfig({ testTimeout: 60_000 });

const logar = (permissoes: Permissoes = permissoesTotais()) => {
  sessao.atual = { user: { id: "u1", name: "Ana", email: "a@x.test", empresaId: "e1", role: "OPERADOR", permissoes, tecnicoId: null } };
};
const DIA = 86_400_000;

describe.skipIf(!URL_PG)("lista de clientes (PostgreSQL real)", () => {
  let prisma: any;

  async function lista(qs: string) {
    url.atual = qs;
    const { default: Pagina } = await import("@/app/(dashboard)/clientes/page");
    return renderToStaticMarkup(await Pagina({ searchParams: Promise.resolve(Object.fromEntries(new URLSearchParams(qs))) }));
  }
  const cartoes = (h: string) => [...h.matchAll(/data-cartao="([^"]+)"/g)].map((m) => m[1]);
  async function resumo(id: string) {
    const mod = await import("@/app/api/clientes/[id]/resumo/route");
    const res = await mod.GET(new NextRequest(`http://localhost/api/clientes/${id}/resumo`), { params: Promise.resolve({ id }) });
    return { status: res.status, json: await res.json().catch(() => null) };
  }

  beforeAll(async () => {
    const u = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=4`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: u }, stdio: "pipe",
    });
    process.env.DATABASE_URL = u;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await Promise.all([import("@/app/(dashboard)/clientes/page"), import("@/app/api/clientes/[id]/resumo/route")]);

    await prisma.empresa.create({ data: { id: "e1", nome: "Empresa Fictícia", cnpj: "12345678000190", email: "e1@x.test" } });
    await prisma.empresa.create({ data: { id: "e2", nome: "Outra Fictícia", cnpj: "98765432000110", email: "e2@x.test" } });
    await prisma.usuario.create({ data: { id: "u1", empresaId: "e1", nome: "Ana", email: "a@x.test", senha: "x" } });
    let doc = 10;
    const cli = (id: string, nome: string, extra: Record<string, unknown> = {}) => prisma.cliente.create({ data: { id, empresaId: "e1", nome, tipoPessoa: "JURIDICA", cpfCnpj: `00.000.000/0001-${doc++}`, ...extra } });
    await cli("cA", "Alfa Refrigeração", { cpfCnpj: "11.222.333/0001-81" });
    await cli("cB", "Beta Comércio", { telefone: "1133334444" });
    await cli("cC", "Gama Saúde", { celular: "11912345678" });
    await cli("cI", "Inativo Ltda", { ativo: false });
    await prisma.cliente.create({ data: { id: "cX", empresaId: "e2", nome: "Da outra empresa", tipoPessoa: "JURIDICA", cpfCnpj: "00.000.000/0002-99" } });

    // Alfa: inadimplente (parcela vencida em aberto); Beta: em dia (vence no futuro); Gama: sem histórico
    const hoje = new Date();
    await prisma.contaReceber.create({ data: { empresaId: "e1", clienteId: "cA", numero: "1", descricao: "Mensalidade", valor: 1500, status: "A_RECEBER", dataVencimento: new Date(hoje.getTime() - 10 * DIA) } });
    await prisma.contaReceber.create({ data: { empresaId: "e1", clienteId: "cB", numero: "2", descricao: "Mensalidade", valor: 800, status: "A_RECEBER", dataVencimento: new Date(hoje.getTime() + 10 * DIA) } });
    // Da outra empresa, vencida: não pode contar
    await prisma.contaReceber.create({ data: { empresaId: "e2", clienteId: "cX", numero: "3", descricao: "x", valor: 1, status: "A_RECEBER", dataVencimento: new Date(hoje.getTime() - 10 * DIA) } });

    // Alfa: 2 locais ativos e 1 inativo; contato principal com WhatsApp; Beta: contato só com fixo
    for (const [id, ativo, principal] of [["uA1", true, true], ["uA2", true, false], ["uA3", false, false]] as const) {
      await prisma.unidade.create({ data: { id, empresaId: "e1", clienteId: "cA", nome: `Local ${id}`, cidade: "Campinas", estado: "SP", ativo, principal } });
    }
    await prisma.contatoCliente.create({ data: { empresaId: "e1", clienteId: "cA", nome: "Rita", whatsapp: "11987654321", principal: true } });
    await prisma.contatoCliente.create({ data: { empresaId: "e1", clienteId: "cA", nome: "Saiu", telefone: "1199999999", ativo: false } });
    await prisma.contatoCliente.create({ data: { empresaId: "e1", clienteId: "cB", nome: "Davi", telefone: "1144445555", principal: true } });

    await prisma.ordemServico.create({ data: { empresaId: "e1", numero: "OS-1", clienteId: "cA", criadoPorId: "u1", descricao: "Preventiva", status: "AGENDADA" } });
    await prisma.ordemServico.create({ data: { empresaId: "e1", numero: "OS-2", clienteId: "cA", criadoPorId: "u1", descricao: "Corretiva", status: "CONCLUIDA" } });
    logar();
    // `prisma db push` + os imports da página passam de 10 s no CI: o mesmo teto dos outros testes PostgreSQL
  }, 180_000);

  afterAll(async () => {
    await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await prisma?.$disconnect();
  });

  it("\"Só inadimplentes\" filtra no banco, só da empresa, com o total certo", async () => {
    const h = await lista("inadimplentes=1");
    expect(cartoes(h)).toEqual(["cA"]);
    // O filtro mora na gaveta Filtrar do alto da lista (como no Field), que só abre no clique
    expect(readFileSync("components/clientes/topo-lista-clientes.tsx", "utf8")).toContain("Só inadimplentes");
    // O ?status= dos links antigos continua valendo
    expect(cartoes(await lista("status=ADIMPLENTE"))).toEqual(["cB"]);
    expect(cartoes(await lista("status=SEM_HISTORICO"))).toEqual(["cC"]);
  });

  it("o status financeiro é só o aviso de inadimplente; a coluna saiu", async () => {
    const h = await lista("");
    expect(cartoes(h)).toEqual(["cA", "cB", "cC"]);
    expect(h).not.toContain("Status financeiro");
    expect(h).not.toContain("Adimplente");
    expect(h).not.toContain("Sem histórico financeiro");
    // Um aviso por visão (cartão e tabela), só no Alfa
    expect(h.match(/data-inadimplente/g)).toHaveLength(2);
    const linhaAlfa = h.slice(h.indexOf('data-cartao="cA"'), h.indexOf('data-cartao="cB"'));
    expect(linhaAlfa).toContain("Inadimplente");
  });

  it("\"Mostrar inativos\" mostra só os inativos", async () => {
    expect(cartoes(await lista("inativos=1"))).toEqual(["cI"]);
  });

  it("Locais conta só os ativos; o número de OS abre as OS do cliente", async () => {
    const h = await lista("");
    const cartaoAlfa = h.slice(h.indexOf('data-cartao="cA"'), h.indexOf('data-cartao="cB"'));
    expect(cartaoAlfa).toContain("2 locais");
    // O número conta desde sempre: o link abre a lista em "todos" (varredura 16/12, IN-03)
    expect(cartaoAlfa).toContain('href="/ordens?clienteId=cA&amp;periodo=todos"');
    // A coluna Locais saiu da vista padrão (como no Field) e volta pelo botão Colunas
    expect(readFileSync("app/(dashboard)/clientes/page.tsx", "utf8")).toMatch(/titulo: "Locais"[^}]*oculta: true/);
    expect(h).not.toContain(">Endereços<");
  });

  it("o telefone abre o WhatsApp (celular) ou a ligação (fixo); o CPF/CNPJ tem o botão de copiar", async () => {
    const h = await lista("");
    expect(h).toContain('href="https://wa.me/5511987654321"');
    expect(h).toContain('href="tel:1144445555"');
    expect(h).toContain("(11) 98765-4321");
    expect(h).toContain('aria-label="Copiar CNPJ 11.222.333/0001-81"');
    // Beta tem contato: vale o número do contato, não o gravado no cliente
    expect(h).not.toContain('href="tel:1133334444"');
    // Gama não tem contato: vale o celular gravado no cliente (cadastros antigos e importados)
    expect(h).toContain('href="https://wa.me/5511912345678"');
  });

  it("lista vazia oferece \"Novo cliente\" só sem busca e sem filtro, e só para quem pode criar", async () => {
    await prisma.cliente.updateMany({ where: { empresaId: "e1" }, data: { ativo: false } });
    try {
      expect(await lista("")).toContain("data-vazio-novo-cliente");
      expect(await lista("busca=zzz")).not.toContain("data-vazio-novo-cliente");
      // Tela única (22/12): quem não cria cliente mas grava fornecedor ainda cria um cadastro (só de fornecedor)
      logar({ ...permissoesTotais(), clientes: { ...permissoesTotais().clientes, criar: false } } as Permissoes);
      expect(await lista("")).toContain("data-vazio-novo-cliente");
      const t = permissoesTotais();
      logar({ ...t, clientes: { ...t.clientes, criar: false }, financeiro: { ...t.financeiro, fluxoCaixa: false }, configuracoes: { ...t.configuracoes, gerenciar: false } } as Permissoes);
      expect(await lista("")).not.toContain("data-vazio-novo-cliente");
    } finally {
      logar();
      await prisma.cliente.updateMany({ where: { empresaId: "e1", id: { not: "cI" } }, data: { ativo: true } });
    }
  });

  it("visualização rápida: contatos ativos, locais ativos, OS em aberto e contratos; valor só para quem vê o financeiro", async () => {
    const r = await resumo("cA");
    expect(r.status).toBe(200);
    expect(r.json.contatos.map((c: any) => c.nome)).toEqual(["Rita"]);
    expect(r.json.totalLocais).toBe(2);
    expect(r.json.locais.map((l: any) => l.id)).toEqual(["uA1", "uA2"]);
    expect(r.json.osEmAberto).toBe(1);
    expect(r.json.contratosAtivos).toBe(0);
    expect(r.json.financeiro).toMatchObject({ emAtraso: true, valorEmAtraso: 1500 });
    expect(r.json).not.toHaveProperty("senha");

    // Sem o financeiro: só o aviso, sem valores; sem OS e contratos: as partes não vêm
    const semFinanceiro = permissoesTotais();
    for (const acao of Object.keys(semFinanceiro.financeiro ?? {})) (semFinanceiro.financeiro as any)[acao] = false;
    (semFinanceiro.ordens as any).visualizar = false;
    (semFinanceiro.contratos as any).visualizar = false;
    logar(semFinanceiro);
    const s = await resumo("cA");
    expect(s.json.financeiro).toEqual({ emAtraso: true });
    expect([s.json.osEmAberto, s.json.contratosAtivos]).toEqual([null, null]);
    logar();

    // Cliente de outra empresa: não encontrado
    expect((await resumo("cX")).status).toBe(404);
  });
});
