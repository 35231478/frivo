/**
 * Conferência dos números que saem do sistema: comissão, estoque e licitações. PostgreSQL real, empresa fictícia. Cada
 * valor esperado foi calculado à mão antes (a conta está no comentário) e é o mesmo em todos os lugares que o mostram.
 *   PG_TESTE_URL=postgresql://postgres:postgres@localhost:5432/postgres npx vitest run tests/unit/conferencia-saidas-comissao-estoque-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { NextRequest } from "next/server";
import { permissoesTotais } from "@/lib/permissoes";
import { lerCsv } from "@/lib/folha/planilha";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_saidas_ce_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("@/lib/email", () => ({ enviarConfirmacaoPagamento: vi.fn(async () => {}), enviarEmail: vi.fn(async () => {}) }));
vi.mock("@/lib/push/eventos", async (o) => ({ ...(await o<object>()), agendarPush: vi.fn() }));
vi.mock("next/headers", () => ({ headers: async () => new Headers(), cookies: async () => ({ get: () => undefined, getAll: () => [] }) }));
vi.mock("next/navigation", () => ({
  redirect: (u: string) => { throw new Error(`redirect ${u}`); }, notFound: () => { throw new Error("404"); },
  useRouter: () => ({ push() {}, replace() {}, refresh() {}, back() {}, prefetch() {} }), usePathname: () => "/", useSearchParams: () => new URLSearchParams(), useParams: () => ({}),
  useSelectedLayoutSegment: () => null, useSelectedLayoutSegments: () => [],
}));
vi.setConfig({ testTimeout: 180_000, hookTimeout: 300_000 });

const civil = (d: string) => new Date(`${d}T00:00:00.000Z`);
/** Um instante no relógio de Brasília */
const br = (d: string, h: string) => new Date(`${d}T${h}:00.000-03:00`);

describe.skipIf(!URL_PG)("Números que saem do sistema: comissão, estoque e licitações (PostgreSQL real)", () => {
  let prisma: any;
  let n = 0;
  const logar = (id = "uA") => { sessao.atual = { user: { id, name: id, email: `${id}@ficticio.test`, empresaId: "e1", role: "ADMIN", permissoes: permissoesTotais(), tecnicoId: null } }; };
  const chamar = async (rota: string, metodo: string, corpo?: unknown, params: Record<string, string> = {}, query = "", cabecalhos: Record<string, string> = {}) => {
    const mod = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
    const form = corpo instanceof FormData;
    const res: Response = await mod[metodo](new NextRequest(`http://localhost/api/${rota}${query}`, {
      method: metodo, headers: { ...(form ? {} : { "Content-Type": "application/json" }), ...cabecalhos }, body: corpo === undefined ? undefined : form ? (corpo as FormData) : JSON.stringify(corpo),
    }), { params: Promise.resolve(params) });
    const texto = await res.text();
    let json: any = null; try { json = JSON.parse(texto); } catch { /* planilha */ }
    return { status: res.status, texto, json };
  };
  const objetos = (csv: string) => {
    const [cab, ...ls] = lerCsv(csv).map((l) => l.map((c) => String(c ?? "")));
    return ls.map((l) => Object.fromEntries(cab.map((c, i) => [c, l[i] ?? ""])));
  };
  const texto = (html: string) => html.replace(/<(script|style)[\s\S]*?<\/\1>/g, " ").replace(/<[^>]+>/g, " ").replace(/&nbsp;|\u00a0/g, " ").replace(/\s+/g, " ");
  const desenhar = async (el: any) => {
    const { PermissoesProvider } = await import("@/components/providers/permissoes-provider");
    return renderToStaticMarkup(createElement(PermissoesProvider, { role: "ADMIN", permissoes: permissoesTotais(), children: el }));
  };
  const abrir = async (rota: string, params: Record<string, string> = {}, busca: Record<string, string> = {}) => {
    const { default: Pagina } = await import(/* @vite-ignore */ `../../app/${rota}/page`);
    return desenhar(await Pagina({ params: Promise.resolve(params), searchParams: Promise.resolve(busca) }));
  };

  /** Venda aprovada (comissão de 5% gerada) com a fatura e a conta a receber dela */
  const vender = async (valor: number, emitida: Date) => {
    const i = ++n;
    const { gerarComissoesDoOrcamento } = await import("@/lib/comissoes/servidor");
    const o = await prisma.orcamento.create({ data: {
      empresaId: "e1", codigo: `ORC-${i}`, nome: `Venda fictícia ${i}`, clienteId: "c1", criadoPorId: "vera", vendedorId: "vera", status: "APROVADO", tokenPublico: `tok-orc-${i}`, totalGeral: valor,
      servicos: { create: [{ descricao: "Serviço fictício", quantidade: 1, valorUnitario: valor, valorTotal: valor }] },
    } });
    expect(await gerarComissoesDoOrcamento("e1", o.id, br("2026-11-01", "09:00"))).toBe(1);
    const m = await prisma.medicao.create({ data: {
      empresaId: "e1", clienteId: "c1", numero: `MED-${i}`, tipo: "ADICIONAL", status: "APROVADA", avulsa: true, valorTotal: valor, valorLiquido: valor, tokenPublico: `tok-med-${i}`, dataEnvio: emitida,
      itens: { create: [{ descricao: "Serviço fictício", quantidade: 1, valorUnitario: valor, valorTotal: valor, orcamentoId: o.id }] },
    } });
    const c = await prisma.contaReceber.create({ data: {
      empresaId: "e1", clienteId: "c1", numero: `CR-${i}`, descricao: "Fatura fictícia", valor, status: "A_RECEBER", medicaoId: m.id, criadoEm: emitida, dataVencimento: civil("2026-12-30"),
    } });
    return { orcamentoId: o.id as string, contaId: c.id as string };
  };
  const receber = async (contaId: string, valor: number, data: string) => {
    const r = await chamar("contas-receber/[id]/recebimentos", "POST", { valor, data, contaBancariaId: "cb1" }, { id: contaId });
    expect(r.status, r.texto).toBeLessThan(300);
  };

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=12`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await prisma.empresa.create({ data: { id: "e1", nome: "Clima Fictícia", cnpj: "11222333000181", email: "e1@ficticio.test" } });
    await prisma.configuracao.create({ data: { empresaId: "e1", comissaoEquipeDesde: null } });
    for (const [id, nome] of [["uA", "Ana Fictícia"], ["vera", "Vera Vendas"]]) await prisma.usuario.create({ data: { id, empresaId: "e1", nome, email: `${id}@ficticio.test`, senha: "x", role: "ADMIN" } });
    await prisma.tecnico.create({ data: { empresaId: "e1", nome: "Vera Vendas", cpf: "00000000001", telefone: "62999990000", email: "vera@ficticio.test" } });
    await prisma.cliente.create({ data: { id: "c1", empresaId: "e1", nome: "Hotel Fictício", cpfCnpj: "45723174000110" } });
    await prisma.contaBancaria.create({ data: { id: "cb1", empresaId: "e1", nome: "Banco Fictício", tipo: "CONTA_CORRENTE", padrao: true, saldoInicial: 0, saldoInicialEm: civil("2026-10-01") } });
    // Licitações nasce desligado
    await prisma.empresaModulo.create({ data: { empresaId: "e1", modulo: "licitacoes", ativo: true } });
    await prisma.comissaoRegra.create({ data: { empresaId: "e1", quemTipo: "PESSOA", usuarioId: "vera", sobreTipo: "TODOS_SERVICOS", base: "PERC_VENDA", valor: 5 } });
    vi.useFakeTimers({ toFake: ["Date"], shouldAdvanceTime: true });
    logar();
  });
  afterAll(async () => {
    vi.useRealTimers();
    await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await prisma?.$disconnect();
  });

  it("comissão: parcial, estornada, renegociada em parcelas e recebida às 23h30 do último dia com o mesmo valor no relatório, na prévia, na planilha, na conta a pagar, no Perfil e no app", async () => {
    vi.setSystemTime(br("2026-12-20", "10:00"));
    // A) 999,99 × 5% = 50,00; recebida em 3 × 333,33: 16,67 em novembro, 16,66 em dezembro; 16,67 ainda previstos
    const a = await vender(999.99, br("2026-11-10", "10:00"));
    await receber(a.contaId, 333.33, "2026-11-30");
    await receber(a.contaId, 333.33, "2026-12-01");
    // B) 200,00 × 5% = 10,00; recebida em 10/12 e estornada: volta a ser só prevista
    const b = await vender(200, br("2026-12-01", "10:00"));
    await receber(b.contaId, 200, "2026-12-10");
    const { sincronizarComissoes } = await import("@/lib/comissoes/servidor");
    await sincronizarComissoes("e1");
    const rec = await prisma.contaReceberRecebimento.findFirst({ where: { contaReceberId: b.contaId } });
    const est = await chamar("contas-receber/[id]/recebimentos/estornar", "POST", { recebimentoId: rec.id, motivo: "Baixa fictícia errada" }, { id: b.contaId });
    expect(est.status, est.texto).toBe(200);
    // C) 300,10 × 5% = 15,005 → 15,01; renegociada em duas parcelas de 150,05. Recebida a primeira, metade da fatura:
    //    metade de 15,01 = 7,505 → 7,51 em dezembro; 7,50 previstos
    const c = await vender(300.1, br("2026-12-02", "10:00"));
    const ren = await chamar("contas-receber/renegociar", "POST", { contaIds: [c.contaId], parcelas: [{ vencimento: "2026-12-28", valor: 150.05 }, { vencimento: "2027-01-28", valor: 150.05 }] });
    expect(ren.status, ren.texto).toBe(201);
    await receber(ren.json.parcelas[0].id, 150.05, "2026-12-20");
    // D) 100,00 × 5% = 5,00; emitida e recebida às 23h30 de 31/12: é de dezembro nas duas vistas
    vi.setSystemTime(br("2026-12-31", "23:30"));
    const d = await vender(100, new Date());
    await receber(d.contaId, 100, "2026-12-31");

    const relatorio = async (mes: string, vista: string) => (await chamar("comissoes/relatorio", "GET", undefined, {}, `?mes=${mes}&vista=${vista}`)).json.total;
    // Recebimento: novembro 16,67; dezembro 16,66 + 7,51 + 5,00 = 29,17
    expect({ nov: await relatorio("2026-11", "RECEBIMENTO"), dez: await relatorio("2026-12", "RECEBIMENTO"), jan: await relatorio("2027-01", "RECEBIMENTO") }).toEqual({ nov: 16.67, dez: 29.17, jan: 0 });
    // Emissão: novembro 50,00; dezembro 10,00 + 15,01 + 5,00 = 30,01
    expect({ nov: await relatorio("2026-11", "EMISSAO"), dez: await relatorio("2026-12", "EMISSAO"), jan: await relatorio("2027-01", "EMISSAO") }).toEqual({ nov: 50, dez: 30.01, jan: 0 });

    // O extrato: liberada 16,67 + 29,17 = 45,84; prevista 80,01 − 45,84 = 34,17. O app e o Perfil, a mesma rota
    const { aReceber, CABECALHO_APP } = await import("@/lib/tecnico/comissao");
    logar("vera");
    const perfil = (await chamar("perfil/comissoes", "GET")).json, app = (await chamar("perfil/comissoes", "GET", undefined, {}, "", { [CABECALHO_APP]: "1" })).json;
    expect(perfil.totais).toEqual({ prevista: 34.17, liberada: 45.84, paga: 0 });
    expect(app.totais).toEqual(perfil.totais);
    expect(aReceber(app.totais)).toBe(80.01);
    logar();

    // Fechamento de novembro e dezembro em janeiro: a prévia, a planilha e a conta a pagar com o mesmo valor
    vi.setSystemTime(br("2027-01-04", "12:00"));
    for (const [mes, valor, escrito] of [["2026-11", 16.67, "16,67"], ["2026-12", 29.17, "29,17"]] as const) {
      expect((await chamar("desempenho/fechamentos", "GET", undefined, {}, `?mes=${mes}`)).json.mes.folha.totalComissao, `prévia ${mes}`).toBe(valor);
      const f = await chamar("desempenho/fechamentos", "POST", { competencia: mes, ciente: true });
      expect(f.status, f.texto).toBe(201);
      const linhas = lerCsv((await chamar("desempenho/fechamentos/[id]/exportar", "GET", undefined, { id: f.json.id })).texto);
      expect(linhas.at(-1)!.slice(6, 9), `planilha ${mes}`).toEqual(["0,00", escrito, escrito]);
    }
    const contas = await prisma.contaPagar.findMany({ where: { empresaId: "e1" }, orderBy: { valorTotal: "asc" } });
    expect(contas.map((x: any) => [x.descricao, Number(x.valorTotal)])).toEqual([["Comissões — 11/2026", 16.67], ["Comissões — 12/2026", 29.17]]);
    logar("vera");
    expect((await chamar("perfil/comissoes", "GET")).json.totais).toEqual({ prevista: 34.17, liberada: 0, paga: 45.84 });
    logar();
  });

  it("comissão: conta renegociada duas vezes, a segunda em parcelas, libera a parte do que entrou; estornar a parcela devolve", async () => {
    // 200,00 × 5% = 10,00; renegociada em 1 × 200,00 e de novo em 2 × 100,00. Recebida uma parcela: 5,00 em fevereiro
    vi.setSystemTime(br("2027-02-10", "10:00"));
    const v = await vender(200, new Date());
    const r1 = await chamar("contas-receber/renegociar", "POST", { contaIds: [v.contaId], parcelas: [{ vencimento: "2027-02-20", valor: 200 }] });
    expect(r1.status, r1.texto).toBe(201);
    const r2 = await chamar("contas-receber/renegociar", "POST", { contaIds: [r1.json.id], parcelas: [{ vencimento: "2027-02-25", valor: 100 }, { vencimento: "2027-03-25", valor: 100 }] });
    expect(r2.status, r2.texto).toBe(201);
    const parcela = r2.json.parcelas[0].id;
    await receber(parcela, 100, "2027-02-10");
    const fevereiro = async () => (await chamar("comissoes/relatorio", "GET", undefined, {}, "?mes=2027-02&vista=RECEBIMENTO")).json.total;
    expect(await fevereiro()).toBe(5);
    const rec = await prisma.contaReceberRecebimento.findFirst({ where: { contaReceberId: parcela } });
    expect((await chamar("contas-receber/[id]/recebimentos/estornar", "POST", { recebimentoId: rec.id, motivo: "Baixa fictícia errada" }, { id: parcela })).status).toBe(200);
    expect(await fevereiro()).toBe(0);
  });

  it("estoque: saldo, custo médio e situação iguais na lista, no cartão do celular, na ficha, no aviso e no orçamento; a planilha traz o saldo", async () => {
    const { movimentar, listarEstoque, contarAlertas } = await import("@/lib/estoque/servidor");
    const { custosMedios } = await import("@/lib/estoque/custo");
    vi.setSystemTime(br("2026-12-31", "23:30"));
    const produto = (id: string, minimo: number | null) => prisma.produto.create({ data: { id, empresaId: "e1", nome: `Produto ${id}`, unidade: "m", valorPadrao: 20, controlaEstoque: true, estoqueMinimo: minimo } });
    await produto("tubo", 9); await produto("filtro", 5); await produto("gas", null);
    const lancar = (produtoId: string, operacao: any, valor: number, custoUnitario?: number) => movimentar({ empresaId: "e1", produtoId, operacao, valor, custoUnitario, usuarioId: "uA" });
    // 3 a 10,00 e 7 a 11,11: (30,00 + 77,77) ÷ 10 = 10,777 (na tela, 10,78). Saem 1,333: saldo 8,667, abaixo de 9
    await lancar("tubo", "ENTRADA", 3, 10); await lancar("tubo", "ENTRADA", 7, 11.11); await lancar("tubo", "SAIDA", 1.333);
    await lancar("filtro", "ENTRADA", 2, 5); await lancar("filtro", "SAIDA", 2);
    await lancar("gas", "SAIDA", 0.5);
    await prisma.movimentacaoEstoque.updateMany({ where: { produtoId: "tubo", tipo: "SAIDA" }, data: { data: br("2026-12-31", "23:30") } });
    const { itens } = await listarEstoque("e1", {}, { comCusto: true });
    expect(Object.fromEntries(itens.map((p: any) => [p.id, [p.saldo, p.custoMedio, p.situacao]]))).toEqual({ tubo: [8.667, 10.777, "abaixo"], filtro: [0, 5, "zerado"], gas: [-0.5, null, "negativo"] });
    expect(await contarAlertas("e1")).toMatchObject({ semEstoque: 1, abaixo: 1, negativo: 1 });
    // O mesmo custo nos orçamentos, na contagem e na composição (R$ por unidade)
    expect((await custosMedios("e1", ["tubo"])).get("tubo")).toBe(10.777);
    expect((await chamar("estoque/custos", "GET", undefined, {}, "?ids=tubo,filtro,gas")).json.custos).toEqual({ tubo: 10.777, filtro: 5 });
    const html = await abrir("(dashboard)/estoque");
    const cartao = texto(html.split('data-cartao="tubo"')[1].split("</li>")[0]), linha = texto(html.split('data-linha="tubo"')[1].split("</tr>")[0]);
    for (const [onde, t] of [["cartão", cartao], ["linha", linha]]) for (const v of ["8,667", "10,78", "Abaixo do mínimo"]) expect(t, onde).toContain(v);
    const ficha = texto(await abrir("(dashboard)/estoque/[produtoId]", { produtoId: "tubo" }));
    // A ficha mostra as casas do custo (a lista, 2 casas e o resto ao passar o mouse); às 23h30, o movimento é do próprio dia
    // O card do saldo chama "Disponível" desde o #1372 (com o Reservado ao lado)
    for (const v of ["Disponível 8,667 m", "R$ 10,777", "Abaixo do mínimo", "31/12/2026, 23:30"]) expect(ficha).toContain(v);
    const { conteudoDoArquivo, refsDaEmpresa } = await import("@/lib/exportacao/servidor");
    const partes: Uint8Array[] = [];
    for await (const p of conteudoDoArquivo("estoque", "e1", () => refsDaEmpresa("e1"), { linhas: 0 })) partes.push(p);
    const linhas = objetos(Buffer.concat(partes).toString("utf8"));
    expect(linhas.map((l) => Object.values(l)).find((l) => l.includes("Produto tubo"))).toContain("8,667");
  });

  it("licitações: valores, valor ganho e a sessão das 21h em Brasília iguais no quadro, na leitura, nas datas e no sino", async () => {
    vi.setSystemTime(br("2026-12-31", "20:00"));
    const nova = async (campos: Record<string, string>) => {
      const f = new FormData();
      for (const [k, v] of Object.entries({ orgao: "Prefeitura Fictícia", objeto: "Manutenção fictícia", ...campos })) f.set(k, v);
      const r = await chamar("licitacoes", "POST", f);
      expect(r.status, r.texto).toBe(201);
      return r.json.id as string;
    };
    // 21h de Brasília = meia-noite UTC do dia seguinte
    const hoje = await nova({ numero: "PE 1/2026", sessaoEm: "2026-12-31T21:00", valorEstimado: "100.000,01", valorProposta: "91.333,33" });
    await nova({ numero: "PE 2/2026", sessaoEm: "2026-12-31T23:30", valorEstimado: "5.000,00" });
    const lista = (await chamar("licitacoes", "GET")).json.licitacoes;
    const l = lista.find((x: any) => x.id === hoje);
    // O milésimo é a marca de `instanteBR` nas 21:00: sem ele, a meia-noite UTC seria lida como o dia 01/01 sem hora
    expect([l.valorEstimado, l.valorProposta, l.sessaoEm]).toEqual([100000.01, 91333.33, "2027-01-01T00:00:00.001Z"]);
    const { sessaoNoCartao } = await import("@/lib/licitacoes/regras");
    const { situacaoData } = await import("@/lib/licitacoes/datas");
    expect(lista.map((x: any) => sessaoNoCartao(x.sessaoEm)?.texto)).toEqual(["Hoje 21:00", "Hoje 23:30"]);
    expect(lista.map((x: any) => situacaoData(x.sessaoEm, true).texto)).toEqual(["Hoje 21:00", "Hoje 23:30"]);
    const { LeituraLicitacao } = await import("@/components/licitacoes/leitura-licitacao");
    const leitura = texto(await desenhar(createElement(LeituraLicitacao, { l, podeEditar: false, onEditar() {}, onFechar() {} })));
    for (const v of ["R$ 100.000,01", "R$ 91.333,33", "31/12/2026 às 21:00"]) expect(leitura).toContain(v);
    const { contarAvisosDatas } = await import("@/lib/licitacoes/datas-servidor");
    expect(await contarAvisosDatas("e1")).toMatchObject({ licitacaoDatasProximas: 2, licitacaoDatasAtrasadas: 0 });

    // Ganhas: 91.333,33 + 33,33 + 33,34 = 91.400,00; a perdida não soma
    for (const [id, corpo] of [
      [hoje, { resultado: "GANHA", valorVencedor: "91.333,33" }],
      [await nova({ numero: "PE 3/2026", valorProposta: "50,00" }), { resultado: "GANHA", valorProposta: "33,33" }],
      [await nova({ numero: "PE 4/2026", valorProposta: "33,34" }), { resultado: "GANHA" }],
      [await nova({ numero: "PE 5/2026", valorProposta: "999,99" }), { resultado: "PERDIDA", motivo: "PRECO", valorVencedor: "900,00" }],
    ] as const) {
      const r = await chamar("licitacoes/[id]", "PATCH", { acao: "encerrar", ...corpo }, { id });
      expect(r.status, r.texto).toBeLessThan(300);
    }
    expect((await chamar("licitacoes", "GET", undefined, {}, "?encerradas=1")).json.resumo).toMatchObject({ total: 4, ganhas: 3, perdidas: 1, valorGanho: 91400 });
    // Encerrada: a sessão sai do sino
    expect(await contarAvisosDatas("e1")).toMatchObject({ licitacaoDatasProximas: 1 });
  });
});
