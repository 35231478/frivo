/**
 * Frivo IA, tarefas pelo chat, grupo 3 (cadastro, orçamento e faturamento), no PostgreSQL real. Uma prova por tarefa de
 * docs/frivo-ia/tarefas-pelo-chat.csv, com as três falas (escritório, erro de digitação e voz):
 *  1. a fala entra pelo chat (responderPergunta) com o modelo simulado, que passa o nome do jeito que a pessoa disse;
 *  2. o texto da resposta, os links e o cartão são conferidos contra o banco, e nada foi gravado;
 *  3. o Confirmar (POST /api/ia/acoes) grava pela rota da tela, e o banco é conferido depois.
 *   PG_TESTE_URL="postgresql://…" npx vitest run tests/unit/frivo-ia-tarefas-comercial-pg
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { permissoesTotais, type Permissoes } from "@/lib/permissoes";
import type { PropostaIA } from "@/lib/ia/proposta";
import { AGORA, PESSOAS, TELEFONE_HOSPITAL, ctxDe, hora, semear, type Persona } from "./helpers/prova-ia/semente";
import { semearOperacao } from "./helpers/prova-ia/semente-operacao";
import { semearComercial } from "./helpers/prova-ia/semente-comercial";
import { modeloSimulado } from "./helpers/prova-ia/modelo-simulado";
import { numero, tarefasDoCsv, trecho } from "./helpers/prova-ia/falas";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_ia_tarefas_com_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
vi.setConfig({ testTimeout: 60_000, hookTimeout: 180_000 });

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: () => {} }));

const limpa = (s: string) => s.replace(/\u00a0/g, " ");
/** Só os algarismos do telefone: "onze nove oito" dito um a um não é número por extenso */
const DIGITO: Record<string, string> = { zero: "0", um: "1", dois: "2", tres: "3", quatro: "4", cinco: "5", seis: "6", sete: "7", oito: "8", nove: "9", onze: "11" };
const fone = (fala: string) => {
  const fim = fala.toLowerCase().split("telefone ")[1];
  return /\d/.test(fim) ? fim : fim.split(" ").map((p) => DIGITO[p]).join("");
};
const doOrc = (fala: string) => `ORC-${numero(fala, /orc[- ]?(\d+)/)}`;
const daOs = (fala: string) => `OS-${numero(fala, /os[- ]?(\d+)/)}`;

describe.skipIf(!URL_PG)("Frivo IA, tarefas pelo chat: cadastro, orçamento e faturamento (PostgreSQL real)", () => {
  let prisma: any;
  const segredoAntes = process.env.AUTH_SECRET;
  const TAREFAS = new Map(tarefasDoCsv().map((x) => [x.numero, x]));
  const falas = (n: string) => TAREFAS.get(n)!.falas;

  // O dono: a despesa da OS e o cadastro o gerente também prepara; orçamento, fatura e contrato não (provado no fim)
  let atual: Persona = "dono";
  const entrar = (p: Persona, permissoes: Permissoes = PESSOAS[p].permissoes, empresaId = "e1", id = PESSOAS[p].usuarioId) => {
    atual = p;
    sessao.atual = { user: { id, name: PESSOAS[p].nome, email: "x@x.exemplo", empresaId, role: PESSOAS[p].role, permissoes } };
  };
  const foto = async () => JSON.stringify(await Promise.all([
    prisma.ordemServico.findMany({ orderBy: { id: "asc" } }), prisma.osHistorico.findMany({ orderBy: { id: "asc" } }), prisma.despesaCampo.findMany({ orderBy: { id: "asc" } }),
    prisma.orcamento.findMany({ orderBy: { id: "asc" } }), prisma.medicao.findMany({ orderBy: { id: "asc" } }), prisma.contaReceber.findMany({ orderBy: { id: "asc" } }),
    prisma.cliente.findMany({ orderBy: { id: "asc" } }), prisma.unidade.findMany({ orderBy: { id: "asc" } }), prisma.equipamento.findMany({ orderBy: { id: "asc" } }), prisma.contrato.findMany({ orderBy: { id: "asc" } }),
  ]));
  async function perguntar(pergunta: string, ferramenta: string, entrada: Record<string, unknown>, quem: Persona = atual, ctx = ctxDe(quem)) {
    const { responderPergunta } = await import("@/lib/ia/assistente");
    const { cliente, pedidos } = modeloSimulado([{ ferramenta, entrada }]);
    const r = await responderPergunta({ pergunta, ctx, cliente });
    expect(JSON.stringify(r)).not.toContain("SIGILOSO");
    return { ...r, texto: limpa(r.resposta), pedidos };
  }
  async function confirmar(token: string, comprovante?: string) {
    const mod = await import("@/app/api/ia/acoes/route");
    const res = await mod.POST(new NextRequest("http://localhost/api/ia/acoes", { method: "POST", body: JSON.stringify({ token, comprovante }), headers: { "content-type": "application/json" } }));
    const json = await res.json().catch(() => null);
    return { status: res.status, json, texto: limpa(json?.feito?.texto ?? json?.erro ?? ""), href: json?.feito?.href };
  }
  /** As três falas têm de dar no MESMO cartão (fora a linha que copia as palavras da pessoa), sem gravar nada */
  async function preparar(tarefa: string, ferramenta: string, entrada: (fala: string) => Record<string, unknown>, titulo: string, copia = /^$/): Promise<PropostaIA> {
    const antes = await foto();
    const cartoes: PropostaIA[] = [];
    for (const f of falas(tarefa)) {
      const r = await perguntar(f.texto, ferramenta, entrada(f.texto));
      expect(r.texto, `${f.jeito}: ${f.texto}`).toBe(`Preparei: ${titulo}. O cartão está abaixo para conferir e confirmar.`);
      expect(r.propostas).toHaveLength(1);
      expect(JSON.stringify(r.pedidos)).not.toContain(r.propostas![0].token);
      cartoes.push(r.propostas![0]);
    }
    const semCopia = (p: PropostaIA) => p.linhas.filter((l) => !copia.test(l));
    for (const c of cartoes) expect(semCopia(c)).toEqual(semCopia(cartoes[0]));
    expect(await foto()).toBe(antes);
    return cartoes[0];
  }
  /** As três falas de uma consulta: o mesmo texto e os mesmos links, sem gravar nada */
  async function consultar(tarefa: string, ferramenta: string, entrada: (fala: string) => Record<string, unknown>, quem: Persona = atual) {
    const antes = await foto();
    const respostas = [];
    for (const f of falas(tarefa)) respostas.push(await perguntar(f.texto, ferramenta, entrada(f.texto), quem));
    for (const r of respostas) {
      expect(r.texto).toBe(respostas[0].texto);
      expect(r.propostas ?? []).toEqual([]);
    }
    expect(await foto()).toBe(antes);
    const r = respostas[0];
    return { texto: r.texto, listas: r.listas ?? [], links: (r.listas ?? []).flatMap((l: any) => [l.href, ...l.itens.map((i: any) => i.href)]) };
  }
  const historico = (osId: string) => prisma.osHistorico.findMany({ where: { ordemServicoId: osId }, orderBy: { criadoEm: "asc" } }).then((l: any[]) => l.map((h) => `${h.acao}: ${h.detalhes}`));

  beforeAll(async () => {
    process.env.AUTH_SECRET = "segredo-de-teste";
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
    await semearOperacao(prisma);
    await semearComercial(prisma);
    entrar("dono");
  });
  afterAll(async () => {
    vi.useRealTimers();
    if (segredoAntes === undefined) delete process.env.AUTH_SECRET; else process.env.AUTH_SECRET = segredoAntes;
    await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`).catch(() => {});
    await prisma?.$disconnect();
  });

  /** A pessoa responde o que faltou: a primeira fala vai no histórico, como na conversa de verdade */
  async function completar(tarefa: string, faltou: string, resposta: string, ferramenta: string, entrada: Record<string, unknown>) {
    const { responderPergunta } = await import("@/lib/ia/assistente");
    const { cliente } = modeloSimulado([{ ferramenta, entrada }]);
    return responderPergunta({
      pergunta: resposta, ctx: ctxDe(atual), cliente,
      historico: [{ papel: "usuario", texto: falas(tarefa)[0].texto }, { papel: "assistente", texto: faltou }],
    } as any);
  }
  /** Só perguntam: as três falas dão no mesmo texto e nada é gravado */
  async function falta(tarefa: string, ferramenta: string, entrada: (fala: string) => Record<string, unknown>) {
    const antes = await foto();
    const textos = [];
    for (const f of falas(tarefa)) { const r = await perguntar(f.texto, ferramenta, entrada(f.texto)); expect(r.propostas ?? []).toEqual([]); textos.push(r.texto); }
    expect(new Set(textos).size).toBe(1);
    expect(await foto()).toBe(antes);
    return textos[0];
  }
  const PNG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";

  /* ───────── a despesa da OS ───────── */

  it("39: despesa da OS: pergunta quem pagou, aceita a foto e entra a aprovar", async () => {
    const entrada = (f: string) => ({ os: daOs(f), valor: numero(f, /lan[cs]a (\d+)/), categoria: "ESTACIONAMENTO" });
    const faltou = await falta("39", "preparar_despesa_os", entrada);
    expect(faltou).toBe("Para preparar, falta quem pagou (Rafael Lima, com reembolso, ou a empresa). Pode informar?");
    const r = await completar("39", faltou, "foi o Rafael", "preparar_despesa_os", { ...entrada(falas("39")[0].texto), quemPagou: "COLABORADOR" });
    const p = r.propostas![0];
    expect([p.titulo, p.comprovante]).toEqual(["Despesa da OS", "opcional"]);
    expect(p.linhas.map(limpa)).toEqual([
      "OS: OS-103, Hospital Santa Clara", expect.stringMatching(/^Visita: .+, 15\/12 às \d\d:\d\d$/), "Tipo: Estacionamento", "Valor: R$ 45,00", "Data: 15/12/2026", "Colaborador: Rafael Lima", "Quem pagou: Colaborador (reembolso)",
    ]);
    expect(p.avisos.map(limpa)).toEqual(["A OS já tem estacionamento de R$ 25,00 nesse dia, de Rafael Lima.", "Entra como a aprovar, em Despesas de campo."]);
    const ok = await confirmar(p.token, PNG);
    expect([ok.status, ok.texto, ok.href]).toEqual([200, "Despesa de R$ 45,00 lançada na OS-103, a aprovar.", "/ordens/o103"]);
    const d = await prisma.despesaCampo.findFirst({ where: { ordemServicoId: "o103", id: { not: "dc1" } }, include: { foto: true } });
    expect([Number(d.valor), d.categoria, d.tecnicoId, d.pagamento, d.status, d.usuarioId, d.data.toISOString().slice(0, 10), !!d.foto]).toEqual([45, "ESTACIONAMENTO", "t1", "PROPRIO", "PENDENTE", "u-dono", "2026-12-15", true]);
    expect(await historico("o103")).toContain(`Frivo IA: ${"Despesa de R$\u00a045,00 lançada na OS-103, a aprovar."} Pelo chat do Frivo IA, com confirmação na tela.`);
    expect((await confirmar(p.token, PNG)).status).toBe(409);
  });

  it("39: paga pela empresa: pede a conta quando há mais de uma; a foto é opcional mesmo com a exigência da foto, que é do app", async () => {
    await prisma.contaBancaria.createMany({ data: [{ id: "cb1", empresaId: "e1", nome: "Itaú" }, { id: "cb2", empresaId: "e1", nome: "Cartão Nubank", tipo: "CARTAO_CREDITO" }, { id: "cbx", empresaId: "e2", nome: "Itaú SIGILOSO" }] });
    await prisma.configuracao.update({ where: { empresaId: "e1" }, data: { reembolsoConfig: { exigeFoto: true } } });
    const entrada = { os: "103", valor: 45, categoria: "ESTACIONAMENTO", quemPagou: "EMPRESA" };
    const a = await perguntar("lança 45 de estacionamento na OS-103, a empresa pagou", "preparar_despesa_os", entrada);
    expect(a.texto).toMatch(/^Para preparar, falta a conta ou o cartão que pagou \((Itaú, Cartão Nubank|Cartão Nubank, Itaú)\)\. Pode informar\?$/);
    const b = await perguntar("lança 45 de estacionamento na OS-103, a empresa pagou no nubanc", "preparar_despesa_os", { ...entrada, conta: "nubanc" });
    expect(b.propostas![0].linhas).toContain("Quem pagou: Empresa (Cartão Nubank)");
    expect(b.propostas![0].comprovante).toBe("opcional");
    expect((await confirmar(b.propostas![0].token)).status).toBe(200);
    expect(await prisma.despesaCampo.count({ where: { ordemServicoId: "o103", contaBancariaId: "cb2", pagamento: "EMPRESA" } })).toBe(1);
  });

  /* ───────── orçamento ───────── */

  it("40: montar um orçamento, em rascunho e sem enviar", async () => {
    const p = await preparar("40", "preparar_orcamento", (f) => ({ cliente: trecho(f, /(bom pres?[sc]o|bom preco)/), itens: [{ descricao: trecho(f, /(limpe[zs]a do self)/), valor: numero(f.replace("1.200", "1200"), /por (\d+)/) }] }), "Novo orçamento", /^Limpe/);
    expect(p.linhas.map(limpa)).toEqual(["Cliente: Bom Preço", "Local: Loja 1", "Limpeza do self: R$ 1.200,00", "Total: R$ 1.200,00"]);
    expect(p.avisos).toEqual(["Fica em rascunho. Nada vai ao cliente."]);
    const r = await confirmar(p.token);
    expect(r.status, r.texto).toBe(200);
    const o = await prisma.orcamento.findFirst({ where: { empresaId: "e1", clienteId: "c6", id: { not: "or201" } }, include: { servicos: true } });
    expect([r.texto, r.href]).toEqual([`${o.codigo} de R$ 1.200,00 para Bom Preço, em rascunho.`, `/orcamentos/${o.id}`]);
    expect([o.status, o.enviadoEm, Number(o.totalGeral), o.unidadeId, o.criadoPorId, o.servicos.map((s: any) => [s.descricao, Number(s.quantidade), Number(s.valorUnitario)])])
      .toEqual(["RASCUNHO", null, 1200, "un6", "u-dono", [["Limpeza do self", 1, 1200]]]);
  });

  it("40: sem o preço, o cartão sai com o campo em branco; preço que a pessoa não disse é recusado", async () => {
    const a = await perguntar("faz um orçamento pro Bom Preço, limpeza do self", "preparar_orcamento", { cliente: "Bom Preço", itens: [{ descricao: "limpeza do self" }] });
    expect(a.propostas![0].orcar!.itens.map((x) => [x.nome, x.preco, x.origem])).toEqual([["Limpeza do self", null, "SEM"]]);
    expect((await confirmar(a.propostas![0].token)).status).toBe(400);
    const b = await perguntar("faz um orçamento pro Bom Preço, limpeza do self", "preparar_orcamento", { cliente: "Bom Preço", itens: [{ descricao: "limpeza do self", valor: 1200 }] });
    expect(b.propostas ?? []).toEqual([]);
  });

  it("41: o cliente aprovou: o cartão avisa da OS e da cobrança, e as duas saem no Confirmar", async () => {
    const p = await preparar("41", "preparar_aprovacao", (f) => ({ orcamento: doOrc(f), cliente: trecho(f, /(bom pres?[sc]o|bom preco)/) }), "Cliente aprovou");
    expect(p.linhas.map(limpa)).toEqual(["Orçamento: ORC-201, Bom Preço", "Serviço: Troca da correia do self", "Total: R$ 1.850,00", "Quem aprovou: Bom Preço", "Por onde: não informado"]);
    expect(p.avisos.map(limpa)).toEqual(["Ao confirmar, a OS é aberta sem técnico e sem data.", "Ao confirmar, sai a fatura com a conta a receber de R$ 1.850,00."]);
    expect(p.registros).toEqual([{ rotulo: "ORC-201", href: "/orcamentos/or201" }]);
    const r = await confirmar(p.token);
    expect(r.status, r.texto).toBe(200);
    const o = await prisma.orcamento.findUnique({ where: { id: "or201" }, include: { osGerada: true } });
    expect([o.status, o.assinadoPor]).toEqual(["APROVADO", "Bom Preço"]);
    expect(r.texto).toBe(`ORC-201 aprovado, R$ 1.850,00. ${o.osGerada.numero} aberta. Fatura e conta a receber geradas.`);
    const contas = await prisma.contaReceber.findMany({ where: { empresaId: "e1", clienteId: "c6", valor: 1850 } });
    expect(contas).toHaveLength(1);
    // Aprovado: a segunda vez explica
    expect((await perguntar(falas("41")[0].texto, "preparar_aprovacao", { orcamento: "ORC-201" })).texto).toBe("Não deu para preparar: O ORC-201 já está aprovado.");
  });

  it("41: o total que mudou depois do cartão, a validade vencida e o cliente trocado não passam", async () => {
    const r = await perguntar(falas("41")[0].texto, "preparar_aprovacao", { orcamento: "201" });
    await prisma.orcamento.update({ where: { id: "or201" }, data: { totalGeral: 2850 } });
    const c = await confirmar(r.propostas![0].token);
    expect([c.status, c.texto]).toEqual([409, "O total do ORC-201 mudou depois que o cartão foi preparado. Peça de novo no chat."]);
    expect((await prisma.orcamento.findUnique({ where: { id: "or201" } })).status).toBe("ENVIADO");
    expect((await perguntar("a padaria aprovou o orçamento ORC-204", "preparar_aprovacao", { orcamento: "ORC-204" })).texto).toBe("Não deu para preparar: A validade do ORC-204 venceu em 01/12/2026. Ajuste pela tela do orçamento.");
    expect((await perguntar("o Hospital aprovou o ORC-201", "preparar_aprovacao", { orcamento: "ORC-201", cliente: "Hospital" })).texto).toBe("Não deu para preparar: O ORC-201 é de Bom Preço, não de Hospital.");
  });

  it("42: a OS do orçamento: pergunta quem executa e abre com os itens dele", async () => {
    const faltou = await falta("42", "preparar_os_orcamento", (f) => ({ orcamento: doOrc(f) }));
    expect(faltou).toBe("Para preparar, falta quem executa (o nome do técnico). Pode informar?");
    const p = (await completar("42", faltou, "a Ana, quinta às 9", "preparar_os_orcamento", { orcamento: "ORC-202", tecnico: "ana", data: "2026-12-17", hora: "09:00" })).propostas![0];
    expect([p.titulo, ...p.linhas]).toEqual(["OS do orçamento", "Orçamento: ORC-202, Escola Horizonte", "Serviço: Troca do compressor da sala 5", "Quem executa: Ana Costa", "Quando: 17/12 às 09:00"]);
    const r = await confirmar(p.token);
    expect(r.status, r.texto).toBe(200);
    const os = await prisma.ordemServico.findFirst({ where: { orcamentoOrigemId: "or202" }, include: { atividades: true, itensOrcamento: true } });
    expect([r.texto, r.href]).toEqual([`${os.numero} aberta pelo ORC-202.`, `/ordens/${os.id}`]);
    expect([os.clienteId, os.unidadeId, os.atividades[0].tecnicoId, os.atividades[0].dataAgendada.toISOString(), os.itensOrcamento.map((i: any) => Number(i.valorTotal))]).toEqual(["c5", "un5", "t3", hora("2026-12-17T09:00").toISOString(), [1400]]);
    const de_novo = await perguntar(falas("42")[0].texto, "preparar_os_orcamento", { orcamento: "ORC-202", tecnico: "Ana" });
    expect(de_novo.texto).toBe(`Não deu para preparar: O ORC-202 já tem a ${os.numero}.`);
    expect((await perguntar("gera a OS do orçamento ORC-203", "preparar_os_orcamento", { orcamento: "ORC-203" })).texto).toBe("Não deu para preparar: O ORC-203 ainda não foi aprovado.");
  });

  it("54: orçamentos esperando resposta, com o total e o link de cada um", async () => {
    const r = await consultar("54", "orcamentos_aguardando", () => ({}));
    const soma = await prisma.orcamento.aggregate({ where: { id: { in: ["or201", "or203"] } }, _sum: { totalGeral: true } });
    expect(Number(soma._sum.totalGeral)).toBe(7050);
    expect(r.texto).toContain("Em aberto: 2 orçamentos · R$ 7.050,00.");
    expect(r.texto).toContain("ORC-201 · Bom Preço");
    expect(r.texto).toContain("ORC-203 · Hospital Santa Clara");
    expect(r.texto).toContain("vencidosSemResposta: 1");
    for (const fora of ["ORC-202", "ORC-204", "ORC-205"]) expect(r.texto).not.toContain(fora);
    expect(r.links).toEqual(["/orcamentos?card=EM_ABERTO&periodo=todos", "/orcamentos/or203", "/orcamentos/or201"]);
  });

  /* ───────── faturamento e contrato ───────── */

  it("43: faturar a OS com o vencimento dito: fatura e conta a receber, sem nota nem boleto", async () => {
    const p = await preparar("43", "preparar_faturamento_os", (f) => ({ os: daOs(f), vencimento: `2026-12-${numero(f, /dia (\d+)/)}` }), "Faturar OS");
    expect(p.linhas.map(limpa)).toEqual(["OS: OS-107, Restaurante Sabor da Terra", "Item: Instalação do cassete", "Item: Dreno do cassete", "Valor: R$ 1.850,00", "Vencimento: 30/12/2026"]);
    expect(p.avisos).toEqual(["Gera a fatura e a conta a receber. A nota e o boleto não saem agora."]);
    const r = await confirmar(p.token);
    expect(r.status, r.texto).toBe(200);
    const m = await prisma.medicao.findFirst({ where: { empresaId: "e1", clienteId: "c8" } });
    expect(r.texto).toBe(`Fatura ${m.numero.replace("MED-", "")} de R$ 1.850,00 gerada, vencimento 30/12/2026. A nota e o boleto não saíram.`);
    expect(r.href).toBe(`/financeiro/faturas/${m.id}`);
    const conta = await prisma.contaReceber.findFirst({ where: { empresaId: "e1", clienteId: "c8", valor: 1850 } });
    expect([Number(m.valorLiquido), m.dataVencimento.toISOString().slice(0, 10), conta.dataVencimento.toISOString().slice(0, 10), conta.status]).toEqual([1850, "2026-12-30", "2026-12-30", "PREVISTO"]);
    expect([await prisma.notaFiscal.count({ where: { empresaId: "e1" } }), m.boletoUrl]).toEqual([0, null]);
    expect((await perguntar("fatura a OS-107", "preparar_faturamento_os", { os: "107" })).texto).toBe(`Não deu para preparar: A OS-107 já foi faturada: Fatura ${m.numero.replace("MED-", "")}.`);
  });

  it("43: sem dizer o vencimento vale o do cliente; valor que mudou e OS a conferir não faturam", async () => {
    const a = await perguntar("fatura a OS-107", "preparar_faturamento_os", { os: "107" });
    const vence = a.propostas![0].linhas.find((l) => l.startsWith("Vencimento"))!;
    await prisma.osItemOrcamento.update({ where: { id: "it3" }, data: { executado: true } });
    const mudou = await confirmar(a.propostas![0].token);
    expect([mudou.status, mudou.texto]).toEqual([409, "O valor da OS-107 mudou depois que o cartão foi preparado. Peça de novo no chat."]);
    const b = await perguntar("fatura a OS-107", "preparar_faturamento_os", { os: "107" });
    expect((await confirmar(b.propostas![0].token)).status).toBe(200);
    const m = await prisma.medicao.findFirst({ where: { empresaId: "e1", clienteId: "c8" } });
    expect(vence).toBe(`Vencimento: ${m.dataVencimento.toISOString().slice(0, 10).split("-").reverse().join("/")}`);
    expect(Number(m.valorLiquido)).toBe(2750);
    expect((await perguntar("fatura a OS-103", "preparar_faturamento_os", { os: "103" })).texto).toMatch(/^Não deu para preparar: /);
  });

  it("43: com a conferência ligada para a OS, o motivo é o da tela", async () => {
    await prisma.configuracao.update({ where: { empresaId: "e1" }, data: { conferenciaDesde: new Date("2026-12-01T00:00:00Z") } });
    const { MSG_FATURAR_ESPERA_CONFERENCIA } = await import("@/lib/os/conferencia");
    expect((await perguntar("fatura a OS-107", "preparar_faturamento_os", { os: "107" })).texto).toBe(`Não deu para preparar: ${MSG_FATURAR_ESPERA_CONFERENCIA}`);
  });

  it("55: renovar o contrato por mais um ano", async () => {
    const p = await preparar("55", "preparar_renovacao", (f) => ({ cliente: trecho(f, /(bom pres?[sc]o|bom preco)/), meses: 12 }), "Renovar contrato");
    expect(p.linhas).toEqual(["Contrato: CT-003, Bom Preço", "Fim da vigência: 10/01/2028 (antes: 10/01/2027)", "Prazo: mais 12 meses"]);
    const r = await confirmar(p.token);
    expect([r.status, r.texto, r.href]).toEqual([200, "Contrato CT-003 renovado até 10/01/2028.", "/contratos/k3"]);
    const k = await prisma.contrato.findUnique({ where: { id: "k3" } });
    expect([k.dataFim.toISOString().slice(0, 10), Number(k.valorMensal), k.status]).toEqual(["2028-01-10", 2750, "ATIVO"]);
    expect((await perguntar("renova o contrato da Padaria", "preparar_renovacao", { cliente: "Padaria" })).texto).toBe("Não deu para preparar: Nenhum contrato ativo de Padaria São João.");
  });

  /* ───────── cadastro ───────── */

  it("44: cadastrar um cliente: o celular vai no campo do WhatsApp", async () => {
    const p = await preparar("44", "preparar_cliente", (f) => ({ nome: trecho(f, /cliente (mer[cs]earia da praca)/).replace("praca", "praça"), telefone: fone(f) }), "Novo cliente", /^Nome/);
    expect(p.linhas).toEqual(["Nome: Mercearia da Praça", "Tipo: Pessoa jurídica", "Celular: (11) 98888-0000"]);
    expect(p.avisos).toEqual(["Sem endereço e sem local. A OS pede um local do cliente."]);
    const r = await confirmar(p.token);
    expect(r.status, r.texto).toBe(200);
    const c = await prisma.cliente.findFirst({ where: { empresaId: "e1", nome: "Mercearia da Praça" } });
    expect([r.texto, r.href, c.celular, c.telefone, c.tipoPessoa, c.ativo]).toEqual(["Cliente Mercearia da Praça cadastrado.", `/clientes/${c.id}`, "(11) 98888-0000", null, "JURIDICA", true]);
    const de_novo = await perguntar(falas("44")[0].texto, "preparar_cliente", { nome: "mercearia da praca" });
    expect(de_novo.texto).toBe("Não deu para preparar: Já existe o cadastro Mercearia da Praça. Outro com o mesmo nome é pela tela Clientes.");
  });

  it("44: documento inválido ou repetido, telefone sem DDD e campo que a empresa exige", async () => {
    const com = async (e: Record<string, unknown>) => (await perguntar("cadastra o cliente Loja Nova", "preparar_cliente", { nome: "Loja Nova", ...e })).texto;
    expect(await com({ documento: "11.111.111/1111-11" })).toBe("Não deu para preparar: CNPJ inválido: confira os 14 dígitos.");
    expect(await com({ documento: "11.222.333/0001-81" })).toBe("Não deu para preparar: Já existe o cadastro Hospital Santa Clara com este CPF/CNPJ.");
    expect(await com({ telefone: "98888-0000" })).toBe("Para preparar, falta o telefone com o DDD. Pode informar?");
    await prisma.configuracao.update({ where: { empresaId: "e1" }, data: { clienteExigirUnidade: true } });
    expect(await com({})).toBe("Não deu para preparar: A empresa exige o endereço no cadastro. Use Novo cliente.");
  });

  it("45: cadastrar um local do cliente", async () => {
    const p = await preparar("45", "preparar_local", (f) => ({ cliente: trecho(f, /na (escola h?orizonte)/), nome: /filial norte/i.exec(f)![0] }), "Novo local", /^Local/);
    expect(p.linhas).toEqual(["Cliente: Escola Horizonte", "Local: Filial Norte", "Já cadastrados: Prédio principal"]);
    const r = await confirmar(p.token);
    expect([r.status, r.texto, r.href]).toEqual([200, "Local Filial Norte cadastrado.", "/clientes/c5"]);
    expect(await prisma.unidade.findFirst({ where: { empresaId: "e1", clienteId: "c5", nome: "Filial Norte" } })).toMatchObject({ ativo: true });
    expect((await perguntar(falas("45")[0].texto, "preparar_local", { cliente: "Escola Horizonte", nome: "filial norte" })).texto).toBe("Não deu para preparar: Escola Horizonte já tem o local Filial Norte.");
  });

  it("46: cadastrar um equipamento: a marca do cadastro, a capacidade em BTU/h e o ambiente", async () => {
    const p = await preparar("46", "preparar_equipamento", (f) => ({
      cliente: trecho(f, /na (escola h?orizonte)/), tipo: "AR_CONDICIONADO_SPLIT", marca: trecho(f, /splite? (el[gj]in)/), capacidade: String(numero(f, /el[gj]in (\d+)/)), ambiente: `sala ${numero(f, /sala (\d+)/)}`,
    }), "Novo equipamento");
    expect(p.linhas).toEqual(["Cliente: Escola Horizonte", "Local: Prédio principal", "Ambiente: Sala 7", expect.stringMatching(/^Tipo: .*[Ss]plit/), "Marca: Elgin", "Modelo: Não informado", "Capacidade: 12.000 BTU/h"]);
    expect(p.avisos).toEqual(["Sem o modelo. Complete na ficha do equipamento."]);
    const r = await confirmar(p.token);
    expect(r.status, r.texto).toBe(200);
    const e = await prisma.equipamento.findFirst({ where: { empresaId: "e1", unidadeId: "un5", setor: "Sala 7" } });
    expect([r.texto, r.href, e.tipo, e.marca, e.modelo, e.capacidade]).toEqual(["Equipamento Elgin 12.000 BTU/h cadastrado em Sala 7.", `/equipamentos/${e.id}`, "AR_CONDICIONADO_SPLIT", "Elgin", "Não informado", "12.000 BTU/h"]);
  });

  it("46: com dois locais, pergunta qual; o ambiente que já tem equipamento é avisado", async () => {
    await prisma.unidade.create({ data: { id: "un5b", empresaId: "e1", clienteId: "c5", nome: "Anexo" } });
    const base = { cliente: "Escola Horizonte", tipo: "AR_CONDICIONADO_SPLIT", marca: "Elgin", ambiente: "sala 5" };
    expect((await perguntar("cadastra um split Elgin na Escola Horizonte, sala 5", "preparar_equipamento", base)).texto).toBe("Há mais de um local parecido: Anexo; Prédio principal. Qual deles?");
    const r = await perguntar("cadastra um split Elgin no prédio principal da Escola Horizonte, sala 5", "preparar_equipamento", { ...base, local: "predio principal" });
    expect(r.propostas![0].avisos[0]).toBe("Já há equipamento nesse ambiente: Split sala 5.");
    expect(r.propostas![0].registros).toEqual([{ rotulo: "Split sala 5", href: "/equipamentos/eq4" }]);
  });

  /* ───────── o que já fazia e o estoque ───────── */

  it("56: o telefone do cliente, com o link do cadastro", async () => {
    const r = await consultar("56", "buscar_cliente", (f) => ({ termo: trecho(f, /(h?ospital santa clara)/) }));
    expect(r.texto).toContain(TELEFONE_HOSPITAL);
    expect((await prisma.cliente.findUnique({ where: { id: "c1" } })).telefone).toBe(TELEFONE_HOSPITAL);
    expect(r.listas[0]).toMatchObject({ href: "/clientes/c1", itens: [{ rotulo: "Hospital Santa Clara", href: "/clientes/c1", detalhe: expect.stringContaining(TELEFONE_HOSPITAL) }] });
  });

  it("58: quanto tem da peça: só a de 35, com a reserva da OS e o mínimo", async () => {
    await prisma.osMaterial.create({ data: { id: "om1", ordemServicoId: "o107", osItemId: "it2", produtoId: "pd1", descricao: "Capacitor 35 µF 440 V", comportamento: "INCLUSO_NO_SERVICO", quantidade: 1, valorVendaUnit: 0, quantidadeSeparada: 1, estadoSeparacao: "SEPARADO" } });
    const { reservadosDe } = await import("@/lib/estoque/servidor");
    const reservado = (await reservadosDe("e1", ["pd1"])).get("pd1") ?? 0;
    const r = await consultar("58", "estoque_peca", (f) => ({ peca: trecho(f, /(capa[cs]itor(?:es)? de \d+)/) }));
    expect(r.texto).toBe(`Estoque: 1 produto.\n- Capacitor 35 µF 440 V · saldo 4 un${reservado ? ` · ${reservado} un para OS` : ""} · mínimo 5 un · Abaixo do mínimo`);
    expect(r.links).toEqual(["/estoque/pd1", "/estoque/pd1"]);
    expect((await perguntar("quantos compressores tem no estoque?", "estoque_peca", { peca: "compressores" })).texto).toBe('Não encontrei. Nenhum produto com "compressores" no estoque.');
  });

  /* ───────── permissão e empresa ───────── */

  it("cada pessoa só prepara o que o perfil dela permite, e o Confirmar confere de novo", async () => {
    const { podeUsar, FERRAMENTAS } = await import("@/lib/ia/ferramentas");
    const NOVAS = ["preparar_despesa_os", "preparar_orcamento", "preparar_aprovacao", "preparar_os_orcamento", "preparar_faturamento_os", "preparar_renovacao", "preparar_cliente", "preparar_local", "preparar_equipamento", "orcamentos_aguardando", "estoque_peca"];
    const tecnico = FERRAMENTAS.filter((f) => podeUsar(f, ctxDe("tecnico"))).map((f) => f.nome);
    // A despesa o técnico lança pelo app; o equipamento o perfil dele pode cadastrar
    expect(NOVAS.filter((n) => tecnico.includes(n))).toEqual(["preparar_despesa_os", "preparar_equipamento"]);
    expect((await perguntar(falas("39")[0].texto, "preparar_despesa_os", { os: "103", valor: 45, categoria: "ESTACIONAMENTO" }, "tecnico")).texto).toBe("Não deu para preparar: O perfil de técnico lança a despesa pelo app.");
    const gestor = FERRAMENTAS.filter((f) => podeUsar(f, ctxDe("gestor"))).map((f) => f.nome);
    // O Supervisor de fábrica vê os orçamentos (para aprovar o desconto) e já criava OS; aprovar pelo cliente e criar orçamento, não
    expect(NOVAS.filter((n) => !gestor.includes(n))).toEqual(["preparar_orcamento", "preparar_aprovacao", "preparar_faturamento_os", "preparar_renovacao"]);
    expect((await perguntar(falas("43")[0].texto, "preparar_faturamento_os", { os: "107" }, "gestor")).texto).toMatch(/^O perfil não dá acesso a essa informação\./);
    const r = await perguntar(falas("43")[0].texto, "preparar_faturamento_os", { os: "107" });
    const semMedicoes = permissoesTotais() as any;
    semMedicoes.financeiro = { ...semMedicoes.financeiro, medicoes: false };
    entrar("dono", semMedicoes);
    sessao.atual.user.role = "GERENTE";
    expect(await confirmar(r.propostas![0].token)).toMatchObject({ status: 403, texto: "O seu perfil não permite esta ação." });
    expect(await prisma.medicao.count({ where: { empresaId: "e1", clienteId: "c8" } })).toBe(0);
  });

  it("a outra empresa não existe para quem pergunta, e o cartão não vale para ela", async () => {
    const nada = async (ferramenta: string, entrada: Record<string, unknown>, pedido: string) => { const r = await perguntar(pedido, ferramenta, entrada); expect(r.propostas ?? []).toEqual([]); return r.texto; };
    expect(await nada("preparar_aprovacao", { cliente: "Frio Norte Loja" }, "a loja aprovou o orçamento")).toMatch(/^Não deu para preparar: Nenhum cliente encontrado/);
    // O mesmo número existe nas duas: só o desta empresa aparece
    expect((await perguntar("o cliente aprovou o ORC-201", "preparar_aprovacao", { orcamento: "ORC-201" })).propostas![0].linhas[0]).toBe("Orçamento: ORC-201, Bom Preço");
    expect(await nada("preparar_faturamento_os", { os: "901" }, "fatura a OS-901")).toMatch(/não encontrada|Não deu/);
    const r = await perguntar(falas("45")[0].texto, "preparar_local", { cliente: "Escola Horizonte", nome: "Filial Norte" });
    entrar("dono", permissoesTotais(), "e2", "u-e2");
    expect((await confirmar(r.propostas![0].token)).status).toBe(400);
    expect(await prisma.unidade.count({ where: { nome: "Filial Norte" } })).toBe(0);
  });

  it("ação deixada em Só mostrar nos Níveis de autonomia: não prepara, e o cartão de antes não grava", async () => {
    const { MSG_NIVEL_SEM_PREPARO } = await import("@/lib/ia/autonomia");
    const antes = await perguntar(falas("45")[0].texto, "preparar_local", { cliente: "Escola Horizonte", nome: "Filial Norte" });
    await prisma.iaAutonomia.create({ data: { empresaId: "e1", tipo: "cadastrar", nivel: 1 } });
    expect((await perguntar(falas("45")[0].texto, "preparar_local", { cliente: "Escola Horizonte", nome: "Filial Norte" })).texto).toBe(`Não deu para preparar: ${MSG_NIVEL_SEM_PREPARO}`);
    expect(await confirmar(antes.propostas![0].token)).toMatchObject({ status: 403, texto: MSG_NIVEL_SEM_PREPARO });
    expect(await prisma.unidade.count({ where: { nome: "Filial Norte" } })).toBe(0);
  });
});
