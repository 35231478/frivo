/**
 * Rodada 4 (docs/varredura/criar-editar-excluir.md): o que se cria tem volta. Excluir de vez só sem uso (CE-01) e o
 * desfazer de cada passo que não tinha (CE-03 a CE-22), no PostgreSQL real e pelas rotas.
 *
 *   PG_TESTE_URL=postgresql://postgres:postgres@localhost:5432/postgres npx vitest run tests/unit/criar-editar-excluir-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { permissoesTotais } from "@/lib/permissoes";
import { TIPOS_EXCLUIVEIS, type TipoExcluivel } from "@/lib/exclusao/tipos";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_criar_editar_excluir_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
vi.setConfig({ testTimeout: 60_000 });

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));

const comoGestao = (empresaId = "e1") => {
  sessao.atual = { user: { id: empresaId === "e1" ? "u1" : "u2", name: "Ana Souza", email: "a@x.com", empresaId, role: "ADMIN", permissoes: permissoesTotais(), tecnicoId: null } };
};
const semPermissao = () => { sessao.atual = { user: { ...sessao.atual.user, role: "OPERADOR", permissoes: {} } }; };

async function chamar(rota: () => Promise<any>, metodo: string, params: Record<string, string>, corpo?: unknown, busca = "") {
  const mod = await rota();
  const res: Response = await mod[metodo](new NextRequest(`http://localhost/api/x${busca}`, { method: metodo, ...(corpo !== undefined && { body: JSON.stringify(corpo), headers: { "Content-Type": "application/json" } }) }), { params: Promise.resolve(params) });
  return { status: res.status, json: await res.json().catch(() => null) };
}
const R = {
  exclusao: () => import("@/app/api/exclusao/[tipo]/[id]/route"),
  pedidoReabrir: () => import("@/app/api/pedidos-compra/[id]/reabrir/route"),
  pagarReabrir: () => import("@/app/api/contas-pagar/[id]/reabrir/route"),
  receberReabrir: () => import("@/app/api/contas-receber/[id]/reabrir/route"),
  fatura: () => import("@/app/api/medicoes/[id]/acao/route"),
  obraEquip: () => import("@/app/api/projetos/[id]/entrega/equipamentos/route"),
  termo: () => import("@/app/api/projetos/[id]/entrega/termo/anexar/route"),
  comentario: () => import("@/app/api/ordens/[id]/comentarios-externos/[comentarioId]/route"),
  etapaVoltar: () => import("@/app/api/os-prazos/[id]/voltar/route"),
  adicional: () => import("@/app/api/ordens/[id]/servicos-adicionais/[servicoId]/route"),
  despesaReabrir: () => import("@/app/api/despesas-campo/[id]/reabrir/route"),
  modelo: () => import("@/app/api/projetos/modelos/[modeloId]/route"),
  legenda: () => import("@/app/api/orcamentos/[id]/anexos/[anexoId]/route"),
  avatar: () => import("@/app/api/perfil/avatar/route"),
};

describe.skipIf(!URL_PG)("criar, editar, excluir e desfazer (PostgreSQL real)", () => {
  let prisma: any;
  const hoje = new Date("2026-06-10T12:00:00Z");

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=8`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe",
    });
    process.env.DATABASE_URL = url;
    process.env.NEXTAUTH_SECRET ||= "segredo-de-teste-0123456789abcdef";
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Clima Total", cnpj: "12.345.678/0001-90", email: "e@x.com" },
      { id: "e2", nome: "Outra", cnpj: "98.765.432/0001-10", email: "o@x.com" },
    ] });
    await prisma.usuario.createMany({ data: [
      { id: "u1", empresaId: "e1", nome: "Ana Souza", email: "ana@x.com", senha: "x", avatar: "data:image/png;base64,AAAA" },
      { id: "u2", empresaId: "e2", nome: "Rui", email: "rui@x.com", senha: "x" },
    ] });
    await prisma.cliente.create({ data: { id: "c1", empresaId: "e1", nome: "Padaria", cpfCnpj: "11.111.111/0001-11" } });
    await prisma.unidade.create({ data: { id: "un1", empresaId: "e1", clienteId: "c1", nome: "Matriz" } });
    await prisma.tipoEquipamentoCustom.create({ data: { id: "te1", empresaId: "e1", nome: "Split" } });
    comoGestao();
  }, 240_000);

  afterAll(async () => {
    if (!URL_PG) return;
    await prisma.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await prisma.$disconnect();
  });

  /* ───────── CE-01: excluir sem uso ───────── */

  let n = 0;
  const cpf = () => String(10000000000 + ++n);
  const os = (dados: object) => prisma.ordemServico.create({ data: { empresaId: "e1", numero: `OS-${++n}`, clienteId: "c1", criadoPorId: "u1", descricao: "x", ...dados } });

  /** Cria o registro sem uso, e o uso que segura a exclusão (null = a trava é a situação dele) */
  const CASOS: Record<TipoExcluivel, { tabela: string; criar: () => Promise<any>; usar: (id: string) => Promise<unknown>; motivo: RegExp }> = {
    contrato: { tabela: "contrato", criar: () => prisma.contrato.create({ data: { empresaId: "e1", clienteId: "c1", numero: `CT-${++n}`, tipo: "LOCACAO", dataInicio: hoje } }), usar: (id) => os({ contratoId: id }), motivo: /^Em uso: 1 OS\./ },
    orcamento: { tabela: "orcamento", criar: () => prisma.orcamento.create({ data: { empresaId: "e1", clienteId: "c1", codigo: `ORC-${++n}`, nome: "Split", criadoPorId: "u1", tokenPublico: `t${n}` } }), usar: (id) => prisma.orcamento.update({ where: { id }, data: { status: "APROVADO", assinadoEm: hoje } }), motivo: /cancele/ },
    obra: { tabela: "projeto", criar: () => prisma.projeto.create({ data: { empresaId: "e1", clienteId: "c1", numero: `OB-${++n}`, titulo: "Obra" } }), usar: async (id) => prisma.projetoOs.create({ data: { empresaId: "e1", projetoId: id, ordemServicoId: (await os({})).id } }), motivo: /^Em uso/ },
    pmoc: { tabela: "pmoc", criar: () => prisma.pmoc.create({ data: { empresaId: "e1", clienteId: "c1", unidadeId: "un1", nome: `P${++n}`, dataInicio: hoje, dataExpiracao: hoje } }), usar: (id) => prisma.pmocHistorico.create({ data: { pmocId: id, acao: "Plano publicado" } }), motivo: /publicado/ },
    equipamento: { tabela: "equipamento", criar: () => prisma.equipamento.create({ data: { empresaId: "e1", unidadeId: "un1", tipo: "AR_CONDICIONADO_SPLIT", marca: "LG", modelo: "X" } }), usar: (id) => os({ equipamentoId: id }), motivo: /^Em uso/ },
    equipe: { tabela: "equipe", criar: () => prisma.equipe.create({ data: { empresaId: "e1", nome: `Eq ${++n}` } }), usar: async (id) => prisma.atividadeOs.create({ data: { empresaId: "e1", ordemServicoId: (await os({})).id, titulo: "x", equipes: { create: { equipeId: id } } } }), motivo: /^Em uso/ },
    colaborador: { tabela: "tecnico", criar: () => prisma.tecnico.create({ data: { empresaId: "e1", nome: "Rui Lima", cpf: cpf(), telefone: "1" } }), usar: async (id) => prisma.atividadeOs.create({ data: { empresaId: "e1", ordemServicoId: (await os({})).id, titulo: "x", tecnicoId: id } }), motivo: /^Em uso/ },
    veiculo: { tabela: "veiculo", criar: () => prisma.veiculo.create({ data: { empresaId: "e1", placa: `ABC${1000 + ++n}`, modelo: "Fiorino" } }), usar: (id) => prisma.veiculoManutencao.create({ data: { veiculoId: id, descricao: "Óleo", dataRealizacao: hoje } }), motivo: /^Em uso/ },
    formulario: { tabela: "formularioTemplate", criar: () => prisma.formularioTemplate.create({ data: { empresaId: "e1", nome: `F ${++n}` } }), usar: (id) => prisma.formularioPreenchimento.create({ data: { empresaId: "e1", formularioId: id } }), motivo: /arquive/ },
    "checklist-veiculo": { tabela: "checklistTemplate", criar: () => prisma.checklistTemplate.create({ data: { empresaId: "e1", nome: `C ${++n}` } }), usar: async (id) => prisma.checklistPreenchido.create({ data: { empresaId: "e1", templateId: id, veiculoId: (await CASOS.veiculo.criar()).id } }), motivo: /^Em uso/ },
    "checklist-equipamento": { tabela: "checklistModelo", criar: () => prisma.checklistModelo.create({ data: { empresaId: "e1", tipoEquipamentoId: "te1", nome: `M ${++n}` } }), usar: async (id) => prisma.atividadeChecklistModelo.create({ data: { empresaId: "e1", modeloId: id, tipoEquipamentoId: "te1", atividadeId: (await prisma.atividadeOs.create({ data: { empresaId: "e1", ordemServicoId: (await os({})).id, titulo: "x" } })).id } }), motivo: /^Em uso/ },
    "regra-comissao": { tabela: "comissaoRegra", criar: () => prisma.comissaoRegra.create({ data: { empresaId: "e1", quemTipo: "TODOS", sobreTipo: "TUDO", base: "VALOR", valor: 5 } }), usar: (id) => prisma.comissao.create({ data: { empresaId: "e1", regraId: id, beneficiarioNome: "Rui", itemTipo: "SERVICO", itemId: "i", descricao: "x", quantidade: 1, regraDescricao: "5%", base: "VALOR", baseValor: 100, taxa: 5, valor: 5, quando: "RECEBIDO" } }), motivo: /^Em uso/ },
    "pedido-compra": { tabela: "pedidoCompraInterno", criar: () => prisma.pedidoCompraInterno.create({ data: { empresaId: "e1", numero: `PC-${++n}`, solicitanteId: "u1" } }), usar: (id) => prisma.pedidoCompraEvento.create({ data: { empresaId: "e1", pedidoId: id, tipo: "ENVIADO_EMAIL" } }), motivo: /cancele/ },
  };

  it("todo tipo que a tela exclui está coberto aqui", () => {
    expect(Object.keys(CASOS).sort()).toEqual(Object.keys(TIPOS_EXCLUIVEIS).sort());
  });

  it("orçamento enviado, visualizado, recusado ou cancelado sai com o link; o aprovado que foi cancelado fica", async () => {
    comoGestao();
    for (const dados of [{ status: "ENVIADO", enviadoEm: hoje }, { status: "ENVIADO", enviadoEm: hoje, visualizadoEm: hoje }, { status: "REPROVADO", enviadoEm: hoje }, { status: "CANCELADO", enviadoEm: hoje }]) {
      const o = await CASOS.orcamento.criar();
      await prisma.orcamento.update({ where: { id: o.id }, data: dados });
      await prisma.orcamentoEvento.create({ data: { empresaId: "e1", orcamentoId: o.id, tipo: "ENVIADO_EMAIL" } });
      expect((await chamar(R.exclusao, "GET", { tipo: "orcamento", id: o.id })).json).toEqual({ podeExcluir: true, motivo: null, leva: "o link que o cliente recebeu" });
      expect((await chamar(R.exclusao, "DELETE", { tipo: "orcamento", id: o.id })).status).toBe(200);
      expect(await prisma.orcamento.count({ where: { id: o.id } })).toBe(0);
    }
    const aceito = await CASOS.orcamento.criar();
    await prisma.orcamento.update({ where: { id: aceito.id }, data: { status: "CANCELADO", assinadoEm: hoje } });
    expect((await chamar(R.exclusao, "DELETE", { tipo: "orcamento", id: aceito.id })).status).toBe(409);
  });

  it("contrato recém-salvo sai com as cobranças previstas, que ficam no histórico como excluídas; com boleto, recebimento ou aviso, não", async () => {
    comoGestao();
    const conta = (contratoId: string, dados: object = {}) => prisma.contaReceber.create({ data: {
      empresaId: "e1", clienteId: "c1", contratoId, numero: `CR-${++n}`, descricao: "Mensalidade", valor: 500, status: "PREVISTO", dataVencimento: hoje, ...dados } });
    const c = await CASOS.contrato.criar();
    const [a, b] = [await conta(c.id), await conta(c.id, { status: "CANCELADO", canceladaEm: hoje })];
    expect((await chamar(R.exclusao, "GET", { tipo: "contrato", id: c.id })).json).toEqual({ podeExcluir: true, motivo: null, leva: "as cobranças previstas" });
    expect((await chamar(R.exclusao, "DELETE", { tipo: "contrato", id: c.id })).status).toBe(200);
    expect(await prisma.contrato.count({ where: { id: c.id } })).toBe(0);
    for (const x of [a, b]) {
      expect(await prisma.contaReceber.findUnique({ where: { id: x.id }, select: { status: true, contratoId: true, excluidaEm: true } })).toEqual({ status: "CANCELADO", contratoId: null, excluidaEm: expect.any(Date) });
      expect((await prisma.contaReceberEvento.findFirst({ where: { contaReceberId: x.id, tipo: "EXCLUIDA" } }))?.detalhe).toContain(`Contrato ${c.numero} excluído`);
    }
    for (const dados of [{ status: "A_RECEBER" }, { valorRecebido: 10 }, { boletoEmitidoEm: hoje }, { notificacaoEnviadaEm: hoje }, { status: "RECEBIDO" }]) {
      const usado = await CASOS.contrato.criar();
      await conta(usado.id); await conta(usado.id, dados);
      const r = await chamar(R.exclusao, "DELETE", { tipo: "contrato", id: usado.id });
      expect(r.status).toBe(409);
      expect(r.json.erro).toMatch(/^Em uso/);
      expect(await prisma.contaReceber.count({ where: { contratoId: usado.id, excluidaEm: null } })).toBe(2);
    }
  });

  it("contrato refeito com o número do excluído ganha as próprias cobranças previstas; a conta antiga excluída à mão não volta", async () => {
    comoGestao();
    const { gerarPrevisaoContratoContasReceber } = await import("@/lib/financeiro-server");
    const ano = new Date().getUTCFullYear() + 1;
    const contrato = (numero: string) => prisma.contrato.create({ data: {
      empresaId: "e1", clienteId: "c1", numero, tipo: "LOCACAO", status: "ATIVO", valorMensal: 500, dataInicio: new Date(Date.UTC(ano, 0, 1)), dataFim: new Date(Date.UTC(ano, 2, 31)) } });
    const abertas = (contratoId: string) => prisma.contaReceber.count({ where: { contratoId, excluidaEm: null, status: "PREVISTO" } });
    const numero = `CT-REFEITO-${++n}`;
    const antigo = await contrato(numero);
    expect(await gerarPrevisaoContratoContasReceber(antigo.id)).toBe(3);
    expect((await chamar(R.exclusao, "DELETE", { tipo: "contrato", id: antigo.id })).status).toBe(200);
    const novo = await contrato(numero);
    expect(await gerarPrevisaoContratoContasReceber(novo.id)).toBe(3);
    expect(await abertas(novo.id)).toBe(3);
    expect(await gerarPrevisaoContratoContasReceber(novo.id)).toBe(0);
    // Dado de antes da competência gravada: vale o número, mesmo excluída
    const legado = await contrato(`CT-LEGADO-${++n}`);
    await prisma.contaReceber.create({ data: { empresaId: "e1", clienteId: "c1", numero: `${legado.numero}/${ano}02`, descricao: "Mensalidade", valor: 500, status: "CANCELADO", dataVencimento: hoje, excluidaEm: hoje } });
    expect(await gerarPrevisaoContratoContasReceber(legado.id)).toBe(2);
  });

  for (const tipo of Object.keys(CASOS) as TipoExcluivel[]) {
    it(`${tipo}: sem uso exclui de vez; em uso recusa com o motivo; outra empresa e sem permissão não alcançam`, async () => {
      comoGestao();
      const caso = CASOS[tipo];
      const livre = await caso.criar();
      expect((await chamar(R.exclusao, "GET", { tipo, id: livre.id })).json).toEqual({ podeExcluir: true, motivo: null });

      comoGestao("e2");
      expect((await chamar(R.exclusao, "DELETE", { tipo, id: livre.id })).status).toBe(404);
      comoGestao(); semPermissao();
      if (tipo !== "pedido-compra") expect((await chamar(R.exclusao, "DELETE", { tipo, id: livre.id })).status).toBe(403);
      comoGestao();
      expect(await prisma[caso.tabela].count({ where: { id: livre.id } })).toBe(1);

      expect(await chamar(R.exclusao, "DELETE", { tipo, id: livre.id })).toEqual({ status: 200, json: { ok: true } });
      expect(await prisma[caso.tabela].count({ where: { id: livre.id } })).toBe(0);
      expect((await chamar(R.exclusao, "DELETE", { tipo, id: livre.id })).status).toBe(404);

      const usado = await caso.criar();
      await caso.usar(usado.id);
      const r = await chamar(R.exclusao, "DELETE", { tipo, id: usado.id });
      expect(r.status).toBe(409);
      expect(r.json.erro).toMatch(caso.motivo);
      expect((await chamar(R.exclusao, "GET", { tipo, id: usado.id })).json).toEqual({ podeExcluir: false, motivo: r.json.erro });
      expect(await prisma[caso.tabela].count({ where: { id: usado.id } })).toBe(1);
    });
  }

  /* ───────── CE-03: pedido de compra ───────── */

  it("pedido: cancelado reabre como estava (enviado continua enviado); dois cliques, só o primeiro", async () => {
    comoGestao();
    const p = await prisma.pedidoCompraInterno.create({ data: { empresaId: "e1", numero: "PC-R", solicitanteId: "u1", status: "CANCELADO", eventos: { create: { empresaId: "e1", tipo: "ENVIADO_EMAIL" } } } });
    const r = await chamar(R.pedidoReabrir, "POST", { id: p.id });
    expect(r.status).toBe(200);
    expect((await prisma.pedidoCompraInterno.findUnique({ where: { id: p.id } })).status).toBe(r.json.status);
    expect(await prisma.pedidoCompraEvento.count({ where: { pedidoId: p.id, tipo: "REABERTO" } })).toBe(1);
    expect((await chamar(R.pedidoReabrir, "POST", { id: p.id })).status).toBe(409);
  });

  /* ───────── CE-04/05: contas canceladas ───────── */

  it("conta a pagar: a cancelada à mão reabre com o saldo; a do reembolso diz por onde volta", async () => {
    comoGestao();
    const base = { empresaId: "e1", fornecedor: "Loja", descricao: "Peças", valorTotal: 80, saldoRestante: 80, status: "CANCELADO", dataVencimento: new Date("2099-01-10"), motivoCancelamento: "engano" };
    const c = await prisma.contaPagar.create({ data: { ...base, numero: "CP-R1" } });
    expect((await chamar(R.pagarReabrir, "POST", { id: c.id })).status).toBe(200);
    const d = await prisma.contaPagar.findUnique({ where: { id: c.id } });
    expect([d.status, Number(d.saldoRestante), d.motivoCancelamento]).toEqual(["PENDENTE", 80, null]);
    expect((await chamar(R.pagarReabrir, "POST", { id: c.id })).status).toBe(409);
    const reemb = await prisma.contaPagar.create({ data: { ...base, numero: "CP-R2", reembolsoTipo: "CICLO" } });
    expect((await chamar(R.pagarReabrir, "POST", { id: reemb.id })).json.erro).toMatch(/despesa de campo/);
  });

  it("conta a receber: a avulsa reabre; a de fatura não (a cobrança existiria duas vezes)", async () => {
    comoGestao();
    const base = { empresaId: "e1", clienteId: "c1", descricao: "Visita", valor: 90, status: "CANCELADO", dataVencimento: new Date("2099-01-10") };
    const c = await prisma.contaReceber.create({ data: { ...base, numero: "CR-R1", canceladaEm: hoje } });
    expect((await chamar(R.receberReabrir, "POST", { id: c.id })).status).toBe(200);
    expect(await prisma.contaReceber.findUnique({ where: { id: c.id }, select: { status: true, canceladaEm: true } })).toEqual({ status: "A_RECEBER", canceladaEm: null });
    const m = await prisma.medicao.create({ data: { empresaId: "e1", clienteId: "c1", numero: "FT-R", tokenPublico: "tk-r" } });
    const f = await prisma.contaReceber.create({ data: { ...base, numero: "CR-R2", medicaoId: m.id } });
    const r = await chamar(R.receberReabrir, "POST", { id: f.id });
    expect([r.status, r.json.erro]).toEqual([409, "A conta vem de fatura. Emita a fatura de novo."]);
  });

  /* ───────── CE-07: fatura ───────── */

  it("fatura: desfaz boleto, nota e envio, um de cada vez; com recebimento recusa", async () => {
    comoGestao();
    const m = await prisma.medicao.create({ data: { empresaId: "e1", clienteId: "c1", numero: "FT-1", tokenPublico: "tk1", status: "BOLETO_GERADO", nfNumero: "55", boletoUrl: "https://b", nfs: { create: { numero: "55" } } } });
    const cr = await prisma.contaReceber.create({ data: { empresaId: "e1", clienteId: "c1", medicaoId: m.id, numero: "CR-F1", descricao: "Fatura", valor: 100, status: "A_RECEBER", dataVencimento: new Date("2099-01-10") } });
    const agir = (acao: string) => chamar(R.fatura, "POST", { id: m.id }, { acao });
    expect((await agir("DESFAZER_NF")).status).toBe(409); // fora de ordem
    expect((await agir("DESFAZER_BOLETO")).status).toBe(200);
    expect(await prisma.medicao.findUnique({ where: { id: m.id }, select: { status: true, boletoUrl: true } })).toEqual({ status: "NF_EMITIDA", boletoUrl: null });

    await prisma.contaReceber.update({ where: { id: cr.id }, data: { valorRecebido: 10 } });
    expect((await agir("DESFAZER_NF")).json.erro).toBe("A cobrança já teve recebimento. Estorne antes.");
    await prisma.contaReceber.update({ where: { id: cr.id }, data: { valorRecebido: 0 } });
    expect((await agir("DESFAZER_NF")).status).toBe(200);
    expect(await prisma.medicao.findUnique({ where: { id: m.id }, select: { status: true, nfNumero: true } })).toEqual({ status: "PC_RECEBIDO", nfNumero: null });
    expect(await prisma.medicaoNf.count({ where: { medicaoId: m.id } })).toBe(0);
    expect((await prisma.contaReceber.findUnique({ where: { id: cr.id } })).status).toBe("PREVISTO");

    await prisma.medicao.update({ where: { id: m.id }, data: { status: "AGUARDANDO_APROVACAO" } });
    expect((await agir("VOLTAR_RASCUNHO")).status).toBe(200);
    expect((await prisma.medicao.findUnique({ where: { id: m.id } })).status).toBe("RASCUNHO");
    comoGestao("e2");
    expect((await agir("VOLTAR_RASCUNHO")).status).toBe(404);
  });

  /* ───────── CE-08/09: obra ───────── */

  it("obra: o equipamento ligado por engano sai (a ficha fica) e o termo anexado volta a pendente; o assinado no link não", async () => {
    comoGestao();
    const o = await prisma.projeto.create({ data: { empresaId: "e1", clienteId: "c1", numero: "OB-T", titulo: "Obra" } });
    const e = await prisma.equipamento.create({ data: { empresaId: "e1", unidadeId: "un1", tipo: "AR_CONDICIONADO_SPLIT", marca: "LG", modelo: "X", projetoId: o.id } });
    expect((await chamar(R.obraEquip, "DELETE", { id: o.id }, undefined, `?equipamentoId=${e.id}`)).status).toBe(200);
    expect((await prisma.equipamento.findUnique({ where: { id: e.id } })).projetoId).toBeNull();
    expect((await chamar(R.obraEquip, "DELETE", { id: o.id }, undefined, `?equipamentoId=${e.id}`)).status).toBe(404);

    const doc = await prisma.projetoDocumento.create({ data: { empresaId: "e1", projetoId: o.id, tipo: "OUTRO", arquivoNome: "t.pdf", arquivoTipo: "application/pdf", arquivoTamanho: 1, conteudo: "x", enviadoPorNome: "Ana" } });
    const t = await prisma.projetoTermoEntrega.create({ data: { empresaId: "e1", projetoId: o.id, token: "tok", situacao: "ASSINADO", nome: "Zé", documentoId: doc.id } });
    expect((await chamar(R.termo, "DELETE", { id: o.id })).status).toBe(200);
    expect((await prisma.projetoTermoEntrega.findUnique({ where: { id: t.id } })).situacao).toBe("PENDENTE");
    expect((await prisma.projetoDocumento.findUnique({ where: { id: doc.id } })).ativo).toBe(false);
    await prisma.projetoTermoEntrega.update({ where: { id: t.id }, data: { situacao: "ASSINADO", assinaturaUrl: "data:x" } });
    expect((await chamar(R.termo, "DELETE", { id: o.id })).json.erro).toMatch(/pelo link/);
  });

  /* ───────── CE-11: reajuste ───────── */

  it("reajuste dispensado por engano: a dispensa se desfaz e o valor do contrato não muda", async () => {
    const { desfazerReajuste } = await import("@/lib/contratos/reajuste-server");
    const c = await prisma.contrato.create({ data: { empresaId: "e1", clienteId: "c1", numero: "CT-RJ", tipo: "LOCACAO", dataInicio: hoje, valorMensal: 500 } });
    await prisma.reajusteContrato.create({ data: { empresaId: "e1", contratoId: c.id, indice: "IPCA", percentual: 4, valorAnterior: 500, valorNovo: 500, anoReferencia: 2026, mesReferencia: 6, situacao: "DISPENSADO" } });
    expect((await desfazerReajuste("e1", c.id, 2026, { id: "u1", nome: "Ana" })).texto).toMatch(/desfeita/);
    expect((await prisma.reajusteContrato.findFirst({ where: { contratoId: c.id } })).anoReferencia).toBeNull();
    expect(Number((await prisma.contrato.findUnique({ where: { id: c.id } })).valorMensal)).toBe(500);
    await expect(desfazerReajuste("e1", c.id, 2026, { id: "u1", nome: "Ana" })).rejects.toThrow();
  });

  /* ───────── CE-12/13/14: OS ───────── */

  it("OS: o comentário da equipe se exclui (o do cliente não), com o texto no histórico", async () => {
    comoGestao();
    const o = await os({});
    const nosso = await prisma.osComentarioExterno.create({ data: { empresaId: "e1", ordemServicoId: o.id, autorNome: "Ana", texto: "Chegamos às 9h" } });
    const dele = await prisma.osComentarioExterno.create({ data: { empresaId: "e1", ordemServicoId: o.id, autorNome: "Zé", texto: "Certo", doCliente: true } });
    expect((await chamar(R.comentario, "DELETE", { id: o.id, comentarioId: dele.id })).status).toBe(409);
    expect((await chamar(R.comentario, "DELETE", { id: o.id, comentarioId: nosso.id })).status).toBe(200);
    expect((await prisma.osHistorico.findFirst({ where: { ordemServicoId: o.id, acao: "Comentário externo excluído" } })).detalhes).toContain("Chegamos às 9h");
    comoGestao("e2");
    expect((await chamar(R.comentario, "DELETE", { id: o.id, comentarioId: dele.id })).status).toBe(404);
  });

  it("OS: a etapa com prazo volta, a cancelada retoma e a primeira não tem para onde voltar", async () => {
    comoGestao();
    const o = await os({});
    const futuro = new Date("2099-01-01");
    const p = await prisma.osPrazo.create({ data: { ordemServicoId: o.id, nome: "Peça", etapaAtual: 1, etapas: { create: [
      { nome: "Cotar", ordem: 0, prazoLimite: futuro, status: "CONCLUIDA", concluidaEm: hoje }, { nome: "Comprar", ordem: 1, prazoLimite: futuro, status: "EM_ANDAMENTO" },
    ] } } });
    const situacao = async () => (await prisma.osPrazoEtapa.findMany({ where: { osPrazoId: p.id }, orderBy: { ordem: "asc" } })).map((e: any) => e.status);
    expect((await chamar(R.etapaVoltar, "POST", { id: p.id })).json).toEqual({ ok: true, etapa: "Cotar" });
    expect(await situacao()).toEqual(["EM_ANDAMENTO", "PENDENTE"]);
    expect((await chamar(R.etapaVoltar, "POST", { id: p.id })).status).toBe(409);
    await prisma.osPrazo.update({ where: { id: p.id }, data: { status: "CANCELADO" } });
    expect((await chamar(R.etapaVoltar, "POST", { id: p.id })).status).toBe(200);
    expect((await prisma.osPrazo.findUnique({ where: { id: p.id } })).status).toBe("ATIVO");
  });

  it("OS: serviço adicional se corrige e exclui enquanto está A avaliar; avaliado, recusa", async () => {
    comoGestao();
    const o = await os({});
    const a = await prisma.atividadeOs.create({ data: { empresaId: "e1", ordemServicoId: o.id, titulo: "x" } });
    const s = await prisma.servicoAdicional.create({ data: { empresaId: "e1", ordemServicoId: o.id, atividadeId: a.id, descricao: "Troca de fio" } });
    const ids = { id: o.id, servicoId: s.id };
    expect((await chamar(R.adicional, "PATCH", ids, { descricao: "Troca de cabo" })).status).toBe(200);
    expect((await prisma.servicoAdicional.findUnique({ where: { id: s.id } })).descricao).toBe("Troca de cabo");
    await prisma.servicoAdicional.update({ where: { id: s.id }, data: { statusCobranca: "NAO_COBRAR" } });
    expect((await chamar(R.adicional, "DELETE", ids)).status).toBe(409);
    await prisma.servicoAdicional.update({ where: { id: s.id }, data: { statusCobranca: "A_AVALIAR" } });
    expect((await chamar(R.adicional, "DELETE", ids)).status).toBe(200);
    expect(await prisma.servicoAdicional.count({ where: { id: s.id } })).toBe(0);
  });

  /* ───────── CE-16, 20, 21, 22 ───────── */

  it("despesa recusada por engano volta para A aprovar, uma vez, com a recusa na trilha", async () => {
    comoGestao();
    const t = await prisma.tecnico.create({ data: { empresaId: "e1", nome: "Rui", cpf: cpf(), telefone: "1" } });
    const d = await prisma.despesaCampo.create({ data: { empresaId: "e1", tecnicoId: t.id, usuarioId: "u1", categoria: "COMBUSTIVEL", valor: 30, data: hoje, pagamento: "PROPRIO", clientId: "k1", status: "RECUSADA", motivoRecusa: "sem cupom" } });
    comoGestao("e2");
    expect((await chamar(R.despesaReabrir, "POST", { id: d.id })).status).toBe(404);
    comoGestao();
    expect((await chamar(R.despesaReabrir, "POST", { id: d.id })).status).toBe(200);
    expect((await prisma.despesaCampo.findUnique({ where: { id: d.id } })).status).toBe("PENDENTE");
    expect((await prisma.despesaCampoHistorico.findFirst({ where: { despesaId: d.id } })).detalhes).toContain("sem cupom");
    expect((await chamar(R.despesaReabrir, "POST", { id: d.id })).status).toBe(409);
  });

  it("orçamento aprovado: a OS gerada (duas ligações) e a fatura (uma por item) contam uma vez; a OS ligada só pela origem também segura", async () => {
    comoGestao();
    const previa = async (id: string) => (await chamar(R.exclusao, "GET", { tipo: "orcamento", id })).json;
    const o = await CASOS.orcamento.criar();
    await os({ orcamentoOrigemId: o.id, orcamentos: { create: { orcamentoId: o.id } } });
    const linha = { descricao: "Instalação", tipo: "SERVICO", quantidade: 1, valorUnitario: 10, valorTotal: 10, orcamentoId: o.id };
    await prisma.medicao.create({ data: { empresaId: "e1", clienteId: "c1", numero: "FT-EX", tokenPublico: "tk-ex", itens: { create: [linha, linha] } } });
    expect((await previa(o.id)).motivo).toBe("Em uso: 1 OS e 1 fatura. Para tirar da rotina, cancele.");
    await os({ orcamentos: { create: { orcamentoId: o.id } } });
    expect((await previa(o.id)).motivo).toMatch(/^Em uso: 2 OS e 1 fatura\./);

    const soOrigem = await CASOS.orcamento.criar();
    await os({ orcamentoOrigemId: soOrigem.id });
    expect((await previa(soOrigem.id)).motivo).toMatch(/^Em uso: 1 OS\./);
  });

  it("modelo de etapas muda de nome (sem repetir), a legenda da foto do orçamento se corrige no rascunho e a foto do perfil sai", async () => {
    comoGestao();
    const [m] = await Promise.all(["Básico", "Completo"].map((nome) => prisma.projetoModelo.create({ data: { empresaId: "e1", nome } })));
    expect((await chamar(R.modelo, "PATCH", { modeloId: m.id }, { nome: "Completo" })).status).toBe(409);
    expect((await chamar(R.modelo, "PATCH", { modeloId: m.id }, { nome: "Residencial" })).status).toBe(200);
    comoGestao("e2");
    expect((await chamar(R.modelo, "PATCH", { modeloId: m.id }, { nome: "Invasão" })).status).toBe(404);

    comoGestao();
    const o = await CASOS.orcamento.criar();
    const a = await prisma.orcamentoAnexo.create({ data: { empresaId: "e1", orcamentoId: o.id, tipo: "FOTO", nome: "f.jpg", mime: "image/jpeg", tamanho: 1, conteudo: "x" } });
    expect((await chamar(R.legenda, "PATCH", { id: o.id, anexoId: a.id }, { legenda: "Condensadora oxidada" })).status).toBe(200);
    expect((await prisma.orcamentoAnexo.findUnique({ where: { id: a.id } })).legenda).toBe("Condensadora oxidada");
    await prisma.orcamento.update({ where: { id: o.id }, data: { status: "ENVIADO" } });
    expect((await chamar(R.legenda, "PATCH", { id: o.id, anexoId: a.id }, { legenda: "Outra" })).status).toBe(409);

    expect((await chamar(R.avatar, "DELETE", {})).status).toBe(200);
    expect((await prisma.usuario.findUnique({ where: { id: "u1" } })).avatar).toBeNull();
  });
});
