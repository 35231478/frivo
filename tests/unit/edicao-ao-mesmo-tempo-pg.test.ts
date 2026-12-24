/**
 * Duas pessoas editando o mesmo registro (PostgreSQL real e rotas reais): A abre, B salva, A salva. A mudança de B não
 * some em silêncio: a que A não mexeu continua, a que os dois mudaram volta com "Alterado por Fulano às HH:MM" e só é
 * trocada com a confirmação. Quem trabalha sozinho não vê aviso.
 *   PG_TESTE_URL="postgresql://postgres@localhost:5432/postgres" npx vitest run tests/unit/edicao-ao-mesmo-tempo-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { permissoesTotais } from "@/lib/permissoes";
import { chamar, juntos, JUNTOS, prepararBanco, soUmValeu } from "./helpers/ao-mesmo-tempo";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_edicao_amt_${process.pid}`;
vi.setConfig({ testTimeout: 90_000 });

const pessoas = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => pessoas.atual) }));
vi.mock("@/lib/auth-portal", () => ({ getPortalSession: vi.fn(async () => null) }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: () => {} }));
vi.mock("@/lib/email", async (orig) => ({ ...(await orig<object>()), enviarEmail: vi.fn(async () => ({ ok: true })) }));

describe.skipIf(!URL_PG)("Edição ao mesmo tempo (PostgreSQL real)", () => {
  let prisma: any;
  let n = 0;
  const como = (id: "uA" | "uB") => { pessoas.atual = { user: { id, name: id === "uA" ? "Ana Souza" : "Bruno Lima", email: `${id}@x.com`, empresaId: "e1", role: "ADMIN", permissoes: permissoesTotais(), tecnicoId: null } }; };
  const por = async (id: "uA" | "uB", rota: string, params: Record<string, string>, corpo: unknown, metodo = "PUT") => { como(id); return chamar(rota, metodo, params, corpo); };
  const DO_BRUNO = /^Alterado por Bruno Lima às \d{2}:\d{2}\. /;

  beforeAll(async () => {
    prisma = await prepararBanco(URL_PG!, SCHEMA);
    await prisma.empresa.create({ data: { id: "e1", nome: "Clima Total", cnpj: "12345678000190", email: "e@x.com" } });
    await prisma.configuracao.create({ data: { empresaId: "e1" } });
    await prisma.usuario.createMany({ data: [
      { id: "uA", empresaId: "e1", nome: "Ana Souza", email: "uA@x.com", senha: "x", role: "ADMIN" },
      { id: "uB", empresaId: "e1", nome: "Bruno Lima", email: "uB@x.com", senha: "x", role: "ADMIN" },
    ] });
    await prisma.cliente.create({ data: { id: "c1", empresaId: "e1", nome: "Mercado", cpfCnpj: "11222333000181" } });
    await prisma.fornecedor.create({ data: { id: "f1", empresaId: "e1", nome: "Distribuidora" } });
    await prisma.tecnico.createMany({ data: ["t1", "t2", "t3"].map((id, i) => ({ id, empresaId: "e1", nome: ["João", "Pedro", "Rita"][i], cpf: id, telefone: "1", email: `${id}@x.com` })) });
    como("uA");
  }, 180_000);
  afterAll(async () => {
    await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await prisma?.$disconnect();
  });

  const VENC = new Date("2027-02-10T00:00:00.000Z");
  const receber = async () => {
    const c = await prisma.contaReceber.create({ data: { empresaId: "e1", numero: `CR-${++n}`, clienteId: "c1", descricao: "Manutenção", valor: 100, dataVencimento: VENC } });
    return { c, rota: "contas-receber/[id]", campoValor: "valor", ler: () => prisma.contaReceber.findUnique({ where: { id: c.id } }) };
  };
  const pagar = async () => {
    const c = await prisma.contaPagar.create({ data: { empresaId: "e1", numero: `CP-${++n}`, fornecedor: "Distribuidora", fornecedorId: "f1", descricao: "Manutenção", valorTotal: 100, saldoRestante: 100, dataVencimento: VENC } });
    return { c, rota: "contas-pagar/[id]", campoValor: "valorTotal", ler: () => prisma.contaPagar.findUnique({ where: { id: c.id } }) };
  };

  describe.each([["receber", receber], ["pagar", pagar]] as const)("conta a %s", (_nome, nova) => {
    const abrir = async () => {
      const x: any = await nova();
      const antes = { descricao: "Manutenção", [x.campoValor]: 100, dataVencimento: "2027-02-10", observacao: "" };
      const corpo = (muda: Record<string, unknown>, extra: Record<string, unknown> = {}) => ({ descricao: "Manutenção", [x.campoValor]: 100, dataVencimento: "2027-02-10", observacao: null, ...muda, antes, ...extra });
      return { ...x, p: { id: x.c.id }, corpo };
    };

    it("os dois mudaram o valor: A vê quem, a hora e o valor de agora; nada é gravado até confirmar", async () => {
      const x = await abrir();
      expect((await por("uB", x.rota, x.p, x.corpo({ [x.campoValor]: 150 }))).status).toBe(200);
      const r = await por("uA", x.rota, x.p, x.corpo({ [x.campoValor]: 120, observacao: "Combinado" }));
      expect([r.status, r.json.mudou]).toEqual([409, true]);
      expect(r.json.erro).toMatch(DO_BRUNO);
      expect(r.json.erro.replace(/\u00a0/g, " ")).toContain("Valor: R$ 150,00");
      expect([Number((await x.ler())[x.campoValor]), (await x.ler()).observacao]).toEqual([150, null]);
      expect((await por("uA", x.rota, x.p, x.corpo({ [x.campoValor]: 120, observacao: "Combinado" }, { gravarPorCima: true }))).status).toBe(200);
      expect([Number((await x.ler())[x.campoValor]), (await x.ler()).observacao]).toEqual([120, "Combinado"]);
    });

    it("cada um mudou um campo: as duas mudanças ficam, sem aviso", async () => {
      const x = await abrir();
      expect((await por("uB", x.rota, x.p, x.corpo({ [x.campoValor]: 150, dataVencimento: "2027-03-15" }))).status).toBe(200);
      const r = await por("uA", x.rota, x.p, x.corpo({ observacao: "Cliente pediu recibo" }));
      expect(r.status, JSON.stringify(r.json)).toBe(200);
      const c = await x.ler();
      expect([Number(c[x.campoValor]), c.dataVencimento.toISOString().slice(0, 10), c.observacao]).toEqual([150, "2027-03-15", "Cliente pediu recibo"]);
    });

    it("sozinho: salvar várias vezes seguidas não mostra aviso, e a conta que o sistema tocou também não", async () => {
      const x = await abrir();
      for (const v of [110, 120, 130]) {
        const atual = await x.ler();
        const antes = { descricao: atual.descricao, [x.campoValor]: Number(atual[x.campoValor]), dataVencimento: "2027-02-10", observacao: "" };
        await (x.campoValor === "valor" ? prisma.contaReceber : prisma.contaPagar).update({ where: { id: x.c.id }, data: { atualizadoEm: new Date() } });
        const r = await por("uA", x.rota, x.p, { ...x.corpo({ [x.campoValor]: v }), antes });
        expect(r.status, JSON.stringify(r.json)).toBe(200);
      }
      expect(Number((await x.ler())[x.campoValor])).toBe(130);
    });

    it.each(JUNTOS)("%i pessoas salvam valores diferentes no mesmo instante: vale um, os outros veem o aviso", async (N) => {
      const x = await abrir();
      como("uB");
      const rs = await juntos(N, (i) => chamar(x.rota, "PUT", x.p, x.corpo({ [x.campoValor]: 200 + i })));
      soUmValeu(rs);
      const ok = rs.findIndex((r) => r.status === 200);
      expect(Number((await x.ler())[x.campoValor])).toBe(200 + ok);
      for (const r of rs.filter((_, i) => i !== ok)) expect([r.json.mudou, r.json.erro.startsWith("Alterado por ")]).toEqual([true, true]);
    });
  });

  const novaOs = () => prisma.ordemServico.create({ data: { empresaId: "e1", numero: `OS-${++n}`, clienteId: "c1", criadoPorId: "uA", descricao: "Limpeza", prioridade: "NORMAL", status: "ABERTA" } });
  const novaAtividade = async () => {
    const os = await novaOs();
    const a = await prisma.atividadeOs.create({ data: { empresaId: "e1", ordemServicoId: os.id, titulo: "Visita", status: "AGENDADA", tecnicoId: "t1", dataAgendada: new Date("2027-02-10T12:00:00.000Z") } });
    return { os, a };
  };

  describe("OS e atividade", () => {
    it("a mesma descrição da OS: avisa, e grava só com a confirmação; outro campo não avisa", async () => {
      const os = await novaOs();
      const antes = { descricao: "Limpeza", observacoes: "", prioridade: "NORMAL" };
      expect((await por("uB", "ordens/[id]", { id: os.id }, { descricao: "Limpeza e troca de filtro", antes })).status).toBe(200);
      const r = await por("uA", "ordens/[id]", { id: os.id }, { descricao: "Limpeza geral", antes });
      expect(r.status).toBe(409);
      expect(r.json.erro).toMatch(DO_BRUNO);
      expect(r.json.erro).toContain("Descrição: Limpeza e troca de filtro");
      expect((await por("uA", "ordens/[id]", { id: os.id }, { observacoes: "Portaria 24 h", antes })).status).toBe(200);
      expect((await prisma.ordemServico.findUnique({ where: { id: os.id } })).descricao).toBe("Limpeza e troca de filtro");
      expect((await por("uA", "ordens/[id]", { id: os.id }, { descricao: "Limpeza geral", antes, gravarPorCima: true })).status).toBe(200);
      expect((await prisma.ordemServico.findUnique({ where: { id: os.id } })).descricao).toBe("Limpeza geral");
    });

    it("a visita que o outro já moveu: a gaveta pergunta antes de mudar o dia de novo", async () => {
      const { os, a } = await novaAtividade();
      const mover = (quem: "uA" | "uB", data: string, extra = {}) => por(quem, "ordens/[id]", { id: os.id }, { data, hora: "09:00", atividadeId: a.id, antes: { agenda: "2027-02-10 09:00" }, ...extra }, "PATCH");
      expect((await mover("uB", "2027-02-12")).status).toBe(200);
      const r = await mover("uA", "2027-02-15");
      expect(r.status).toBe(409);
      expect(r.json.erro).toMatch(DO_BRUNO);
      expect(r.json.erro).toContain("12/02/2027");
      expect((await mover("uA", "2027-02-15", { gravarPorCima: true })).status).toBe(200);
      expect((await prisma.atividadeOs.findUnique({ where: { id: a.id } })).dataAgendada.toISOString()).toBe("2027-02-15T12:00:00.000Z");
    });

    it("a atividade: quem executa, a data e a observação", async () => {
      const { os, a } = await novaAtividade();
      const p = { id: os.id, atividadeId: a.id };
      const antes = { titulo: "Visita", observacao: "", dataAgendada: "2027-02-10T12:00:00.000Z", status: "AGENDADA", tecnicoIds: ["t1"], responsavelId: "t1", equipeId: null };
      const rota = "ordens/[id]/atividades/[atividadeId]";
      expect((await por("uB", rota, p, { tecnicoIds: ["t2"], responsavelId: "t2", equipeId: null, antes })).status).toBe(200);
      // O histórico diz quem saiu e quem entrou (só dizia "técnicos/equipe")
      const linha = await prisma.osHistorico.findFirst({ where: { ordemServicoId: os.id, acao: "Atividade editada" } });
      expect(linha.alteracoes.mudancas).toEqual([{ campo: "Responsável", antes: "João", depois: "Pedro" }]);
      const r = await por("uA", rota, p, { tecnicoIds: ["t3"], responsavelId: "t3", equipeId: null, antes });
      expect(r.status, JSON.stringify(r.json)).toBe(409);
      expect(r.json.erro).toMatch(DO_BRUNO);
      expect(r.json.erro).toContain("Colaboradores: Pedro");
      // Outro campo, e a equipe de antes indo junto sem mudança: a troca do Bruno continua
      const o = await por("uA", rota, p, { observacao: "Levar escada", tecnicoIds: ["t1"], responsavelId: "t1", equipeId: null, antes });
      expect(o.status, JSON.stringify(o.json)).toBe(200);
      const depois = await prisma.atividadeOs.findUnique({ where: { id: a.id } });
      expect([depois.tecnicoId, depois.observacao]).toEqual(["t2", "Levar escada"]);
    });

    it.each(JUNTOS)("%i pessoas mudam a mesma OS, a mesma atividade e a mesma visita no mesmo instante: vale uma", async (N) => {
      const { os, a } = await novaAtividade();
      como("uB");
      soUmValeu(await juntos(N, (i) => chamar("ordens/[id]", "PUT", { id: os.id }, { descricao: `Descrição ${i}`, antes: { descricao: "Limpeza" } })));
      soUmValeu(await juntos(N, (i) => chamar("ordens/[id]/atividades/[atividadeId]", "PUT", { id: os.id, atividadeId: a.id }, { observacao: `Observação ${i}`, antes: { observacao: "" } })));
      soUmValeu(await juntos(N, (i) => chamar("ordens/[id]", "PATCH", { id: os.id }, { data: `2027-03-${String(i + 1).padStart(2, "0")}`, hora: "10:00", atividadeId: a.id, antes: { agenda: "2027-02-10 09:00" } })));
    });
  });

  describe("contrato e orçamento", () => {
    const corpoContrato = () => ({
      numero: `CT-${++n}`, clienteId: "c1", tipo: "LOCACAO", status: "ATIVO", dataInicio: "2027-01-01", dataFim: "2028-01-01", diaVencimento: 28,
      itens: [{ descricao: "Locação", quantidade: 1, valorUnitario: 1000 }],
    });
    it("contrato: diz quem e quando, também quando mudou algo sem linha própria no histórico; grava com a confirmação", async () => {
      const { versaoDoContrato } = await import("@/lib/contratos/versao-server");
      const corpo = corpoContrato();
      como("uA");
      const id = (await chamar("contratos", "POST", {}, corpo)).json.id as string;
      const versao = await versaoDoContrato(prisma, id);
      expect((await por("uB", "contratos/[id]", { id }, { ...corpo, itens: [{ descricao: "Locação de 3 aparelhos", quantidade: 1, valorUnitario: 1000 }], versao })).status).toBe(200);
      const r = await por("uA", "contratos/[id]", { id }, { ...corpo, observacoes: "Portaria", versao });
      expect([r.status, r.json.mudou]).toEqual([409, true]);
      expect(r.json.erro).toMatch(/^Alterado por Bruno Lima às \d{2}:\d{2}\.$/);
      expect((await por("uA", "contratos/[id]", { id }, { ...corpo, observacoes: "Portaria", versao, gravarPorCima: true })).status).toBe(200);
      expect((await prisma.contrato.findUnique({ where: { id } })).observacoes).toBe("Portaria");
    });

    it("orçamento: diz quem, quando e o que mudou; salvar sem mudar nada deixa uma linha só na linha do tempo", async () => {
      const corpo = { clienteId: "c1", nome: "Troca", servicos: [{ descricao: "Troca de compressor", quantidade: 1, valorUnitario: 100 }] };
      como("uA");
      const { id } = (await chamar("orcamentos", "POST", {}, corpo)).json;
      const versao = (await prisma.orcamento.findUnique({ where: { id } })).atualizadoEm.toISOString();
      for (const nome of ["Troca A", "Troca B", "Troca C"]) expect((await por("uB", "orcamentos/[id]", { id }, { ...corpo, nome })).status).toBe(200);
      const quantos = (tipo: string) => prisma.orcamentoEvento.count({ where: { orcamentoId: id, tipo } });
      expect([await quantos("CAMPOS"), await quantos("EDITADO")]).toEqual([3, 0]);
      const r = await por("uA", "orcamentos/[id]", { id }, { ...corpo, nome: "Troca D", versao });
      expect([r.status, r.json.mudou]).toEqual([409, true]);
      expect(r.json.erro).toMatch(/^Alterado por Bruno Lima às \d{2}:\d{2}\. Nome: Troca C\.$/);
      for (let i = 0; i < 2; i++) expect((await por("uB", "orcamentos/[id]", { id }, { ...corpo, nome: "Troca C" })).status).toBe(200);
      expect([await quantos("CAMPOS"), await quantos("EDITADO")]).toEqual([3, 1]);
      expect((await por("uA", "orcamentos/[id]", { id }, { ...corpo, nome: "Troca D", versao, gravarPorCima: true })).status).toBe(200);
      // Aprovado enquanto isso: gravar por cima não passa
      await prisma.orcamento.update({ where: { id }, data: { status: "ENVIADO" } });
      expect((await por("uA", "orcamentos/[id]", { id }, { ...corpo, versao, gravarPorCima: true })).status).toBeGreaterThanOrEqual(400);
    });
  });
});
