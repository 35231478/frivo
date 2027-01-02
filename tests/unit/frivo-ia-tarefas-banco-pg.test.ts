/**
 * Frivo IA, tarefas pelo chat, grupo 4 (banco, boleto, nota e contador), no PostgreSQL real. Uma prova por tarefa de
 * docs/frivo-ia/tarefas-pelo-chat.csv, com as três falas (escritório, erro de digitação e voz):
 *  1. a fala entra pelo chat com o modelo simulado; o texto e o cartão são conferidos contra o banco;
 *  2. antes do Confirmar nada grava e nada sai: nem boleto, nem nota, nem e-mail;
 *  3. o Confirmar grava pela rota da tela, e o banco é conferido depois.
 * O Banco Inter, o PlugNotas e o provedor de e-mail são simulados: nenhuma chamada sai do computador.
 *   PG_TESTE_URL="postgresql://…" npx vitest run tests/unit/frivo-ia-tarefas-banco-pg
 */
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { PRESETS, type Permissoes } from "@/lib/permissoes";
import type { PropostaIA } from "@/lib/ia/proposta";
import { AGORA, PESSOAS, ctxDe, semear, type Persona } from "./helpers/prova-ia/semente";
import { semearFinanceiro } from "./helpers/prova-ia/semente-financeiro";
import { semearBanco } from "./helpers/prova-ia/semente-banco";
import { criptografar } from "@/lib/crypto";
import { MSG_SEM_CLIENTE } from "@/lib/financeiro/sem-cliente";
import { modeloSimulado } from "./helpers/prova-ia/modelo-simulado";
import { ler, numero, tarefasDoCsv, trecho } from "./helpers/prova-ia/falas";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_ia_tarefas_banco_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
vi.setConfig({ testTimeout: 60_000, hookTimeout: 180_000 });

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: () => {} }));
// O banco: o boleto emitido fica nesta lista; nada vai ao Inter
const inter = vi.hoisted(() => ({ ativo: true, falha: null as string | null, emitidos: [] as any[] }));
vi.mock("@/lib/inter-api", async (orig) => ({
  ...(await orig<typeof import("@/lib/inter-api")>()),
  carregarConfigInter: vi.fn(async () => ({ ativo: inter.ativo, config: inter.ativo ? {} : null })),
  emitirBoletoInter: vi.fn(async (_e: string, d: any) => {
    if (inter.falha) throw new Error(inter.falha);
    inter.emitidos.push(d);
    const n = inter.emitidos.length;
    return { codigoSolicitacao: `cs-${n}`, nossoNumero: `nn-${n}`, codigoBarras: `0779${n}`, linhaDigitavel: `0779 ${n}` };
  }),
  consultarBoletoInter: vi.fn(async () => ({})),
  baixarPdfBoletoInter: vi.fn(async () => Buffer.from("%PDF-1.4 boleto").toString("base64")),
}));
// O e-mail: as mensagens entregues ao provedor
const correio = vi.hoisted(() => ({ enviados: [] as any[], falha: null as string | null }));
vi.mock("resend", () => ({ Resend: class { emails = { send: async (m: any) => { if (correio.falha) return { error: { message: correio.falha } }; correio.enviados.push(m); return { data: { id: "1" } }; } }; } }));
// O PlugNotas (homologação): as notas enviadas
const pn = vi.hoisted(() => ({ envios: [] as any[] }));
const resposta = (status: number, corpo: unknown) => new Response(JSON.stringify(corpo), { status, headers: { "Content-Type": "application/json" } });
async function fetchFalso(entrada: string | URL, init?: RequestInit) {
  const url = String(entrada);
  if (url.startsWith("https://viacep.com.br/")) return resposta(200, { ibge: "5220454", localidade: "Senador Canedo", uf: "GO" });
  if ((init?.method ?? "GET") === "POST" && url.endsWith("/nfse")) {
    const corpo = JSON.parse(String(init!.body));
    pn.envios.push(...corpo);
    return resposta(200, { documents: corpo.map((n: any, i: number) => ({ idIntegracao: n.idIntegracao, prestador: n.prestador.cpfCnpj, id: `pn-${i}` })), message: "Nota(as) em processamento", protocol: "prot-1" });
  }
  return resposta(404, { error: { message: "rota desconhecida" } });
}

const limpa = (s: string) => s.replace(/\u00a0/g, " ");
const HOJE = "2026-12-15";
const dia = (d: Date | null) => d?.toISOString().slice(0, 10) ?? null;

describe.skipIf(!URL_PG)("Frivo IA, tarefas pelo chat: banco, boleto, nota e contador (PostgreSQL real)", () => {
  let prisma: any;
  const segredoAntes = process.env.AUTH_SECRET;
  const TAREFAS = new Map(tarefasDoCsv().map((x) => [x.numero, x]));

  const entrar = (p: Persona, permissoes: Permissoes = PESSOAS[p].permissoes, empresaId = "e1", id = PESSOAS[p].usuarioId) => {
    sessao.atual = { user: { id, name: PESSOAS[p].nome, email: "x@x.exemplo", empresaId, role: PESSOAS[p].role, permissoes } };
  };
  /** Tudo o que estas tarefas podem gravar, e o que sairia para fora */
  const foto = async () => JSON.stringify([
    await Promise.all(["contaPagar", "contaReceber", "pagamentoContaPagar", "contaReceberRecebimento", "transferenciaConta", "extratoItem", "conciliacao", "notaFiscal", "emailLog", "contaPagarAnexo", "contaReceberAnexo"]
      .map((t) => prisma[t].findMany({ orderBy: { id: "asc" } }))),
    inter.emitidos, correio.enviados, pn.envios,
  ]);
  async function perguntar(pergunta: string, ferramenta: string, entrada: Record<string, unknown>, quem: Persona = "financeiro", ctx = ctxDe(quem), antes: string[] = []) {
    const { responderPergunta } = await import("@/lib/ia/assistente");
    const { cliente, pedidos } = modeloSimulado([{ ferramenta, entrada }]);
    const r = await responderPergunta({ pergunta, ctx, cliente, historico: antes.map((texto) => ({ papel: "usuario" as const, texto })) });
    return { ...r, texto: limpa(r.resposta), pedidos };
  }
  async function confirmar(token: string, arquivo?: { dataUrl: string; nome: string }) {
    const mod = await import("@/app/api/ia/acoes/route");
    const res = await mod.POST(new NextRequest("http://localhost/api/ia/acoes", { method: "POST", body: JSON.stringify({ token, ...(arquivo && { comprovante: arquivo.dataUrl, arquivoNome: arquivo.nome }) }), headers: { "content-type": "application/json" } }));
    const json = await res.json().catch(() => null);
    return { status: res.status, json, texto: limpa(json?.feito?.texto ?? json?.erro ?? json?.error ?? "") };
  }
  /** As três falas têm de dar no MESMO cartão, sem gravar nada. Devolve o cartão da última, para confirmar */
  async function preparar(tarefa: string, ferramenta: string, entrada: (fala: string) => Record<string, unknown>, titulo: string, quem: Persona = "financeiro"): Promise<PropostaIA> {
    const antes = await foto();
    let ultima: PropostaIA | null = null;
    for (const f of TAREFAS.get(tarefa)!.falas) {
      const r = await perguntar(f.texto, ferramenta, entrada(f.texto), quem);
      expect(r.texto, `${f.jeito}: ${f.texto}`).toBe(`Preparei: ${titulo}. O cartão está abaixo para conferir e confirmar.`);
      expect(r.propostas).toHaveLength(1);
      const p = r.propostas![0];
      // O selo não vai para o modelo, e nada de outra empresa aparece
      expect(JSON.stringify(r.pedidos)).not.toContain(p.token);
      expect(JSON.stringify(r)).not.toContain("SIGILOSO");
      if (ultima) expect(p.linhas, f.jeito).toEqual(ultima.linhas);
      ultima = p;
    }
    expect(await foto()).toBe(antes);
    return { ...ultima!, linhas: ultima!.linhas.map(limpa), avisos: ultima!.avisos.map(limpa) };
  }
  const pagar = (id: string) => prisma.contaPagar.findUnique({ where: { id }, include: { pagamentos: { where: { estornadoEm: null } } } });
  const receber = (id: string) => prisma.contaReceber.findUnique({ where: { id }, include: { recebimentos: { where: { estornadoEm: null } } } });

  beforeAll(async () => {
    process.env.AUTH_SECRET = "segredo-de-teste";
    vi.stubEnv("NEXTAUTH_URL", "http://localhost");
    vi.stubEnv("ENCRYPTION_KEY", "chave-de-teste");
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    prisma = (await import("@/lib/prisma")).prisma;
    await import("@/app/api/ia/acoes/route");
  });
  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: AGORA });
    await prisma.$executeRawUnsafe(`TRUNCATE "${SCHEMA}".empresas CASCADE`);
    await semear(prisma);
    await semearFinanceiro(prisma);
    await semearBanco(prisma, { chaveEmail: criptografar("chave-ficticia") });
    vi.stubGlobal("fetch", vi.fn(fetchFalso));
    vi.stubEnv("PLUGNOTAS_API_TOKEN", "token-de-teste");
    vi.stubEnv("PLUGNOTAS_API_URL", "");
    inter.ativo = true; inter.falha = null; inter.emitidos = []; correio.enviados = []; correio.falha = null; pn.envios = [];
    entrar("financeiro");
  });
  afterEach(() => { vi.unstubAllGlobals(); });
  afterAll(async () => {
    vi.unstubAllEnvs();
    vi.useRealTimers();
    if (segredoAntes === undefined) delete process.env.AUTH_SECRET; else process.env.AUTH_SECRET = segredoAntes;
    await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`).catch(() => {});
    await prisma?.$disconnect();
  });

  const OFX = (linhas: [string, string, string, string][]) => ({
    nome: "itau-dezembro.ofx",
    dataUrl: `data:application/x-ofx;base64,${Buffer.from(`OFXHEADER:100\nDATA:OFXSGML\n<OFX><BANKMSGSRSV1><STMTTRNRS><STMTRS><BANKTRANLIST><DTSTART>20261201<DTEND>20261214\n${linhas.map(([id, d, v, m]) => `<STMTTRN><TRNTYPE>OTHER<DTPOSTED>${d}<TRNAMT>${v}<FITID>${id}<MEMO>${m}`).join("\n")}\n</BANKTRANLIST></STMTRS></STMTTRNRS></BANKMSGSRSV1></OFX>`).toString("base64")}`,
  });
  const item = (id: string) => prisma.extratoItem.findUnique({ where: { id }, include: { conciliacoes: { where: { desfeitaEm: null } } } });

  it("11: transferência entre contas da empresa, com o saldo de cada uma", async () => {
    const p = await preparar("11", "preparar_transferencia", (f) => ({ valor: numero(f, /(\d+)/), de: trecho(f, /do (\w+) (?:pro|para)/), para: trecho(f, /(?:pro|para o) (\w+)$/) }), "Transferência entre contas");
    expect(p.linhas).toEqual(["De: Itaú movimento, saldo R$ 5.000,00", "Para: Caixa, saldo R$ 0,00", "Valor: R$ 2.000,00", "Data: 15/12/2026", "Registra no Frivo. O dinheiro sai pelo aplicativo do banco."]);
    const r = await confirmar(p.token);
    expect([r.status, r.texto]).toEqual([200, "Transferência de R$ 2.000,00 registrada, de Itaú movimento para Caixa."]);
    const [tr] = await prisma.transferenciaConta.findMany({ where: { empresaId: "e1" } });
    expect([tr.contaOrigemId, tr.contaDestinoId, Number(tr.valor), dia(tr.data)]).toEqual(["b2", "b3", 2000, HOJE]);
    expect((await confirmar(p.token)).status).toBe(409);
    expect(await prisma.transferenciaConta.count()).toBe(1);
    // Saldo que não chega: o cartão avisa
    const neg = await perguntar("passa 9000 do Itaú pro Caixa", "preparar_transferencia", { valor: 9000, de: "Itaú", para: "Caixa" });
    expect(neg.propostas![0].avisos.map(limpa)).toEqual(["O saldo de Itaú movimento fica negativo: -R$ 6.000,00."]);
  });

  it("12: importa o extrato, com o arquivo escolhido no cartão", async () => {
    const p = await preparar("12", "preparar_extrato", (f) => ({ acao: "importar", contaBancaria: trecho(f, /do (\w+)$/) }), "Importar extrato");
    expect([p.comprovante, p.arquivo]).toEqual(["obrigatorio", "ofx"]);
    expect(p.linhas).toEqual(["Conta: Itaú movimento", "Última importação: nenhuma", "Arquivo: OFX, baixado no aplicativo do banco", "O que a conta já tem não entra de novo"]);
    // Sem o arquivo, ou com uma imagem, nada entra
    expect((await confirmar(p.token)).status).toBe(400);
    const outro = await perguntar("importa o extrato do Itaú", "preparar_extrato", { acao: "importar", contaBancaria: "Itaú" });
    expect((await confirmar(outro.propostas![0].token, { nome: "a.png", dataUrl: "data:image/png;base64,iVBORw0KGgo=" })).texto).toBe("Este cartão não aceita esse arquivo.");
    expect(await prisma.extratoItem.count({ where: { contaBancariaId: "b2" } })).toBe(0);
    const novo = await perguntar("importa o extrato do Itaú", "preparar_extrato", { acao: "importar", contaBancaria: "Itaú" });
    const r = await confirmar(novo.propostas![0].token, OFX([["I1", "20261203", "300.00", "PIX RECEBIDO"], ["I2", "20261209", "-90.00", "PAGTO FORNECEDOR"]]));
    expect([r.status, r.texto]).toEqual([200, "Extrato de Itaú movimento importado: 2 lançamentos novos, de 01/12/2026 a 14/12/2026."]);
    expect((await prisma.extratoItem.findMany({ where: { contaBancariaId: "b2" }, orderBy: { data: "asc" } })).map((i: any) => [dia(i.data), Number(i.valor), i.situacao])).toEqual([["2026-12-03", 300, "PENDENTE"], ["2026-12-09", -90, "PENDENTE"]]);
  });

  it("13: concilia a linha pelo valor, com a conta que o Frivo achou", async () => {
    const p = await preparar("13", "preparar_extrato", (f) => ({ acao: "conciliar", valor: numero(f, /linha de (\d+)/) }), "Conciliar");
    expect(p.linhas).toEqual([
      "Banco: saída de R$ 1.250,00 em 11/12/2026, PIX ENVIADO POLAR PECAS", "Conta financeira: Inter PJ",
      "Frivo: CP-p1, Refrigeração Polar Peças, R$ 1.250,00, vence 10/12/2026", "Ao conciliar: pago em 11/12/2026",
    ]);
    const r = await confirmar(p.token);
    expect([r.status, r.texto]).toEqual([200, "Lançamento do banco conciliado."]);
    const [i, c] = [await item("x1250"), await pagar("p1")];
    expect([i.situacao, i.conciliacoes[0].pagamentoId, c.status, Number(c.saldoRestante), dia(c.pagamentos[0].dataPagamento)]).toEqual(["CONCILIADO", c.pagamentos[0].id, "PAGO_TOTAL", 0, "2026-12-11"]);
    expect((await perguntar("concilia a linha de 77 do extrato", "preparar_extrato", { acao: "conciliar", valor: 77 })).texto).toMatch(/^Não deu para preparar: Nenhum lançamento do banco de R\$ 77,00 pendente de conciliação\./);
  });

  it("14: concilia tudo que tem sugestão; o que não tem continua pendente", async () => {
    const p = await preparar("14", "preparar_extrato", () => ({ acao: "conciliar_tudo" }), "Conciliar 2 lançamentos");
    expect(p.linhas).toEqual([
      "Saída de R$ 1.250,00 em 11/12/2026: CP-p1, Refrigeração Polar Peças, R$ 1.250,00, vence 10/12/2026",
      "Entrada de R$ 1.200,00 em 14/12/2026: CR-r5, Escola Horizonte, R$ 1.200,00, vence 15/12/2026",
    ]);
    expect(p.avisos).toEqual(["2 contas em aberto recebem a baixa na data do banco.", "1 lançamento do banco continua pendente, sem sugestão."]);
    const r = await confirmar(p.token);
    expect([r.status, r.texto]).toEqual([200, "2 lançamentos conciliados."]);
    expect([(await item("x1250")).situacao, (await item("x1200")).situacao, (await item("x35")).situacao]).toEqual(["CONCILIADO", "CONCILIADO", "PENDENTE"]);
    expect([(await receber("r5")).status, (await receber("r8")).status, (await pagar("p1")).status]).toEqual(["RECEBIDO", "A_RECEBER", "PAGO_TOTAL"]);
  });

  it("15: a tarifa que só está no extrato vira despesa paga e conciliada", async () => {
    const p = await preparar("15", "preparar_extrato", (f) => ({ acao: "lancar", valor: numero(f, /de (\d+)/), descricao: "Tarifa bancária" }), "Nova despesa do extrato");
    expect(p.linhas).toEqual([
      "Banco: saída de R$ 35,00 em 10/12/2026, TARIFA PACOTE DE SERVICOS", "Descrição: Tarifa bancária", "Categoria: Tarifas bancárias (pelo nome)",
      "Conta de pagamento: Inter PJ", "Já paga em 10/12/2026 e conciliada",
    ]);
    const r = await confirmar(p.token);
    const nova = await prisma.contaPagar.findFirst({ where: { empresaId: "e1", descricao: "Tarifa bancária" }, include: { pagamentos: true } });
    expect([r.status, r.texto]).toEqual([200, `Despesa ${nova.numero} de R$ 35,00 lançada, paga e conciliada.`]);
    expect([nova.status, nova.categoriaId, Number(nova.valorPago), dia(nova.pagamentos[0].dataPagamento), (await item("x35")).conciliacoes[0].pagamentoId]).toEqual(["PAGO_TOTAL", "k-tar", 35, "2026-12-10", nova.pagamentos[0].id]);
    // O que já existe no Frivo é conciliado, não lançado de novo
    expect((await perguntar("cria a despesa de 1250 do extrato", "preparar_extrato", { acao: "lancar", valor: 1250 })).texto).toContain("Já existe no Frivo: CP-p1");
  });

  it("16: concilia a entrada com a conta do cliente citado", async () => {
    const p = await preparar("16", "preparar_extrato", (f) => ({ acao: "conciliar", sentido: "ENTRADA", valor: numero(f, /entrada de (\d+)/), quem: trecho(f, /conta da (.+)$/) }), "Conciliar");
    expect(p.linhas).toEqual([
      "Banco: entrada de R$ 1.200,00 em 14/12/2026, PIX RECEBIDO ESCOLA HORIZONTE", "Conta financeira: Inter PJ",
      "Frivo: CR-r5, Escola Horizonte, R$ 1.200,00, vence 15/12/2026", "Ao conciliar: recebido em 14/12/2026",
    ]);
    // Cliente sem conta nesse valor: diz o que tem, sem conciliar com outro
    const x = await perguntar("concilia a entrada de 1200 com a Padaria", "preparar_extrato", { acao: "conciliar", valor: 1200, quem: "Padaria São João" });
    expect(x.propostas ?? []).toEqual([]);
    expect(x.texto).toContain("tem o valor do banco. Mais perto: CR-r3, Padaria São João, R$ 450,00, vence 01/12/2026; CR-r9, Padaria São João, R$ 450,00, em 06/11/2026.");
    const r = await confirmar(p.token);
    expect(r.status, r.texto).toBe(200);
    const c = await receber("r5");
    expect([c.status, Number(c.valorRecebido), dia(c.recebimentos[0].data), (await item("x1200")).conciliacoes[0].recebimentoId]).toEqual(["RECEBIDO", 1200, "2026-12-14", c.recebimentos[0].id]);
  });

  it("17: desfaz a conciliação e mantém o pagamento", async () => {
    const p = await preparar("17", "preparar_extrato", (f) => ({ acao: "desfazer", valor: numero(f, /linha de (\d+)/) }), "Desfazer conciliação");
    expect(p.linhas.slice(0, 3)).toEqual(["Banco: saída de R$ 380,00 em 05/12/2026, COMPRA POSTO SHELL", "Conta financeira: Inter PJ", expect.stringContaining("Frivo: CP-p5")]);
    const r = await confirmar(p.token);
    expect([r.status, r.texto]).toEqual([200, "Conciliação de R$ 380,00 desfeita. O lançamento do banco voltou para as pendentes."]);
    expect([(await item("x380")).situacao, (await item("x380")).conciliacoes.length, (await pagar("p5")).status, (await pagar("p5")).pagamentos.length]).toEqual(["PENDENTE", 0, "PAGO_TOTAL", 1]);
  });

  it("18: emite a NFS-e da fatura da conta, em homologação", async () => {
    const p = await preparar("18", "preparar_nota", (f) => ({ conta: trecho(f, /conta (.+)$/) }), "Emitir NFS-e");
    expect(p.linhas).toEqual([
      "Cliente: Escola Horizonte, 55.666.777/0001-81", "Fatura 2026-0012, conta CR-r5", expect.stringMatching(/^Serviço: .*140101.*, R\$ 1\.200,00, ISS 5%$/),
      "Total: R$ 1.200,00", expect.stringMatching(/^Ambiente: Homologação/),
    ]);
    const r = await confirmar(p.token);
    expect([r.status, r.texto]).toEqual([200, "NFS-e enviada para autorização, R$ 1.200,00. A situação aparece na fatura."]);
    const notas = await prisma.notaFiscal.findMany({ where: { empresaId: "e1" } });
    expect([notas.length, notas[0].medicaoId, notas[0].status, notas[0].ambiente, pn.envios.length]).toEqual([1, "med5", "PROCESSANDO", "HOMOLOGACAO", 1]);
    expect(correio.enviados).toEqual([]);
    expect((await perguntar("emite a nota da CR-r5", "preparar_nota", { conta: "CR-r5" })).texto).toBe("Não deu para preparar: Os serviços da CR-r5 já estão em nota.");
    expect((await perguntar("emite a nota da CR-r7", "preparar_nota", { conta: "CR-r7" })).texto).toBe("Não deu para preparar: A CR-r7 não tem fatura. A nota é emitida pela fatura da OS ou do contrato.");
  });
  it("18: a fatura mudou depois do cartão: a nota não sai", async () => {
    const a = await perguntar("emite a nota da conta CR-r5", "preparar_nota", { conta: "CR-r5" });
    await prisma.medicaoItem.updateMany({ where: { medicaoId: "med5" }, data: { valorUnitario: 1500, valorTotal: 1500 } });
    const r = await confirmar(a.propostas![0].token);
    expect([r.status, r.texto]).toEqual([409, "A fatura da CR-r5 mudou depois que o cartão foi preparado. Peça de novo no chat."]);
    expect(pn.envios).toEqual([]);
  });

  it("20: emite o boleto e envia ao cliente, uma vez só", async () => {
    const entrada = (f: string) => ({ conta: trecho(f, /da (cr[- ]r7)/), quem: trecho(f, /(?:pro|para o) (\w+)$/), enviar: true });
    const p = await preparar("20", "preparar_boleto", entrada, "Emitir boleto e enviar");
    expect(p.linhas).toEqual(["Conta: CR-r7, Hospital Santa Clara", "Valor: R$ 3.200,00", "Vencimento: 28/12/2026", "Banco: Banco Inter", "E-mail: financeiro@santaclara.exemplo"]);
    const r = await confirmar(p.token);
    expect([r.status, r.texto]).toEqual([200, "Boleto da CR-r7 emitido, R$ 3.200,00, vencimento 28/12/2026. E-mail enviado para financeiro@santaclara.exemplo."]);
    const c = await receber("r7");
    expect([c.boletoStatus, c.boletoId, inter.emitidos.length, correio.enviados.map((m) => m.to)]).toEqual(["EMITIDO", "cs-1", 1, ["financeiro@santaclara.exemplo"]]);
  });
  it("20: com o envio automático ligado, o e-mail sai uma vez; falhou, o texto diz que não saiu", async () => {
    await prisma.emailConfig.update({ where: { empresaId: "e1" }, data: { notifBoletoEmitido: true } });
    const a = await perguntar("gera o boleto da CR-r7", "preparar_boleto", { conta: "CR-r7" });
    expect(a.propostas![0].linhas.map(limpa)).toContain("E-mail: financeiro@santaclara.exemplo");
    expect((await confirmar(a.propostas![0].token)).texto).toMatch(/E-mail enviado para financeiro@santaclara\.exemplo\.$/);
    expect(correio.enviados).toHaveLength(1);
    correio.falha = "caixa cheia";
    await prisma.contaReceber.update({ where: { id: "r6" }, data: { clienteId: "c1" } });
    const b = await perguntar("gera o boleto da CR-r6", "preparar_boleto", { conta: "CR-r6" });
    expect((await confirmar(b.propostas![0].token)).texto).toBe("Boleto da CR-r6 emitido, R$ 980,00, vencimento 18/12/2026. O e-mail não saiu: caixa cheia");
  });
  it("20: cadastro incompleto, conta vencida, banco desligado e recusa do banco", async () => {
    const texto = async (fala: string, e: Record<string, unknown>) => { const r = await perguntar(fala, "preparar_boleto", e); expect(r.propostas ?? []).toEqual([]); return r.texto; };
    expect(await texto("gera o boleto da CR-r6", { conta: "CR-r6" })).toMatch(/CEP/);
    expect(await texto("gera o boleto da CR-r1", { conta: "CR-r1" })).toBe("Para preparar, falta o novo vencimento do boleto: a CR-r1 venceu em 10/11/2026. Pode informar?");
    expect(await texto("manda de novo o boleto da CR-r7", { conta: "CR-r7", reenviar: true })).toBe("Não deu para preparar: A CR-r7 não tem boleto emitido.");
    const a = await perguntar("gera o boleto da CR-r7", "preparar_boleto", { conta: "CR-r7" });
    inter.falha = "Pagador recusado pelo banco.";
    const r = await confirmar(a.propostas![0].token);
    expect(r.status).toBeGreaterThanOrEqual(400);
    expect(r.texto).toContain("Pagador recusado pelo banco.");
    expect((await receber("r7")).boletoStatus).not.toBe("EMITIDO");
    inter.ativo = false; inter.falha = null;
    expect(await texto("gera o boleto da CR-r7", { conta: "CR-r7" })).toContain("Banco Inter");
  });

  it("20 e 23: conta sem cliente não tem boleto nem acordo", async () => {
    await prisma.contaReceber.update({ where: { id: "r6" }, data: { clienteId: null } });
    const b = await perguntar("gera o boleto da CR-r6", "preparar_boleto", { conta: "CR-r6" });
    expect([b.propostas ?? [], b.texto]).toEqual([[], `Não deu para preparar: CR-r6: ${MSG_SEM_CLIENTE}`]);
    const a = await perguntar("renegocia a CR-r6 em 2x", "preparar_acordo", { contas: ["CR-r6"], vezes: 2, primeiro: "2027-01-10" }, "dono");
    expect([a.propostas ?? [], a.texto]).toEqual([[], `Não deu para preparar: CR-r6: ${MSG_SEM_CLIENTE}`]);
  });

  it("21: manda de novo o boleto que já existe, sem emitir outro", async () => {
    await prisma.contaReceber.update({ where: { id: "r7" }, data: { boletoStatus: "EMITIDO", boletoId: "cs-9", boletoVencimento: new Date("2026-12-28T00:00:00Z"), boletoLinhaDigitavel: "0779 9", formaPagamento: "BOLETO" } });
    const p = await preparar("21", "preparar_boleto", (f) => ({ conta: trecho(f, /da (cr[- ]r7)/), reenviar: true }), "Enviar boleto por e-mail");
    expect(p.linhas).toEqual(["Conta: CR-r7, Hospital Santa Clara", "Valor: R$ 3.200,00", "Vencimento do boleto: 28/12/2026", "Para: financeiro@santaclara.exemplo"]);
    const r = await confirmar(p.token);
    expect([r.status, r.texto]).toEqual([200, "Boleto da CR-r7 enviado para financeiro@santaclara.exemplo."]);
    expect([inter.emitidos.length, correio.enviados.length]).toEqual([0, 1]);
  });

  it("23: acordo das contas vencidas do cliente em 4 vezes", async () => {
    entrar("dono");
    const p = await preparar("23", "preparar_acordo", (f) => ({ quem: trecho(f, /o (\w+) quer/), vezes: numero(f, /em (\d+) ?(?:x|vezes)/), primeiro: "2027-01-10" }), "Renegociar", "dono");
    expect(p.linhas).toEqual([
      "Cliente: Hospital Santa Clara", "CR-r1: R$ 3.200,00, venceu em 10/11/2026", "CR-r2: R$ 1.000,00, venceu em 05/12/2026", "Total do acordo: R$ 4.200,00",
      "Parcelas: 4, R$ 1.050,00 em 10/01/2027; R$ 1.050,00 em 10/02/2027; R$ 1.050,00 em 10/03/2027; R$ 1.050,00 em 10/04/2027",
      "As contas de hoje ficam como renegociadas, e uma conta nova é criada",
    ]);
    const r = await confirmar(p.token);
    const nova = await prisma.contaReceber.findFirst({ where: { empresaId: "e1", clienteId: "c1", status: "PARCELADO" } });
    const parcelas = await prisma.contaReceber.findMany({ where: { lancamentoId: nova.id }, orderBy: { parcelaNumero: "asc" } });
    expect(r.status, r.texto).toBe(200);
    expect(r.texto).toBe(`Acordo lançado na ${nova.numero}, R$ 4.200,00 em 4 parcelas.`);
    expect([Number(nova.valor), parcelas.map((x: any) => [Number(x.valor), dia(x.dataVencimento)])]).toEqual([4200, [[1050, "2027-01-10"], [1050, "2027-02-10"], [1050, "2027-03-10"], [1050, "2027-04-10"]]]);
    expect([(await receber("r1")).status, (await receber("r2")).status, (await receber("r7")).status]).toEqual(["RENEGOCIADO", "RENEGOCIADO", "A_RECEBER"]);
    // Juros que ninguém digitou não entram; quem não tem a permissão nem recebe a ferramenta
    const j = await perguntar("o hospital quer pagar os atrasados em 2x a partir de 10/01", "preparar_acordo", { quem: "hospital", vezes: 2, primeiro: "2027-01-10", juros: 300 }, "dono");
    expect(j.propostas ?? []).toEqual([]);
  });

  it("25: troca a conta de onde sai o pagamento de três contas", async () => {
    const p = await preparar("25", "preparar_mudanca_conta", (f) => ({ acao: "trocar_banco", lado: "pagar", contas: ler(f).match(/cp[- ]p\d/g), contaBancaria: trecho(f, /pelo (\w+)$/) }), "Alterar conta de 3 lançamentos");
    expect(p.linhas).toEqual([
      "CP-p1, Refrigeração Polar Peças, R$ 1.250,00: Itaú movimento (antes: Inter PJ)", "CP-p2, Enel Energia, R$ 640,00: Itaú movimento (antes: Inter PJ)", "CP-p3, Aluguel do galpão, R$ 4.500,00: Itaú movimento (antes: sem conta)",
      "Conta de pagamento: Itaú movimento",
    ]);
    const r = await confirmar(p.token);
    expect([r.status, r.texto]).toEqual([200, "Conta de 3 lançamentos alterada para Itaú movimento."]);
    expect((await prisma.contaPagar.findMany({ where: { id: { in: ["p1", "p2", "p3", "p4"] } }, orderBy: { id: "asc" } })).map((c: any) => [c.contaBancariaId, c.status])).toEqual([["b2", "VENCIDO"], ["b2", "PENDENTE"], ["b2", "PENDENTE"], ["b1", "PAGO_PARCIAL"]]);
  });

  it("26: anexa o comprovante na conta, em PDF ou imagem", async () => {
    const p = await preparar("26", "preparar_mudanca_conta", (f) => ({ acao: "anexar", lado: "pagar", quem: trecho(f, /conta da (\w+)$/) }), "Anexar comprovante");
    expect([p.comprovante, p.arquivo]).toEqual(["obrigatorio", "documento"]);
    expect(p.linhas).toEqual(["Conta: CP-p2, Enel Energia", "Valor: R$ 640,00", "Vencimento: 15/12/2026", "Arquivo: PDF ou imagem"]);
    expect((await confirmar(p.token)).texto).toBe("Anexe o arquivo no cartão antes de confirmar.");
    const b = await perguntar("anexa esse comprovante na conta da Enel", "preparar_mudanca_conta", { acao: "anexar", lado: "pagar", quem: "Enel" });
    const r = await confirmar(b.propostas![0].token, { nome: "comprovante-enel.pdf", dataUrl: `data:application/pdf;base64,${Buffer.from("%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF").toString("base64")}` });
    expect([r.status, r.texto]).toEqual([200, "Comprovante anexado na CP-p2."]);
    expect((await prisma.contaPagarAnexo.findMany({})).map((x: any) => [x.contaPagarId, x.nome])).toEqual([["p2", "comprovante-enel.pdf"]]);
    // Conta já paga, sem outra em aberto: o comprovante vai nela
    const pg = await perguntar("anexa o comprovante na conta do Posto Shell", "preparar_mudanca_conta", { acao: "anexar", lado: "pagar", quem: "Posto Shell" });
    expect(pg.propostas![0].linhas[0]).toBe("Conta: CP-p5, Posto Shell");
  });

  it("28: copia a conta para o mês que vem", async () => {
    const p = await preparar("28", "preparar_mudanca_conta", (f) => ({ acao: "copiar", lado: "pagar", quem: trecho(f, /conta do (\w+) /), mes: "2027-01" }), "Nova despesa, copiada");
    expect(p.linhas).toEqual([
      "Copiada de: CP-p8, Contador Almeida, R$ 900,00, vence 10/12/2026", "Fornecedor: Contador Almeida", "Descrição: Honorários do mês", "Valor: R$ 900,00", "Vencimento: 10/01/2027",
      "Categoria: Peças e materiais", "Conta de pagamento: Inter PJ", "Forma: Pix",
    ]);
    const r = await confirmar(p.token);
    const nova = await prisma.contaPagar.findFirst({ where: { empresaId: "e1", descricao: "Honorários do mês", id: { not: "p8" } } });
    expect(r.status, r.texto).toBe(200);
    expect([Number(nova.valorTotal), dia(nova.dataVencimento), dia(nova.dataCompetencia), nova.categoriaId, nova.status, Number(nova.valorPago)]).toEqual([900, "2027-01-10", "2027-01-01", "k-pecas", "PENDENTE", 0]);
    // Pedido de novo: o cartão avisa que já existe
    const de_novo = await perguntar("copia a conta do contador pro mês que vem", "preparar_mudanca_conta", { acao: "copiar", lado: "pagar", contas: ["CP-p8"], mes: "2027-01" });
    expect(de_novo.propostas![0].linhas[0]).toContain("CP-p8");
  });

  it("29: exclui as contas lançadas em dobro, com o motivo dito", async () => {
    const p = await preparar("29", "preparar_mudanca_conta", (f) => ({ acao: "excluir", lado: "pagar", contas: ler(f).match(/cp[- ]p\d/g), motivo: trecho(f, /(lancei em dobro)/) }), "Excluir 2 contas");
    expect(p.linhas).toEqual([
      "CP-p3, Aluguel do galpão, R$ 4.500,00, vence 20/12/2026", "CP-p6, Escritório de contabilidade, R$ 900,00, vence 10/01/2027", "Total: R$ 5.400,00", "Motivo: lancei em dobro",
      "Saem do que falta pagar e ficam como canceladas, com o motivo",
    ]);
    const r = await confirmar(p.token);
    expect([r.status, r.texto]).toEqual([200, "2 contas excluídas: CP-p3, CP-p6."]);
    expect([(await pagar("p3")).status, (await pagar("p6")).status, (await pagar("p1")).status]).toEqual(["CANCELADO", "CANCELADO", "VENCIDO"]);
    expect((await perguntar("exclui a CP-p1", "preparar_mudanca_conta", { acao: "excluir", lado: "pagar", contas: ["CP-p1"] })).texto).toBe("Para preparar, falta o motivo da exclusão da CP-p1. Pode informar?");
    // Conta com pagamento não se exclui pelo chat
    expect((await perguntar("exclui a CP-p5, lancei errado", "preparar_mudanca_conta", { acao: "excluir", lado: "pagar", contas: ["CP-p5"], motivo: "lancei errado" })).propostas ?? []).toEqual([]);
  });

  it("30: manda o mês ao contador, só com a confirmação", async () => {
    entrar("dono");
    const p = await preparar("30", "preparar_contador", () => ({ mes: "2026-11" }), "Enviar o mês ao contador", "dono");
    expect(p.linhas).toEqual(["Mês: novembro de 2026", "Para: Renata Lima, renata@contabil.exemplo", "Vai: notas, contas a pagar e a receber, extratos, comprovantes e DRE"]);
    const r = await confirmar(p.token);
    expect([r.status, r.texto]).toEqual([200, "Pacote de novembro de 2026 enviado para renata@contabil.exemplo."]);
    expect(correio.enviados.map((m) => [m.to, m.attachments?.length > 0])).toEqual([["renata@contabil.exemplo", true]]);
    // O financeiro não manda o mês: a tela também não deixa
    entrar("financeiro");
    const f = await perguntar(TAREFAS.get("30")!.falas[0].texto, "preparar_contador", { mes: "2026-11" });
    expect(f.propostas ?? []).toEqual([]);
    expect(correio.enviados).toHaveLength(1);
  });

  describe("permissão e empresa", () => {
    const NOVAS = ["preparar_transferencia", "preparar_extrato", "preparar_boleto", "preparar_nota", "preparar_acordo", "preparar_lembrete", "preparar_mudanca_conta", "preparar_contador"];
    it("cada perfil recebe só o que a tela dele faz; o técnico, nada", async () => {
      const { ferramentasDisponiveis } = await import("@/lib/ia/ferramentas");
      const tem = (p: Persona) => ferramentasDisponiveis(ctxDe(p)).map((f: any) => f.nome).filter((n: string) => NOVAS.includes(n));
      expect(tem("dono")).toEqual(NOVAS);
      expect(tem("financeiro")).toEqual(NOVAS.filter((n) => n !== "preparar_acordo"));
      expect(tem("tecnico")).toEqual([]);
    });
    it("perdeu a permissão depois do cartão: o Confirmar recusa e nada sai", async () => {
      const a = await perguntar("gera o boleto da CR-r7 e manda", "preparar_boleto", { conta: "CR-r7", enviar: true });
      const semReceber = structuredClone(PRESETS.FINANCEIRO); semReceber.financeiro.contasReceber = false;
      entrar("financeiro", semReceber);
      expect((await confirmar(a.propostas![0].token)).status).toBe(403);
      expect([inter.emitidos, correio.enviados]).toEqual([[], []]);
    });
    it("o que é de outra empresa não aparece", async () => {
      for (const [f, e] of [["preparar_extrato", { acao: "importar", contaBancaria: "SIGILOSO" }], ["preparar_boleto", { conta: "CR-SIGILOSO" }], ["preparar_nota", { conta: "CR-SIGILOSO" }], ["preparar_mudanca_conta", { acao: "excluir", lado: "receber", contas: ["CR-SIGILOSO"], motivo: "teste" }]] as const) {
        const r = await perguntar({ preparar_extrato: "importa o extrato", preparar_boleto: "gera o boleto", preparar_nota: "emite a nota", preparar_mudanca_conta: "exclui a conta" }[f], f, e as any);
        expect(r.propostas ?? [], f).toEqual([]);
        expect(JSON.stringify(r)).not.toContain("77777");
      }
    });
  });
});
