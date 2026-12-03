/**
 * Loja de Módulos — PR 3: RELATÓRIOS GERENCIAIS e DESEMPENHO (com as Comissões), com o Prisma real num
 * PostgreSQL real e as rotas e páginas de verdade.
 *  - gate: pedido direto ao módulo desligado = 403 (nem o administrador master passa); a vizinha segue normal;
 *  - páginas redirecionam para /sem-permissao?modulo=…;
 *  - Relatórios gerenciais: o PDF do cumprimento é barrado, mas "Relatórios › Exportar" — que é também o
 *    EXPORTAR DAS LISTAS, do núcleo — continua passando;
 *  - TV pública: PAUSA (não some, não dá erro), sem ranking nem prêmio; religando, volta;
 *  - app e perfil (núcleo): a aba Desempenho e as Comissões somem sem erro ("não participa", "não usa");
 *  - Configurações: o cartão Comissões (permissão "Desempenho › Gerenciar") some;
 *  - degradação graciosa: JUSTIFICAR O ATRASO da OS (núcleo, pausa o SLA do cliente) continua funcionando;
 *  - desligar não apaga: perfis, participantes, regras e o link da TV ficam; religar devolve tudo.
 *
 *   PG_TESTE_URL="postgresql://root@localhost/postgres?host=/var/run/postgresql" npx vitest run tests/unit/modulos-desempenho-pg
 */
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { URL_PG, bancoDeTeste, chamarRota, contar, desligar, logarComo, religarTudo } from "../util/modulos-pg";

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: () => {} }));
vi.setConfig({ testTimeout: 90_000 });

const TOKEN_TV = "tv-token-ficticio-0123456789abcdef";
const TABELAS = ["desempenhoConfig", "desempenhoPerfil", "desempenhoParticipante", "comissaoRegra", "tecnico"];

/** A página chamou redirect()? Devolve o destino (o Next lança um erro com o destino no digest). */
async function destinoDoRedirect(pagina: () => Promise<unknown>): Promise<string | null> {
  try { await pagina(); return null; } catch (e: any) {
    const d = String(e?.digest ?? "");
    if (!d.startsWith("NEXT_REDIRECT")) throw e;
    return d.split(";")[2] ?? d;
  }
}

describe.skipIf(!URL_PG)("Loja de Módulos — Desempenho e Relatórios gerenciais (PostgreSQL real)", () => {
  const banco = bancoDeTeste("teste_mod_desemp");
  let prisma: any;
  let ps: typeof import("@/lib/permissoes-server");

  beforeAll(async () => {
    prisma = await banco.subir();
    ps = await import("@/lib/permissoes-server");
    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Clima Teste Um", cnpj: "11111111000111", email: "e1@ficticio.test" },
      { id: "e2", nome: "Clima Teste Dois", cnpj: "22222222000122", email: "e2@ficticio.test" },
    ] });
    await prisma.usuario.createMany({ data: [
      { id: "uAdmin", empresaId: "e1", nome: "Admin Um", email: "a1@ficticio.test", senha: "x", role: "ADMIN" },
      { id: "uTec", empresaId: "e1", nome: "Técnico Teste", email: "tec@ficticio.test", senha: "x", role: "TECNICO" },
      { id: "uB", empresaId: "e2", nome: "Admin Dois", email: "a2@ficticio.test", senha: "x", role: "ADMIN" },
    ] });
    await prisma.configuracao.createMany({ data: [{ empresaId: "e1" }, { empresaId: "e2" }] });
    await prisma.cliente.create({ data: { id: "c1", empresaId: "e1", nome: "Cliente Fictício", cpfCnpj: "11222333000181" } });
    await prisma.tecnico.create({ data: { id: "t1", empresaId: "e1", nome: "Técnico Teste", cpf: "00000000191", email: "tec@ficticio.test", telefone: "11999990000" } });
    await prisma.desempenhoConfig.createMany({ data: [{ empresaId: "e1", tvToken: TOKEN_TV }, { empresaId: "e2" }] });
    await prisma.desempenhoPerfil.create({ data: { id: "dp1", empresaId: "e1", nome: "Técnicos" } });
    await prisma.desempenhoParticipante.create({ data: { empresaId: "e1", tecnicoId: "t1", perfilId: "dp1" } });
    await prisma.comissaoRegra.create({ data: { empresaId: "e1", quemTipo: "PESSOA", usuarioId: "uAdmin", sobreTipo: "TUDO", base: "VALOR_VENDA", valor: 5, ativo: true } });
    logarComo(sessao);
  }, 180_000);

  afterEach(async () => { logarComo(sessao); await religarTudo(prisma); });
  afterAll(() => banco.descer());

  describe("gate: pedido direto ao módulo desligado", () => {
    it("Desempenho e Comissões: 403 com o módulo — nem o administrador master passa", async () => {
      await desligar(prisma, "e1", "desempenho");
      for (const rota of ["desempenho", "desempenho/configuracao", "comissoes", "comissoes/relatorio"]) {
        const r = await chamarRota(rota, "GET");
        expect(r.status, rota).toBe(403);
        expect(r.json?.modulo, rota).toBe("desempenho");
      }
      // escrever também: criar regra de comissão é recusado antes de olhar o corpo
      const nova = await chamarRota("comissoes/regras", "POST", {});
      expect(nova.status).toBe(403);
      expect(nova.json?.modulo).toBe("desempenho");
    });

    it("ligado, as mesmas rotas respondem (o gate não muda nada para quem não mexeu)", async () => {
      for (const rota of ["desempenho/configuracao", "comissoes"]) expect((await chamarRota(rota, "GET")).status, rota).toBe(200);
    });

    it("a empresa vizinha segue normal (multiempresa)", async () => {
      await desligar(prisma, "e1", "desempenho", "relatorios");
      logarComo(sessao, { id: "uB", empresaId: "e2" });
      expect((await chamarRota("desempenho/configuracao", "GET")).status).toBe(200);
      expect(await ps.exigirModuloNaApi("e2", "relatorios")).toBeNull();
    });

    it("Relatórios gerenciais: o PDF do cumprimento é barrado…", async () => {
      await desligar(prisma, "e1", "relatorios");
      const r = await chamarRota("relatorios/cumprimento-prazos", "GET");
      expect(r.status).toBe(403);
      expect(r.json?.modulo).toBe("relatorios");
    });

    it("…mas 'Relatórios › Exportar' (o exportar das LISTAS, do núcleo) continua passando", async () => {
      await desligar(prisma, "e1", "relatorios");
      const g = await ps.exigirPermissao("relatorios", "exportar");
      expect(g.erro).toBe(false);
      // e "Ver" — que só abre o cumprimento — esse sim é do módulo
      expect((await ps.exigirPermissao("relatorios", "visualizar")).erro).toBe(true);
    });
  });

  describe("páginas", () => {
    const PAGINAS: [string, string][] = [
      ["@/app/(dashboard)/desempenho/page", "desempenho"],
      ["@/app/(dashboard)/desempenho/configuracao/page", "desempenho"],
      ["@/app/(dashboard)/desempenho/fechamento/page", "desempenho"],
      ["@/app/(dashboard)/desempenho/revisao/page", "desempenho"],
      ["@/app/(dashboard)/desempenho/premiacoes/page", "desempenho"],
      ["@/app/(dashboard)/ordens/cumprimento/page", "relatorios"],
    ];
    it("com o módulo desligado, cada página redireciona para a explicação", async () => {
      await desligar(prisma, "e1", "desempenho", "relatorios");
      for (const [arq, modulo] of PAGINAS) {
        const Pagina = (await import(/* @vite-ignore */ arq)).default;
        expect(await destinoDoRedirect(() => Pagina({ searchParams: Promise.resolve({}), params: Promise.resolve({ id: "t1" }) })), arq)
          .toBe(`/sem-permissao?modulo=${modulo}`);
      }
    });
    it("a ficha do colaborador também", async () => {
      await desligar(prisma, "e1", "desempenho");
      const Pagina = (await import("@/app/(dashboard)/desempenho/colaborador/[id]/page")).default;
      expect(await destinoDoRedirect(() => Pagina({ params: Promise.resolve({ id: "t1" }), searchParams: Promise.resolve({}) }))).toBe("/sem-permissao?modulo=desempenho");
    });
  });

  describe("TV pública: pausa, não some", () => {
    it("desligado: 200 com 'pausado', sem ranking nem prêmio", async () => {
      await desligar(prisma, "e1", "desempenho");
      const r = await chamarRota("publico/desempenho/[token]", "GET", undefined, { token: TOKEN_TV });
      expect(r.status).toBe(200);
      expect(r.json).toMatchObject({ pausado: true, grupos: [], premiacoes: [] });
      expect(r.json.empresa).toBe("Clima Teste Um");
    });

    it("religado: volta sozinha (sem 'pausado')", async () => {
      const r = await chamarRota("publico/desempenho/[token]", "GET", undefined, { token: TOKEN_TV });
      expect(r.status).toBe(200);
      expect(r.json.pausado).toBeUndefined();
    });

    it("token de outra empresa ou inexistente continua 404 (a TV é do registro, não da sessão)", async () => {
      await desligar(prisma, "e1", "desempenho");
      expect((await chamarRota("publico/desempenho/[token]", "GET", undefined, { token: "x".repeat(30) })).status).toBe(404);
    });
  });

  describe("app e perfil (núcleo): somem sem erro", () => {
    it("a aba Desempenho do app responde 'não participa'", async () => {
      logarComo(sessao, { id: "uTec", role: "TECNICO", tecnicoId: "t1" });
      const ligado = await chamarRota("tecnico/desempenho", "GET");
      expect(ligado.status).toBe(200);
      await desligar(prisma, "e1", "desempenho");
      const r = await chamarRota("tecnico/desempenho", "GET");
      expect(r.status).toBe(200);
      expect(r.json).toEqual({ participa: false, ficha: null });
    });

    it("'Minhas comissões' responde 'não usa' — com regra ativa e tudo", async () => {
      expect((await chamarRota("perfil/comissoes", "GET", undefined, {}, "?so=ativo")).json).toEqual({ ativo: true });
      await desligar(prisma, "e1", "desempenho");
      const r = await chamarRota("perfil/comissoes", "GET", undefined, {}, "?so=ativo");
      expect(r.status).toBe(200);
      expect(r.json.ativo).toBe(false);
    });
  });

  describe("Configurações", () => {
    it("o cartão Comissões (Desempenho › Gerenciar) some; o resto fica", async () => {
      const Pagina = (await import("@/app/(dashboard)/configuracoes/page")).default;
      const ligado = (await Pagina({ searchParams: Promise.resolve({}) })) as any;
      expect(ligado.props.visiveis).toContain("comissoes");
      await desligar(prisma, "e1", "desempenho");
      const desligado = (await Pagina({ searchParams: Promise.resolve({}) })) as any;
      expect(desligado.props.visiveis).not.toContain("comissoes");
      expect(desligado.props.visiveis).toContain("modulos"); // a tela que religa continua lá
    });
  });

  describe("degradação graciosa: o núcleo que encosta no Desempenho não falha", () => {
    it("justificar o atraso da OS (pausa o SLA do cliente) funciona com o Desempenho desligado", async () => {
      await desligar(prisma, "e1", "desempenho");
      const os = await prisma.ordemServico.create({ data: {
        empresaId: "e1", clienteId: "c1", criadoPorId: "uAdmin", numero: "OS-ATRASO-1", descricao: "Serviço", status: "ABERTA",
        prazoExecucao: new Date("2026-11-01T00:00:00.000Z"),
      } });
      const r = await chamarRota("ordens/[id]/atraso-justificado", "POST", { motivo: "CLIENTE_AUSENTE", responsavel: "CLIENTE" }, { id: os.id });
      expect(r.status, JSON.stringify(r.json)).toBe(200);
      const gravada = await prisma.ordemServico.findUnique({ where: { id: os.id } });
      expect(gravada.atrasoJustificadoMotivo).toBe("CLIENTE_AUSENTE");
    });
  });

  describe("desligar nunca apaga", () => {
    it("perfis, participantes, regras de comissão e o link da TV ficam; religar devolve tudo", async () => {
      const antes = await contar(prisma, TABELAS, { empresaId: "e1" });
      await desligar(prisma, "e1", "desempenho");
      expect(await contar(prisma, TABELAS, { empresaId: "e1" })).toEqual(antes);
      expect((await prisma.desempenhoConfig.findUnique({ where: { empresaId: "e1" } })).tvToken).toBe(TOKEN_TV);
      await religarTudo(prisma);
      expect((await chamarRota("desempenho/configuracao", "GET")).status).toBe(200);
    });
  });
});
