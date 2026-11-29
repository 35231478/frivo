/**
 * PJ4.2 PR C — com o Prisma e as rotas de verdade num PostgreSQL de verdade (dados fictícios):
 *   8. o relatório da atividade e o relatório geral (o da medição) trazem as especialidades com a configuração
 *      ligada, e NENHUMA com ela desligada (a mesma chave dos outros documentos);
 *  12. corrigir o endereço principal só leva o local Principal junto com o "sim" E se os dois eram iguais (nos dois
 *      sentidos); sem o "sim", nada além do que foi editado; as OS já criadas não mudam;
 *  13. o histórico em páginas: "mais antigos" + "Carregar mais" (?ate=) até o fim, sem pular nem repetir; o filtro de
 *      cada módulo continua (sem ver OS, nenhuma OS em página nenhuma); data inválida = 400;
 *  14. o selo ★ com "Ver só os próprios" em OS conta só as OS da pessoa (sem nenhuma, vazio); o do administrador e o
 *      de quem não tem a marca não mudam.
 *   PG_TESTE_URL="postgresql://root@localhost/postgres?host=/var/run/postgresql" npx vitest run tests/unit/pj42c-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { montarPermissoes, permissoesTotais, type Permissoes } from "@/lib/permissoes";
import { juntarPaginas, type EventoCliente } from "@/lib/clientes/historico";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_pj42c_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
vi.setConfig({ testTimeout: 60_000 });

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
const como = (permissoes: Permissoes = permissoesTotais(), id = "uA", role = "OPERADOR") => {
  sessao.atual = { user: { id, name: id, email: `${id}@exemplo.test`, empresaId: "e1", empresaNome: "x", role, permissoes, tecnicoId: null } };
};

async function chamar(rota: string, metodo: string, op: { corpo?: unknown; params?: Record<string, string>; query?: string } = {}) {
  const mod = await import(/* @vite-ignore */ `@/app/${rota}/route`);
  const req = new NextRequest(`https://app.exemplo.com/x${op.query ? `?${op.query}` : ""}`, { method: metodo, headers: { "Content-Type": "application/json" }, body: op.corpo === undefined ? undefined : JSON.stringify(op.corpo) });
  const res: Response = await mod[metodo](req, { params: Promise.resolve(op.params ?? {}) });
  return { status: res.status, json: await res.json().catch(() => null) };
}

const END = { endereco: "Rua das Flores", numero: "120", complemento: "", bairro: "Centro", cidade: "Campinas", estado: "SP", cep: "13010-000" };
const LOCAL = { logradouro: "Rua das Flores", numero: "120", complemento: null, bairro: "Centro", cidade: "Campinas", estado: "SP", cep: "13010-000" };

describe.skipIf(!URL_PG)("PJ4.2 PR C (PostgreSQL real)", () => {
  let prisma: any;

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await Promise.all(["api/clientes/[id]", "api/unidades/[id]", "api/clientes/[id]/historico"].map((r) => import(/* @vite-ignore */ `@/app/${r}/route`)));
    await prisma.empresa.create({ data: { id: "e1", nome: "Clima Exemplo", cnpj: "12.345.678/0001-90", email: "c@exemplo.test" } });
    await prisma.usuario.createMany({ data: ["uA", "uVend", "uOutro"].map((id) => ({ id, empresaId: "e1", nome: `Pessoa ${id}`, email: `${id}@exemplo.test`, senha: "x" })) });
    await prisma.configuracao.create({ data: { empresaId: "e1" } });
  }, 180_000);
  afterAll(async () => {
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  /* ───────── 8 ───────── */

  it("8: o relatório da atividade e o da medição trazem as especialidades com a chave ligada — e nenhuma com ela desligada", async () => {
    const { carregarAtividade, carregarRelatorioPorToken } = await import("@/lib/relatorio-server");
    const { textoTecnicosAtividade, textoTecnicosDaOs } = await import("@/lib/atividade-equipe");
    await prisma.cliente.create({ data: { id: "cRel", empresaId: "e1", nome: "Condomínio Exemplo", cpfCnpj: "22101333000111" } });
    await prisma.tecnico.createMany({ data: [
      { id: "tAna", empresaId: "e1", nome: "Ana Lima", cpf: "52998224725", telefone: "11988887777", especialidades: ["VRF", "Chiller"] },
      { id: "tCaio", empresaId: "e1", nome: "Caio Reis", cpf: "11144477735", telefone: "11977776666", especialidades: [] },
    ] });
    await prisma.ordemServico.create({ data: { id: "osRel", numero: "OS-900", empresaId: "e1", clienteId: "cRel", criadoPorId: "uA", descricao: "Preventiva mensal" } });
    const atv = await prisma.atividadeOs.create({ data: { id: "atv1", empresaId: "e1", ordemServicoId: "osRel", titulo: "Preventiva", tecnicoId: "tAna", tecnicosEquipe: { create: [{ tecnicoId: "tCaio" }] } } });
    await prisma.relatorioOs.create({ data: { empresaId: "e1", ordemServicoId: "osRel", numero: "REL-1", mesReferencia: 11, anoReferencia: 2026, tokenPublico: "tok-relatorio-exemplo" } });

    const ligado = await carregarAtividade("atv1", atv.tokenRelatorio);
    expect(textoTecnicosAtividade(ligado!.atividade, { especialidades: true })).toBe("Ana Lima (responsável) — especialista em VRF e Chiller; Caio Reis");
    const relLigado = await carregarRelatorioPorToken("tok-relatorio-exemplo");
    expect(textoTecnicosDaOs(relLigado!.os.atividades, true)).toBe("Ana Lima — especialista em VRF e Chiller; Caio Reis");

    await prisma.configuracao.update({ where: { empresaId: "e1" }, data: { mostrarEspecialidadesTecnico: false } });
    const desligado = await carregarAtividade("atv1", atv.tokenRelatorio);
    expect(desligado!.atividade.tecnico!.especialidades).toEqual([]);
    expect(textoTecnicosAtividade(desligado!.atividade, { especialidades: true })).toBe("Ana Lima (responsável), Caio Reis");
    const relDesligado = await carregarRelatorioPorToken("tok-relatorio-exemplo");
    expect(relDesligado!.os.atividades.flatMap((a: any) => [a.tecnico, ...a.tecnicosEquipe.map((t: any) => t.tecnico)]).flatMap((t: any) => t.especialidades)).toEqual([]);
    expect(textoTecnicosDaOs(relDesligado!.os.atividades, true)).toBe("Ana Lima, Caio Reis");
    // o cadastro do técnico não muda (só o documento deixa de mostrar)
    expect((await prisma.tecnico.findUnique({ where: { id: "tAna" } })).especialidades).toEqual(["VRF", "Chiller"]);
    await prisma.configuracao.update({ where: { empresaId: "e1" }, data: { mostrarEspecialidadesTecnico: true } });
  });

  /* ───────── 12 ───────── */

  describe("12: endereço principal × local Principal", () => {
    let n = 0;
    const corpoCliente = (extra: Record<string, unknown> = {}) => ({ tipoPessoa: "JURIDICA", nome: "Padaria Exemplo", cpfCnpj: "22101333000192", ...END, ...extra });
    const preparar = async (id: string, local: Record<string, unknown> = LOCAL) => {
      await prisma.cliente.create({ data: { id, empresaId: "e1", nome: "Padaria Exemplo", cpfCnpj: `5510133300${String(++n).padStart(4, "0")}`, tipoPessoa: "JURIDICA", ...END } });
      await prisma.unidade.create({ data: { id: `${id}-p`, empresaId: "e1", clienteId: id, nome: "Principal", principal: true, ...local } });
      await prisma.ordemServico.create({ data: { id: `${id}-os`, numero: `OS-${id}`, empresaId: "e1", clienteId: id, criadoPorId: "uA", unidadeId: `${id}-p`, descricao: "Visita" } });
    };
    const local = (id: string) => prisma.unidade.findUnique({ where: { id: `${id}-p` } });
    const cliente = (id: string) => prisma.cliente.findUnique({ where: { id } });

    it("com o \"sim\" e os dois iguais antes: o local Principal acompanha; a OS continua apontando para o mesmo local", async () => {
      como();
      await preparar("cE1");
      const osAntes = await prisma.ordemServico.findUnique({ where: { id: "cE1-os" } });
      const r = await chamar("api/clientes/[id]", "PUT", { params: { id: "cE1" }, corpo: { ...corpoCliente({ cpfCnpj: (await cliente("cE1")).cpfCnpj }), endereco: "Avenida Brasil", numero: "900", atualizarLocalPrincipal: true } });
      expect(r.status, JSON.stringify(r.json)).toBe(200);
      expect(await local("cE1")).toMatchObject({ logradouro: "Avenida Brasil", numero: "900", cidade: "Campinas" });
      expect(await prisma.ordemServico.findUnique({ where: { id: "cE1-os" } })).toEqual(osAntes);
    });
    it("sem o \"sim\", ou com o local já diferente antes: o local não muda", async () => {
      como();
      await preparar("cE2");
      await chamar("api/clientes/[id]", "PUT", { params: { id: "cE2" }, corpo: { ...corpoCliente({ cpfCnpj: (await cliente("cE2")).cpfCnpj }), endereco: "Avenida Brasil" } });
      expect((await local("cE2")).logradouro).toBe("Rua das Flores");
      await preparar("cE3", { ...LOCAL, numero: "7" });
      await chamar("api/clientes/[id]", "PUT", { params: { id: "cE3" }, corpo: { ...corpoCliente({ cpfCnpj: (await cliente("cE3")).cpfCnpj }), endereco: "Avenida Brasil", atualizarLocalPrincipal: true } });
      expect(await local("cE3")).toMatchObject({ logradouro: "Rua das Flores", numero: "7" });
      expect((await cliente("cE3")).endereco).toBe("Avenida Brasil");
    });
    it("o contrário: o local Principal com o \"sim\" leva o endereço principal (só se eram iguais; só o Principal)", async () => {
      como();
      await preparar("cE4");
      const r = await chamar("api/unidades/[id]", "PUT", { params: { id: "cE4-p" }, corpo: { clienteId: "cE4", nome: "Principal", principal: true, ...LOCAL, complemento: "", logradouro: "Rua Nova", numero: "5", atualizarEnderecoCliente: true } });
      expect(r.status, JSON.stringify(r.json)).toBe(200);
      expect(await cliente("cE4")).toMatchObject({ endereco: "Rua Nova", numero: "5", cidade: "Campinas" });
      // sem o "sim": só o local
      await chamar("api/unidades/[id]", "PUT", { params: { id: "cE4-p" }, corpo: { clienteId: "cE4", nome: "Principal", principal: true, ...LOCAL, complemento: "", logradouro: "Rua Terceira", numero: "5" } });
      expect((await cliente("cE4")).endereco).toBe("Rua Nova");
      // um local que não é o Principal nunca leva o endereço do cliente
      await prisma.unidade.create({ data: { id: "cE4-b", empresaId: "e1", clienteId: "cE4", nome: "Depósito", principal: false, ...LOCAL, logradouro: "Rua Nova", numero: "5" } });
      await chamar("api/unidades/[id]", "PUT", { params: { id: "cE4-b" }, corpo: { clienteId: "cE4", nome: "Depósito", principal: false, ...LOCAL, complemento: "", logradouro: "Rua do Depósito", atualizarEnderecoCliente: true } });
      expect((await cliente("cE4")).endereco).toBe("Rua Nova");
    });
  });

  /* ───────── 13 ───────── */

  it("13: o histórico em páginas vai até o fim sem pular nem repetir; o filtro de cada módulo continua", async () => {
    await prisma.cliente.create({ data: { id: "cHist", empresaId: "e1", nome: "Hotel Exemplo", cpfCnpj: "22101333000273" } });
    const base = Date.UTC(2026, 9, 1, 12);
    // 150 OS (a fonte vem cheia: 100 por página) e 20 notas espalhadas no mesmo período
    await prisma.ordemServico.createMany({ data: Array.from({ length: 150 }, (_, i) => ({ id: `h-os-${i}`, numero: `H-${i}`, empresaId: "e1", clienteId: "cHist", criadoPorId: "uA", descricao: "Visita", criadoEm: new Date(base + i * 3_600_000) })) });
    await prisma.interacaoCliente.createMany({ data: Array.from({ length: 20 }, (_, i) => ({ id: `h-nota-${i}`, empresaId: "e1", clienteId: "cHist", usuarioId: "uA", tipo: "LIGACAO", descricao: `Nota ${i}`, criadoEm: new Date(base + i * 7 * 3_600_000 + 1_800_000) })) });

    const todas = async () => {
      let tela: EventoCliente[] = [];
      let ate: string | null = null;
      let paginas = 0;
      for (;;) {
        const r = await chamar("api/clientes/[id]/historico", "GET", { params: { id: "cHist" }, query: ate ? `ate=${encodeURIComponent(ate)}` : "" });
        expect(r.status).toBe(200);
        paginas++;
        const eventos = r.json.eventos.map((e: any) => ({ ...e, quando: new Date(e.quando) }));
        const j = juntarPaginas(tela, eventos);
        tela = j.eventos;
        if (!r.json.maisAntigos) break;
        expect(j.novos, "cada página traz algo novo").toBeGreaterThan(0);
        ate = r.json.proximo;
        expect(paginas).toBeLessThan(20);
      }
      return { tela, paginas };
    };
    como();
    const primeira = await chamar("api/clientes/[id]/historico", "GET", { params: { id: "cHist" } });
    expect(primeira.json.maisAntigos).toBe(true);
    expect(primeira.json.eventos.length).toBeLessThan(170);
    const { tela, paginas } = await todas();
    expect(paginas).toBeGreaterThan(1);
    expect(tela.filter((e) => e.id.startsWith("os-criada-"))).toHaveLength(150);
    expect(tela.filter((e) => e.id.startsWith("nota-"))).toHaveLength(20);
    expect(new Set(tela.map((e) => e.id)).size).toBe(tela.length);
    expect(tela.map((e) => e.quando.getTime())).toEqual([...tela.map((e) => e.quando.getTime())].sort((a, b) => b - a));

    // sem ver OS: nenhuma OS em página nenhuma (o filtro por permissão continua)
    como(montarPermissoes({ clientes: ["visualizar"] }));
    const semOs = await todas();
    expect(semOs.tela.filter((e) => e.id.startsWith("os-"))).toHaveLength(0);
    expect(semOs.tela.filter((e) => e.id.startsWith("nota-"))).toHaveLength(20);
    como();
    expect((await chamar("api/clientes/[id]/historico", "GET", { params: { id: "cHist" }, query: "ate=ontem" })).status).toBe(400);

    // 130 OS gravadas no MESMO instante (uma importação): a fonte vem cheia no corte — nada fica para trás
    await prisma.cliente.create({ data: { id: "cImport", empresaId: "e1", nome: "Rede Exemplo", cpfCnpj: "22101333000516" } });
    const mesmo = new Date(Date.UTC(2026, 8, 1, 12));
    await prisma.ordemServico.createMany({ data: Array.from({ length: 130 }, (_, i) => ({ id: `imp-os-${i}`, numero: `IMP-${i}`, empresaId: "e1", clienteId: "cImport", criadoPorId: "uA", descricao: "Importada", criadoEm: mesmo })) });
    await prisma.interacaoCliente.create({ data: { id: "imp-nota", empresaId: "e1", clienteId: "cImport", usuarioId: "uA", tipo: "LIGACAO", descricao: "Antes da importação", criadoEm: new Date(mesmo.getTime() - 86_400_000) } });
    let telaImp: EventoCliente[] = [];
    let ateImp: string | null = null;
    for (let i = 0; i < 10; i++) {
      const r = await chamar("api/clientes/[id]/historico", "GET", { params: { id: "cImport" }, query: ateImp ? `ate=${encodeURIComponent(ateImp)}` : "" });
      telaImp = juntarPaginas(telaImp, r.json.eventos.map((e: any) => ({ ...e, quando: new Date(e.quando) }))).eventos;
      if (!r.json.maisAntigos) break;
      ateImp = r.json.proximo;
    }
    expect(telaImp.filter((e) => e.id.startsWith("os-criada-"))).toHaveLength(130);
    expect(telaImp.map((e) => e.id)).toContain("nota-imp-nota");
  });

  /* ───────── 14 ───────── */

  it("14: o selo ★ com \"Ver só os próprios\" conta só as OS da pessoa; o admin e quem não tem a marca, todas", async () => {
    const { satisfacaoDosClientes } = await import("@/lib/clientes/satisfacao-server");
    await prisma.cliente.createMany({ data: [
      { id: "cSat", empresaId: "e1", nome: "Escola Exemplo", cpfCnpj: "22101333000354" },
      { id: "cSat2", empresaId: "e1", nome: "Clínica Exemplo", cpfCnpj: "22101333000435" },
    ] });
    const os = [["s1", "cSat", "uVend", 5], ["s2", "cSat", "uOutro", 1], ["s3", "cSat", "uOutro", 3], ["s4", "cSat2", "uOutro", 4]] as const;
    for (const [id, clienteId, criadoPorId, nota] of os) {
      await prisma.ordemServico.create({ data: { id, numero: `S-${id}`, empresaId: "e1", clienteId, criadoPorId, descricao: "Visita" } });
      await prisma.osAceite.create({ data: { empresaId: "e1", ordemServicoId: id, token: `tok-${id}`, situacao: "CONFIRMADO", avaliacao: nota, confirmadoEm: new Date() } });
    }
    const proprios = { id: "uVend", role: "OPERADOR", permissoes: montarPermissoes({ ordens: ["visualizar", "verSoProprios"], clientes: ["visualizar"] }) };
    const so = await satisfacaoDosClientes("e1", ["cSat", "cSat2"], proprios);
    expect(so.get("cSat")).toEqual({ media: 5, avaliacoes: 1 });
    expect(so.has("cSat2")).toBe(false); // sem nenhuma OS da pessoa: o selo some
    const todas = { media: 3, avaliacoes: 3 };
    expect((await satisfacaoDosClientes("e1", ["cSat"], { id: "uVend", role: "OPERADOR", permissoes: montarPermissoes({ ordens: ["visualizar"] }) })).get("cSat")).toEqual(todas);
    expect((await satisfacaoDosClientes("e1", ["cSat"], { id: "uVend", role: "ADMIN", permissoes: proprios.permissoes })).get("cSat")).toEqual(todas);
    expect((await satisfacaoDosClientes("e1", ["cSat"])).get("cSat")).toEqual(todas);
  });
});
