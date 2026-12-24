/**
 * Cancelar a NFS-e: "só a nota" ou "a nota e a venda" (linha 423 da comparação com o Conta Azul), pelas rotas REAIS num
 * PostgreSQL real, com o PlugNotas de homologação falso no `fetch` (nada sai; endereço fora do sandbox derruba o teste):
 *  - a janela diz o que sai, o que continua e o que impede;
 *  - nada muda até a prefeitura confirmar; depois a fatura, as contas e o orçamento solto saem, uma vez só;
 *  - recusa da prefeitura, conta paga, conciliada, parcelada com parcela paga ou com boleto: a venda não é tocada;
 *  - o cliente paga enquanto a prefeitura responde: a nota sai, a venda fica e a lista diz por quê;
 *  - permissão da fatura, orçamento com OS, contrato, outra NFS-e na fatura, registro feito na prefeitura e a rotina.
 *   PG_TESTE_URL=postgresql://postgres:postgres@localhost:5432/postgres npx vitest run tests/unit/nfse-cancelar-venda-pg
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { montarPermissoes, type Permissoes } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_nfse_venda_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
const BASE = "https://api.sandbox.plugnotas.com.br";
const TODAS = montarPermissoes({ financeiro: ["visualizar", "medicoes", "contasReceber", "fiscal", "cancelarNfse"], orcamentos: ["visualizar", "excluir"] });
const SEM_FATURA = montarPermissoes({ financeiro: ["visualizar", "contasReceber", "fiscal", "cancelarNfse"] });
const SEM_ORCAMENTO = montarPermissoes({ financeiro: ["visualizar", "medicoes", "fiscal", "cancelarNfse"] });

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
const logar = (permissoes: Permissoes = TODAS, empresaId = "e1") => { sessao.atual = { user: { id: "u1", name: "Ana", email: "a@x.com", empresaId, role: "OPERADOR", permissoes } }; };

const pn = { situacao: "CONCLUIDO" as "CONCLUIDO" | "PROCESSANDO" | "REJEITADO", pedidos: 0 };
const responder = (status: number, corpo: unknown) => new Response(JSON.stringify(corpo), { status, headers: { "Content-Type": "application/json" } });
async function fetchFalso(entrada: string | URL, init?: RequestInit) {
  const url = String(entrada);
  if (!url.startsWith(BASE)) throw new Error(`chamada fora do sandbox: ${url}`);
  const caminho = url.slice(BASE.length);
  if (init?.method === "POST" && caminho.startsWith("/nfse/cancelar/")) { pn.pedidos++; return responder(200, { data: { protocol: `canc-${caminho.split("/").at(-1)}` } }); }
  if (caminho.startsWith("/nfse/cancelar/status/")) {
    if (pn.situacao === "PROCESSANDO") return responder(201, { message: "Cancelamento em processamento" });
    return responder(200, { data: { status: pn.situacao, response: pn.situacao === "CONCLUIDO" ? "Cancelamento homologado" : "E0201 - Nota com crédito tomado", protocol: "p" } });
  }
  if (caminho.startsWith("/nfse/cidades/")) return responder(200, { nome: "Senador Canedo", uf: "GO", cancelamento: true, substituicao: false });
  if (caminho.startsWith("/empresa/")) return responder(200, { nfse: { ativo: true, config: { nfseNacional: false } } });
  return responder(404, { error: { message: "não encontrada" } });
}

describe.skipIf(!URL_PG)("cancelar a NFS-e com a venda (PostgreSQL real, PlugNotas falso)", () => {
  let prisma: any;
  let rota: typeof import("@/app/api/fiscal/notas/[id]/cancelamento/route");
  let lib: typeof import("@/lib/nfse/cancelamento-server");
  let central: typeof import("@/lib/nfse/central-server");
  const ctx = (id: string) => ({ params: Promise.resolve({ id }) });
  const req = (metodo: string, corpo?: unknown) => new NextRequest("http://localhost/x", { method: metodo, body: corpo === undefined ? undefined : JSON.stringify(corpo) });
  const ler = async (r: Response) => ({ status: r.status, corpo: (await r.json()) as any });
  const janela = async (id: string) => (await ler(await rota.GET(req("GET"), ctx(id)))).corpo;
  const acao = async (id: string, corpo: object) => ler(await rota.POST(req("POST", { codigo: "1", motivo: "Nota emitida com o valor errado", ...corpo }), ctx(id)));
  const cancelar = (id: string, extra: object = { venda: true }) => acao(id, { acao: "cancelar", ...extra });

  let seq = 0;
  /** A venda completa e fictícia: fatura avulsa com a conta e a NFS-e autorizada; com orçamento, OS ou contrato conforme o caso */
  async function venda(o: { conta?: Record<string, unknown>; orcamento?: boolean; os?: boolean; contrato?: boolean; parcelas?: Record<string, unknown>[]; nota?: Record<string, unknown> } = {}) {
    const k = ++seq;
    const id = `n${k}`;
    if (o.orcamento) await prisma.orcamento.create({ data: { id: `o${k}`, empresaId: "e1", clienteId: "c1", codigo: `ORC-${k}`, nome: "Venda (fictícia)", criadoPorId: "u1", status: "APROVADO", tokenPublico: `to-${k}`, totalGeral: 1000 } });
    if (o.os) await prisma.ordemServico.create({ data: { id: `os${k}`, empresaId: "e1", numero: `OS-${k}`, clienteId: "c1", criadoPorId: "u1", descricao: "Instalação", status: "CONCLUIDA", ...(o.orcamento ? { orcamentoOrigemId: `o${k}`, orcamentos: { create: { orcamentoId: `o${k}` } } } : {}) } });
    if (o.contrato) await prisma.contrato.create({ data: { id: `ct${k}`, empresaId: "e1", clienteId: "c1", numero: `CT-${k}`, tipo: "MANUTENCAO_PREVENTIVA", dataInicio: new Date("2026-01-01"), valorMensal: 1000, status: "ATIVO" } });
    await prisma.medicao.create({ data: {
      id: `m${k}`, empresaId: "e1", clienteId: "c1", numero: `MED-2026-${1000 + k}`, avulsa: !o.contrato, status: "NF_EMITIDA", valorTotal: 1000, valorLiquido: 1000, tokenPublico: `tm-${k}`, nfNumero: `${500 + k}`,
      ...(o.contrato ? { contratoId: `ct${k}`, mes: 10, ano: 2026 } : {}),
      itens: { create: { descricao: "Instalação de split", valorUnitario: 1000, valorTotal: 1000, ...(o.orcamento && !o.os ? { orcamentoId: `o${k}` } : {}), ...(o.os ? { ordemServicoId: `os${k}` } : {}) } },
    } });
    await prisma.contaReceber.create({ data: {
      id: `cr${k}`, empresaId: "e1", clienteId: "c1", medicaoId: `m${k}`, numero: `CR-${k}`, descricao: "Venda (fictícia)", valor: 1000, dataVencimento: new Date("2027-01-10T12:00:00Z"), status: o.parcelas ? "PARCELADO" : "A_RECEBER",
      ...(o.orcamento ? { orcamentoId: `o${k}` } : {}), ...(o.contrato ? { contratoId: `ct${k}`, refMes: 10, refAno: 2026 } : {}), ...o.conta,
    } });
    for (const [i, p] of (o.parcelas ?? []).entries()) await prisma.contaReceber.create({ data: { id: `cr${k}p${i}`, empresaId: "e1", clienteId: "c1", lancamentoId: `cr${k}`, numero: `CR-${k}/${i + 1}`, descricao: "Parcela", valor: 500, status: "A_RECEBER", ...p } });
    await prisma.notaFiscal.create({ data: {
      id, empresaId: "e1", clienteId: "c1", medicaoId: `m${k}`, contaReceberId: `cr${k}`, origem: "MEDICAO", ambiente: "HOMOLOGACAO", status: "CONCLUIDO", grupo: "g", valorServicos: 1000, discriminacao: "Instalação",
      tomadorCpfCnpj: "11222333000181", tomadorNome: "Condomínio Jardim (fictício)", plugnotasId: `pn-${id}`, numero: `${500 + k}`, autorizadaEm: new Date(), ...o.nota,
    } });
    return { id, k };
  }
  const estado = async (k: number) => {
    const [m, c, o] = await Promise.all([prisma.medicao.findUnique({ where: { id: `m${k}` } }), prisma.contaReceber.findUnique({ where: { id: `cr${k}` } }), prisma.orcamento.findUnique({ where: { id: `o${k}` } })]);
    return [m?.status, c?.status, o?.status ?? null];
  };
  const nota = (id: string) => prisma.notaFiscal.findUnique({ where: { id }, include: { eventos: { where: { tipo: "VENDA" }, orderBy: { criadoEm: "asc" } } } });
  const naLista = async (id: string) => (await central.carregarCentral("e1", { periodo: "todos", situacao: "canceladas", porPagina: "100" })).notas.find((n) => n.id === id);

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    process.env.PLUGNOTAS_API_TOKEN = "token-sandbox-teste";
    delete process.env.PLUGNOTAS_API_URL; delete process.env.NFSE_EMISSAO_PRODUCAO;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    rota = await import("@/app/api/fiscal/notas/[id]/cancelamento/route");
    lib = await import("@/lib/nfse/cancelamento-server");
    central = await import("@/lib/nfse/central-server");
    await prisma.empresa.createMany({ data: [{ id: "e1", nome: "Clima Total (fictícia)", cnpj: "12345678000190", email: "e@x.com" }, { id: "e2", nome: "Outra (fictícia)", cnpj: "98765432000110", email: "o@x.com" }] });
    await prisma.usuario.create({ data: { id: "u1", empresaId: "e1", nome: "Ana", email: "a@x.com", senha: "x" } });
    await prisma.empresaFiscal.create({ data: { empresaId: "e1", status: "ATIVO", ambiente: "HOMOLOGACAO", emitenteAmbiente: "HOMOLOGACAO", emitenteCnpj: "12345678000190", regimeTributario: "SIMPLES_NACIONAL", codigoMunicipio: "5220454" } });
    await prisma.cliente.create({ data: { id: "c1", empresaId: "e1", nome: "Condomínio Jardim (fictício)", cpfCnpj: "11222333000181" } });
  }, 180_000);
  afterAll(async () => {
    vi.unstubAllGlobals();
    await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await prisma?.$disconnect();
  });
  beforeEach(() => { vi.stubGlobal("fetch", vi.fn(fetchFalso)); pn.situacao = "CONCLUIDO"; pn.pedidos = 0; logar(); });

  it("só a nota: a fatura, a conta e o orçamento ficam como estão", async () => {
    const v = await venda({ orcamento: true });
    expect((await cancelar(v.id, {})).corpo).toEqual({ status: "CONCLUIDO", resposta: "Cancelamento homologado" });
    expect(await estado(v.k)).toEqual(["NF_EMITIDA", "A_RECEBER", "APROVADO"]);
    expect((await naLista(v.id))!.vendaMantida).toBeNull();
  });

  it("a nota e a venda: a janela diz o que sai; nada muda até a prefeitura confirmar; depois sai tudo, uma vez", async () => {
    const v = await venda({ orcamento: true });
    const j = await janela(v.id);
    expect(j.venda).toEqual({ itens: [`Fatura 2026-${1000 + v.k}`, expect.stringMatching(new RegExp(`^Conta a receber CR-${v.k} · R\\$.1\\.000,00$`)), `Orçamento ORC-${v.k}`], ficam: [], bloqueio: null });
    pn.situacao = "PROCESSANDO";
    expect((await cancelar(v.id)).corpo.status).toBe("PENDENTE");
    expect((await nota(v.id)).cancelamentoEfeitos).toEqual(["VENDA", `ORC:o${v.k}`]);
    expect(await estado(v.k)).toEqual(["NF_EMITIDA", "A_RECEBER", "APROVADO"]);
    pn.situacao = "CONCLUIDO";
    // Duas confirmações ao mesmo tempo (o aviso do PlugNotas e a consulta da tela)
    await Promise.all([acao(v.id, { acao: "consultar" }), acao(v.id, { acao: "consultar" })]);
    expect(await estado(v.k)).toEqual(["CANCELADA", "CANCELADO", "CANCELADO"]);
    expect((await nota(v.id)).eventos.at(-1)).toMatchObject({ status: "CANCELADA", usuarioId: "u1" });
    expect(await prisma.empresaEvento.count({ where: { empresaId: "e1", detalhe: { contains: `Cancelou a Fatura 2026-${1000 + v.k}` } } })).toBe(1);
    expect((await naLista(v.id))!.vendaMantida).toBeNull();
  });

  it("a prefeitura recusa: a nota segue autorizada e a venda não é tocada", async () => {
    const v = await venda({ orcamento: true });
    pn.situacao = "REJEITADO";
    expect((await cancelar(v.id)).corpo).toMatchObject({ status: "REJEITADO" });
    expect(await estado(v.k)).toEqual(["NF_EMITIDA", "A_RECEBER", "APROVADO"]);
    expect((await nota(v.id)).eventos).toEqual([]);
  });

  it.each([
    ["com recebimento", { conta: { valorRecebido: 100 } }, /já tem recebimento/],
    ["paga", { conta: { status: "RECEBIDO", valorRecebido: 1000 } }, /já tem recebimento/],
    ["com boleto ativo", { conta: { boletoStatus: "EMITIDO" } }, /tem boleto ativo/],
    ["com boleto vencido", { conta: { boletoStatus: "VENCIDO" } }, /tem boleto ativo/],
    ["com boleto que o banco não confirmou", { conta: { boletoPedidoSituacao: "A_CONFIRMAR" } }, /não confirmou o boleto/],
    ["com uma parcela paga", { parcelas: [{ status: "RECEBIDO", valorRecebido: 500 }, {}] }, /já tem recebimento/],
  ] as const)("venda %s: não entra na escolha, com o motivo, e o pedido nem sai", async (_, o, motivo) => {
    const v = await venda(o as any);
    const antes = await estado(v.k);
    expect((await janela(v.id)).venda.bloqueio).toMatch(motivo);
    expect(await cancelar(v.id)).toMatchObject({ status: 409, corpo: { erro: expect.stringMatching(motivo) } });
    expect([pn.pedidos, (await nota(v.id)).cancelamentoStatus]).toEqual([0, null]);
    // Só a nota continua valendo
    expect((await cancelar(v.id, {})).corpo.status).toBe("CONCLUIDO");
    expect(await estado(v.k)).toEqual(antes);
  });

  it("venda conciliada com o extrato: o motivo manda desfazer a conciliação", async () => {
    const v = await venda({ conta: { status: "RECEBIDO", valorRecebido: 1000 } });
    await prisma.contaBancaria.create({ data: { id: "cb1", empresaId: "e1", nome: "Conta corrente" } });
    const rec = await prisma.contaReceberRecebimento.create({ data: { empresaId: "e1", contaReceberId: `cr${v.k}`, valor: 1000, data: new Date("2026-12-10"), contaBancariaId: "cb1", origem: "MANUAL" } });
    const imp = await prisma.extratoImportacao.create({ data: { empresaId: "e1", contaBancariaId: "cb1", arquivoNome: "extrato.ofx" } });
    const item = await prisma.extratoItem.create({ data: { empresaId: "e1", contaBancariaId: "cb1", importacaoId: imp.id, data: new Date("2026-12-10"), valor: 1000, descricao: "PIX", idBanco: "x1" } });
    await prisma.conciliacao.create({ data: { empresaId: "e1", extratoItemId: item.id, recebimentoId: rec.id } });
    expect((await janela(v.id)).venda.bloqueio).toMatch(/conciliada com o extrato\. Desfaça a conciliação/);
    expect((await cancelar(v.id)).status).toBe(409);
    expect(pn.pedidos).toBe(0);
  });

  it("o cliente paga enquanto a prefeitura responde: a nota sai, a venda fica inteira e a lista diz por quê", async () => {
    const v = await venda({ orcamento: true });
    pn.situacao = "PROCESSANDO";
    await cancelar(v.id);
    await prisma.contaReceber.update({ where: { id: `cr${v.k}` }, data: { valorRecebido: 1000, status: "RECEBIDO" } });
    pn.situacao = "CONCLUIDO";
    await acao(v.id, { acao: "consultar" });
    expect((await nota(v.id)).status).toBe("CANCELADO");
    expect(await estado(v.k)).toEqual(["NF_EMITIDA", "RECEBIDO", "APROVADO"]);
    expect((await naLista(v.id))!.vendaMantida).toMatch(/^A nota foi cancelada, mas a venda não\. A conta CR-\d+ já tem recebimento/);
  });

  it("parcelada em aberto: as parcelas saem com a fatura", async () => {
    const v = await venda({ parcelas: [{}, {}] });
    expect((await cancelar(v.id)).corpo).toMatchObject({ status: "CONCLUIDO", venda: { status: "CANCELADA" } });
    expect(await prisma.contaReceber.count({ where: { OR: [{ id: `cr${v.k}` }, { lancamentoId: `cr${v.k}` }], status: { not: "CANCELADO" } } })).toBe(0);
  });

  it("orçamento com OS: a fatura sai; a OS e o orçamento continuam, para faturar de novo", async () => {
    const v = await venda({ orcamento: true, os: true });
    expect((await janela(v.id)).venda).toMatchObject({ ficam: [`Orçamento ORC-${v.k}`, `OS OS-${v.k}`], bloqueio: null });
    await cancelar(v.id);
    expect(await estado(v.k)).toEqual(["CANCELADA", "PREVISTO", "APROVADO"]);
  });

  it("fatura de contrato: sai só a fatura do mês; o contrato continua e a mensalidade volta a ser previsão", async () => {
    const v = await venda({ contrato: true });
    expect((await janela(v.id)).venda.ficam).toEqual([`Contrato CT-${v.k}`]);
    await cancelar(v.id);
    expect((await estado(v.k)).slice(0, 2)).toEqual(["CANCELADA", "PREVISTO"]);
    expect((await prisma.contrato.findUnique({ where: { id: `ct${v.k}` } })).status).toBe("ATIVO");
  });

  it("outra NFS-e na mesma fatura: a venda espera; cancelada a outra, sai com a última", async () => {
    const v = await venda();
    const base = await prisma.notaFiscal.findUnique({ where: { id: v.id } });
    await prisma.notaFiscal.create({ data: { ...base, id: `${v.id}b`, plugnotasId: `pn-${v.id}b`, numero: "9001" } });
    expect((await janela(v.id)).venda.bloqueio).toBe("A venda tem outra NFS-e (9001). Cancele essa nota antes.");
    await cancelar(`${v.id}b`, {});
    await cancelar(v.id);
    expect((await estado(v.k)).slice(0, 2)).toEqual(["CANCELADA", "CANCELADO"]);
  });

  it("perfil: sem Faturas a venda não entra; sem excluir orçamento, ele continua; outra empresa = 404; efeito forjado não vale", async () => {
    const v = await venda({ orcamento: true });
    logar(SEM_FATURA);
    expect((await janela(v.id)).venda.bloqueio).toBe("Seu perfil não cancela faturas.");
    expect((await cancelar(v.id)).status).toBe(409);
    // O corpo não escolhe os efeitos da venda: só a chave `venda`, conferida no servidor
    pn.situacao = "PROCESSANDO";
    await cancelar(v.id, { efeitos: ["VENDA", `ORC:o${v.k}`] });
    expect((await nota(v.id)).cancelamentoEfeitos).toEqual([]);
    pn.situacao = "CONCLUIDO";
    const w = await venda({ orcamento: true });
    logar(SEM_ORCAMENTO);
    expect((await janela(w.id)).venda.ficam).toEqual([`Orçamento ORC-${w.k}`]);
    await cancelar(w.id);
    expect(await estado(w.k)).toEqual(["CANCELADA", "PREVISTO", "APROVADO"]);
    logar(TODAS, "e2");
    expect((await cancelar(w.id)).status).toBe(404);
  });

  it("mês fechado: a pergunta já diz; se fecha enquanto a prefeitura responde, a nota sai e a venda fica", async () => {
    const v = await venda({ conta: { dataCompetencia: new Date("2026-02-10T12:00:00Z") } });
    pn.situacao = "PROCESSANDO";
    await cancelar(v.id);
    const ato = await prisma.financeiroFechamento.create({ data: { empresaId: "e1", competencia: "2026-02", acao: "FECHAR", usuarioNome: "Ana" } });
    try {
      pn.situacao = "CONCLUIDO";
      await acao(v.id, { acao: "consultar" });
      expect((await naLista(v.id))!.vendaMantida).toMatch(/Fevereiro de 2026 está fechado/);
      expect((await estado(v.k)).slice(0, 2)).toEqual(["NF_EMITIDA", "A_RECEBER"]);
      const w = await venda({ conta: { dataCompetencia: new Date("2026-02-10T12:00:00Z") } });
      expect((await janela(w.id)).venda.bloqueio).toMatch(/Fevereiro de 2026 está fechado/);
    } finally { await prisma.financeiroFechamento.delete({ where: { id: ato.id } }); }
  });

  it("cancelada no portal da prefeitura: o registro leva a venda junto", async () => {
    const v = await venda();
    expect((await acao(v.id, { acao: "prefeitura", venda: true, protocolo: "2026/1" })).corpo).toMatchObject({ status: "CONCLUIDO", venda: { status: "CANCELADA" } });
    expect(pn.pedidos).toBe(0);
    expect((await estado(v.k)).slice(0, 2)).toEqual(["CANCELADA", "CANCELADO"]);
  });

  it("o servidor caiu depois da confirmação: a rotina cancela a venda", async () => {
    const v = await venda({ nota: { status: "CANCELADO", cancelamentoStatus: "CONCLUIDO", canceladaEm: new Date(), cancelamentoEfeitos: ["VENDA"], cancelamentoPedidoPor: "u1" } });
    await lib.reconciliarCancelamentos();
    expect((await estado(v.k)).slice(0, 2)).toEqual(["CANCELADA", "CANCELADO"]);
  });
});
