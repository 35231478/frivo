/**
 * Loja de Módulos — PR 6: ORÇAMENTOS E LEADS e CONTRATOS, com o Prisma real num PostgreSQL real e as rotas de
 * verdade. Dados fictícios.
 *  - gate: pedido direto ao módulo desligado = 403 com o módulo; páginas redirecionam; a vizinha segue normal;
 *  - decisão 2: a proposta que JÁ FOI ao cliente continua abrindo e sendo APROVADA com Orçamentos desligado;
 *  - decisão 3: o lead do site é RECEBIDO E GUARDADO com Orçamentos desligado (só não avisa no sino);
 *  - a OS (núcleo) nunca falha: com Contratos desligado o contrato do formulário é ignorado (`if`) e o vínculo
 *    antigo fica; com Contratos ligado, o contrato tem de ser da empresa (multiempresa);
 *  - ações que criam a partir da proposta, ligar proposta na OS e as ações em massa: 403 com o módulo;
 *  - rotina: a previsão do contrato no financeiro pula a empresa com Contratos desligado (sem retroativo);
 *  - desligar não apaga.
 *
 *   PG_TESTE_URL="postgresql://root@localhost/postgres?host=/var/run/postgresql" npx vitest run tests/unit/modulos-comercial-pg
 */
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { URL_PG, bancoDeTeste, chamarRota, contar, desligar, ligar, logarComo, religarTudo } from "../util/modulos-pg";
import { permissoesTotais } from "@/lib/permissoes";

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: () => {} }));
vi.setConfig({ testTimeout: 90_000 });

const DIA = 86_400_000;
const TOKEN_PROPOSTA = "proposta-token-ficticio-0123456789abcdef";
const TABELAS = ["orcamento", "contrato", "ordemServico", "cliente", "contaReceber"];
const ASSINATURA = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==";

async function destinoDoRedirect(pagina: () => Promise<unknown>): Promise<string | null> {
  try { await pagina(); return null; } catch (e: any) {
    const d = String(e?.digest ?? "");
    if (!d.startsWith("NEXT_REDIRECT")) throw e;
    return d.split(";")[2] ?? d;
  }
}

describe.skipIf(!URL_PG)("Loja de Módulos — Orçamentos e Contratos (PostgreSQL real)", () => {
  const banco = bancoDeTeste("teste_mod_comercial");
  let prisma: any;
  let seq = 0;

  const novaOs = (extra: Record<string, unknown> = {}) => {
    logarComo(sessao);
    return chamarRota("ordens", "POST", {
      clienteId: "c1", unidadeId: "un1", descricao: `OS de teste ${++seq}`,
      execucao: { tipoOsId: "tpCorr", tecnicoIds: ["t1"], responsavelId: "t1" }, ...extra,
    });
  };

  beforeAll(async () => {
    process.env.TERMOFRIO_EMPRESA_ID = "e1";
    process.env.SITE_API_TOKEN = "tok-teste";
    delete process.env.TERMOFRIO_EMAIL_NOTIFICACAO;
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
    await prisma.tipoOs.create({ data: { id: "tpCorr", empresaId: "e1", nome: "Corretiva", exigeEquipamento: false } });
    await prisma.tecnico.create({ data: { id: "t1", empresaId: "e1", nome: "Técnico Teste", cpf: "00000000191", telefone: "11999990000", competencias: { connect: { id: "tpCorr" } } } });
    await prisma.cliente.createMany({ data: [
      { id: "c1", empresaId: "e1", nome: "Cliente Fictício", cpfCnpj: "11222333000181" },
      { id: "c2", empresaId: "e2", nome: "Cliente da Vizinha", cpfCnpj: "99888777000166" },
    ] });
    await prisma.unidade.create({ data: { id: "un1", empresaId: "e1", clienteId: "c1", nome: "Sede" } });
    const contrato = (id: string, empresaId: string, clienteId: string, numero: string) => ({
      id, empresaId, clienteId, numero, tipo: "MANUTENCAO_PREVENTIVA", status: "ATIVO", valorMensal: 500, dataInicio: new Date(Date.now() - 30 * DIA),
    });
    await prisma.contrato.createMany({ data: [contrato("ct1", "e1", "c1", "CT-1"), contrato("ctB", "e2", "c2", "CT-B")] });
    await prisma.orcamento.createMany({ data: [
      { id: "orc1", empresaId: "e1", codigo: "ORC-1", nome: "Proposta enviada", clienteId: "c1", criadoPorId: "uAdmin", status: "ENVIADO",
        tokenPublico: TOKEN_PROPOSTA, enviadoEm: new Date(), validadeEm: new Date(Date.now() + 10 * DIA) },
      { id: "orc2", empresaId: "e1", codigo: "ORC-2", nome: "Rascunho", clienteId: "c1", criadoPorId: "uAdmin", tokenPublico: "proposta-token-ficticio-rascunho-0002" },
    ] });
    logarComo(sessao);
  }, 180_000);

  afterEach(async () => { logarComo(sessao); await religarTudo(prisma); });
  afterAll(() => banco.descer());

  describe("gate: pedido direto ao módulo desligado", () => {
    it("Orçamentos: listar, criar, gerar OS/contrato da proposta = 403 com o módulo; a vizinha segue normal", async () => {
      await desligar(prisma, "e1", "orcamentos");
      for (const [rota, metodo, params] of [
        ["orcamentos", "GET", {}], ["orcamentos", "POST", {}],
        ["orcamentos/[id]/gerar-os", "POST", { id: "orc1" }], ["orcamentos/[id]/gerar-contrato", "POST", { id: "orc1" }],
        ["orcamentos/[id]/faturar", "POST", { id: "orc1" }], ["orcamentos/[id]/vendedor", "PATCH", { id: "orc1" }],
      ] as const) {
        const r = await chamarRota(rota, metodo, metodo === "GET" ? undefined : {}, params);
        expect(r.status, `${metodo} ${rota}`).toBe(403);
        expect(r.json?.modulo, `${metodo} ${rota}`).toBe("orcamentos");
      }
      logarComo(sessao, { id: "uB", empresaId: "e2" });
      expect((await chamarRota("orcamentos", "GET")).status).toBe(200);
    });

    it("Contratos: criar = 403 com o módulo; trocar o vendedor do contrato é do Contratos (não de Orçamentos)", async () => {
      await desligar(prisma, "e1", "contratos");
      const r = await chamarRota("contratos", "POST", {});
      expect(r.status).toBe(403);
      expect(r.json?.modulo).toBe("contratos");
      const vend = await chamarRota("contratos/[id]/vendedor", "PATCH", { vendedorId: "uAdmin" }, { id: "ct1" });
      expect(vend.status).toBe(403);
      expect(vend.json?.modulo).toBe("contratos");
    });

    it("com Orçamentos desligado e Contratos ligado, trocar o vendedor do contrato NÃO é barrado pelo módulo", async () => {
      await desligar(prisma, "e1", "orcamentos");
      const vend = await chamarRota("contratos/[id]/vendedor", "PATCH", { vendedorId: "uAdmin" }, { id: "ct1" });
      expect(vend.json?.modulo).toBeUndefined();
      expect(vend.status).not.toBe(403);
    });

    it("as páginas mandam para /sem-permissao com o módulo", async () => {
      await desligar(prisma, "e1", "orcamentos", "contratos");
      const casos: [string, string, any][] = [
        ["@/app/(dashboard)/orcamentos/page", "orcamentos", { searchParams: Promise.resolve({}) }],
        ["@/app/(dashboard)/leads-site/page", "orcamentos", { searchParams: Promise.resolve({}) }],
        ["@/app/(dashboard)/contratos/page", "contratos", { searchParams: Promise.resolve({}) }],
        ["@/app/(dashboard)/contratos/reajustes/page", "contratos", { searchParams: Promise.resolve({}) }],
      ];
      for (const [arq, mod, props] of casos) {
        const pg = await import(/* @vite-ignore */ arq);
        expect(await destinoDoRedirect(() => (pg.default as any)(props)), arq).toContain(`modulo=${mod}`);
      }
    });
  });

  describe("o que continua com Orçamentos desligado", () => {
    it("decisão 2: a proposta que já foi ao cliente abre e é APROVADA pelo link", async () => {
      await desligar(prisma, "e1", "orcamentos");
      const ver = await chamarRota("publico/orcamentos/[token]", "GET", undefined, { token: TOKEN_PROPOSTA });
      expect(ver.status, JSON.stringify(ver.json)).toBe(200);
      const ok = await chamarRota("publico/orcamentos/[token]/aprovar", "POST", { nome: "Cliente Fictício", cpf: "529.982.247-25", assinaturaUrl: ASSINATURA }, { token: TOKEN_PROPOSTA });
      expect(ok.status, JSON.stringify(ok.json)).toBe(200);
      expect((await prisma.orcamento.findUnique({ where: { id: "orc1" } })).status).toBe("APROVADO");
    });

    it("decisão 3: o lead do site é recebido e guardado (cliente + proposta rascunho)", async () => {
      await desligar(prisma, "e1", "orcamentos");
      const antes = await prisma.orcamento.count({ where: { empresaId: "e1" } });
      const mod = await import("@/app/api/publico/leads/route");
      const res: Response = await mod.POST(new Request("http://localhost/api/publico/leads", {
        method: "POST", headers: { "Content-Type": "application/json", "x-site-token": "tok-teste" },
        body: JSON.stringify({
          nome: "Lead Fictício", whatsapp: "(62) 99988-7766", email: "lead@ficticio.test", cidade: "Goiânia", tipoUso: "Residencial",
          ambientes: [{ nome: "Sala", areaM2: 20, btuCalculado: 13860, btuRecomendado: 18000, tipoEquipamento: "Split Hi-Wall Inverter", justificativa: "x" }],
        }),
      }));
      const corpo = await res.json();
      expect(res.status, JSON.stringify(corpo)).toBe(200);
      expect(await prisma.orcamento.count({ where: { empresaId: "e1" } })).toBe(antes + 1);
    });

    it("sino: o lead novo e a resposta do cliente não avisam com o módulo desligado — e voltam ao religar", async () => {
      const { contarSino } = await import("@/lib/alertas/sino-server");
      const quem = { id: "uAdmin", empresaId: "e1", role: "ADMIN", permissoes: permissoesTotais() };
      const entrada = { empresaId: "e1", usuarioId: "uAdmin", escopo: { orcamentos: true } as any, filtroTecnico: {} as any, quem: quem as any };
      // (os dois testes acima deixaram um lead de hoje e uma proposta aprovada que ninguém abriu)
      // QA-06: o lead só avisa com o módulo "Leads do site" (nasce desligado)
      expect(((await contarSino(entrada)) as any).leadsSite).toBe(0);
      await ligar(prisma, "e1", "leadsSite");
      const ligado = (await contarSino(entrada)) as any;
      expect(ligado.leadsSite).toBeGreaterThanOrEqual(1);
      expect(ligado.orcamentosRespondidos).toBeGreaterThanOrEqual(1);
      await desligar(prisma, "e1", "orcamentos");
      const off = (await contarSino(entrada)) as any;
      expect([off.leadsSite, off.orcamentosRespondidos]).toEqual([0, 0]);
      await religarTudo(prisma);
      await ligar(prisma, "e1", "leadsSite");
      const volta = (await contarSino(entrada)) as any;
      expect([volta.leadsSite, volta.orcamentosRespondidos]).toEqual([ligado.leadsSite, ligado.orcamentosRespondidos]);
    });
  });

  describe("a OS (núcleo) nunca falha por causa de Contratos", () => {
    it("ligado: a OS nasce com o contrato da empresa", async () => {
      const r = await novaOs({ contratoId: "ct1" });
      expect(r.status, JSON.stringify(r.json)).toBe(201);
      expect((await prisma.ordemServico.findUnique({ where: { id: r.json.id } })).contratoId).toBe("ct1");
    });

    it("multiempresa: contrato de outra empresa é recusado (antes passava sem conferir)", async () => {
      const r = await novaOs({ contratoId: "ctB" });
      expect(r.status).toBe(400);
    });

    it("desligado: a OS nasce normalmente e o contrato do formulário é ignorado", async () => {
      await desligar(prisma, "e1", "contratos");
      const r = await novaOs({ contratoId: "ct1" });
      expect(r.status, JSON.stringify(r.json)).toBe(201);
      expect((await prisma.ordemServico.findUnique({ where: { id: r.json.id } })).contratoId).toBeNull();
    });

    it("desligado: editar a OS que já tinha contrato mantém o vínculo (histórico) e passa", async () => {
      const r = await novaOs({ contratoId: "ct1" });
      await desligar(prisma, "e1", "contratos");
      const ed = await chamarRota("ordens/[id]", "PUT", { contratoId: "", descricao: "Editada com Contratos desligado" }, { id: r.json.id });
      expect(ed.status, JSON.stringify(ed.json)).toBe(200);
      const os = await prisma.ordemServico.findUnique({ where: { id: r.json.id } });
      expect(os.contratoId).toBe("ct1");
      expect(os.descricao).toBe("Editada com Contratos desligado");
    });
  });

  describe("ações sobre a proposta fora da tela de Orçamentos", () => {
    it("ligar/desligar proposta na OS = 403 com o módulo; a lista do que já está ligado continua", async () => {
      const r = await novaOs();
      await desligar(prisma, "e1", "orcamentos");
      const ligar = await chamarRota("ordens/[id]/orcamentos", "POST", { orcamentoId: "orc2" }, { id: r.json.id });
      expect(ligar.status).toBe(403);
      expect(ligar.json?.modulo).toBe("orcamentos");
      expect((await chamarRota("ordens/[id]/orcamentos", "GET", undefined, { id: r.json.id })).status).toBe(200);
    });

    it("ação em massa (cancelar orçamentos, suspender contratos) = 403 com o módulo, nada muda", async () => {
      await desligar(prisma, "e1", "orcamentos", "contratos");
      const a = await chamarRota("acoes-massa", "POST", { entidade: "orcamentos", acao: "inativar", ids: ["orc2"] });
      expect(a.status).toBe(403);
      expect(a.json?.modulo).toBe("orcamentos");
      const b = await chamarRota("acoes-massa", "POST", { entidade: "contratos", acao: "inativar", ids: ["ct1"], motivo: "Teste" });
      expect(b.status).toBe(403);
      expect(b.json?.modulo).toBe("contratos");
      expect((await prisma.orcamento.findUnique({ where: { id: "orc2" } })).status).not.toBe("CANCELADO");
      expect((await prisma.contrato.findUnique({ where: { id: "ct1" } })).status).toBe("ATIVO");
    });
  });

  describe("rotina do contrato no financeiro", () => {
    it("pula a empresa com Contratos desligado; religando, gera só o que falta (sem retroativo)", async () => {
      const fin = await import("@/lib/financeiro-server");
      await desligar(prisma, "e1", "contratos");
      const off = await fin.rolarHorizonteDePrevisoes({ empresaId: "e1" });
      expect(off.contratos).toBe(0);
      expect(await prisma.contaReceber.count({ where: { contratoId: "ct1" } })).toBe(0);
      await religarTudo(prisma);
      const on = await fin.rolarHorizonteDePrevisoes({ empresaId: "e1" });
      expect(on.contratos).toBe(1);
      expect(on.falhas).toBe(0);
    });
  });

  it("desligar não apaga: propostas, contratos, OS, clientes e contas ficam; religar devolve tudo", async () => {
    const antes = await contar(prisma, TABELAS);
    const { definirModulo } = await import("@/lib/modulos/servidor");
    for (const id of ["orcamentos", "contratos"]) await definirModulo("e1", id, false, "uAdmin");
    expect(await contar(prisma, TABELAS)).toEqual(antes);
    for (const id of ["orcamentos", "contratos"]) await definirModulo("e1", id, true, "uAdmin");
    expect(await contar(prisma, TABELAS)).toEqual(antes);
    expect((await chamarRota("orcamentos", "GET")).status).toBe(200);
  });
});
