/**
 * Loja de Módulos — PR 4: ADMISSÃO DIGITAL, DOCUMENTOS DO COLABORADOR e DOCUMENTAÇÃO AO CLIENTE, com o Prisma
 * real num PostgreSQL real e as rotas e páginas de verdade.
 *  - gate: pedido direto ao módulo desligado = 403 com o módulo (nem o administrador master passa); a
 *    vizinha segue normal;
 *  - cascata: desligar Documentos desliga a Documentação ao cliente (que depende dele), e religar Documentos
 *    NÃO religa a Documentação sozinha;
 *  - cadastro de modelos de documento: gravar é barrado, LER continua (o histórico aparece); o cadastro que
 *    também serve ao núcleo nunca é barrado;
 *  - links públicos que já saíram (convite de admissão, pacote ao cliente) CONTINUAM ABRINDO;
 *  - ficha do colaborador (núcleo): a aba Admissão e o "Gerar documento" somem sem erro — o contrato
 *    assinado continua na seção Documentos;
 *  - sino: "admissão assinada esperando o contador" some com a Admissão desligada;
 *  - desligar não apaga: convites, modelos e envios ficam; religar devolve tudo.
 *
 *   PG_TESTE_URL="postgresql://root@localhost/postgres?host=/var/run/postgresql" npx vitest run tests/unit/modulos-pessoas-pg
 */
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { URL_PG, bancoDeTeste, chamarRota, contar, desligar, logarComo, religarTudo } from "../util/modulos-pg";
import { permissoesTotais } from "@/lib/permissoes";

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: () => {} }));
vi.setConfig({ testTimeout: 90_000 });

const TOKEN_ADMISSAO = "admissao-token-ficticio-0123456789abcdef";
const TOKEN_PACOTE = "pacote-token-ficticio-0123456789abcdef";
const TABELAS = ["admissao", "documentoModelo", "documentacaoEnvio", "tecnico"];
const DIA = 86_400_000;

async function destinoDoRedirect(pagina: () => Promise<unknown>): Promise<string | null> {
  try { await pagina(); return null; } catch (e: any) {
    const d = String(e?.digest ?? "");
    if (!d.startsWith("NEXT_REDIRECT")) throw e;
    return d.split(";")[2] ?? d;
  }
}

/** As props do primeiro elemento da árvore que tem a chave pedida (a página devolve JSX, não HTML). */
function propsCom(no: any, chave: string): any {
  if (!no || typeof no !== "object") return null;
  if (Array.isArray(no)) { for (const f of no) { const r = propsCom(f, chave); if (r) return r; } return null; }
  if (no.props && chave in no.props) return no.props;
  return propsCom(no.props?.children, chave);
}

describe.skipIf(!URL_PG)("Loja de Módulos — Admissão, Documentos e Documentação (PostgreSQL real)", () => {
  const banco = bancoDeTeste("teste_mod_pessoas");
  let prisma: any;

  beforeAll(async () => {
    prisma = await banco.subir();
    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Clima Teste Um", cnpj: "11111111000111", email: "e1@ficticio.test" },
      { id: "e2", nome: "Clima Teste Dois", cnpj: "22222222000122", email: "e2@ficticio.test" },
    ] });
    await prisma.usuario.createMany({ data: [
      { id: "uAdmin", empresaId: "e1", nome: "Admin Um", email: "a1@ficticio.test", senha: "x", role: "ADMIN" },
      { id: "uB", empresaId: "e2", nome: "Admin Dois", email: "a2@ficticio.test", senha: "x", role: "ADMIN" },
    ] });
    await prisma.configuracao.createMany({ data: [{ empresaId: "e1" }, { empresaId: "e2" }] });
    await prisma.cliente.create({ data: { id: "c1", empresaId: "e1", nome: "Cliente Fictício", cpfCnpj: "11222333000181" } });
    await prisma.tecnico.createMany({ data: [
      { id: "t1", empresaId: "e1", nome: "Colaborador Teste", cpf: "00000000191", email: "col@ficticio.test", telefone: "11999990000" },
      { id: "t2", empresaId: "e1", nome: "Novo Colaborador", cpf: "00000000272", email: "novo@ficticio.test", telefone: "11999990001" },
    ] });
    // t1 já assinou o contrato (histórico); t2 tem um convite aberto, ainda válido
    await prisma.admissao.createMany({ data: [
      { id: "ad1", empresaId: "e1", colaboradorId: "t1", token: "admissao-assinada-ficticia-0001", situacao: "ASSINADO", expiraEm: new Date(Date.now() + 5 * DIA),
        assinaturaEm: new Date(), assinaturaNome: "Colaborador Teste", contratoTexto: "Contrato de trabalho fictício." },
      { id: "ad2", empresaId: "e1", colaboradorId: "t2", token: TOKEN_ADMISSAO, situacao: "CONVIDADO", expiraEm: new Date(Date.now() + 5 * DIA) },
    ] });
    await prisma.documentoModelo.create({ data: { id: "dm1", empresaId: "e1", nome: "Ficha de EPI", tipo: "EPI", texto: "Recebi os EPIs." } });
    await prisma.documentacaoEnvio.create({ data: {
      id: "env1", empresaId: "e1", clienteId: "c1", clienteNome: "Cliente Fictício", categorias: ["ASO"],
      token: TOKEN_PACOTE, expiraEm: new Date(Date.now() + 10 * DIA),
    } });
    logarComo(sessao);
  }, 180_000);

  afterEach(async () => { logarComo(sessao); await religarTudo(prisma); });
  afterAll(() => banco.descer());

  describe("gate: pedido direto ao módulo desligado", () => {
    it("Admissão digital: 403 com o módulo — nem o administrador master passa", async () => {
      await desligar(prisma, "e1", "admissao");
      for (const rota of ["admissoes", "admissoes/config"]) {
        const r = await chamarRota(rota, "GET");
        expect(r.status, rota).toBe(403);
        expect(r.json?.modulo, rota).toBe("admissao");
      }
      const novo = await chamarRota("admissoes", "POST", { colaboradorId: "t2" });
      expect(novo.status).toBe(403);
      expect(await prisma.admissao.count({ where: { empresaId: "e1" } })).toBe(2); // nenhum convite novo
    });

    it("Documentos do colaborador: gerar e listar o que foi gerado na ficha = 403 com o módulo", async () => {
      await desligar(prisma, "e1", "documentos");
      const lista = await chamarRota("tecnicos/[id]/documentos-gerados", "GET", undefined, { id: "t1" });
      expect(lista.status).toBe(403);
      expect(lista.json?.modulo).toBe("documentos");
      const gerar = await chamarRota("tecnicos/[id]/documentos-gerados", "POST", { modeloId: "dm1" }, { id: "t1" });
      expect(gerar.status).toBe(403);
    });

    it("Documentação ao cliente: 403 com o módulo", async () => {
      await desligar(prisma, "e1", "documentacao-equipe");
      for (const rota of ["documentacao/envios", "documentacao/sugestoes"]) {
        const r = await chamarRota(rota, "GET");
        expect(r.status, rota).toBe(403);
        expect(r.json?.modulo, rota).toBe("documentacao-equipe");
      }
    });

    it("ligado, as mesmas rotas respondem; e a empresa vizinha nunca é afetada (multiempresa)", async () => {
      for (const rota of ["admissoes", "documentacao/envios"]) expect((await chamarRota(rota, "GET")).status, rota).toBe(200);
      await desligar(prisma, "e1", "admissao", "documentos", "documentacao-equipe");
      logarComo(sessao, { id: "uB", empresaId: "e2" });
      for (const rota of ["admissoes", "documentacao/envios"]) expect((await chamarRota(rota, "GET")).status, rota).toBe(200);
    });

    it("as páginas mandam para /sem-permissao com o módulo", async () => {
      await desligar(prisma, "e1", "admissao", "documentacao-equipe");
      const adm = await import("@/app/(dashboard)/admissoes/page");
      expect(await destinoDoRedirect(() => (adm.default as any)({ searchParams: Promise.resolve({}) }))).toContain("modulo=admissao");
      const doc = await import("@/app/(dashboard)/documentacao-equipe/page");
      expect(await destinoDoRedirect(() => (doc.default as any)({ searchParams: Promise.resolve({}) }))).toContain("modulo=documentacao-equipe");
    });
  });

  describe("cascata de dependências", () => {
    it("desligar Documentos desliga a Documentação ao cliente; religar Documentos não religa a Documentação", async () => {
      const { definirModulo, temModulo } = await import("@/lib/modulos/servidor");
      const r = await definirModulo("e1", "documentos", false, "uAdmin");
      expect(r.ok).toBe(true);
      expect(await temModulo("e1", "documentos")).toBe(false);
      expect(await temModulo("e1", "documentacao-equipe")).toBe(false);
      expect((await chamarRota("documentacao/envios", "GET")).status).toBe(403);
      // quem e quando ficam registrados, na cascata também
      const linha = await prisma.empresaModulo.findUnique({ where: { empresaId_modulo: { empresaId: "e1", modulo: "documentacao-equipe" } } });
      expect(linha.alteradoPorId).toBe("uAdmin");

      await definirModulo("e1", "documentos", true, "uAdmin");
      expect(await temModulo("e1", "documentos")).toBe(true);
      expect(await temModulo("e1", "documentacao-equipe")).toBe(false);
    });

    it("ligar a Documentação com Documentos desligado é recusado (dependência)", async () => {
      const { definirModulo } = await import("@/lib/modulos/servidor");
      await definirModulo("e1", "documentos", false, "uAdmin");
      const r = await definirModulo("e1", "documentacao-equipe", true, "uAdmin");
      expect(r.ok).toBe(false);
    });
  });

  describe("cadastro de modelos de documento", () => {
    it("com Documentos desligado: criar e editar = 403 com o módulo; listar continua (histórico)", async () => {
      await desligar(prisma, "e1", "documentos");
      const criar = await chamarRota("cadastros/[entidade]", "POST", { nome: "Termo novo", tipo: "TERMO", texto: "x" }, { entidade: "modelos-documento" });
      expect(criar.status).toBe(403);
      expect(criar.json?.modulo).toBe("documentos");
      const editar = await chamarRota("cadastros/[entidade]/[id]", "PATCH", { nome: "Ficha de EPI 2" }, { entidade: "modelos-documento", id: "dm1" });
      expect(editar.status).toBe(403);
      const listar = await chamarRota("cadastros/[entidade]", "GET", undefined, { entidade: "modelos-documento" });
      expect(listar.status).toBe(200);
      expect(await prisma.documentoModelo.count({ where: { empresaId: "e1" } })).toBe(1);
      expect((await prisma.documentoModelo.findUnique({ where: { id: "dm1" } })).nome).toBe("Ficha de EPI");
    });

    it("cadastro que também é do núcleo (fornecedor: Configurações › Gerenciar) nunca é barrado pelo módulo", async () => {
      await desligar(prisma, "e1", "documentos", "admissao", "documentacao-equipe", "compras", "estoque");
      const r = await chamarRota("cadastros/[entidade]", "POST", { nome: "Fornecedor Fictício" }, { entidade: "fornecedores" });
      expect(r.status, JSON.stringify(r.json)).toBe(201);
    });
  });

  describe("links públicos que já saíram continuam abrindo", () => {
    it("o convite de admissão abre com a Admissão desligada (o colaborador termina o que começou)", async () => {
      await desligar(prisma, "e1", "admissao");
      const r = await chamarRota("publico/admissao/[token]", "GET", undefined, { token: TOKEN_ADMISSAO });
      expect(r.status, JSON.stringify(r.json)).toBe(200);
    });

    it("o pacote de documentação abre com Documentos e Documentação desligados (até vencer ou ser revogado)", async () => {
      await desligar(prisma, "e1", "documentos", "documentacao-equipe");
      const r = await chamarRota("publico/documentacao/[token]", "GET", undefined, { token: TOKEN_PACOTE });
      expect(r.status, JSON.stringify(r.json)).toBe(200);
      expect(r.json?.cliente).toBe("Cliente Fictício");
    });
  });

  describe("degradação graciosa no núcleo", () => {
    const abrirFicha = async (id: string) => {
      const pagina = await import("@/app/(dashboard)/colaboradores/[id]/editar/page");
      return propsCom(await (pagina.default as any)({ params: Promise.resolve({ id }) }), "podeAdmissao");
    };

    it("ficha com tudo ligado: aba Admissão e Gerar documento aparecem (nada muda para quem não mexeu)", async () => {
      const p = await abrirFicha("t2");
      expect(p.podeAdmissao).toBe(true);
      expect(p.admissao).not.toBeNull();
      expect(p.podeGerarDocumento).toBe(true);
      expect(p.modelosDocumento.length).toBe(1);
    });

    it("ficha com os módulos desligados: abre, sem a aba nem o Gerar — e o contrato assinado continua lá", async () => {
      await desligar(prisma, "e1", "admissao", "documentos", "documentacao-equipe");
      const p = await abrirFicha("t1");
      expect(p.podeAdmissao).toBe(false);
      expect(p.admissao).toBeNull();
      expect(p.podeGerarDocumento).toBe(false);
      expect(p.modelosDocumento).toEqual([]);
      expect(p.contratoAssinado?.texto).toBe("Contrato de trabalho fictício.");
    });

    it("sino: a admissão assinada esperando o contador some com a Admissão desligada, e volta ao religar", async () => {
      const { contarSino } = await import("@/lib/alertas/sino-server");
      const quem = { id: "uAdmin", empresaId: "e1", role: "ADMIN", permissoes: permissoesTotais() };
      const entrada = { empresaId: "e1", usuarioId: "uAdmin", escopo: { admissoes: true } as any, filtroTecnico: {} as any, quem: quem as any };
      expect(((await contarSino(entrada)) as any).admissoesAssinadas).toBe(1);
      await desligar(prisma, "e1", "admissao");
      expect(((await contarSino(entrada)) as any).admissoesAssinadas).toBe(0);
      await religarTudo(prisma);
      expect(((await contarSino(entrada)) as any).admissoesAssinadas).toBe(1);
    });
  });

  it("desligar não apaga: convites, modelos, envios e colaboradores ficam; religar devolve tudo", async () => {
    const antes = await contar(prisma, TABELAS);
    const { definirModulo } = await import("@/lib/modulos/servidor");
    for (const id of ["documentacao-equipe", "documentos", "admissao"]) await definirModulo("e1", id, false, "uAdmin");
    expect(await contar(prisma, TABELAS)).toEqual(antes);
    for (const id of ["admissao", "documentos", "documentacao-equipe"]) await definirModulo("e1", id, true, "uAdmin");
    expect(await contar(prisma, TABELAS)).toEqual(antes);
    expect((await chamarRota("admissoes", "GET")).status).toBe(200);
    expect((await prisma.documentacaoEnvio.findUnique({ where: { id: "env1" } })).token).toBe(TOKEN_PACOTE);
  });
});
