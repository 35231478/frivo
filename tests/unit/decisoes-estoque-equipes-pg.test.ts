/**
 * Decisões D18 a D20 (auditoria 05/12) com o Prisma real num PostgreSQL real (schema descartável):
 *  - D18 (E7): a fila de admissões sem admitidas e canceladas por padrão. O contador e as páginas batem com o filtro
 *    ("Mostrar admitidas e canceladas", a situação escolhida, a busca), só da empresa da sessão;
 *  - D19 (E12): a gaveta de equipes traz também as INATIVAS (só da empresa), que antes só a lista /equipes mostrava;
 *  - D20 (E15): POST /api/pedidos-compra/[id]/concluir-sem-nf: a mesma permissão de editar o pedido, só em aberto e
 *    sem NF (vínculo por item ou nota ligada ao pedido), motivo obrigatório, evento no histórico com o motivo e quem
 *    concluiu; outra empresa é 404 e nada muda.
 *
 *   PG_TESTE_URL="postgresql://postgres:postgres@localhost:5432/postgres" npx vitest run tests/unit/decisoes-estoque-equipes-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { montarPermissoes, type Permissoes } from "@/lib/permissoes";
import { URL_PG, bancoDeTeste, chamarRota, logarComo } from "../util/modulos-pg";

vi.setConfig({ testTimeout: 60_000 });

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
const busca = vi.hoisted(() => ({ atual: "" }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => {}, refresh: () => {}, replace: () => {}, back: () => {}, prefetch: () => {} }),
  usePathname: () => "/admissoes", useSearchParams: () => new URLSearchParams(busca.atual),
  notFound: () => { throw new Error("NEXT_NOT_FOUND"); }, redirect: (u: string) => { throw new Error(`NEXT_REDIRECT ${u}`); },
}));

const banco = bancoDeTeste("teste_dec_estoque");
const entrar = (id: string, permissoes?: Permissoes, empresaId = "e1", role = "OPERADOR") => logarComo(sessao, { id, empresaId, role, permissoes });

describe.skipIf(!URL_PG)("Decisões D18 a D20 (PostgreSQL real)", () => {
  let prisma: any;

  beforeAll(async () => {
    prisma = await banco.subir();
    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Clima Fictício", cnpj: "11.111.111/0001-11", email: "e1@ficticio.test" },
      { id: "e2", nome: "Outra Fictícia", cnpj: "22.222.222/0001-22", email: "e2@ficticio.test" },
    ] });
    await prisma.usuario.createMany({ data: [
      { id: "uAdm", empresaId: "e1", nome: "Ana Admin", email: "a@ficticio.test", senha: "x", role: "ADMIN" },
      { id: "uSolic", empresaId: "e1", nome: "Sol Solicitante", email: "s@ficticio.test", senha: "x" },
      { id: "uVe", empresaId: "e1", nome: "Vera Só Vê", email: "v@ficticio.test", senha: "x" },
      { id: "uOutra", empresaId: "e2", nome: "Bia Outra", email: "b@ficticio.test", senha: "x", role: "ADMIN" },
    ] });
  }, 240_000);
  afterAll(() => banco.descer());

  /* ───────── D18 ───────── */
  describe("D18 — fila de admissões", () => {
    // e1: 30 em andamento (convidado, assinado, expirada…), 8 admitidas e 4 canceladas; e2: 2 em andamento e 1 admitida
    const SITUACOES_VIVAS = ["CONVIDADO", "PREENCHENDO", "AGUARDANDO_ASSINATURA", "ASSINADO", "ENVIADO_CONTADOR", "EXPIRADA"];
    beforeAll(async () => {
      const base = Date.parse("2026-06-01T12:00:00Z");
      const linhas: { empresaId: string; situacao: string }[] = [
        ...Array.from({ length: 30 }, (_, i) => ({ empresaId: "e1", situacao: SITUACOES_VIVAS[i % SITUACOES_VIVAS.length] })),
        ...Array.from({ length: 8 }, () => ({ empresaId: "e1", situacao: "ADMITIDO" })),
        ...Array.from({ length: 4 }, () => ({ empresaId: "e1", situacao: "CANCELADA" })),
        { empresaId: "e2", situacao: "CONVIDADO" }, { empresaId: "e2", situacao: "ASSINADO" }, { empresaId: "e2", situacao: "ADMITIDO" },
      ];
      await prisma.tecnico.createMany({ data: linhas.map((l, i) => ({
        id: `tc${i}`, empresaId: l.empresaId, nome: `Pessoa Ficticia ${String(i).padStart(2, "0")}`, cpf: `000000000${String(i).padStart(2, "0")}`, telefone: "1",
      })) });
      await prisma.admissao.createMany({ data: linhas.map((l, i) => ({
        id: `ad${String(i).padStart(2, "0")}`, empresaId: l.empresaId, colaboradorId: `tc${i}`, token: `tok${i}`, situacao: l.situacao,
        expiraEm: new Date("2027-06-01T12:00:00Z"), criadoEm: new Date(base + i * 3600_000),
      })) });
    }, 60_000);

    it("contar e listar: sem as encerradas por padrão; com o filtro, todas; a situação escolhida manda", async () => {
      const { admissoesDaEmpresa, contarAdmissoes } = await import("@/lib/admissao/admissao-server");
      const { filtroDaFila } = await import("@/lib/admissao/admissao");
      const padrao = filtroDaFila(undefined, false);
      expect(await contarAdmissoes("e1", padrao)).toBe(30);
      const lista = await admissoesDaEmpresa("e1", { ...padrao, take: 200 });
      expect(lista).toHaveLength(30);
      expect(lista.some((a) => a.situacao === "ADMITIDO" || a.situacao === "CANCELADA")).toBe(false);
      expect(await contarAdmissoes("e1", filtroDaFila(undefined, true))).toBe(42);
      expect(await contarAdmissoes("e1", filtroDaFila("ADMITIDO", false))).toBe(8);
      expect(await contarAdmissoes("e1", filtroDaFila("CANCELADA", false))).toBe(4);
      expect(await contarAdmissoes("e1", filtroDaFila("EXPIRADA", false))).toBe(5);
      // Busca junto: o mesmo filtro (a pessoa 35 é admitida e só aparece com o filtro)
      expect(await contarAdmissoes("e1", { ...padrao, busca: "ficticia 35" })).toBe(0);
      expect(await contarAdmissoes("e1", { ...filtroDaFila(undefined, true), busca: "ficticia 35" })).toBe(1);
      // Multiempresa
      expect(await contarAdmissoes("e2", padrao)).toBe(2);
      expect(await contarAdmissoes("e2", filtroDaFila(undefined, true))).toBe(3);
      // Sem filtro nenhum (outras chamadas, ex. a API): tudo, como antes
      expect(await contarAdmissoes("e1")).toBe(42);
    });

    const html = async (sp: Record<string, string>) => {
      busca.atual = new URLSearchParams(sp).toString();
      const { default: Pagina } = await import("@/app/(dashboard)/admissoes/page");
      return renderToStaticMarkup(await (Pagina as any)({ searchParams: Promise.resolve(sp) }));
    };
    const total = (h: string) => Number(/data-total-lista[^>]*>(\d+)</.exec(h)?.[1]);
    const ids = (h: string) => [...h.matchAll(/data-admissao="(ad\w+)"/g)].map((m) => m[1]);
    const situacoes = (h: string) => [...h.matchAll(/data-situacao="([A-Z_]+)"/g)].map((m) => m[1]);

    it("a tela: contador e páginas batem com o filtro; o filtro de concluídas aparece", async () => {
      entrar("uAdm", undefined, "e1", "ADMIN");
      const p1 = await html({});
      expect(total(p1)).toBe(30);
      // O filtro de concluídas fica no painel Filtros (fechado); ligado, vira etiqueta abaixo do alto
      expect(p1).not.toContain("Com admitidas e canceladas");
      expect(p1).toContain("30 admissões");
      expect(ids(p1)).toHaveLength(25);
      expect(situacoes(p1).every((s) => s !== "ADMITIDO" && s !== "CANCELADA")).toBe(true);
      const p2 = await html({ pagina: "2" });
      expect(ids(p2)).toHaveLength(5);
      expect(new Set([...ids(p1), ...ids(p2)]).size).toBe(30);

      const todas = await html({ concluidas: "1" });
      expect(total(todas)).toBe(42);
      expect(todas).toContain("Com admitidas e canceladas");
      const todas2 = await html({ concluidas: "1", pagina: "2" });
      expect(ids(todas2)).toHaveLength(17);

      const admitidas = await html({ situacao: "ADMITIDO" });
      expect(total(admitidas)).toBe(8);
      expect(new Set(situacoes(admitidas))).toEqual(new Set(["ADMITIDO"]));
      // Com a situação escolhida, a caixa de concluídas não faz sentido e some (nem etiqueta, se vier no endereço)
      expect(await html({ situacao: "ADMITIDO", concluidas: "1" })).not.toContain("Com admitidas e canceladas");
    });

    it("empresa só com admitida e cancelada: a fila diz 'em andamento' vazia; o filtro mostra as duas", async () => {
      await prisma.empresa.create({ data: { id: "e3", nome: "Terceira Fictícia", cnpj: "33.333.333/0001-33", email: "e3@ficticio.test" } });
      await prisma.tecnico.createMany({ data: [
        { id: "tcE3a", empresaId: "e3", nome: "Pessoa E3 A", cpf: "33300000001", telefone: "1" },
        { id: "tcE3b", empresaId: "e3", nome: "Pessoa E3 B", cpf: "33300000002", telefone: "1" },
      ] });
      await prisma.admissao.createMany({ data: [
        { id: "adE3a", empresaId: "e3", colaboradorId: "tcE3a", token: "tokE3a", situacao: "ADMITIDO", expiraEm: new Date("2027-06-01T12:00:00Z") },
        { id: "adE3b", empresaId: "e3", colaboradorId: "tcE3b", token: "tokE3b", situacao: "CANCELADA", expiraEm: new Date("2027-06-01T12:00:00Z") },
      ] });
      entrar("uE3", undefined, "e3", "ADMIN");
      const h = await html({});
      expect(total(h)).toBe(0);
      expect(h).toContain("Nenhuma admissão em andamento.");
      const todas = await html({ concluidas: "1" });
      expect(total(todas)).toBe(2);
      expect(ids(todas).sort()).toEqual(["adE3a", "adE3b"]);
    });
  });

  /* ───────── D19 ───────── */
  describe("D19 — gaveta de equipes com as inativas", () => {
    beforeAll(async () => {
      await prisma.equipe.createMany({ data: [
        { id: "eqA", empresaId: "e1", nome: "Alfa", status: "ATIVA" },
        { id: "eqVelha", empresaId: "e1", nome: "Gama antiga", status: "INATIVA", cor: "#999999" },
        { id: "eqOutra", empresaId: "e2", nome: "Da outra", status: "INATIVA" },
      ] });
    });

    it("GET /api/equipes/montador: ativas no quadro, inativas à parte, só da empresa", async () => {
      entrar("uVe", montarPermissoes({ equipes: ["visualizar"] }));
      const r = await chamarRota("equipes/montador", "GET");
      expect(r.status).toBe(200);
      expect(r.json.equipes.map((e: any) => e.id)).toEqual(["eqA"]);
      expect(r.json.inativas).toEqual([{ id: "eqVelha", nome: "Gama antiga", cor: "#999999" }]);
      entrar("uOutra", undefined, "e2", "ADMIN");
      expect((await chamarRota("equipes/montador", "GET")).json.inativas.map((e: any) => e.id)).toEqual(["eqOutra"]);
      // Sem Equipes › visualizar continua barrado
      entrar("uVe", montarPermissoes({ compras: ["visualizar"] }));
      expect((await chamarRota("equipes/montador", "GET")).status).toBe(403);
    });
  });

  /* ───────── EQ-07 ───────── */
  describe("EQ-07 — a ficha da equipe salva só veículos e observações", () => {
    beforeAll(async () => {
      await prisma.tecnico.createMany({ data: [
        { id: "tLider", empresaId: "e1", nome: "Lia Líder", cpf: "111.111.111-11", telefone: "11999990001" },
        { id: "tMembro", empresaId: "e1", nome: "Davi Membro", cpf: "222.222.222-22", telefone: "11999990002" },
      ] });
      await prisma.equipe.create({ data: {
        id: "eqFicha", empresaId: "e1", nome: "Beta", cor: "#123456", status: "ATIVA", liderId: "tLider",
        membros: { connect: [{ id: "tLider" }, { id: "tMembro" }] },
      } });
    });

    it("PUT só com observações e veículos mantém nome, cor, líder, membros e situação (montados no montador)", async () => {
      entrar("uAdm", undefined, "e1", "ADMIN");
      const r = await chamarRota("equipes/[id]", "PUT", { veiculoIds: [], observacoes: "Carro reserva na base" }, { id: "eqFicha" });
      expect(r.status).toBe(200);
      const eq = await prisma.equipe.findUnique({ where: { id: "eqFicha" }, include: { membros: { select: { id: true }, orderBy: { id: "asc" } } } });
      expect(eq).toMatchObject({ nome: "Beta", cor: "#123456", status: "ATIVA", liderId: "tLider", observacoes: "Carro reserva na base" });
      expect(eq.membros.map((m: any) => m.id)).toEqual(["tLider", "tMembro"]);
    });

    it("a equipe de outra empresa continua fora do alcance", async () => {
      entrar("uOutra", undefined, "e2", "ADMIN");
      const r = await chamarRota("equipes/[id]", "PUT", { veiculoIds: [], observacoes: "x" }, { id: "eqFicha" });
      expect(r.status).toBe(404);
    });
  });

  /* ───────── D20 ───────── */
  describe("D20 — concluir pedido de compra sem NF", () => {
    const COMPRAS_VE = montarPermissoes({ compras: ["visualizar"] });
    const COMPRAS_GERENCIA = montarPermissoes({ compras: ["visualizar", "gerenciar"] });
    const concluir = (id: string, corpo: unknown = { motivo: "Compra no balcão, paga no cartão" }) => chamarRota("pedidos-compra/[id]/concluir-sem-nf", "POST", corpo, { id });
    const pedido = (id: string) => prisma.pedidoCompraInterno.findUnique({ where: { id }, include: { eventos: true } });

    beforeAll(async () => {
      await prisma.pedidoCompraInterno.createMany({ data: [
        { id: "pcAberto", empresaId: "e1", numero: "PCI-2026-0001", solicitanteId: "uSolic", status: "COTANDO", motivo: "Reposição de estoque", statusEm: new Date("2026-11-01T12:00:00Z") },
        { id: "pcSolic", empresaId: "e1", numero: "PCI-2026-0002", solicitanteId: "uSolic", status: "SOLICITADO" },
        { id: "pcNotaCab", empresaId: "e1", numero: "PCI-2026-0003", solicitanteId: "uAdm", status: "COTANDO" },
        { id: "pcVinculo", empresaId: "e1", numero: "PCI-2026-0004", solicitanteId: "uAdm", status: "PARCIAL" },
        { id: "pcCancelado", empresaId: "e1", numero: "PCI-2026-0005", solicitanteId: "uAdm", status: "CANCELADO" },
        { id: "pcOutra", empresaId: "e2", numero: "PCI-2026-0001", solicitanteId: "uOutra", status: "COTANDO" },
      ] });
      await prisma.pedidoCompraItem.createMany({ data: [
        { id: "it1", pedidoId: "pcAberto", descricao: "Fita isolante", quantidade: 2 },
        { id: "it4", pedidoId: "pcVinculo", descricao: "Filtro secador", quantidade: 4 },
      ] });
      await prisma.fornecedor.create({ data: { id: "fFic", empresaId: "e1", nome: "Fornecedor Fictício" } });
      const nf = (id: string, n: string, pedidoCompraId: string | null) => ({
        id, empresaId: "e1", fornecedorId: "fFic", chaveAcesso: n.repeat(44), numero: n, serie: "1", dataEmissao: new Date("2026-11-10T12:00:00Z"),
        valorTotal: 10, xml: "<x/>", emitenteNome: "FORNECEDOR FICTICIO", emitenteCnpj: "1", pedidoCompraId,
      });
      await prisma.notaCompra.createMany({ data: [nf("nfCab", "7", "pcNotaCab"), nf("nfItem", "8", null)] });
      await prisma.notaCompraItem.create({ data: { id: "nfi1", notaId: "nfItem", numeroItem: 1, codigoFornecedor: "F1", descricaoFornecedor: "FILTRO", unidade: "UN", quantidade: 2, valorUnitario: 5, valorTotal: 10 } });
      await prisma.pedidoCompraVinculo.create({ data: { empresaId: "e1", pedidoId: "pcVinculo", pedidoItemId: "it4", notaId: "nfItem", notaItemId: "nfi1", quantidade: 2, valorUnitario: 5 } });
    });

    it("a tela sabe quando oferecer (GET do pedido)", async () => {
      entrar("uAdm", undefined, "e1", "ADMIN");
      const ver = async (id: string) => (await chamarRota("pedidos-compra/[id]", "GET", undefined, { id })).json.podeConcluirSemNf;
      expect(await ver("pcAberto")).toBe(true);
      expect(await ver("pcNotaCab")).toBe(false);
      expect(await ver("pcVinculo")).toBe(false);
      expect(await ver("pcCancelado")).toBe(false);
      entrar("uVe", COMPRAS_VE);
      expect(await ver("pcAberto")).toBe(false); // vê, mas não edita
    });

    it("permissão: a mesma de editar (quem só vê Compras é 403; quem pediu pode); nada muda na recusa", async () => {
      entrar("uVe", COMPRAS_VE);
      expect((await concluir("pcSolic")).status).toBe(403);
      entrar("uVe", montarPermissoes({ ordens: ["visualizar", "editar"] }));
      expect((await concluir("pcSolic")).status).toBe(403); // avulso: editar OS não dá acesso
      expect((await pedido("pcSolic")).status).toBe("SOLICITADO");
      // Quem pediu, sem Compras, pode (como editar e cancelar)
      entrar("uSolic", montarPermissoes({}));
      const r = await concluir("pcSolic", { motivo: "Comprei no balcão da loja" });
      expect(r.status).toBe(200);
      const p = await pedido("pcSolic");
      expect(p.status).toBe("CONCLUIDO");
      expect(p.eventos.map((e: any) => [e.tipo, e.detalhe, e.usuarioId])).toEqual([["CONCLUIDO_SEM_NF", "Comprei no balcão da loja", "uSolic"]]);
    });

    it("multiempresa: o pedido de outra empresa é 404 e nada muda", async () => {
      entrar("uOutra", undefined, "e2", "ADMIN");
      expect((await concluir("pcAberto")).status).toBe(404);
      entrar("uAdm", undefined, "e1", "ADMIN");
      expect((await concluir("pcOutra")).status).toBe(404);
      expect((await pedido("pcAberto")).status).toBe("COTANDO");
      expect((await pedido("pcOutra")).status).toBe("COTANDO");
    });

    it("pedido com NF (no cabeçalho ou por item) e pedido cancelado: 409 e nada muda", async () => {
      entrar("uAdm", COMPRAS_GERENCIA);
      const cab = await concluir("pcNotaCab");
      expect(cab.status).toBe(409);
      expect(cab.json.erro).toBe("Este pedido tem NF vinculada. Ele conclui pela NF.");
      expect((await concluir("pcVinculo")).status).toBe(409);
      const canc = await concluir("pcCancelado");
      expect(canc.status).toBe(409);
      expect(canc.json.erro).toBe('Pedido em "Cancelado": só o pedido em aberto conclui sem NF.');
      for (const [id, st] of [["pcNotaCab", "COTANDO"], ["pcVinculo", "PARCIAL"], ["pcCancelado", "CANCELADO"]]) {
        const p = await pedido(id);
        expect(p.status, id).toBe(st);
        expect(p.eventos, id).toHaveLength(0);
      }
    });

    it("motivo obrigatório: sem corpo, vazio ou curto é 400 e nada muda", async () => {
      entrar("uAdm", COMPRAS_GERENCIA);
      for (const corpo of [undefined, {}, { motivo: "" }, { motivo: "   ok   " }, { motivo: "x".repeat(501) }]) {
        const r = await chamarRota("pedidos-compra/[id]/concluir-sem-nf", "POST", corpo, { id: "pcAberto" });
        expect(r.status, JSON.stringify(corpo)).toBe(400);
        expect(r.json.erro).toBe("Diga o motivo de concluir sem NF (de 5 a 500 caracteres).");
      }
      const p = await pedido("pcAberto");
      expect(p.status).toBe("COTANDO");
      expect(p.eventos).toHaveLength(0);
    });

    it("concluir: status Concluído, data do status, evento com o motivo e o usuário; não mexe em itens, estoque nem contas", async () => {
      entrar("uAdm", COMPRAS_GERENCIA);
      const antes = { itens: await prisma.pedidoCompraItem.count(), movs: await prisma.movimentacaoEstoque.count(), contas: await prisma.contaPagar.count() };
      const r = await concluir("pcAberto", { motivo: "  Compra no balcão, paga no cartão  " });
      expect(r).toEqual({ status: 200, json: { ok: true, status: "CONCLUIDO" } });
      const p = await pedido("pcAberto");
      expect(p.status).toBe("CONCLUIDO");
      expect(p.statusEm.getTime()).toBeGreaterThan(new Date("2026-11-01T12:00:00Z").getTime());
      expect(p.motivo).toBe("Reposição de estoque"); // o motivo do avulso fica como estava
      expect(p.eventos.map((e: any) => [e.tipo, e.detalhe, e.usuarioId, e.empresaId])).toEqual([["CONCLUIDO_SEM_NF", "Compra no balcão, paga no cartão", "uAdm", "e1"]]);
      expect({ itens: await prisma.pedidoCompraItem.count(), movs: await prisma.movimentacaoEstoque.count(), contas: await prisma.contaPagar.count() }).toEqual(antes);
      // De novo: já concluído
      expect((await concluir("pcAberto")).status).toBe(409);
      expect((await pedido("pcAberto")).eventos).toHaveLength(1);
      // O histórico na tela mostra o motivo e quem concluiu
      const tela = (await chamarRota("pedidos-compra/[id]", "GET", undefined, { id: "pcAberto" })).json;
      expect(tela.eventos[0]).toMatchObject({ tipo: "CONCLUIDO_SEM_NF", detalhe: "Compra no balcão, paga no cartão", usuarioNome: "Ana Admin" });
      expect(tela.podeEditar).toBe(false);
      expect(tela.podeConcluirSemNf).toBe(false);
    });

    it("sem sessão é 401", async () => {
      sessao.atual = null;
      expect((await concluir("pcAberto")).status).toBe(401);
    });
  });
});
