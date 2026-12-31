/**
 * Plano ativo cujo local não está nos locais do contrato: a ficha e Pendências contam e listam, "Incluir os locais" inclui
 * num clique com registro no Histórico, publicar avisa sem travar e a prévia da importação faz a mesma conferência.
 * PostgreSQL real, pelas rotas. Dados fictícios.
 *   PG_TESTE_URL="postgresql://root@localhost/postgres?host=/var/run/postgresql" npx vitest run tests/unit/contrato-locais-fora-pg
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { montarPermissoes, permissoesTotais } from "@/lib/permissoes";
import { escopoDoSino } from "@/lib/alertas/sino";
import { itemPendencia } from "@/lib/alertas/pendencias";
import { bancoDeTeste, chamarRota, logarComo, URL_PG } from "../util/modulos-pg";

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: () => {} }));
vi.setConfig({ testTimeout: 60_000 });
const dia = (s: string) => new Date(`${s}T00:00:00.000Z`);
const DOC = "11.222.333/0001-81", DOC2 = "11.444.777/0001-61";

describe.skipIf(!URL_PG)("locais com plano fora do contrato (PostgreSQL real)", () => {
  const banco = bancoDeTeste("teste_fora");
  let prisma: any, srv: typeof import("@/lib/contratos/locais-fora-server");
  const contrato = (id: string, locais: string[], x: object = {}) => prisma.contrato.create({ data: {
    id, empresaId: "e1", clienteId: "c1", numero: id.toUpperCase(), tipo: "MANUTENCAO_PREVENTIVA", status: "ATIVO", valorMensal: 900, dataInicio: dia("2026-01-01"),
    unidades: { create: locais.map((unidadeId) => ({ unidadeId })) }, ...x,
  } });
  const plano = (id: string, unidadeId: string, x: object = {}) => prisma.pmoc.create({ data: {
    id, empresaId: "e1", clienteId: "c1", unidadeId, nome: `PMOC ${id}`, status: "PUBLICADO", contratoId: "k1", dataInicio: dia("2026-01-01"), dataExpiracao: dia("2998-12-31"),
    rtNome: "Eng. Fictício", rtCrea: "CREA-SP 1", artNumero: "A1", ...x,
  } });
  const fora = async (o = {}) => (await srv.locaisFora("e1", o)).map((c) => [c.contratoId, c.locais.map((l) => l.nome)]);
  const locais = async (id = "k1") => (await prisma.contratoUnidade.findMany({ where: { contratoId: id } })).map((x: any) => x.unidadeId).sort();
  const historico = async (id = "k1") => (await prisma.contratoHistoricoStatus.findMany({ where: { contratoId: id }, orderBy: { createdAt: "asc" } })).map((h: any) => [h.motivo, h.usuarioId, h.statusNovo]);
  const incluir = (id: string, unidadeIds: string[]) => chamarRota("contratos/[id]/locais", "POST", { unidadeIds }, { id });

  beforeAll(async () => {
    prisma = await banco.subir();
    srv = await import("@/lib/contratos/locais-fora-server");
    await prisma.empresa.createMany({ data: ["1", "2"].map((n) => ({ id: `e${n}`, nome: `Clima Teste ${n}`, cnpj: `1111111100011${n}`, email: `e${n}@ficticio.test` })) });
    await prisma.usuario.createMany({ data: ["1", "2"].map((n) => ({ id: n === "1" ? "uAdmin" : "uOutro", empresaId: `e${n}`, nome: "Admin", email: `a${n}@ficticio.test`, senha: "x", role: "ADMIN" })) });
    await prisma.cliente.createMany({ data: [
      { id: "c1", empresaId: "e1", nome: "Rede Fictícia Ltda", nomeFantasia: "Rede Fictícia", cpfCnpj: DOC }, { id: "c2", empresaId: "e1", nome: "Clínica Fictícia", cpfCnpj: DOC2 },
    ] });
    await prisma.unidade.createMany({ data: [
      { id: "u1", empresaId: "e1", clienteId: "c1", nome: "Principal", principal: true },
      ...["02", "03", "10"].map((n) => ({ id: `u${Number(n)}`, empresaId: "e1", clienteId: "c1", nome: `Loja ${n}` })),
      ...Array.from({ length: 23 }, (_, i) => ({ id: `s${i + 1}`, empresaId: "e1", clienteId: "c1", nome: `Unidade de atendimento ${i + 1}` })),
      { id: "v1", empresaId: "e1", clienteId: "c2", nome: "Principal", principal: true },
    ] });
    for (const u of ["u1", "u2"]) await prisma.equipamento.create({ data: { id: `eq-${u}`, empresaId: "e1", unidadeId: u, tipo: "AR_CONDICIONADO_SPLIT", marca: "Marca", modelo: "M1" } });
  }, 240_000);
  afterAll(() => banco.descer());
  beforeEach(async () => {
    logarComo(sessao);
    await prisma.pmoc.deleteMany({}); await prisma.contratoHistoricoStatus.deleteMany({}); await prisma.contrato.deleteMany({});
  });

  it("conta o plano ativo e em dia de um local fora; vencido, inativo e contrato sem local, suspenso ou encerrado, não", async () => {
    await contrato("k1", ["u1"]);
    await plano("p1", "u1"); await plano("p10", "u10"); await plano("p2", "u2", { status: "RASCUNHO" }); await plano("p2b", "u2");
    await plano("p3", "u3", { dataExpiracao: dia("2020-12-31") }); await plano("p3b", "u3", { ativo: false });
    expect(await fora()).toEqual([["k1", ["Loja 02", "Loja 10"]]]);
    expect(await srv.locaisFora("e2")).toEqual([]);
    for (const status of ["SUSPENSO", "ENCERRADO", "CANCELADO"]) { await prisma.contrato.update({ where: { id: "k1" }, data: { status } }); expect(await fora(), status).toEqual([]); }
    await prisma.contrato.update({ where: { id: "k1" }, data: { status: "ATIVO" } });
    await prisma.contratoUnidade.deleteMany({});
    expect(await fora()).toEqual([]); // sem local marcado: cobre o cliente todo
    // e o botão não transforma "cobre tudo" em "cobre só estes"
    expect((await incluir("k1", ["u2"])).json).toEqual({ incluidos: [] });
    expect([await locais(), await historico()]).toEqual([[], []]);
  });

  it("plano da planilha, sem contrato: vale o contrato de manutenção do cliente quando ele tem um só", async () => {
    await contrato("k1", ["u1"]); await plano("p2", "u2", { contratoId: null }); await plano("p1", "u1", { contratoId: null });
    expect(await fora()).toEqual([["k1", ["Loja 02"]]]);
    await contrato("kl", ["u3"], { tipo: "LOCACAO" });
    expect(await fora()).toEqual([["k1", ["Loja 02"]]]);
    await contrato("k2", ["u3"]);
    expect(await fora()).toEqual([]); // dois contratos: não dá para saber em qual
    await prisma.contrato.update({ where: { id: "k1" }, data: { status: "ENCERRADO" } });
    expect(await fora()).toEqual([["k2", ["Loja 02", "Principal"]]]);
  });

  it("Pendências e a ficha dizem o mesmo número; um contrato só abre a ficha, vários abrem a lista", async () => {
    const { contarSino } = await import("@/lib/alertas/sino-server"), { planosDoContrato, INCLUIR_CONTRATO } = await import("@/lib/contratos/ficha-server");
    const contar = (permissoes = permissoesTotais(), role = "ADMIN") => contarSino({ empresaId: "e1", usuarioId: "uAdmin", escopo: escopoDoSino({ permissoes, role, restrito: false }), filtroTecnico: undefined as never, painel: true });
    await contrato("k1", ["u1"]); await plano("p2", "u2"); await plano("p3", "u3");
    const item = itemPendencia("locaisForaDoContrato", await contar() as never);
    expect(item).toMatchObject({ rotulo: "Locais com plano fora do contrato", valor: 2, href: "/contratos/k1" });
    const c = await prisma.contrato.findUniqueOrThrow({ where: { id: "k1" }, include: INCLUIR_CONTRATO });
    expect((await planosDoContrato(sessao.atual.user, c))?.locaisFora.map((l) => l.nome)).toEqual(["Loja 02", "Loja 03"]);
    await contrato("k9", ["u1"], { clienteId: "c2" }); await plano("pv", "v1", { clienteId: "c2", contratoId: "k9" });
    expect(itemPendencia("locaisForaDoContrato", await contar() as never)).toMatchObject({ valor: 3, href: "/pendencias#locais-fora" });
    // sem Contratos › Editar, ou sem PMOC, não conta
    for (const p of [{ contratos: ["visualizar"], pmoc: ["visualizar"] }, { contratos: ["visualizar", "editar"] }])
      expect(itemPendencia("locaisForaDoContrato", await contar(montarPermissoes(p as never), "OPERADOR") as never).valor).toBe(0);
  });

  it("Incluir os locais: um clique, Histórico com quem e quais, repetir não duplica e o valor fica", async () => {
    await contrato("k1", ["u1"]); await plano("p2", "u2"); await plano("p3", "u3");
    // só entra o que tem plano fora: u10 não tem plano, v1 é de outro cliente
    expect((await incluir("k1", ["u2", "u3", "u10", "v1"])).json).toEqual({ incluidos: ["Loja 02", "Loja 03"] });
    expect(await locais()).toEqual(["u1", "u2", "u3"]);
    expect(await historico()).toEqual([["Locais: entraram Loja 02, Loja 03", "uAdmin", "ATIVO"]]);
    expect(await fora()).toEqual([]);
    expect((await incluir("k1", ["u2", "u3"])).json).toEqual({ incluidos: [] });
    expect((await historico()).length).toBe(1);
    expect(Number((await prisma.contrato.findUnique({ where: { id: "k1" } })).valorMensal)).toBe(900);
    expect(await prisma.contaReceber.count()).toBe(0);
  });

  it("23 locais e dois cliques ao mesmo tempo: entram uma vez, com uma linha só no Histórico", async () => {
    await contrato("k1", ["u1"]);
    const ids = Array.from({ length: 23 }, (_, i) => `s${i + 1}`);
    for (const u of ids) await plano(`p-${u}`, u);
    const r = await Promise.all([incluir("k1", ids), incluir("k1", ids)]);
    expect(r.map((x) => x.json.incluidos.length).sort((a, b) => a - b)).toEqual([0, 23]);
    expect((await locais()).length).toBe(24);
    const h = await historico();
    expect(h).toHaveLength(1);
    expect(h[0][0].length).toBeLessThanOrEqual(500);
    expect(h[0][0]).toMatch(/^Locais: entraram Unidade de atendimento 1, .* e mais \d+$/);
  });

  it("outra empresa, sem Contratos › Editar, contrato encerrado e corpo vazio: não inclui", async () => {
    await contrato("k1", ["u1"]); await plano("p2", "u2");
    logarComo(sessao, { empresaId: "e2", id: "uOutro" });
    expect((await incluir("k1", ["u2"])).status).toBe(404);
    logarComo(sessao, { role: "OPERADOR", permissoes: montarPermissoes({ contratos: ["visualizar"], pmoc: ["visualizar", "editar"] }) });
    expect((await incluir("k1", ["u2"])).status).toBe(403);
    logarComo(sessao);
    expect((await incluir("k1", [])).status).toBe(400);
    await prisma.contrato.update({ where: { id: "k1" }, data: { status: "ENCERRADO" } });
    expect((await incluir("k1", ["u2"])).status).toBe(409);
    expect([await locais(), await historico()]).toEqual([["u1"], []]);
  });

  it("publicar o plano de um local fora: publica, avisa e não inclui sozinho (lista, contrato e editor)", async () => {
    await contrato("k1", ["u1"], { status: "SUSPENSO" }); // o da planilha entra suspenso
    const eq = (u: string) => ({ status: "RASCUNHO", equipamentos: { create: [{ equipamentoId: `eq-${u}` }] } });
    const aviso = [{ contratoId: "k1", numero: "K1", cliente: "Rede Fictícia", locais: [{ id: "u2", nome: "Loja 02" }] }];
    for (const rota of ["pmocs/publicar", "pmocs/do-contrato/publicar"]) {
      await prisma.pmoc.deleteMany({}); await plano("p2", "u2", eq("u2"));
      const r = await chamarRota(rota, "POST", { pmocId: "p2" });
      expect([r.status, r.json.locaisFora], JSON.stringify(r.json)).toEqual([200, aviso]);
      expect((await prisma.pmoc.findUnique({ where: { id: "p2" } })).status).toBe("PUBLICADO");
    }
    await prisma.pmoc.deleteMany({}); await plano("p2", "u2", eq("u2"));
    const corpo = { nome: "PMOC p2", clienteId: "c1", unidadeId: "u2", contratoId: "k1", dataInicio: "2026-01-01", dataExpiracao: "2027-12-31", rtNome: "Eng. Fictício", rtCrea: "CREA-SP 1", artNumero: "A1", status: "PUBLICADO" };
    const r = await chamarRota("pmocs/[id]", "PUT", corpo, { id: "p2" });
    expect([r.status, r.json.locaisFora], JSON.stringify(r.json)).toEqual([200, aviso]);
    expect((await chamarRota("pmocs/[id]", "PUT", { ...corpo, descricao: "Nova" }, { id: "p2" })).json.locaisFora).toEqual([]); // salvar de novo não repete
    expect([await locais(), await historico()]).toEqual([["u1"], []]);
    expect((await incluir("k1", ["u2"])).json).toEqual({ incluidos: ["Loja 02"] });
    // o local coberto não avisa
    await plano("p1", "u1", eq("u1"));
    expect((await chamarRota("pmocs/publicar", "POST", { pmocId: "p1" })).json).toMatchObject({ jaPublicado: false, locaisFora: [] });
  });

  describe("a prévia da importação", () => {
    const previa = async (entidade: "contratos" | "pmocs", linhas: Record<string, string>[]) => {
      const [{ analisar }, { IMPORTACOES }, { carregarContexto }] = await Promise.all([import("@/lib/importacao/motor"), import("@/lib/importacao/entidades"), import("@/lib/importacao/servidor")]);
      const cab = [...new Set(linhas.flatMap((l) => Object.keys(l)))];
      const a = analisar([cab, ...linhas.map((l) => cab.map((c) => l[c] ?? ""))], IMPORTACOES[entidade], await carregarContexto(entidade, "e1", true));
      return a.linhas.map((l) => [l.status, (l.avisos ?? []).filter((x) => /fora d/.test(x)).join("|"), ...l.erros]);
    };
    const linha = (x: object = {}) => ({ cnpj_cpf: DOC, tipo: "Manutenção Preventiva", data_inicio: "01/02/2026", ...x });
    const doPlano = (x: object = {}) => ({ cnpj_cpf: DOC, nome: "PMOC 2026", data_inicio: "01/02/2026", data_expiracao: "31/12/2098", ...x });

    it("contratos: os locais com plano que a coluna unidades não traz, e a vazia que cobre só o Principal", async () => {
      await plano("p1", "u1", { contratoId: null }); await plano("p2", "u2", { contratoId: null }); await plano("p3", "u3", { contratoId: null });
      expect(await previa("contratos", [linha({ numero: "N1" })])).toEqual([["criar", "2 locais com plano fora do contrato: Loja 02 e Loja 03. A coluna unidades vazia cobre só o Principal."]]);
      expect(await previa("contratos", [linha({ numero: "N1", unidades: "Principal; Loja 02" })])).toEqual([["criar", "1 local com plano fora do contrato: Loja 03. Confira a coluna unidades."]]);
      // outra linha do cliente cobre; todos os locais; encerrado; locação; outro cliente
      expect((await previa("contratos", [linha({ numero: "N1", unidades: "Principal; Loja 02" }), linha({ numero: "N2", unidades: "Loja 03" })])).map((l) => l[1])).toEqual(["", ""]);
      for (const x of [{ unidades: "Principal; Loja 02; Loja 03" }, { situacao: "Encerrado" }, { tipo: "Locação" }, { cnpj_cpf: DOC2 }]) expect((await previa("contratos", [linha({ numero: "N1", ...x })]))[0].slice(0, 2), JSON.stringify(x)).toEqual(["criar", ""]);
      // o contrato que já está no Frivo e não tem local marcado cobre o cliente todo
      await contrato("k0", []);
      expect((await previa("contratos", [linha({ numero: "N1" })]))[0][1]).toBe("");
      expect(await prisma.contrato.count()).toBe(1); // a prévia não grava
    });

    it("PMOC: o local da linha fora do contrato do cliente, também o suspenso; coberto, vencido e contrato sem local, não", async () => {
      await contrato("k1", ["u1"], { status: "SUSPENSO" });
      expect(await previa("pmocs", [doPlano({ unidade: "Loja 02" }), doPlano(), doPlano({ unidade: "Loja 03", data_inicio: "01/02/2020", data_expiracao: "31/01/2021" })]))
        .toEqual([["criar", "Local fora do contrato K1. Depois de importar, inclua o local no contrato."], ["criar", ""], ["criar", ""]]);
      await contrato("k2", ["u3"]);
      expect((await previa("pmocs", [doPlano({ unidade: "Loja 02" })]))[0][1]).toBe("Local fora dos contratos K1 e K2. Depois de importar, inclua o local no contrato.");
      await prisma.contratoUnidade.deleteMany({ where: { contratoId: "k2" } });
      expect((await previa("pmocs", [doPlano({ unidade: "Loja 02" })]))[0][1]).toBe("");
      expect(await prisma.pmoc.count()).toBe(0);
    });
  });
});
