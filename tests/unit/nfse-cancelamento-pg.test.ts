/**
 * Cancelar NFS-e autorizada pelas rotas REAIS, com o Prisma num PostgreSQL real e o PlugNotas de HOMOLOGAÇÃO
 * simulado no `fetch` (nenhuma chamada sai: o sandbox nem está liberado aqui; Produção, nunca):
 *  - pedido pelo emissor: motivo obrigatório, o corpo enviado (código só no Padrão Nacional), homologado na hora,
 *    efeitos SÓ os marcados (nº sai da fatura, conta a receber cancelada), histórico na nota, na OS e na conta;
 *  - prefeitura recusa (a nota segue autorizada; pode pedir de novo); sem resposta → "Cancelamento em análise"
 *    depois de 10 min, e o aviso automático do PlugNotas conclui;
 *  - fora do prazo / cidade sem cancelamento: não chama o emissor, aponta a prefeitura e registra o feito lá;
 *  - substituição (cidade que aceita): a nota nova sai pela fatura com o id da antiga; autorizada, cancela a antiga;
 *  - boleto ativo bloqueia cancelar a conta; Produção fechada; permissão própria; empresa da sessão.
 *   PG_TESTE_URL=postgresql://postgres:postgres@localhost:5432/postgres npx vitest run tests/unit/nfse-cancelamento-pg
 */
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { montarPermissoes, type Permissoes } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_nfse_cancel_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
const TOKEN = "tok-sandbox-SEGREDO-123456";
const BASE = "https://api.sandbox.plugnotas.com.br";

const CANCELA = montarPermissoes({ financeiro: ["visualizar", "medicoes", "fiscal", "cancelarNfse"] });
const SO_FISCAL = montarPermissoes({ financeiro: ["visualizar", "medicoes", "fiscal"] });

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
const logar = (permissoes: Permissoes, empresaId = "e1") => {
  sessao.atual = { user: { id: "u1", name: "Ana", email: "a@x.com", empresaId, role: "OPERADOR", permissoes } };
};

/* ───────── PlugNotas simulado ───────── */
const pn = vi.hoisted(() => ({
  notas: new Map<string, any>(), envios: [] as any[], chamadas: [] as string[], seq: 0,
  cancelamentos: [] as { id: string; corpo: any }[],
  /** o que o POST /nfse/cancelar responde, e o que a consulta do protocolo diz */
  cancelar: "ok" as "ok" | "recusa" | "sem-resposta",
  situacaoPedido: "CONCLUIDO" as "CONCLUIDO" | "PROCESSANDO" | "REJEITADO",
  nacional: false,
  cidades: {} as Record<string, any>,
}));

function resposta(status: number, corpo: unknown) {
  return new Response(JSON.stringify(corpo), { status, headers: { "Content-Type": "application/json" } });
}
const consultaPn = (n: any) => [{
  id: n.id, idIntegracao: n.idIntegracao, situacao: n.situacao, numero: "77", numeroNfse: n.numeroNfse, codigoVerificacao: "AB12",
  emissao: "29/10/2026", pdf: `${BASE}/nfse/pdf/${n.id}`, xml: `${BASE}/nfse/xml/${n.id}`,
}];

async function fetchFalso(entrada: string | URL, init?: RequestInit) {
  const url = String(entrada);
  if (!url.startsWith(BASE)) throw new Error(`chamada fora do sandbox: ${url}`); // Produção, nunca
  const chave = new Headers(init?.headers).get("x-api-key");
  const caminho = url.replace(BASE, "");
  const metodo = init?.method ?? "GET";
  pn.chamadas.push(`${metodo} ${caminho}`);
  if (chave !== TOKEN) return resposta(401, { error: { message: "Unauthorized" } });
  let m: RegExpMatchArray | null;
  if (metodo === "POST" && caminho === "/nfse") {
    const corpo = JSON.parse(String(init!.body));
    pn.envios.push(corpo);
    const docs = corpo.map((n: any) => {
      const id = `pn${(++pn.seq).toString().padStart(4, "0")}`;
      pn.notas.set(id, { id, idIntegracao: n.idIntegracao, situacao: "PROCESSANDO" });
      return { idIntegracao: n.idIntegracao, prestador: n.prestador.cpfCnpj, id };
    });
    return resposta(200, { documents: docs, message: "Nota(as) em processamento", protocol: `prot-${pn.seq}` });
  }
  if ((m = caminho.match(/^\/empresa\/(\d+)$/))) return resposta(200, { cpfCnpj: m[1], nfse: { ativo: true, config: { nfseNacional: pn.nacional } } });
  if ((m = caminho.match(/^\/nfse\/cidades\/(\d+)$/))) return pn.cidades[m[1]] ? resposta(200, pn.cidades[m[1]]) : resposta(404, { error: { message: "Cidade não encontrada" } });
  if (metodo === "POST" && (m = caminho.match(/^\/nfse\/cancelar\/([^/]+)$/))) {
    const id = decodeURIComponent(m[1]);
    pn.cancelamentos.push({ id, corpo: JSON.parse(String(init!.body)) });
    if (pn.cancelar === "sem-resposta") throw Object.assign(new Error("tempo"), { name: "TimeoutError" });
    if (pn.cancelar === "recusa") return resposta(400, { error: { message: "Cancelamento de NFSe via WebService não suportado para o município Teste" } });
    return resposta(200, { message: "Cancelamento em processamento", data: { protocol: `canc-${id}` } });
  }
  if ((m = caminho.match(/^\/nfse\/cancelar\/status\/([^/]+)$/))) {
    const id = decodeURIComponent(m[1]).replace(/^canc-/, "");
    if (pn.situacaoPedido === "PROCESSANDO") return resposta(201, { message: "Cancelamento em processamento" });
    if (pn.situacaoPedido === "REJEITADO") return resposta(200, { data: { status: "REJEITADO", response: "E0201 - Nota com crédito tomado pelo tomador", protocol: m[1] } });
    pn.notas.set(id, { ...pn.notas.get(id), situacao: "CANCELADO" });
    return resposta(200, { data: { status: "CONCLUIDO", response: "Cancelamento homologado", date: "2026-11-03T13:00:00.000Z", protocol: m[1] } });
  }
  if ((m = caminho.match(/^\/nfse\/consultar\/([^/]+)\/(\d+)$/))) {
    const n = [...pn.notas.values()].find((x) => x.idIntegracao === decodeURIComponent(m![1]));
    return n ? resposta(200, consultaPn(n)) : resposta(404, { error: { message: "Nota não encontrada" } });
  }
  if ((m = caminho.match(/^\/nfse\/consultar\/([^/]+)$/))) {
    const n = pn.notas.get(decodeURIComponent(m[1]));
    return n ? resposta(200, consultaPn(n)) : resposta(404, { error: { message: "Nota não encontrada" } });
  }
  return resposta(404, { error: { message: "rota desconhecida" } });
}
const situar = (id: string, s: Record<string, unknown>) => pn.notas.set(id, { ...pn.notas.get(id), ...s });

/* ───────── Rotas ───────── */
async function chamarRota(arquivo: string, metodo: "GET" | "POST" | "PUT", url: string, corpo?: unknown, params?: Record<string, string>) {
  const m = await import(/* @vite-ignore */ `@/app/api/fiscal/${arquivo}/route`);
  const req = new NextRequest(`http://localhost${url}`, { method: metodo, headers: { "Content-Type": "application/json" }, body: corpo === undefined ? undefined : JSON.stringify(corpo) });
  const res: Response = await m[metodo](req, { params: Promise.resolve(params ?? {}) });
  return { status: res.status, json: (await res.json().catch(() => null)) as any };
}
const emitir = () => chamarRota("notas", "POST", "/api/fiscal/notas", { medicaoId: "m1", origem: "MEDICAO" });
const consultar = (id: string) => chamarRota("notas/[id]/consultar", "POST", `/api/fiscal/notas/${id}/consultar`, undefined, { id });
const contexto = (id: string) => chamarRota("notas/[id]/cancelamento", "GET", `/api/fiscal/notas/${id}/cancelamento`, undefined, { id });
const acao = (id: string, corpo: Record<string, unknown>) => chamarRota("notas/[id]/cancelamento", "POST", `/api/fiscal/notas/${id}/cancelamento`, corpo, { id });
const MOTIVO = "Valor errado: o certo é R$ 1.800,00";

describe.skipIf(!URL_PG)("NFS-e: cancelar nota autorizada (PostgreSQL real, PlugNotas de homologação simulado)", () => {
  let prisma: any;
  let lib: typeof import("@/lib/nfse/cancelamento-server");
  let webhook: typeof import("@/lib/nfse/webhook-server");
  const notasDb = () => prisma.notaFiscal.findMany({ orderBy: [{ criadoEm: "asc" }, { plugnotasId: "asc" }], include: { eventos: { orderBy: { criadoEm: "asc" } } } });
  const medicao = () => prisma.medicao.findUnique({ where: { id: "m1" }, include: { nfs: { orderBy: { numero: "asc" } } } });
  const conta = () => prisma.contaReceber.findUnique({ where: { id: "cr1" } });

  /** Emite pela fatura e autoriza as duas notas (1001 = Higienização + Manutenção; 1002 = Instalação) */
  async function autorizarAsDuas() {
    expect((await emitir()).status).toBe(201);
    situar("pn0001", { situacao: "CONCLUIDO", numeroNfse: "1001" });
    situar("pn0002", { situacao: "CONCLUIDO", numeroNfse: "1002" });
    const [n1, n2] = await notasDb();
    await consultar(n1.id); await consultar(n2.id);
    const m = await medicao();
    expect([m.status, m.nfNumero]).toEqual(["NF_EMITIDA", "1001, 1002"]);
    return notasDb();
  }

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe",
    });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    lib = await import("@/lib/nfse/cancelamento-server");
    webhook = await import("@/lib/nfse/webhook-server");
    await Promise.all(["notas", "notas/[id]/consultar", "notas/[id]/cancelamento", "cancelamento-prazo"].map((r) => import(/* @vite-ignore */ `@/app/api/fiscal/${r}/route`)));
  }, 120_000);
  afterAll(async () => {
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  beforeEach(async () => {
    vi.stubGlobal("fetch", vi.fn(fetchFalso));
    vi.stubEnv("PLUGNOTAS_API_TOKEN", TOKEN);
    vi.stubEnv("PLUGNOTAS_API_URL", "");
    vi.stubEnv("PLUGNOTAS_API_TOKEN_PRODUCAO", "tok-producao-NAO-USAR");
    vi.stubEnv("NFSE_EMISSAO_PRODUCAO", "");
    (await import("@/lib/nfse/cidade-server")).limparCacheCidades();
    pn.notas.clear(); pn.envios = []; pn.chamadas = []; pn.seq = 0; pn.cancelamentos = [];
    pn.cancelar = "ok"; pn.situacaoPedido = "CONCLUIDO"; pn.nacional = false;
    pn.cidades = { "5220454": { nome: "Senador Canedo", uf: "GO", cancelamento: true, substituicao: false } };
    for (const t of ["notaFiscalEvento", "notaFiscalItem", "notaFiscal", "osHistorico", "medicaoNf", "contaReceberEvento", "contaReceber", "medicaoItem", "medicao", "orcamentoEvento", "orcamento", "ordemServico", "servico", "cliente", "configuracao", "empresaFiscal", "usuario", "empresa"]) {
      await prisma[t].deleteMany({});
    }
    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Clima Total", cnpj: "12345678000190", email: "e@x.com", cnaePrincipal: "4322302" },
      { id: "e2", nome: "Outra", cnpj: "98765432000110", email: "o@x.com" },
    ] });
    await prisma.usuario.create({ data: { id: "u1", empresaId: "e1", nome: "Ana", email: "a@x.com", senha: "x" } });
    await prisma.configuracao.create({ data: { empresaId: "e1", issAliquota: 3.5 } });
    await prisma.empresaFiscal.create({ data: {
      empresaId: "e1", regimeTributario: "SIMPLES_NACIONAL", ambiente: "HOMOLOGACAO", status: "ATIVO",
      emitenteCnpj: "12345678000190", emitenteAmbiente: "HOMOLOGACAO", codigoMunicipio: "5220454", municipioNome: "Senador Canedo", municipioUf: "GO",
      certificadoValidoAte: new Date(Date.now() + 90 * 86_400_000),
    } });
    await prisma.cliente.create({ data: {
      id: "c1", empresaId: "e1", nome: "Condomínio Jardim", cpfCnpj: "11.222.333/0001-81",
      endereco: "Av. Goiás", numero: "100", bairro: "Centro", cidade: "Senador Canedo", estado: "GO", cep: "75250-000",
    } });
    await prisma.servico.createMany({ data: [
      { id: "sHig", empresaId: "e1", nome: "Higienização", codigoLc116: "14.01", codigoMunicipal: "140101", aliquotaISS: 5 },
      { id: "sIns", empresaId: "e1", nome: "Instalação", codigoLc116: "14.06", codigoMunicipal: "140601" },
    ] });
    await prisma.ordemServico.create({ data: { id: "os1", empresaId: "e1", numero: "2026-0045", clienteId: "c1", criadoPorId: "u1", descricao: "Higienização", status: "CONCLUIDA" } });
    await prisma.medicao.create({ data: {
      id: "m1", empresaId: "e1", clienteId: "c1", numero: "MED-2026-0012", tipo: "ADICIONAL", status: "PC_RECEBIDO",
      valorTotal: 1000, descontoValor: 0, valorLiquido: 1000, tokenPublico: "tok-m1",
      itens: { create: [
        { id: "i1", tipo: "SERVICO", servicoId: "sHig", ordemServicoId: "os1", descricao: "Higienização split 12k", quantidade: 2, valorUnitario: 200, valorTotal: 400, ordem: 0 },
        { id: "i2", tipo: "SERVICO", servicoId: "sIns", descricao: "Instalação split", quantidade: 1, valorUnitario: 600, valorTotal: 600, ordem: 1 },
      ] },
    } });
    await prisma.contaReceber.create({ data: { id: "cr1", empresaId: "e1", clienteId: "c1", medicaoId: "m1", numero: "CR-0001", descricao: "Medição", valor: 1000, status: "PREVISTO" } });
    logar(CANCELA);
  });
  afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

  it("pelo emissor: confirma, homologa, aplica SÓ os efeitos marcados e deixa o histórico", async () => {
    const [n1] = await autorizarAsDuas();
    const c = await contexto(n1.id);
    expect(c.status).toBe(200);
    expect(c.json.situacao).toMatchObject({ pode: true, via: "EMISSOR", substituir: false, cidade: "Senador Canedo/GO", prazoAte: null });
    expect(c.json.efeitos.map((e: any) => [e.id, e.disponivel])).toEqual([["FATURA", true], ["CONTA_RECEBER", true]]);

    // motivo obrigatório: nada sai
    expect((await acao(n1.id, { acao: "cancelar", codigo: "1", motivo: "curto" })).json.erro).toBe("Descreva o motivo com pelo menos 15 caracteres.");
    expect(pn.cancelamentos).toEqual([]);

    const r = await acao(n1.id, { acao: "cancelar", codigo: "1", motivo: MOTIVO, efeitos: ["FATURA"] });
    expect(r.json).toEqual({ status: "CONCLUIDO", resposta: "Cancelamento homologado" });
    expect(pn.cancelamentos).toEqual([{ id: "pn0001", corpo: { codigo: "1", motivo: MOTIVO } }]);
    expect(pn.chamadas.filter((x) => x.includes("/cancelar"))).toEqual(["POST /nfse/cancelar/pn0001", "GET /nfse/cancelar/status/canc-pn0001"]);

    const [a, b] = await notasDb();
    expect([a.status, a.cancelamentoStatus, a.cancelamentoVia, a.cancelamentoProtocolo, a.canceladaEm?.toISOString()]).toEqual(["CANCELADO", "CONCLUIDO", "EMISSOR", "canc-pn0001", "2026-11-03T13:00:00.000Z"]);
    expect(b.status).toBe("CONCLUIDO");
    expect(a.eventos.slice(-3).map((e: any) => [e.tipo, e.status, e.mensagem])).toEqual([
      ["CANCELAMENTO", "PENDENTE", `Cancelamento pedido (Erro na emissão): ${MOTIVO}. Ao cancelar: tirar o nº da fatura.`],
      ["STATUS", "CANCELADO", "Cancelamento homologado pela prefeitura: Cancelamento homologado"],
      ["CANCELAMENTO", null, "O nº da nota saiu da fatura 2026-0012: ela volta a esperar a nota."],
    ]);
    // a fatura fica só com a 1002; sem a nota de todos os serviços, mas ainda com uma: segue "NF emitida"
    const m = await medicao();
    expect([m.status, m.nfNumero, m.nfs.map((x: any) => x.numero)]).toEqual(["NF_EMITIDA", "1002", ["1002"]]);
    // a conta a receber não foi marcada: fica como está
    expect((await conta()).status).toBe("A_RECEBER");
    expect((await prisma.osHistorico.findMany({ where: { ordemServicoId: "os1", acao: "NFS-e cancelada" } })).map((h: any) => h.detalhes)).toEqual([`NFS-e nº 1001 cancelada (Erro na emissão): ${MOTIVO}`]);
    // de novo: já cancelada
    expect((await acao(n1.id, { acao: "cancelar", codigo: "1", motivo: MOTIVO })).json.erro).toBe("A nota já está cancelada.");
  });

  it("as duas canceladas com os dois efeitos: fatura volta a esperar a nota e a conta a receber é cancelada (com o evento)", async () => {
    const [n1, n2] = await autorizarAsDuas();
    await acao(n1.id, { acao: "cancelar", codigo: "2", motivo: "Serviço não foi prestado ao cliente", efeitos: ["FATURA"] });
    await acao(n2.id, { acao: "cancelar", codigo: "2", motivo: "Serviço não foi prestado ao cliente", efeitos: ["FATURA", "CONTA_RECEBER"] });
    const m = await medicao();
    expect([m.status, m.nfNumero, m.nfs]).toEqual(["PC_RECEBIDO", null, []]);
    const cr = await conta();
    expect([cr.status, cr.motivoCancelamento]).toEqual(["CANCELADO", "NFS-e nº 1002 cancelada (Serviço não prestado): Serviço não foi prestado ao cliente"]);
    expect((await prisma.contaReceberEvento.findMany({ where: { contaReceberId: "cr1" } })).map((e: any) => [e.tipo, e.usuarioId])).toEqual([["CANCELADA", "u1"]]);
  });

  it("a nota e a venda: sem permissão a opção não aparece; com outra nota espera; no fim, conta, fatura e venda canceladas", async () => {
    await prisma.orcamento.create({ data: { id: "orc1", empresaId: "e1", clienteId: "c1", codigo: "ORC-1", nome: "Venda", status: "APROVADO", criadoPorId: "u1", tokenPublico: "tok-orc1" } });
    await prisma.medicaoItem.updateMany({ where: { medicaoId: "m1" }, data: { orcamentoId: "orc1", ordemServicoId: null } });
    const [n1, n2] = await autorizarAsDuas();
    const venda = async (id: string) => (await contexto(id)).json.efeitos.find((e: any) => e.id === "VENDA");
    const corpo = { acao: "cancelar", codigo: "2", motivo: "Serviço não foi prestado ao cliente" };
    expect(await venda(n1.id)).toBeUndefined();
    expect((await acao(n1.id, { ...corpo, efeitos: ["VENDA"] })).status).toBe(409);

    logar(montarPermissoes({ financeiro: ["visualizar", "medicoes", "fiscal", "cancelarNfse"], orcamentos: ["visualizar", "excluir"] }));
    expect(await venda(n1.id)).toMatchObject({ disponivel: false, motivo: "A fatura tem outra nota: cancele a outra antes." });
    expect((await acao(n1.id, { ...corpo, efeitos: ["VENDA"] })).status).toBe(409);
    expect(pn.cancelamentos).toEqual([]);
    await acao(n1.id, { ...corpo, efeitos: ["FATURA"] });

    expect(await venda(n2.id)).toMatchObject({ rotulo: "Cancelar também a venda ORC-1", disponivel: true });
    expect((await acao(n2.id, { ...corpo, efeitos: ["VENDA", "FATURA"] })).json.status).toBe("CONCLUIDO");
    expect((await conta()).status).toBe("CANCELADO");
    expect((await prisma.medicao.findUnique({ where: { id: "m1" } })).status).toBe("CANCELADA");
    expect((await prisma.orcamento.findUnique({ where: { id: "orc1" } })).status).toBe("CANCELADO");
    expect((await notasDb())[1].eventos.at(-1).mensagem).toBe("Venda ORC-1 cancelada, com a fatura e a conta a receber.");
  });

  it("a venda recebida entre o pedido e a resposta da prefeitura: a nota cancela, a venda fica, com o porquê", async () => {
    await prisma.orcamento.create({ data: { id: "orc1", empresaId: "e1", clienteId: "c1", codigo: "ORC-1", nome: "Venda", status: "APROVADO", criadoPorId: "u1", tokenPublico: "tok-orc1" } });
    await prisma.medicaoItem.updateMany({ where: { medicaoId: "m1" }, data: { orcamentoId: "orc1", ordemServicoId: null } });
    const [n1, n2] = await autorizarAsDuas();
    logar(montarPermissoes({ financeiro: ["visualizar", "medicoes", "fiscal", "cancelarNfse"], orcamentos: ["visualizar", "excluir"] }));
    const corpo = { acao: "cancelar", codigo: "2", motivo: "Serviço não foi prestado ao cliente" };
    await acao(n1.id, corpo);
    pn.situacaoPedido = "PROCESSANDO";
    await acao(n2.id, { ...corpo, efeitos: ["VENDA"] });
    await prisma.contaReceber.update({ where: { id: "cr1" }, data: { status: "RECEBIDO", valorRecebido: 1000 } });
    pn.situacaoPedido = "CONCLUIDO";
    await lib.atualizarCancelamento(n2.id, "u1", new Date(), { forcar: true });
    expect((await notasDb())[1].status).toBe("CANCELADO");
    expect((await prisma.orcamento.findUnique({ where: { id: "orc1" } })).status).toBe("APROVADO");
    expect((await notasDb())[1].eventos.at(-1).mensagem).toMatch(/^A venda ORC-1 não foi cancelada: Há recebimento ou boleto emitido em CR-0001/);
  });

  it("Padrão Nacional: o código 9 (Outros) vai ao emissor; no municipal vai só o texto", async () => {
    const [n1, n2] = await autorizarAsDuas();
    await acao(n1.id, { acao: "cancelar", codigo: "9", motivo: "Tomador pediu para refazer a nota" });
    pn.nacional = true;
    await acao(n2.id, { acao: "cancelar", codigo: "9", motivo: "Tomador pediu para refazer a nota" });
    expect(pn.cancelamentos.map((x) => x.corpo)).toEqual([
      { motivo: "Tomador pediu para refazer a nota" },
      { codigo: "9", motivo: "Tomador pediu para refazer a nota" },
    ]);
  });

  it("prefeitura recusa: a nota segue autorizada com o porquê; dá para pedir de novo", async () => {
    const [n1] = await autorizarAsDuas();
    pn.situacaoPedido = "REJEITADO";
    const r = await acao(n1.id, { acao: "cancelar", codigo: "1", motivo: MOTIVO, efeitos: ["FATURA"] });
    expect(r.json).toEqual({ status: "REJEITADO", resposta: "E0201 - Nota com crédito tomado pelo tomador" });
    let [a] = await notasDb();
    expect([a.status, a.cancelamentoStatus, a.cancelamentoResposta]).toEqual(["CONCLUIDO", "REJEITADO", "E0201 - Nota com crédito tomado pelo tomador"]);
    expect((await medicao()).nfNumero).toBe("1001, 1002"); // efeito nenhum
    // recusa já no pedido (o emissor não aceita): idem
    pn.cancelar = "recusa";
    const r2 = await acao(n1.id, { acao: "cancelar", codigo: "1", motivo: MOTIVO });
    expect(r2.json.status).toBe("REJEITADO");
    pn.cancelar = "ok"; pn.situacaoPedido = "CONCLUIDO";
    expect((await acao(n1.id, { acao: "cancelar", codigo: "1", motivo: MOTIVO })).json.status).toBe("CONCLUIDO");
    [a] = await notasDb();
    expect(a.status).toBe("CANCELADO");
  });

  it("prefeitura demora: 'Cancelamento pedido', depois de 10 min 'em análise'; o aviso do PlugNotas conclui e aplica os efeitos", async () => {
    const [n1] = await autorizarAsDuas();
    pn.situacaoPedido = "PROCESSANDO";
    const r = await acao(n1.id, { acao: "cancelar", codigo: "1", motivo: MOTIVO, efeitos: ["FATURA"] });
    expect(r.json.status).toBe("PENDENTE");
    // dois cliques: não pede duas vezes
    expect((await acao(n1.id, { acao: "cancelar", codigo: "1", motivo: MOTIVO })).json.erro).toBe("O cancelamento já foi pedido. Aguarde a prefeitura.");
    expect(pn.cancelamentos).toHaveLength(1);
    const depois = new Date(Date.now() + 11 * 60_000);
    expect(await lib.reconciliarCancelamentos({ empresaId: "e1" }, depois)).toBe(1);
    let [a] = await notasDb();
    expect([a.status, a.cancelamentoStatus, a.eventos.at(-1).mensagem]).toEqual(["CONCLUIDO", "EM_ANALISE", "A prefeitura ainda não respondeu: cancelamento em análise"]);
    expect((await chamarRota("notas", "GET", "/api/fiscal/notas?medicaoId=m1")).status).toBe(200);
    // a prefeitura homologa; o aviso automático do PlugNotas chega com o id da nota
    pn.situacaoPedido = "CONCLUIDO";
    const segredo = "segredo-webhook-123456";
    await prisma.empresaFiscal.update({ where: { empresaId: "e1" }, data: { webhookTokenHash: (await import("@/lib/nfse/webhook")).hashSegredo(segredo) } });
    const aviso = await webhook.receberAviso(segredo, { id: "pn0001", situacao: "CANCELADO" }, new Date(Date.now() + 12 * 60_000));
    expect(aviso).toMatchObject({ consultadas: 1, falhas: 0 });
    [a] = await notasDb();
    expect([a.status, a.cancelamentoStatus]).toEqual(["CANCELADO", "CONCLUIDO"]);
    expect((await medicao()).nfNumero).toBe("1002");
  });

  it("envio sem resposta: fica pedido e a consulta da própria nota decide", async () => {
    const [n1] = await autorizarAsDuas();
    pn.cancelar = "sem-resposta";
    expect((await acao(n1.id, { acao: "cancelar", codigo: "1", motivo: MOTIVO })).json).toEqual({ status: "PENDENTE", resposta: null });
    let [a] = await notasDb();
    expect([a.cancelamentoStatus, a.cancelamentoProtocolo]).toEqual(["PENDENTE", null]);
    situar("pn0001", { situacao: "CANCELADO" }); // chegou lá e a prefeitura cancelou
    expect((await acao(n1.id, { acao: "consultar" })).json.status).toBe("CONCLUIDO");
    [a] = await notasDb();
    expect(a.status).toBe("CANCELADO");
  });

  it("fora do prazo: não chama o emissor, aponta a prefeitura e registra o cancelamento feito lá (com protocolo)", async () => {
    const [n1] = await autorizarAsDuas();
    expect((await chamarRota("cancelamento-prazo", "PUT", "/api/fiscal/cancelamento-prazo", { tipo: "DIAS", valor: 2 })).json).toEqual({ tipo: "DIAS", valor: 2 });
    const c = await contexto(n1.id);
    expect(c.json.situacao).toMatchObject({
      pode: true, via: "PREFEITURA", foraDoPrazo: true, regra: "Até 2 dias depois da emissão.",
      motivo: "O prazo da prefeitura para cancelar terminou em 31/10/2026. Agora o cancelamento é pedido no portal de NFS-e dela (em geral, com análise do fiscal).",
    });
    expect((await acao(n1.id, { acao: "cancelar", codigo: "1", motivo: MOTIVO })).json.erro).toMatch(/^O prazo da prefeitura para cancelar terminou/);
    expect(pn.cancelamentos).toEqual([]);
    const r = await acao(n1.id, { acao: "prefeitura", codigo: "1", motivo: MOTIVO, protocolo: "2026/000123", efeitos: ["FATURA"] });
    expect(r.json).toEqual({ status: "CONCLUIDO" });
    expect(pn.cancelamentos).toEqual([]);
    const [a] = await notasDb();
    expect([a.status, a.cancelamentoVia, a.cancelamentoProtocolo, a.eventos.at(-2).mensagem]).toEqual(["CANCELADO", "PREFEITURA", "2026/000123", "Cancelada no portal da prefeitura (registrado no Frivo)"]);
    expect((await medicao()).nfNumero).toBe("1002");
  });

  it("cancelada sem marcar efeito nenhum: a fatura fica como está e os serviços ficam livres para uma nota nova", async () => {
    const [n1] = await autorizarAsDuas();
    await acao(n1.id, { acao: "cancelar", codigo: "1", motivo: MOTIVO });
    expect((await medicao()).nfNumero).toBe("1001, 1002");
    const r = await emitir();
    expect([r.status, r.json?.pendencias ?? null]).toEqual([201, null]);
    expect(pn.envios.at(-1)).toHaveLength(1);
    expect(pn.envios.at(-1)[0].idNotaSubstituida).toBeUndefined();
  });

  it("cidade sem cancelamento pelo emissor: a via é a prefeitura", async () => {
    pn.cidades["5220454"] = { nome: "Senador Canedo", uf: "GO", cancelamento: false };
    const [n1] = await autorizarAsDuas();
    expect((await contexto(n1.id)).json.situacao).toMatchObject({ via: "PREFEITURA", motivo: "A prefeitura de Senador Canedo/GO não permite cancelar pelo emissor: o cancelamento é feito no portal de NFS-e dela." });
  });

  it("substituição: a nota nova sai pela fatura com o id da antiga; autorizada, a antiga fica cancelada e sai da fatura", async () => {
    pn.cidades["5220454"] = { nome: "Senador Canedo", uf: "GO", cancelamento: true, substituicao: true };
    const [n1] = await autorizarAsDuas();
    expect((await contexto(n1.id)).json.situacao.substituir).toBe(true);
    const s = await acao(n1.id, { acao: "substituir", codigo: "1", motivo: MOTIVO });
    expect(s.json).toEqual({ status: "SUBSTITUINDO", href: "/financeiro/faturas/m1?nfse=emitir#nfse" });
    expect((await prisma.notaFiscal.findUnique({ where: { id: n1.id } })).cancelamentoStatus).toBe("SUBSTITUINDO");
    // a emissão pela fatura: só os serviços da nota substituída, com o id dela
    expect((await emitir()).status).toBe(201);
    expect(pn.envios.at(-1)).toHaveLength(1);
    expect(pn.envios.at(-1)[0]).toMatchObject({ idNotaSubstituida: "pn0001" });
    expect(pn.envios.at(-1)[0].codigoMotivoNfseSubstituida).toBeUndefined(); // municipal: sem o código do nacional
    const nova = (await notasDb()).at(-1);
    expect(nova.substituiNotaId).toBe(n1.id);
    // enquanto a nova está com a prefeitura, não dá para desistir
    expect((await acao(n1.id, { acao: "desistir" })).json.erro).toBe("A nota substituta está com a prefeitura. Aguarde a resposta.");
    situar("pn0003", { situacao: "CONCLUIDO", numeroNfse: "1003" });
    await consultar(nova.id);
    const antiga = await prisma.notaFiscal.findUnique({ where: { id: n1.id } });
    expect([antiga.status, antiga.cancelamentoStatus, antiga.cancelamentoVia, antiga.cancelamentoResposta]).toEqual(["CANCELADO", "CONCLUIDO", "SUBSTITUICAO", "Substituída pela NFS-e nº 1003."]);
    const m = await medicao();
    expect([m.status, m.nfs.map((x: any) => x.numero)]).toEqual(["NF_EMITIDA", ["1002", "1003"]]);
    expect((await conta()).status).toBe("A_RECEBER"); // a cobrança é a mesma
    expect(pn.cancelamentos).toEqual([]); // a prefeitura cancela a antiga ao autorizar a nova
  });

  it("substituição desfeita: a nota segue autorizada e os serviços voltam a ficar com ela", async () => {
    pn.cidades["5220454"] = { nome: "Senador Canedo", uf: "GO", cancelamento: true, substituicao: true };
    const [n1] = await autorizarAsDuas();
    await acao(n1.id, { acao: "substituir", codigo: "1", motivo: MOTIVO });
    expect((await acao(n1.id, { acao: "desistir" })).json).toEqual({ status: null });
    expect((await prisma.notaFiscal.findUnique({ where: { id: n1.id } })).cancelamentoStatus).toBeNull();
    expect((await emitir()).status).toBe(409); // nada livre para emitir
  });

  it("conta com boleto ativo: o efeito não é aceito; boleto emitido depois do pedido: a nota cancela e a conta fica, com o porquê", async () => {
    const [n1, n2] = await autorizarAsDuas();
    await prisma.contaReceber.update({ where: { id: "cr1" }, data: { boletoStatus: "EMITIDO" } });
    const c = await contexto(n1.id);
    expect(c.json.efeitos[1]).toMatchObject({ id: "CONTA_RECEBER", disponivel: false, motivo: "A conta tem boleto ativo: cancele o boleto na conta a receber antes." });
    expect((await acao(n1.id, { acao: "cancelar", codigo: "1", motivo: MOTIVO, efeitos: ["CONTA_RECEBER"] })).json.erro).toBe("A conta tem boleto ativo: cancele o boleto na conta a receber antes.");
    expect(pn.cancelamentos).toEqual([]);
    await prisma.contaReceber.update({ where: { id: "cr1" }, data: { boletoStatus: null } });
    pn.situacaoPedido = "PROCESSANDO";
    await acao(n2.id, { acao: "cancelar", codigo: "1", motivo: MOTIVO, efeitos: ["CONTA_RECEBER"] });
    await prisma.contaReceber.update({ where: { id: "cr1" }, data: { boletoStatus: "EMITIDO" } });
    pn.situacaoPedido = "CONCLUIDO";
    await acao(n2.id, { acao: "consultar" });
    const b = (await notasDb())[1];
    expect(b.status).toBe("CANCELADO");
    expect(b.eventos.at(-1).mensagem).toBe("A conta a receber CR-0001 não foi cancelada: A conta tem boleto ativo: cancele o boleto na conta a receber antes.");
    expect((await conta()).status).toBe("A_RECEBER");
  });

  it("conta de mês fechado: a nota cancela, a conta fica e o histórico diz por quê", async () => {
    const [n1] = await autorizarAsDuas();
    await prisma.contaReceber.update({ where: { id: "cr1" }, data: { dataCompetencia: new Date("2026-02-10T12:00:00Z") } });
    await prisma.financeiroFechamento.create({ data: { empresaId: "e1", competencia: "2026-02", acao: "FECHAR", usuarioNome: "Ana" } });
    await acao(n1.id, { acao: "cancelar", codigo: "1", motivo: MOTIVO, efeitos: ["CONTA_RECEBER"] });
    const a = (await notasDb())[0];
    expect(a.status).toBe("CANCELADO");
    expect(a.eventos.at(-1).mensagem).toBe("A conta a receber CR-0001 não foi cancelada: Fevereiro de 2026 está fechado: nada muda nessa competência. Para alterar, reabra em Fechamento do mês.");
    expect((await conta()).status).toBe("A_RECEBER");
  });

  it("Produção fechada nesta fase; permissão própria; nota de outra empresa", async () => {
    const [n1] = await autorizarAsDuas();
    await prisma.notaFiscal.update({ where: { id: n1.id }, data: { ambiente: "PRODUCAO" } });
    expect((await contexto(n1.id)).json.producaoFechada).toBe(true);
    const r = await acao(n1.id, { acao: "cancelar", codigo: "1", motivo: MOTIVO });
    expect([r.status, r.json.erro]).toEqual([409, "O cancelamento em Produção ainda não está liberado: nesta fase, só notas de Homologação."]);
    expect(pn.cancelamentos).toEqual([]);
    // NENHUMA chamada ao PlugNotas de Produção, nem de leitura (o servidor engole a falha: conta o que tentou sair)
    expect((fetch as any).mock.calls.map((c: any[]) => String(c[0])).filter((u: string) => !u.startsWith(BASE))).toEqual([]);
    expect((await prisma.notaFiscal.findUnique({ where: { id: n1.id } })).cancelamentoStatus).toBeNull();
    // Pedido que ficou aberto: a consulta também não sai
    await prisma.notaFiscal.update({ where: { id: n1.id }, data: { cancelamentoStatus: "PENDENTE", cancelamentoProtocolo: "prot-x" } });
    await acao(n1.id, { acao: "consultar" });
    expect((fetch as any).mock.calls.map((c: any[]) => String(c[0])).filter((u: string) => !u.startsWith(BASE))).toEqual([]);
    logar(SO_FISCAL);
    expect((await contexto(n1.id)).status).toBe(403);
    expect((await acao(n1.id, { acao: "cancelar", codigo: "1", motivo: MOTIVO })).status).toBe(403);
    logar(CANCELA, "e2");
    expect((await contexto(n1.id)).status).toBe(404);
    expect((await acao(n1.id, { acao: "consultar" })).status).toBe(404);
  });
});
