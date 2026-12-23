/**
 * Loja de Módulos — PR 10, o Portal do cliente num PostgreSQL real (schema descartável, dados fictícios):
 *  - Portal desligado: o layout mostra a mensagem clara no lugar da tela (e o menu some); as APIs do portal respondem
 *    403 com o módulo e nada é gravado; a ficha do cliente (equipe) não libera acesso; o link de nova senha não sai;
 *    o e-mail da recusa do pedido vai igual, sem o botão do portal;
 *  - os outros módulos desligados: a seção some (Faturas, Equipamentos, PMOC) e as permissões efetivas do contato
 *    caem só enquanto o módulo estiver desligado; o chamado com Equipamentos desligado abre sem o equipamento (if);
 *  - multiempresa: o módulo de uma empresa não mexe no portal da outra; desligar não apaga, religar devolve.
 *
 *   PG_TESTE_URL="postgresql://root@localhost/postgres?host=/var/run/postgresql" npx vitest run tests/unit/modulos-portal-pg
 */
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { NextRequest } from "next/server";
import { URL_PG, bancoDeTeste, chamarRota, contar, desligar, logarComo, religarTudo } from "../util/modulos-pg";

const sessao = vi.hoisted(() => ({ atual: null as any, portal: null as any }));
const email = vi.hoisted(() => ({ enviados: [] as any[] }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("@/lib/auth-portal", () => ({ getPortalSession: vi.fn(async () => sessao.portal) }));
vi.mock("@/lib/portal-server", async (orig) => ({
  ...(await orig<typeof import("@/lib/portal-server")>()),
  requirePortalSession: vi.fn(async () => sessao.portal),
}));
vi.mock("@/app/(portal)/portal/actions", () => ({ portalLogout: vi.fn() }));
vi.mock("@/lib/email", () => ({ enviarEmail: vi.fn(async (_e: string, p: any) => { email.enviados.push(p); return { ok: true }; }) }));
vi.mock("next/navigation", async (orig) => ({
  ...(await orig<typeof import("next/navigation")>()),
  notFound: () => { throw new Error("NOT_FOUND"); },
  redirect: (u: string) => { throw new Error(`REDIRECT ${u}`); },
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  usePathname: () => "/portal/dashboard",
  useSearchParams: () => new URLSearchParams(),
}));

vi.setConfig({ testTimeout: 60_000 });

const TODAS = { verOS: true, abrirChamados: true, verEquipamentos: true, verDocumentos: true, verFinanceiro: true, verBoletos: true, aprovarMedicoes: true, verValores: true };
const comoContato = (empresaId = "e1", clienteId = "c1", permissoes: Record<string, boolean> = TODAS) => {
  sessao.portal = { user: { id: empresaId === "e1" ? "ct1" : "ct2", name: "Paula (fictícia)", email: "paula@exemplo.test", clienteId, clienteNome: "Hospital (fictício)", empresaId, permissoes } };
};
const reqJson = (corpo: unknown, metodo = "POST") => new NextRequest("http://localhost/api/portal/x", {
  method: metodo, headers: { "Content-Type": "application/json", "x-forwarded-for": `10.0.0.${Math.floor(Math.random() * 200) + 1}` }, body: JSON.stringify(corpo),
});
const abrirChamado = async (corpo: Record<string, unknown>) => {
  const { POST } = await import("@/app/api/portal/chamados/route");
  const res = await POST(reqJson({ urgencia: "NORMAL", fotos: [], ...corpo }));
  return { status: res.status, json: await res.json().catch(() => null) };
};
const html = async (arq: string, props?: unknown) => {
  const Pagina = (await import(/* @vite-ignore */ `@/app/(portal)/portal/(protegido)/${arq}/page`)).default;
  return renderToStaticMarkup(await Pagina(props));
};
const layout = async () => {
  const Layout = (await import("@/app/(portal)/portal/(protegido)/layout")).default;
  return renderToStaticMarkup(await Layout({ children: createElement("div", { "data-tela-do-portal": "" }, "conteúdo da tela") }));
};

const banco = bancoDeTeste("teste_mod_portal");

describe.skipIf(!URL_PG)("Loja de Módulos — Portal do cliente (PostgreSQL real)", () => {
  let prisma: any;

  beforeAll(async () => {
    prisma = await banco.subir();
    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Clima Fictício", cnpj: "12.345.678/0001-90", email: "e@exemplo.test" },
      { id: "e2", nome: "Outra (fictícia)", cnpj: "98.765.432/0001-10", email: "o@exemplo.test" },
    ] });
    await prisma.usuario.createMany({ data: [
      { id: "uAdmin", empresaId: "e1", nome: "Ana (fictícia)", email: "a@exemplo.test", senha: "x", role: "ADMIN" },
      { id: "uOutra", empresaId: "e2", nome: "Otto (fictício)", email: "o2@exemplo.test", senha: "x", role: "ADMIN" },
    ] });
    await prisma.cliente.createMany({ data: [
      { id: "c1", empresaId: "e1", nome: "Hospital (fictício)", cpfCnpj: "11222333000181", portalAtivo: true, comprasEmail: "compras@exemplo.test" },
      { id: "c2", empresaId: "e2", nome: "Padaria (fictícia)", cpfCnpj: "11222333000262", portalAtivo: true },
    ] });
    await prisma.contatoCliente.createMany({ data: [
      { id: "ct1", empresaId: "e1", clienteId: "c1", nome: "Paula (fictícia)", email: "paula@exemplo.test", senha: "hash-ficticio", acessoConcedidoEm: new Date("2027-01-01"), permissoes: TODAS },
      { id: "ct2", empresaId: "e2", clienteId: "c2", nome: "Pedro (fictício)", email: "pedro@exemplo.test", senha: "hash-ficticio", acessoConcedidoEm: new Date("2027-01-01"), permissoes: TODAS },
      { id: "ctNovo", empresaId: "e1", clienteId: "c1", nome: "Novo (fictício)", email: "novo@exemplo.test" },
    ] });
    await prisma.unidade.createMany({ data: [
      { id: "un1", empresaId: "e1", clienteId: "c1", nome: "Sede" },
      { id: "un2", empresaId: "e2", clienteId: "c2", nome: "Padaria" },
    ] });
    await prisma.equipamento.create({ data: { id: "eq1", empresaId: "e1", unidadeId: "un1", tipo: "AR_CONDICIONADO_SPLIT", marca: "Frescor", modelo: "Split Recepção", nome: "Split Recepção" } });
    await prisma.pmoc.create({ data: { id: "p1", empresaId: "e1", clienteId: "c1", unidadeId: "un1", nome: "PMOC 2027 (fictício)", dataInicio: new Date("2027-01-01"), dataExpiracao: new Date("2027-12-31"), status: "PUBLICADO" } });
    await prisma.contaReceber.create({ data: { empresaId: "e1", clienteId: "c1", numero: "CR-0001", descricao: "Fatura de março (fictícia)", valor: 1500, dataVencimento: new Date("2027-03-20"), status: "A_RECEBER" } });
    await prisma.pedidoCliente.create({ data: {
      id: "ped1", empresaId: "e1", clienteId: "c1", numero: "PC-77", data: new Date("2027-03-01"), origem: "PORTAL", situacao: "RECUSADO",
      motivoRecusa: "Valor diferente do orçamento (fictício)", enviadoPorContatoId: "ct1",
    } });
  }, 180_000);

  afterAll(() => banco.descer());
  afterEach(async () => {
    await religarTudo(prisma);
    email.enviados = [];
    await prisma.tentativaAcesso.deleteMany({});
  });

  describe("Portal desligado", () => {
    it("o layout mostra a mensagem clara no lugar da tela, sem menu; religado, a tela volta", async () => {
      comoContato();
      const ligado = await layout();
      expect(ligado).toContain("data-tela-do-portal");
      expect(ligado).not.toContain("data-portal-desligado");
      expect(ligado).toContain("/portal/financeiro");

      await desligar(prisma, "e1", "portal");
      const fora = await layout();
      expect(fora).toContain('data-portal-desligado="portal"');
      expect(fora).toContain("O portal do cliente não está disponível no momento.");
      expect(fora).not.toContain("data-tela-do-portal");
      expect(fora).not.toContain('href="/portal/financeiro"');
      expect(fora).not.toContain('href="/portal/chamados"');

      await religarTudo(prisma);
      expect(await layout()).toContain("data-tela-do-portal");
    });

    it("caçada P4-3: cada página confere o módulo (não só o layout, que não roda de novo na navegação pelo menu)", async () => {
      const { requirePortalSession } = await vi.importActual<typeof import("@/lib/portal-server")>("@/lib/portal-server");
      comoContato();
      expect((await requirePortalSession()).user.id).toBe("ct1");
      await desligar(prisma, "e1", "portal");
      await expect(requirePortalSession()).rejects.toThrow("REDIRECT /portal/indisponivel");
      // a página do portal indisponível: a mensagem e o Sair; a outra empresa segue
      const Pagina = (await import("@/app/(portal)/portal/indisponivel/page")).default;
      const fora = renderToStaticMarkup(await Pagina());
      expect(fora).toContain("O portal do cliente não está disponível no momento.");
      expect(fora).toContain("data-portal-sair");
      comoContato("e2", "c2");
      expect((await requirePortalSession()).user.id).toBe("ct2");
      await expect(Pagina()).rejects.toThrow("REDIRECT /portal/dashboard");
      // religado, a página volta ao Início
      comoContato();
      await religarTudo(prisma);
      await expect(Pagina()).rejects.toThrow("REDIRECT /portal/dashboard");
    });

    it("as APIs do portal respondem 403 com o módulo e nada é gravado; a outra empresa segue", async () => {
      await desligar(prisma, "e1", "portal");
      comoContato();
      const antes = await contar(prisma, ["ordemServico", "pedidoCliente"], { empresaId: "e1" });

      const chamado = await abrirChamado({ descricao: "Split pingando água na recepção" });
      expect(chamado.status).toBe(403);
      expect(chamado.json.modulo).toBe("portal");

      const { PATCH } = await import("@/app/api/portal/senha/route");
      const senha = await PATCH(reqJson({ senhaAtual: "Qualquer#123", novaSenha: "Nova#Senha2027", confirmar: "Nova#Senha2027" }, "PATCH"));
      expect(senha.status).toBe(403);
      expect((await senha.json()).modulo).toBe("portal");

      const { POST: pedido } = await import("@/app/api/portal/pedidos-compra/route");
      const p = await pedido(reqJson({ numero: "PC-1", osIds: [] }));
      expect(p.status).toBe(403);

      const { GET: doc } = await import("@/app/api/portal/pmocs/[id]/documento/route");
      const d = await doc(new NextRequest("http://localhost/api/portal/pmocs/p1/documento"), { params: Promise.resolve({ id: "p1" }) } as any);
      expect(d.status).toBe(403);
      expect((await d.json()).modulo).toBe("portal");

      expect(await contar(prisma, ["ordemServico", "pedidoCliente"], { empresaId: "e1" })).toEqual(antes);

      // multiempresa: o contato da e2 abre o chamado normalmente
      comoContato("e2", "c2");
      const outra = await abrirChamado({ descricao: "Câmara fria sem gelar (fictício)" });
      expect(outra.status, JSON.stringify(outra.json)).toBe(201);
    });

    it("a equipe não libera acesso nem gera senha nova (403); os acessos ficam guardados, e voltam ao religar", async () => {
      await desligar(prisma, "e1", "portal");
      logarComo(sessao, { empresaId: "e1" });
      const params = { id: "c1", contatoId: "ctNovo" };
      const rota = "clientes/[id]/contatos/[contatoId]/acesso-portal";
      for (const metodo of ["PUT", "POST", "DELETE"]) {
        const r = await chamarRota(rota, metodo, metodo === "PUT" ? { email: "novo@exemplo.test", permissoes: TODAS } : undefined, params);
        expect(r.status, metodo).toBe(403);
        expect(r.json.modulo, metodo).toBe("portal");
      }
      expect(await prisma.contatoCliente.findUnique({ where: { id: "ctNovo" }, select: { senha: true } })).toEqual({ senha: null });
      // o acesso já concedido não foi tocado
      expect(await prisma.contatoCliente.findUnique({ where: { id: "ct1" }, select: { senha: true, permissoes: true } })).toMatchObject({ senha: "hash-ficticio", permissoes: TODAS });

      await religarTudo(prisma);
      const r = await chamarRota(rota, "PUT", { email: "novo@exemplo.test", permissoes: TODAS }, params);
      expect(r.status, JSON.stringify(r.json)).toBe(200);
      expect(r.json.senhaProvisoria).toBeTruthy();
      await prisma.contatoCliente.update({ where: { id: "ctNovo" }, data: { senha: null, trocarSenha: false } });
    });

    it("o link de nova senha não sai (a resposta pública é a mesma); religado, sai", async () => {
      const { enviarRecuperacaoPortal } = await import("@/lib/portal/recuperacao");
      await desligar(prisma, "e1", "portal");
      expect(await enviarRecuperacaoPortal("paula@exemplo.test", "https://app.exemplo.test")).toBe(0);
      expect(email.enviados).toHaveLength(0);
      // a outra empresa não é afetada
      expect(await enviarRecuperacaoPortal("pedro@exemplo.test", "https://app.exemplo.test")).toBe(1);

      await religarTudo(prisma);
      email.enviados = [];
      expect(await enviarRecuperacaoPortal("paula@exemplo.test", "https://app.exemplo.test")).toBe(1);
      expect(email.enviados[0].variaveis.link_definir_senha).toContain("/portal/definir-senha?token=");
    });

    it("o e-mail da recusa do pedido de compra vai igual (com o motivo), só sem o botão do portal", async () => {
      const { avisarRecusaPorEmail } = await import("@/lib/pedido-cliente/recusa-email-server");
      await desligar(prisma, "e1", "portal");
      const r = await avisarRecusaPorEmail("e1", "ped1", "uAdmin");
      expect(r.ok).toBe(true);
      expect(email.enviados[0].variaveis.motivo_recusa).toContain("Valor diferente");
      expect(email.enviados[0].variaveis.link_portal).toBe("");

      await religarTudo(prisma);
      email.enviados = [];
      await avisarRecusaPorEmail("e1", "ped1", "uAdmin");
      expect(email.enviados[0].variaveis.link_portal).toContain("/portal/");
    });
  });

  describe("os módulos das seções (portal ligado)", () => {
    it("Financeiro desligado: a página de faturas mostra a seção indisponível, o menu perde 'Faturas', o início não mostra a fatura", async () => {
      comoContato();
      expect(await html("financeiro")).toContain("Fatura de março");
      await desligar(prisma, "e1", "financeiro");
      const fin = await html("financeiro");
      expect(fin).toContain('data-portal-desligado="secao"');
      expect(fin).not.toContain("Fatura de março");
      const l = await layout();
      expect(l).toContain("data-tela-do-portal");
      expect(l).not.toContain('href="/portal/financeiro"');
      expect(l).toContain('href="/portal/chamados"');
      expect(await html("dashboard")).not.toContain("Fatura de março");
      // nada se apagou: religado, a fatura volta
      await religarTudo(prisma);
      expect(await html("financeiro")).toContain("Fatura de março");
    });

    it("Equipamentos desligado: a lista some e o chamado com equipamento abre SEM ele (if, nunca recusa)", async () => {
      comoContato();
      await desligar(prisma, "e1", "equipamentos");
      expect(await html("equipamentos")).toContain('data-portal-desligado="secao"');
      expect(await layout()).not.toContain('href="/portal/equipamentos"');

      const r = await abrirChamado({ descricao: "Split da recepção pingando", unidadeId: "un1", equipamentoId: "eq1" });
      expect(r.status, JSON.stringify(r.json)).toBe(201);
      const os = await prisma.ordemServico.findFirst({ where: { empresaId: "e1", descricao: { contains: "Split da recepção pingando" } }, select: { equipamentoId: true, unidadeId: true } });
      expect(os).toEqual({ equipamentoId: null, unidadeId: "un1" });

      // a foto do equipamento pela rota do portal: 403 com o módulo
      const { GET } = await import("@/app/api/portal/equipamentos/[id]/foto/route");
      const f = await GET(new NextRequest("http://localhost/api/portal/equipamentos/eq1/foto?i=0"), { params: Promise.resolve({ id: "eq1" }) } as any);
      expect(f.status).toBe(403);
      expect((await f.json()).modulo).toBe("equipamentos");

      await religarTudo(prisma);
      const ligado = await abrirChamado({ descricao: "Split da sala pingando de novo", unidadeId: "un1", equipamentoId: "eq1" });
      expect(ligado.status).toBe(201);
      expect((await prisma.ordemServico.findFirst({ where: { descricao: { contains: "Split da sala pingando" } }, select: { equipamentoId: true } }))!.equipamentoId).toBe("eq1");
    });

    it("PMOC desligado: os documentos do plano dão 403 com o módulo; o resto dos documentos segue", async () => {
      comoContato();
      await desligar(prisma, "e1", "pmoc");
      const { GET } = await import("@/app/api/portal/pmocs/[id]/documento/route");
      const d = await GET(new NextRequest("http://localhost/api/portal/pmocs/p1/documento"), { params: Promise.resolve({ id: "p1" }) } as any);
      expect(d.status).toBe(403);
      expect((await d.json()).modulo).toBe("pmoc");
      const docs = await html("documentos");
      expect(docs).not.toContain("PMOC 2027 (fictício)");
    });

    it("as permissões efetivas: caem só enquanto o módulo está desligado, sem mexer no que foi concedido", async () => {
      const { modulosDoPortal, permissoesComModulos } = await import("@/lib/portal/modulos-server");
      await desligar(prisma, "e1", "financeiro", "equipamentos");
      const ef = permissoesComModulos(TODAS, await modulosDoPortal("e1"));
      expect(ef).toMatchObject({ verFinanceiro: false, verBoletos: false, aprovarMedicoes: false, verEquipamentos: false, verOS: true, abrirChamados: true, verDocumentos: true });
      // a outra empresa, tudo ligado
      expect(permissoesComModulos(TODAS, await modulosDoPortal("e2"))).toEqual(TODAS);
      // o cadastro do contato continua como o escritório concedeu
      expect((await prisma.contatoCliente.findUnique({ where: { id: "ct1" }, select: { permissoes: true } })).permissoes).toEqual(TODAS);
    });
  });
});
