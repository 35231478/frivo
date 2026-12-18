/**
 * CO-02 (decisão do Edione): na tela "Leads do site", o lead conta como CONVERTIDO quando gerou contrato OU OS.
 * O lead é um orçamento comum (o status não vira "Convertida" ao gerar contrato ou OS): a conversão vem dos vínculos.
 *  - pelo contrato: o contrato com origem no lead (Novo contrato a partir do orçamento);
 *  - pela OS: a OS gerada do lead ("Gerar OS": orcamento_origem_id + vínculo) ou só vinculada a ele;
 *  - "Em andamento" e "Rascunho" deixam de mostrar o convertido; descartado não conta; outra empresa não aparece.
 *
 *   PG_TESTE_URL="postgresql://root@localhost/postgres?host=/var/run/postgresql" npx vitest run tests/unit/leads-site-convertido-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { ligar } from "../util/modulos-pg";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_leads_conv_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("next/navigation", () => ({ redirect: (u: string) => { throw new Error(`REDIRECT:${u}`); }, notFound: () => { throw new Error("NOT_FOUND"); }, useSearchParams: () => new URLSearchParams(), useRouter: () => ({ push() {}, replace() {} }), usePathname: () => "/" }));

vi.setConfig({ testTimeout: 60_000 });

describe.skipIf(!URL_PG)("CO-02 — lead convertido quando gerou contrato ou OS (PostgreSQL real)", () => {
  let prisma: any;
  const logar = (empresaId = "e1") => {
    sessao.atual = { user: { id: empresaId === "e1" ? "uA" : "uB", name: "Ana", email: "ana@x.com", empresaId, role: "ADMIN", permissoes: { orcamentos: ["visualizar"] }, tecnicoId: null } };
  };

  /** As linhas da tabela (desktop) da tela com o filtro */
  async function linhas(status: string) {
    const LeadsPage = (await import("@/app/(dashboard)/leads-site/page")).default;
    const html = renderToStaticMarkup(await LeadsPage({ searchParams: Promise.resolve({ status }) }));
    return [...html.matchAll(/data-linha-lead="([^"]+)"/g)].map((m) => m[1]).sort();
  }

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));

    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Termofrio", cnpj: "12345678000190", email: "e@x.com" },
      { id: "e2", nome: "Outra", cnpj: "98765432000110", email: "o@x.com" },
    ] });
    await prisma.usuario.createMany({ data: [
      { id: "uA", empresaId: "e1", nome: "Ana", email: "ana@x.com", senha: "x", role: "ADMIN" },
      { id: "uB", empresaId: "e2", nome: "Beto", email: "b@x.com", senha: "x", role: "ADMIN" },
    ] });
    await prisma.cliente.createMany({ data: [
      { id: "c1", empresaId: "e1", nome: "Maria Silva", cpfCnpj: "1" },
      { id: "c2", empresaId: "e2", nome: "Cliente da outra", cpfCnpj: "2" },
    ] });
    const lead = (id: string, status: string, empresaId = "e1") => ({
      id, empresaId, clienteId: empresaId === "e1" ? "c1" : "c2", criadoPorId: empresaId === "e1" ? "uA" : "uB",
      codigo: id.toUpperCase(), nome: `Lead do site — ${id}`, status, tokenPublico: `tok-${id}`,
    });
    await prisma.orcamento.createMany({ data: [
      lead("ld-contrato", "APROVADO"), // gerou contrato
      lead("ld-os", "APROVADO"), // "Gerar OS"
      lead("ld-vinculo", "ENVIADO"), // OS só vinculada
      lead("ld-andamento", "ENVIADO"), // nada gerado
      lead("ld-rascunho", "RASCUNHO"),
      lead("ld-proposta", "CONVERTIDA"), // o caminho antigo (proposta de contrato)
      lead("ld-descartado", "CANCELADO"), // descartado, mesmo com OS
      lead("ld-outra", "APROVADO", "e2"), // outra empresa, com contrato
    ] });
    const contrato = (id: string, origemOrcamentoId: string, empresaId = "e1") => ({
      id, empresaId, clienteId: empresaId === "e1" ? "c1" : "c2", numero: id.toUpperCase(), tipo: "MANUTENCAO_PREVENTIVA", status: "ATIVO",
      periodicidade: "MENSAL", valorMensal: 300, dataInicio: new Date("2026-01-01"), origemOrcamentoId,
    });
    await prisma.contrato.createMany({ data: [contrato("ct-lead", "ld-contrato"), contrato("ct-outra", "ld-outra", "e2")] });
    const os = (id: string, origem: string | null) => ({ id, empresaId: "e1", clienteId: "c1", criadoPorId: "uA", numero: id.toUpperCase(), descricao: "Instalação", status: "ABERTA", orcamentoOrigemId: origem });
    await prisma.ordemServico.createMany({ data: [os("os-gerada", "ld-os"), os("os-vinculada", null), os("os-descartado", "ld-descartado")] });
    await prisma.orcamentoOs.createMany({ data: [
      { orcamentoId: "ld-os", ordemServicoId: "os-gerada" },
      { orcamentoId: "ld-vinculo", ordemServicoId: "os-vinculada" },
    ] });
    await ligar(prisma, "e1", "leadsSite");
    await ligar(prisma, "e2", "leadsSite");
  }, 240_000);

  afterAll(async () => {
    await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await prisma?.$disconnect();
  });

  it("Convertido: o que gerou contrato, o que gerou OS, o vinculado a uma OS e a proposta convertida", async () => {
    logar();
    expect(await linhas("convertido")).toEqual(["ld-contrato", "ld-os", "ld-proposta", "ld-vinculo"]);
  });

  it("Em andamento e Rascunho não mostram o convertido; o descartado segue em Descartados", async () => {
    logar();
    expect(await linhas("andamento")).toEqual(["ld-andamento"]);
    expect(await linhas("aguardando")).toEqual(["ld-rascunho"]);
    expect(await linhas("descartados")).toEqual(["ld-descartado"]);
    expect(await linhas("todos")).toEqual(["ld-andamento", "ld-contrato", "ld-os", "ld-proposta", "ld-rascunho", "ld-vinculo"]);
  });

  it("a situação na lista: o lead que gerou contrato ou OS aparece como Convertida", async () => {
    logar();
    const LeadsPage = (await import("@/app/(dashboard)/leads-site/page")).default;
    const html = renderToStaticMarkup(await LeadsPage({ searchParams: Promise.resolve({ status: "convertido" }) }));
    expect(html.match(/>Convertida</g)?.length).toBe(4 * 2); // cartão (celular) e tabela
    expect(html).not.toContain(">Aprovado<");
  });

  it("multiempresa: o lead convertido da outra empresa não aparece, e o da empresa não aparece para a outra", async () => {
    logar("e2");
    expect(await linhas("convertido")).toEqual(["ld-outra"]);
    expect(await linhas("todos")).toEqual(["ld-outra"]);
    logar();
    expect(await linhas("convertido")).not.toContain("ld-outra");
  });
});
