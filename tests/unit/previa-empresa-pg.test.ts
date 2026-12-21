/**
 * G5 (teste de campo de 18/12, OS-4479): a prévia do link público no WhatsApp (Open Graph e título) mostra a EMPRESA
 * da OS (nome e logo), nunca o Frivo. E a mensagem padrão do WhatsApp diz o serviço e o local.
 *
 *   PG_TESTE_URL=postgresql://postgres:postgres@localhost:5432/frivo_teste npx vitest run tests/unit/previa-empresa-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import { readFileSync, existsSync } from "node:fs";
import path from "node:path";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_previa_empresa_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
const ler = (f: string) => readFileSync(path.join(RAIZ, f), "utf8");
// 1x1 PNG
const LOGO = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";

vi.setConfig({ testTimeout: 60_000 });
vi.mock("next/headers", () => ({
  headers: async () => new Headers({ host: "app.exemplo.test", "x-forwarded-proto": "https" }),
  cookies: async () => ({ get: () => undefined, getAll: () => [] }),
}));

const semFrivo = (m: unknown) => expect(JSON.stringify(m)).not.toMatch(/frivo|Sistema de Gestão para Climatização|manifest\.json|\/icons\//i);

describe("prévia dos links públicos (regras)", () => {
  it("a base neutra não tem nada do Frivo: nem nome, descrição, manifesto ou ícone", async () => {
    const { METADATA_NEUTRA } = await import("@/lib/publico/previa");
    semFrivo(METADATA_NEUTRA);
    expect(METADATA_NEUTRA).toMatchObject({ manifest: null, icons: null, applicationName: null, description: null, openGraph: null });
  });

  it("com a empresa: título do documento, a empresa na descrição e no siteName, o logo na prévia e na aba", async () => {
    const { metadataPublica } = await import("@/lib/publico/previa");
    const m = metadataPublica({ titulo: "Relatório de serviço - OS-4479", empresa: "Termofrio", detalhe: "Higienização · Loja Centro", logo: "https://x.test/logo", url: "https://x.test/r" });
    semFrivo(m);
    expect(m.title).toEqual({ absolute: "Relatório de serviço - OS-4479" });
    expect(m.description).toBe("Termofrio · Higienização · Loja Centro");
    expect(m.openGraph).toMatchObject({ siteName: "Termofrio", title: "Relatório de serviço - OS-4479", images: [{ url: "https://x.test/logo", alt: "Termofrio" }], url: "https://x.test/r" });
    expect(m.icons).toEqual({ icon: "https://x.test/logo", apple: "https://x.test/logo" });
    expect(m.applicationName).toBe("Termofrio");
    // sem logo: sem imagem e sem ícone (nunca o do Frivo)
    const s = metadataPublica({ titulo: "T", empresa: "Termofrio" });
    expect(s.icons).toBeNull();
    expect((s.openGraph as { images?: unknown }).images).toBeUndefined();
    // documento não achado: só o título, sem dizer de quem é
    const n = metadataPublica({ titulo: "Relatório de serviço", empresa: null });
    semFrivo(n);
    expect(JSON.stringify(n)).not.toContain("Termofrio");
  });

  it("todos os segmentos públicos que vão ao cliente têm a base neutra; o portal também", () => {
    for (const d of ["relatorio", "r", "orcamento", "boleto", "medicao", "obra", "qr", "art", "pedido-compra", "admissao", "documentacao"]) {
      const f = `app/(publico)/${d}/layout.tsx`;
      expect(existsSync(path.join(RAIZ, f)), f).toBe(true);
      expect(ler(f), f).toContain("METADATA_NEUTRA");
    }
    expect(ler("app/(portal)/layout.tsx")).toContain("METADATA_NEUTRA");
    expect(ler("app/(portal)/portal/(protegido)/layout.tsx")).toContain("metadataDaEmpresa");
    // a página do aceite (só vai para o cliente): o topo é o da empresa, sem o logo do Frivo
    const aceite = ler("app/(publico)/relatorio/aceite/[token]/page.tsx");
    expect(aceite).toContain("<TopoDaEmpresa");
    expect(aceite).not.toContain("FrivoLogo");
  });

  it("a mensagem do WhatsApp diz o serviço e o local; sem eles, como antes", async () => {
    const { mensagemPedido, servicoNaFrase } = await import("@/lib/os/aceite");
    expect(servicoNaFrase("Higienização Química PMOC")).toBe("higienização química PMOC");
    // G6: o texto do Edione (teste de campo 19/12)
    expect(mensagemPedido({ contato: "Maria Lima", numeroOs: "OS-4479", empresa: "Termofrio", url: "https://x/a", servico: "Higienização Química", local: "Colégio Estadual João Carneiro dos Santos", comEquipamentos: true }))
      .toBe("Olá, Maria. Concluímos a higienização química dos aparelhos do Colégio Estadual João Carneiro dos Santos (OS-4479).\n\nVeja o relatório e confirme o recebimento:\nhttps://x/a\n\nTermofrio");
    expect(mensagemPedido({ contato: "Maria", numeroOs: "OS-1", empresa: "E", url: "u", servico: "Corretiva" }).split("\n")[0]).toBe("Olá, Maria. Concluímos a corretiva (OS-1).");
    expect(mensagemPedido({ contato: "Maria", numeroOs: "OS-1", empresa: "E", url: "u", local: "Bloco A" }).split("\n")[0]).toBe("Olá, Maria. Concluímos o serviço da OS-1 do Bloco A.");
    expect(mensagemPedido({ contato: "Maria", numeroOs: "OS-1", empresa: "E", url: "u" }).split("\n")[0]).toBe("Olá, Maria. Concluímos o serviço da OS-1.");
  });

  it("G6: o artigo do serviço, o do/da do local e o tratamento junto do nome", async () => {
    const { artigoDoServico, localNaFrase, mensagemPedido } = await import("@/lib/os/aceite");
    const { saudacao } = await import("@/lib/mensagens/saudacao");
    expect(["higienização química", "manutenção preventiva", "limpeza", "instalação", "reparo", "PMOC", "check-up"].map(artigoDoServico)).toEqual(["a", "a", "a", "a", "o", null, null]);
    expect(localNaFrase("Colégio Estadual João Carneiro dos Santos")).toBe("do Colégio Estadual João Carneiro dos Santos");
    expect(localNaFrase("Escola Municipal Ana")).toBe("da Escola Municipal Ana");
    expect(localNaFrase("Loja Centro")).toBe("da Loja Centro");
    expect(localNaFrase("Hospital Santa Luzia")).toBe("do Hospital Santa Luzia");
    // gênero desconhecido (sigla, nome próprio): "em", nunca um do/da errado
    expect(localNaFrase("UBS Jardim")).toBe("em UBS Jardim");
    expect(localNaFrase("Termofrio")).toBe("em Termofrio");
    expect([localNaFrase("Principal"), localNaFrase(" "), localNaFrase(null)]).toEqual([null, null, null]);
    // sigla no serviço: "o serviço de PMOC"; "dos aparelhos" só com equipamento e sem repetir aparelho no nome
    expect(mensagemPedido({ numeroOs: "OS-2", empresa: "E", url: "u", servico: "PMOC", comEquipamentos: true }).split("\n")[0]).toBe("Olá. Concluímos o serviço de PMOC dos aparelhos (OS-2).");
    expect(mensagemPedido({ numeroOs: "OS-2", empresa: "E", url: "u", servico: "Instalação de ar-condicionado", comEquipamentos: true }).split("\n")[0]).toBe("Olá. Concluímos a instalação de ar-condicionado (OS-2).");
    expect(mensagemPedido({ numeroOs: "OS-2", empresa: "E", url: "u", servico: "Visita técnica", local: "Loja Centro" }).split("\n")[0]).toBe("Olá. Concluímos a visita técnica da Loja Centro (OS-2).");
    expect([saudacao("Seu Jorge"), saudacao("Dra. Paula Reis"), saudacao("Maria Lima"), saudacao("Dr."), saudacao(" ")]).toEqual(["Olá, Seu Jorge.", "Olá, Dra. Paula.", "Olá, Maria.", "Olá, Dr.", "Olá."]);
  });
});

describe.skipIf(!URL_PG)("prévia dos links públicos (PostgreSQL real)", () => {
  let prisma: any;

  beforeAll(async () => {
    process.env.AUTH_SECRET = "segredo-de-teste";
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=5`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe",
    });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));

    await prisma.empresa.create({ data: { id: "e1", nome: "Termofrio Refrigeração Ltda", nomeFantasia: "Termofrio", cnpj: "12.345.678/0001-90", email: "e@x.test", logo: LOGO } });
    await prisma.empresa.create({ data: { id: "e2", nome: "Sem Logo Ltda", cnpj: "12.345.678/0001-91", email: "f@x.test" } });
    await prisma.usuario.create({ data: { id: "u1", empresaId: "e1", nome: "Ana", email: "a@x.test", senha: "x" } });
    await prisma.cliente.create({ data: { id: "c1", empresaId: "e1", nome: "Escola Fictícia", cpfCnpj: "11222333000181" } });
    await prisma.unidade.create({ data: { id: "un1", empresaId: "e1", clienteId: "c1", nome: "Loja Centro" } });
    await prisma.tipoOs.create({ data: { id: "tp1", empresaId: "e1", nome: "Higienização Química", exigeEquipamento: false } });
    await prisma.ordemServico.create({ data: { id: "os1", empresaId: "e1", clienteId: "c1", unidadeId: "un1", numero: "OS-4479", criadoPorId: "u1", descricao: "Higienização", status: "CONCLUIDA", dataConclusao: new Date("2026-12-18T18:47:00Z") } });
    await prisma.atividadeOs.create({ data: { id: "at1", empresaId: "e1", ordemServicoId: "os1", titulo: "Higienização", tipoOsId: "tp1", status: "CONCLUIDA" } });
    await prisma.osAceite.create({ data: { empresaId: "e1", ordemServicoId: "os1", token: `tok-aceite-${"x".repeat(24)}` } });
    await prisma.relatorioOs.create({ data: { empresaId: "e1", ordemServicoId: "os1", numero: "REL-4458", escopo: "GERAL", mesReferencia: 12, anoReferencia: 2026, tokenPublico: "TokenRelatorioOs_4458" } });
    await prisma.orcamento.create({ data: { empresaId: "e1", codigo: "ORC-2026-0042", nome: "Troca de compressor", clienteId: "c1", criadoPorId: "u1", status: "ENVIADO", tipo: "COMUM", tokenPublico: "tok-orc-previa" } });
    await prisma.contaReceber.create({ data: { id: "cr1", empresaId: "e1", clienteId: "c1", numero: "CR-77", descricao: "Conta", valor: 100, status: "A_RECEBER", dataVencimento: new Date("2026-12-30T12:00:00Z"), boletoId: "bol-1", boletoStatus: "EMITIDO" } });
  }, 240_000);

  afterAll(async () => {
    await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await prisma?.$disconnect();
  });

  const params = (token: string) => ({ params: Promise.resolve({ token }) });

  it("o endereço do logo é assinado: outra empresa ou assinatura errada não passa", async () => {
    const { caminhoDoLogo, logoAssinado } = await import("@/lib/publico/previa-server");
    const c = caminhoDoLogo("e1")!;
    const s = new URL(c, "https://x.test").searchParams.get("s");
    expect(logoAssinado("e1", s)).toBe(true);
    expect(logoAssinado("e2", s)).toBe(false);
    expect(logoAssinado("e1", "x".repeat(32))).toBe(false);
    expect(logoAssinado("e1", null)).toBe(false);
  });


  it("link do aceite: \"Relatório de serviço - OS-4479\", a Termofrio, o serviço, o local e o logo; nada do Frivo", async () => {
    const { generateMetadata } = await import("@/app/(publico)/relatorio/aceite/[token]/page");
    const m = await generateMetadata(params(`tok-aceite-${"x".repeat(24)}`));
    semFrivo(m);
    expect(m.title).toEqual({ absolute: "Relatório de serviço - OS-4479" });
    expect(m.description).toBe("Termofrio · Higienização Química · Loja Centro · 18/12/2026");
    const og = m.openGraph as any;
    expect(og.siteName).toBe("Termofrio");
    expect(og.url).toBe(`https://app.exemplo.test/relatorio/aceite/tok-aceite-${"x".repeat(24)}`);
    expect(og.images[0].url).toMatch(/^https:\/\/app\.exemplo\.test\/api\/publico\/logo\?e=e1&s=/);
    // token errado: só o título, sem a empresa
    const n = await generateMetadata(params("nao-existe"));
    semFrivo(n);
    expect(n.title).toEqual({ absolute: "Relatório de serviço" });
    expect(JSON.stringify(n)).not.toContain("Termofrio");
  });

  it("links do relatório da OS (/relatorio/os e /relatorio): o mesmo título com a empresa", async () => {
    for (const rota of ["os/[token]/page", "[token]/page"]) {
      const { generateMetadata } = await import(/* @vite-ignore */ `@/app/(publico)/relatorio/${rota}`);
      const m = await generateMetadata(params("TokenRelatorioOs_4458"));
      semFrivo(m);
      expect(m.title).toEqual({ absolute: "Relatório de serviço - OS-4479" });
      expect(m.description).toContain("Termofrio");
    }
  });

  it("orçamento: a aba segue com o nome do arquivo; a prévia, com a empresa e sem o nome do cliente", async () => {
    const { generateMetadata } = await import("@/app/(publico)/orcamento/[token]/page");
    const m = await generateMetadata(params("tok-orc-previa"));
    semFrivo(m);
    expect(m.title).toEqual({ absolute: "Orçamento 2026-0042 - Escola Fictícia" });
    expect((m.openGraph as any).title).toBe("Orçamento 2026-0042");
    expect((m.openGraph as any).description).toBe("Termofrio · Troca de compressor");
    expect(JSON.stringify(m.openGraph)).not.toContain("Escola Fictícia");
  });

  it("boleto: a empresa que cobra e o vencimento, sem valor; token errado, só \"Boleto\"", async () => {
    const { tokenDoBoleto } = await import("@/lib/financeiro/boleto-link");
    const { generateMetadata } = await import("@/app/(publico)/boleto/[token]/page");
    const m = await generateMetadata(params(tokenDoBoleto("cr1", "bol-1")!));
    semFrivo(m);
    expect(m.title).toEqual({ absolute: "Boleto - cobrança CR-77" });
    expect(m.description).toBe("Termofrio · Vencimento 30/12/2026");
    expect(JSON.stringify(m)).not.toMatch(/R\$|100/);
    const n = await generateMetadata(params("cr1.assinatura-errada"));
    expect(n.title).toEqual({ absolute: "Boleto" });
    expect(JSON.stringify(n)).not.toContain("Termofrio");
  });

  it("rota do logo: com a assinatura certa devolve a imagem; sem ela, 404; empresa sem logo, 404", async () => {
    const { caminhoDoLogo } = await import("@/lib/publico/previa-server");
    const { GET } = await import("@/app/api/publico/logo/route");
    const { NextRequest } = await import("next/server");
    const pedir = (c: string) => GET(new NextRequest(new URL(c, "https://app.exemplo.test")));
    const ok = await pedir(caminhoDoLogo("e1")!);
    expect(ok.status).toBe(200);
    expect(ok.headers.get("content-type")).toBe("image/png");
    expect((await pedir("/api/publico/logo?e=e1&s=errada")).status).toBe(404);
    expect((await pedir(caminhoDoLogo("e2")!)).status).toBe(404);
  });
});
