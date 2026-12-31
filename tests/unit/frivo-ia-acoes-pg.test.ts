/**
 * Frivo IA, Fase 5, no PostgreSQL real: AÇÕES pelo chat com confirmação na tela (nível 2).
 *  - as ferramentas preparar_* só consultam e propõem (nada gravado), sempre na empresa da sessão, com o selo;
 *  - o Confirmar (POST /api/ia/acoes) grava pela rota da tela, uma vez só, deixa o registro em ia_uso e no histórico
 *    da OS, e recusa selo de outra empresa, torto, vencido, módulo desligado e perfil sem a permissão.
 *   PG_TESTE_URL="postgresql://postgres@localhost:5433/frivo" npx vitest run tests/unit/frivo-ia-acoes-pg
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { PRESETS, permissoesTotais, type Permissoes } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_ia_acoes_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
vi.setConfig({ testTimeout: 60_000 });

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: () => {} }));

const AGORA = new Date();
/** Amanhã (AAAA-MM-DD, em Brasília): as visitas propostas não podem ter passado */
const diaDaqui = (n: number) => new Date(AGORA.getTime() + n * 86_400_000).toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });
const AMANHA = diaDaqui(1);

const entrar = (empresaId = "e1", id = "u1", role = "ADMIN", permissoes: Permissoes = permissoesTotais()) => {
  sessao.atual = { user: { id, name: "Ana", email: `${id}@x.com`, empresaId, role, permissoes } };
};

describe.skipIf(!URL_PG)("Frivo IA, Fase 5: ações pelo chat (PostgreSQL real)", () => {
  let prisma: any;
  const segredoAntes = process.env.AUTH_SECRET;

  async function contexto() {
    const { contextoDaSessao } = await import("@/lib/ia/contexto-server");
    return (await contextoDaSessao())!;
  }
  async function preparar(nome: string, entrada: unknown) {
    const { executarFerramenta } = await import("@/lib/ia/ferramentas");
    const r: any = await executarFerramenta(nome, entrada, await contexto());
    return r;
  }
  async function confirmar(token: string) {
    const mod = await import("@/app/api/ia/acoes/route");
    const res = await mod.POST(new NextRequest("http://localhost/api/ia/acoes", { method: "POST", body: JSON.stringify({ token }), headers: { "content-type": "application/json" } }));
    return { status: res.status, json: await res.json().catch(() => null) };
  }

  beforeAll(async () => {
    process.env.AUTH_SECRET = "segredo-de-teste";
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await import("@/app/api/ia/acoes/route");
    for (const e of ["e1", "e2"]) {
      await prisma.empresa.create({ data: { id: e, nome: `Empresa ${e}`, cnpj: `12.345.678/000${e === "e1" ? 1 : 2}-90`, email: `${e}@x.com` } });
      await prisma.usuario.create({ data: { id: e === "e1" ? "u1" : "u2", empresaId: e, nome: "Ana", email: `ana-${e}@x.com`, senha: "x", role: "ADMIN" } });
      await prisma.cliente.create({ data: { id: `c-${e}`, empresaId: e, nome: "Padaria Pão Quente", cpfCnpj: `1${e}` } });
      await prisma.unidade.create({ data: { id: `un-${e}`, empresaId: e, clienteId: `c-${e}`, nome: "Loja Centro" } });
      await prisma.tecnico.create({ data: { id: `t-${e}`, empresaId: e, nome: "Rafael Souza", cpf: `9${e}`, telefone: "1", email: `rafael-${e}@x.com` } });
      await prisma.tipoOs.create({ data: { id: `to-${e}`, empresaId: e, nome: "Corretiva", colaboradoresCompetentes: { connect: { id: `t-${e}` } } } });
      await prisma.empresaModulo.create({ data: { empresaId: e, modulo: "frivoIa", ativo: true } });
    }
    await prisma.usuario.create({ data: { id: "uT", empresaId: "e1", nome: "Rafael", email: "uT@x.com", senha: "x", role: "TECNICO" } });
    await prisma.cliente.createMany({ data: [
      { id: "c-mercado-1", empresaId: "e1", nome: "Mercado Bom Preço", cpfCnpj: "21" },
      { id: "c-mercado-2", empresaId: "e1", nome: "Mercado Bom Preço Filial", cpfCnpj: "22" },
      { id: "c-sigilo", empresaId: "e2", nome: "Cliente Sigiloso da Outra", cpfCnpj: "23" },
    ] });
    // A OS para agendar e uma visita do Rafael amanhã às 08:00 (o aviso da agenda)
    await prisma.ordemServico.create({ data: { id: "os-ag", empresaId: "e1", numero: "OS-300", clienteId: "c-e1", unidadeId: "un-e1", criadoPorId: "u1", descricao: "Troca de capacitor" } });
    await prisma.atividadeOs.create({ data: { id: "at-ag", empresaId: "e1", ordemServicoId: "os-ag", titulo: "Visita técnica", status: "AGENDADA", tecnicoId: "t-e1" } });
    await prisma.ordemServico.create({ data: { id: "os-outra", empresaId: "e1", numero: "OS-301", clienteId: "c-e1", criadoPorId: "u1", descricao: "Limpeza" } });
    const [a, m, d] = AMANHA.split("-").map(Number);
    await prisma.atividadeOs.create({ data: { id: "at-outra", empresaId: "e1", ordemServicoId: "os-outra", titulo: "Limpeza", status: "AGENDADA", tecnicoId: "t-e1", dataAgendada: new Date(Date.UTC(a, m - 1, d, 11, 0)) } });
  }, 180_000);
  afterAll(async () => {
    if (segredoAntes === undefined) delete process.env.AUTH_SECRET; else process.env.AUTH_SECRET = segredoAntes;
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });
  beforeEach(() => entrar());

  describe("preparar só propõe", () => {
    it("nova OS: a proposta com o selo, as linhas e o aviso da agenda; nada gravado", async () => {
      const antes = await prisma.ordemServico.count();
      const r = await preparar("preparar_os", { cliente: "Padaria", descricao: "Ar da loja pingando", tecnico: "Rafael", data: AMANHA, hora: "10:00" });
      expect(r.ok).toBe(true);
      const p = r.dados.proposta;
      expect(p.tipo).toBe("criar_os");
      expect(p.token).toMatch(/\./);
      expect(p.linhas).toEqual(expect.arrayContaining(["Cliente: Padaria Pão Quente", "Local: Loja Centro", "Tipo de OS: Corretiva", "Quem executa: Rafael Souza", "Prioridade: Normal"]));
      expect(p.linhas.find((l: string) => l.startsWith("Quando:"))).toMatch(/às 10:00$/);
      expect(p.avisos[0]).toBe(`Rafael Souza já tem 1 visita em ${AMANHA.slice(8, 10)}/${AMANHA.slice(5, 7)}: 08:00.`);
      expect(await prisma.ordemServico.count()).toBe(antes);
      expect(await prisma.iaUso.count()).toBe(0);
    });

    it("o modelo não recebe o selo", async () => {
      const { semSelo } = await import("@/lib/ia/proposta");
      const r = await preparar("preparar_os", { cliente: "Padaria", descricao: "Ar da loja pingando", tecnico: "Rafael" });
      const paraModelo = JSON.stringify(semSelo(r.dados));
      expect(paraModelo).not.toContain(r.dados.proposta.token);
      expect(paraModelo).toContain("aguardando confirmação na tela");
    });

    it("nome com mais de um cliente volta como opções; sem técnico, o cartão abre com o campo em branco; data sem hora, pede a hora", async () => {
      const r = await preparar("preparar_os", { cliente: "Mercado", descricao: "Câmara fria parada", tecnico: "Rafael" });
      expect(r.dados).toEqual({ escolher: "cliente", opcoes: ["Mercado Bom Preço (Cliente)", "Mercado Bom Preço Filial (Cliente)"] });
      const semQuem = (await preparar("preparar_os", { cliente: "Padaria", descricao: "Câmara fria parada" })).dados.proposta;
      expect(semQuem.linhas).toContain("Quem executa: não informado");
      // Sem preencher no cartão, a rota da tela recusa e nada é gravado
      const n = await prisma.ordemServico.count();
      expect((await confirmar(semQuem.token)).status).toBe(400);
      expect(await prisma.ordemServico.count()).toBe(n);
      expect((await preparar("preparar_os", { cliente: "Padaria", descricao: "Câmara fria", tecnico: "Rafael", data: AMANHA })).dados.faltando).toMatch(/horário/);
    });

    it("com mais de um tipo de OS: vale o que a pessoa disse; sem dizer e sem histórico no cliente, o campo fica em branco no cartão", async () => {
      await prisma.tipoOs.create({ data: { id: "to-prev", empresaId: "e1", nome: "Preventiva", colaboradoresCompetentes: { connect: { id: "t-e1" } } } });
      try {
        const base = { cliente: "Padaria", descricao: "Ar da loja pingando", tecnico: "Rafael" };
        const { proposta } = (await preparar("preparar_os", base)).dados;
        expect(proposta.linhas).toContain("Tipo de OS: não informado");
        expect(proposta.formulario.tipoOsId).toBe("");
        expect((await preparar("preparar_os", { ...base, tipo: "preventiva" })).dados.proposta.linhas).toContain("Tipo de OS: Preventiva");
      } finally { await prisma.tipoOs.delete({ where: { id: "to-prev" } }); }
    });

    it("isolamento: o cliente de outra empresa não é achado", async () => {
      const r = await preparar("preparar_os", { cliente: "Sigiloso", descricao: "Teste de isolamento", tecnico: "Rafael" });
      expect(r.dados.erro).toMatch(/Nenhum cliente/);
      expect(JSON.stringify(r)).not.toContain("c-sigilo");
    });

    it("visita no passado não vira proposta", async () => {
      const r = await preparar("preparar_agendamento", { os: "300", data: diaDaqui(-2), hora: "09:00" });
      expect(r.dados.erro).toBe("A data e a hora já passaram.");
    });

    it("cobrança: só para quem vê o financeiro; o perfil técnico nem recebe a ferramenta; boleto não é opção", async () => {
      const { ferramentasDisponiveis } = await import("@/lib/ia/ferramentas");
      expect((ferramentasDisponiveis(await contexto())).map((f) => f.nome)).toEqual(expect.arrayContaining(["preparar_os", "preparar_agendamento", "preparar_cobranca"]));
      entrar("e1", "uT", "TECNICO", PRESETS.TECNICO);
      expect(ferramentasDisponiveis(await contexto()).map((f) => f.nome)).not.toContain("preparar_cobranca");
      entrar();
      const r = await preparar("preparar_cobranca", { cliente: "Padaria", descricao: "Visita", valor: 350, vencimento: AMANHA, forma: "BOLETO" });
      expect(r.ok).toBe(false);
    });
  });

  describe("Confirmar", () => {
    it("nova OS: grava pela rota da tela, com quem executa, a data, o histórico e o registro em ia_uso", async () => {
      const r = await preparar("preparar_os", { cliente: "Padaria", descricao: "Ar da loja pingando", tecnico: "Rafael", data: AMANHA, hora: "10:00", prioridade: "ALTA" });
      const c = await confirmar(r.dados.proposta.token);
      expect(c.status).toBe(200);
      expect(c.json.feito.texto).toMatch(/^OS-\d+ aberta\.$/);
      const os = await prisma.ordemServico.findFirst({
        where: { empresaId: "e1", descricao: "Ar da loja pingando" },
        include: { atividades: true, historico: { orderBy: { criadoEm: "asc" } } },
      });
      expect(c.json.feito.href).toBe(`/ordens/${os.id}`);
      expect(os).toMatchObject({ clienteId: "c-e1", unidadeId: "un-e1", prioridade: "ALTA", criadoPorId: "u1" });
      expect(os.atividades[0]).toMatchObject({ tecnicoId: "t-e1" });
      expect(os.atividades[0].dataAgendada.toISOString()).toBe(new Date(`${AMANHA}T13:00:00Z`).toISOString());
      expect(os.historico.map((h: any) => h.acao)).toEqual(expect.arrayContaining(["OS criada", "Frivo IA"]));
      const uso = await prisma.iaUso.findFirst({ where: { origem: "chat_acao", sucesso: true } });
      expect(uso).toMatchObject({ empresaId: "e1", usuarioId: "u1", pergunta: `Feito pelo chat: ${c.json.feito.texto}` });
      expect(uso.ferramentas).toEqual(expect.arrayContaining(["acao:criar_os", `registro:${os.id}`]));

      // O mesmo selo de novo (clique duplo, aba repetida): não grava a segunda
      const de_novo = await confirmar(r.dados.proposta.token);
      expect(de_novo.status).toBe(409);
      expect(await prisma.ordemServico.count({ where: { descricao: "Ar da loja pingando" } })).toBe(1);
    });

    it("selo de outra empresa, torto ou vencido: nada grava", async () => {
      const r = await preparar("preparar_os", { cliente: "Padaria", descricao: "Selo de outra empresa", tecnico: "Rafael" });
      const token = r.dados.proposta.token as string;
      entrar("e2", "u2");
      expect((await confirmar(token)).status).toBe(400);
      entrar();
      const [corpo] = token.split(".");
      expect((await confirmar(`${corpo}.assinatura-falsa`)).status).toBe(400);
      const { assinarProposta } = await import("@/lib/ia/acoes-token");
      const vencido = assinarProposta({ tipo: "criar_os", dados: {}, empresaId: "e1", usuarioId: "u1" }, Date.now() - 31 * 60_000)!;
      const v = await confirmar(vencido);
      expect(v.status).toBe(410);
      expect(v.json.vencida).toBe(true);
      expect(await prisma.ordemServico.count({ where: { descricao: "Selo de outra empresa" } })).toBe(0);
    });

    it("módulo Frivo IA desligado depois da proposta: 403, nada grava", async () => {
      const r = await preparar("preparar_os", { cliente: "Padaria", descricao: "Com o módulo desligado", tecnico: "Rafael" });
      const { esquecerModulos } = await import("@/lib/modulos/servidor");
      await prisma.empresaModulo.updateMany({ where: { empresaId: "e1", modulo: "frivoIa" }, data: { ativo: false } });
      esquecerModulos("e1");
      try {
        expect((await confirmar(r.dados.proposta.token)).status).toBe(403);
        expect(await prisma.ordemServico.count({ where: { descricao: "Com o módulo desligado" } })).toBe(0);
      } finally {
        await prisma.empresaModulo.updateMany({ where: { empresaId: "e1", modulo: "frivoIa" }, data: { ativo: true } });
        esquecerModulos("e1");
      }
    });

    it("permissão tirada: o perfil técnico não confirma cobrança, nem com o selo em mãos", async () => {
      const { assinarProposta } = await import("@/lib/ia/acoes-token");
      const token = assinarProposta({ tipo: "criar_cobranca", dados: { clienteId: "c-e1", descricao: "x", valor: 10, dataVencimento: AMANHA }, empresaId: "e1", usuarioId: "uT" })!;
      entrar("e1", "uT", "TECNICO", PRESETS.TECNICO);
      expect((await confirmar(token)).status).toBe(403);
      expect(await prisma.contaReceber.count()).toBe(0);
    });

    it("agendar: muda a data da visita pela rota da atividade, com o histórico; erro da rota volta e libera tentar de novo", async () => {
      const r = await preparar("preparar_agendamento", { os: "OS-300", data: AMANHA, hora: "14:30" });
      expect(r.dados.proposta.linhas).toEqual(expect.arrayContaining(["OS: OS-300, Padaria Pão Quente", "Quem executa: Rafael Souza"]));
      // a visita das 08:00 e a da OS aberta no teste acima (10:00)
      expect(r.dados.proposta.avisos[0]).toMatch(/^Rafael Souza já tem 2 visitas em \d\d\/\d\d: 08:00, 10:00\.$/);
      const c = await confirmar(r.dados.proposta.token);
      expect(c.status).toBe(200);
      expect(c.json.feito.texto).toBe(`Visita da OS-300 agendada para ${AMANHA.slice(8, 10)}/${AMANHA.slice(5, 7)} às 14:30.`);
      const at = await prisma.atividadeOs.findUnique({ where: { id: "at-ag" } });
      expect(at.dataAgendada.toISOString()).toBe(new Date(`${AMANHA}T17:30:00Z`).toISOString());
      expect(await prisma.osHistorico.count({ where: { ordemServicoId: "os-ag", acao: "Frivo IA" } })).toBe(1);

      // Trocar para um técnico de outra empresa não passa da consulta
      const outro = await preparar("preparar_agendamento", { os: "OS-300", data: AMANHA, hora: "15:00", tecnico: "Zé Ninguém" });
      expect(outro.dados.erro).toMatch(/Nenhum técnico/);

      // A rota da tela recusa (técnico desligado entre a proposta e o Confirmar): o erro volta, a referência sai
      const nova = await preparar("preparar_agendamento", { os: "OS-300", data: AMANHA, hora: "16:00", tecnico: "Rafael" });
      await prisma.tecnico.create({ data: { id: "t-novo", empresaId: "e1", nome: "Bruno Lima", cpf: "77", telefone: "1", email: "bruno@x.com" } });
      const troca = await preparar("preparar_agendamento", { os: "OS-300", data: AMANHA, hora: "16:00", tecnico: "Bruno" });
      await prisma.tecnico.update({ where: { id: "t-novo" }, data: { ativo: false } });
      const falha = await confirmar(troca.dados.proposta.token);
      expect(falha.status).toBe(400);
      expect(falha.json.erro).toMatch(/inativo/);
      const registro = await prisma.iaUso.findFirst({ where: { origem: "chat_acao", sucesso: false, ferramentas: { has: "acao:agendar_visita" } } });
      expect(registro.ferramentas).toEqual(["acao:agendar_visita"]);
      expect(nova.ok).toBe(true);
    });

    it("cobrança: lança a conta a receber com o valor e o vencimento ditos, sem boleto", async () => {
      const r = await preparar("preparar_cobranca", { cliente: "Padaria", descricao: "Visita técnica da OS-300", valor: 350.5, vencimento: AMANHA, forma: "PIX" });
      expect(r.dados.proposta.linhas).toContain("Forma: Pix");
      expect(r.dados.proposta.linhas.find((l: string) => l.startsWith("Valor:"))).toMatch(/^Valor: R\$\s350,50$/);
      const c = await confirmar(r.dados.proposta.token);
      expect(c.status).toBe(200);
      const conta = await prisma.contaReceber.findFirst({ where: { empresaId: "e1" } });
      expect(Number(conta.valor)).toBe(350.5);
      expect(conta.formaPagamento).toBe("PIX");
      expect(conta.observacao).toMatch(/Frivo IA/);
      expect(c.json.feito.texto).toMatch(/de R\$\s350,50 lançada, vencimento/);
    });
  });
});
