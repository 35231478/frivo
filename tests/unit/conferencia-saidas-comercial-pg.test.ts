/**
 * Conferência dos números que saem do sistema: orçamentos e contratos. PostgreSQL real, empresa fictícia. Cada valor
 * esperado foi calculado à mão antes (a conta está no comentário) e é o mesmo em todos os lugares que o mostram.
 *   PG_TESTE_URL=postgresql://postgres:postgres@localhost:5432/postgres npx vitest run tests/unit/conferencia-saidas-comercial-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { NextRequest } from "next/server";
import { chaveHojeBR } from "@/lib/fuso";
import { permissoesTotais } from "@/lib/permissoes";
import { lerCsv } from "@/lib/folha/planilha";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_saidas_com_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
const sessao = vi.hoisted(() => ({ atual: null as any, portal: null as any, emails: [] as { subject: string; html: string }[] }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("@/lib/auth-portal", async (o) => ({ ...(await o<object>()), getPortalSession: vi.fn(async () => sessao.portal) }));
// O e-mail é montado de verdade; só o envio é trocado por esta caixa
vi.mock("resend", () => ({ Resend: class { emails = { send: async (m: any) => { sessao.emails.push(m); return { data: { id: "ficticio" }, error: null }; } }; } }));
vi.mock("@/lib/push/eventos", async (o) => ({ ...(await o<object>()), agendarPush: vi.fn() }));
vi.mock("next/headers", () => ({ headers: async () => new Headers(), cookies: async () => ({ get: () => undefined, getAll: () => [] }) }));
vi.mock("next/navigation", () => ({
  redirect: (u: string) => { throw new Error(`redirect ${u}`); }, notFound: () => { throw new Error("404"); },
  useRouter: () => ({ push() {}, replace() {}, refresh() {}, back() {}, prefetch() {} }), usePathname: () => "/", useSearchParams: () => new URLSearchParams(), useParams: () => ({}),
  useSelectedLayoutSegment: () => null, useSelectedLayoutSegments: () => [],
}));
vi.setConfig({ testTimeout: 180_000, hookTimeout: 300_000 });

const AGORA = new Date("2026-12-22T15:00:00.000Z");
const civil = (d: string) => new Date(`${d}T00:00:00.000Z`);
const br = (d: string, h: string) => new Date(`${d}T${h}:00.000-03:00`);

describe.skipIf(!URL_PG)("Números que saem do sistema: orçamentos e contratos (PostgreSQL real)", () => {
  let prisma: any;
  const logar = () => { sessao.atual = { user: { id: "uA", name: "Ana Fictícia", email: "ana@ficticio.test", empresaId: "e1", role: "ADMIN", permissoes: permissoesTotais(), tecnicoId: null } }; };
  const chamar = async (rota: string, metodo: string, corpo?: unknown, params: Record<string, string> = {}, query = "") => {
    const mod = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
    const res: Response = await mod[metodo](new NextRequest(`http://localhost/api/${rota}${query}`, {
      method: metodo, headers: { "Content-Type": "application/json" }, body: corpo === undefined ? undefined : JSON.stringify(corpo),
    }), { params: Promise.resolve(params) });
    const texto = await res.text();
    let json: any = null; try { json = JSON.parse(texto); } catch { /* planilha */ }
    return { status: res.status, texto, json };
  };
  const objetos = (csv: string) => {
    const [cab, ...ls] = lerCsv(csv).map((l) => l.map((c) => String(c ?? "")));
    return ls.map((l) => Object.fromEntries(cab.map((c, i) => [c, l[i] ?? ""])));
  };
  /** O texto da tela, sem as etiquetas */
  const texto = (html: string) => html.replace(/<(script|style)[\s\S]*?<\/\1>/g, " ").replace(/<[^>]+>/g, " ").replace(/&nbsp;|\u00a0/g, " ").replace(/\s+/g, " ");
  const abrir = async (rota: string, params: Record<string, string> = {}, busca: Record<string, string> = {}) => {
    const { default: Pagina } = await import(/* @vite-ignore */ `../../app/${rota}/page`);
    const { PermissoesProvider } = await import("@/components/providers/permissoes-provider");
    const el = await Pagina({ params: Promise.resolve(params), searchParams: Promise.resolve(busca) });
    return renderToStaticMarkup(createElement(PermissoesProvider, { role: "ADMIN", permissoes: permissoesTotais(), children: el }));
  };
  const backup = async (id: any) => {
    const { conteudoDoArquivo, refsDaEmpresa } = await import("@/lib/exportacao/servidor");
    const partes: Uint8Array[] = [];
    for await (const p of conteudoDoArquivo(id, "e1", () => refsDaEmpresa("e1"), { linhas: 0 })) partes.push(p);
    return objetos(Buffer.concat(partes).toString("utf8"));
  };
  const ia = async (nome: string, entrada: Record<string, unknown>) => {
    const { FERRAMENTAS } = await import("@/lib/ia/ferramentas") as any;
    return FERRAMENTAS.find((f: any) => f.nome === nome).executar(entrada, { empresaId: "e1", usuarioId: "uA", permissoes: permissoesTotais(), role: "ADMIN", agora: new Date() });
  };
  const orc = (id: string) => prisma.orcamento.findUnique({ where: { id }, include: { servicos: true, produtos: true, despesas: true } });

  const ids: Record<string, string> = {};
  const orcamento = async (nome: string, corpo: Record<string, unknown>, iss = 0, validade = "2026-12-31") => {
    await prisma.configuracao.update({ where: { empresaId: "e1" }, data: { issAliquota: iss } });
    const r = await chamar("orcamentos", "POST", { nome, clienteId: "c1", tipo: "COMUM", servicos: [], produtos: [], ...corpo });
    expect(r.status, r.texto.slice(0, 400)).toBe(201);
    ids[nome] = r.json.id;
    await prisma.orcamento.update({ where: { id: r.json.id }, data: { validadeEm: civil(validade) } });
    return r.json.id as string;
  };
  // O banco grava criadoEm e a data do orçamento pela hora real; aqui seguem o relógio do teste, senão a lista do mês sai vazia a partir de janeiro
  const enviar = (id: string) => prisma.orcamento.update({ where: { id }, data: { status: "ENVIADO", enviadoEm: new Date(), criadoEm: new Date(), dataOrcamento: civil(chaveHojeBR()) } });

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=12`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await prisma.empresa.create({ data: { id: "e1", nome: "Clima Fictícia", cnpj: "11222333000181", email: "e1@ficticio.test" } });
    await prisma.configuracao.create({ data: { empresaId: "e1", issAliquota: 0 } });
    await prisma.usuario.create({ data: { id: "uA", empresaId: "e1", nome: "Ana Fictícia", email: "ana@ficticio.test", senha: "x", role: "ADMIN" } });
    await prisma.cliente.create({ data: { id: "c1", empresaId: "e1", nome: "Hotel Fictício", cpfCnpj: "45723174000110", email: "hotel@ficticio.test", diaFaturamento: 5 } });
    process.env.ENCRYPTION_KEY ||= "chave-ficticia-do-teste";
    const { criptografar } = await import("@/lib/crypto");
    await prisma.emailConfig.create({ data: { empresaId: "e1", ativo: true, apiKey: criptografar("re_ficticia"), remetente: "envio@ficticio.test", nomeRemetente: "Clima Fictícia" } });
    vi.useFakeTimers({ toFake: ["Date"], shouldAdvanceTime: true });
    vi.setSystemTime(AGORA);
    logar();
  });
  afterAll(async () => {
    vi.useRealTimers();
    await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await prisma?.$disconnect();
  });

  /* ───────── orçamento ───────── */

  // Serviços 3 × 33,33 = 99,99 − 10% (9,999 → 10,00) = 89,99; ISS 5% = 4,4995 → 4,50; serviços 94,49
  // Produtos: a quantidade é gravada com 2 casas: 0,333 → 0,33 × 10,01 = 3,3033 → 3,30 − 0,30 = 3,00
  // Despesa 0,5 × 4,27 = 2,135 → 2,14. Total 94,49 + 3,00 + 2,14 = 99,63
  const CENTAVOS = { total: "99,63", servicos: "99,99", produtos: "3,30", despesas: "2,14", desconto: "10,30", iss: "4,50" };

  it("orçamento com centavos: lista, ficha, link, impressão, portal, planilhas, backup e e-mail com o mesmo total", async () => {
    const id = await orcamento("Centavos", {
      servicos: [{ descricao: "Limpeza fictícia", quantidade: 3, valorUnitario: 33.33 }], produtos: [{ descricao: "Cabo fictício", quantidade: 0.333, valorUnitario: 10.01 }],
      descontoServicos: 10, tipoDescontoServicos: "PERCENTUAL", descontoProdutos: 0.3, tipoDescontoProdutos: "VALOR",
    }, 5);
    expect((await chamar("orcamentos/[id]/despesas", "POST", { descricao: "Pedágio fictício", quantidade: 0.5, valorUnitario: 4.27 }, { id })).status).toBeLessThan(300);
    await enviar(id);
    const o = await orc(id);
    const visto: Record<string, string> = { gravado: Number(o.totalGeral).toFixed(2).replace(".", ",") };
    const mostra = (canal: string, html: string) => { visto[canal] = texto(html).includes(CENTAVOS.total) ? CENTAVOS.total : (texto(html).match(/9\d,\d\d/g) ?? []).join(" "); };
    mostra("lista", await abrir("(dashboard)/orcamentos"));
    mostra("ficha", await abrir("(dashboard)/orcamentos/[id]", { id }, { aba: "itens" }));
    mostra("link", await abrir("(publico)/orcamento/[token]", { token: o.tokenPublico }));
    mostra("impressao", await abrir("(publico)/orcamento/[token]/imprimir", { token: o.tokenPublico }));
    sessao.portal = { user: { id: "ct1", name: "Contato", email: "x@ficticio.test", clienteId: "c1", clienteNome: "Hotel Fictício", empresaId: "e1", papel: "CLIENTE", permissoes: { verValores: true, verOrcamentos: true } } };
    mostra("portal", await abrir("(portal)/portal/(protegido)/orcamentos"));
    const { enviarOrcamento, enviarLembreteOrcamento } = await import("@/lib/email");
    expect(await enviarOrcamento(id)).toMatchObject({ ok: true });
    mostra("email", sessao.emails.at(-1)!.html);
    expect(await enviarLembreteOrcamento(id, "nao_respondido")).toMatchObject({ ok: true });
    const planilha = objetos((await chamar("orcamentos/exportar", "GET", undefined, {}, "?periodo=todos")).texto).find((l) => l.Nome === "Centavos")!;
    visto.planilha = planilha.Total;
    const { linhasExportacao } = await import("@/lib/acoes-massa/server");
    visto.massa = Number((await linhasExportacao("orcamentos", [id], "e1"))[1][5].replace(",", ".")).toFixed(2).replace(".", ",");
    const cab = (await backup("orcamentos")).find((l) => l.nome === "Centavos")!;
    visto.backup = cab.total_geral ?? cab.total;
    expect(visto).toEqual(Object.fromEntries(Object.keys(visto).map((k) => [k, CENTAVOS.total])));
    expect([planilha["Serviços"], planilha.Produtos, planilha.Despesas, planilha.Desconto, planilha.ISS]).toEqual([CENTAVOS.servicos, CENTAVOS.produtos, CENTAVOS.despesas, CENTAVOS.desconto, CENTAVOS.iss]);
    // Os itens do backup somam os subtotais: 99,99 + 3,30 + 2,14 = 105,43
    const itens = (await backup("orcamentos_itens")).filter((l) => l.orcamento_codigo === o.codigo);
    expect(itens.map((i) => [i.tipo, i.quantidade, i.valor_total])).toEqual([["Serviço", "3", "99,99"], ["Produto", "0,33", "3,30"], ["Despesa", "0,5", "2,14"]]);
  });

  it("prévia da despesa na tela: 0,5 × 4,27 = 2,14, como o gravado", async () => {
    const { totalDoUnitario } = await import("@/lib/orcamentos/calculo");
    expect(totalDoUnitario(0.5, 4.27)).toBe(2.14);
  });

  it("aprovado pelo link em 3 vezes: 100,00 = 33,33 + 33,33 + 33,34", async () => {
    const id = await orcamento("Parcelado", { servicos: [{ descricao: "Instalação fictícia", quantidade: 1, valorUnitario: 100 }], parcelas: 3 });
    await enviar(id);
    const o = await orc(id);
    const r = await chamar("publico/orcamentos/[token]/aprovar", "POST", { nome: "Cliente Fictício", cpf: "529.982.247-25", assinaturaUrl: "data:image/png;base64,iVBORw0KGgo=", aceite: true }, { token: o.tokenPublico });
    expect(r.status, r.texto).toBeLessThan(300);
    // A conta-mãe fica "Parcelada" (fora do a receber); valem as parcelas dela
    const contas = await prisma.contaReceber.findMany({ where: { empresaId: "e1", status: { not: "PARCELADO" } } });
    const cents = contas.map((c: any) => Math.round(Number(c.valor) * 100));
    expect(cents.reduce((s: number, v: number) => s + v, 0)).toBe(10000);
    expect([...cents].sort()).toEqual([3333, 3333, 3334]);
  });

  it("validade: às 23h30 do último dia vale em todo lugar; à 0h10 do dia seguinte, vencido em todo lugar", async () => {
    const id = await orcamento("Validade", { servicos: [{ descricao: "Visita fictícia", quantidade: 1, valorUnitario: 50 }] }, 0, "2026-12-22");
    await enviar(id);
    const o = await orc(id);
    const situacoes = async () => {
      const lista = await abrir("(dashboard)/orcamentos", {}, { busca: "Validade", periodo: "todos" });
      return {
        lista: /Vencido|Expirado/.test(texto(lista).split("Validade")[1] ?? "") , link: /vencid|expirad/i.test(texto(await abrir("(publico)/orcamento/[token]", { token: o.tokenPublico }))),
        portal: /Vencido/.test(texto(await abrir("(portal)/portal/(protegido)/orcamentos")).split("Validade")[1]?.slice(0, 160) ?? ""),
        planilha: /Vencid|Expirad/.test(objetos((await chamar("orcamentos/exportar", "GET", undefined, {}, "?periodo=todos")).texto).find((l) => l.Nome === "Validade")!["Situação"]),
      };
    };
    vi.setSystemTime(br("2026-12-22", "23:30"));
    expect(await situacoes()).toEqual({ lista: false, link: false, portal: false, planilha: false });
    vi.setSystemTime(br("2026-12-23", "00:10"));
    expect(await situacoes()).toEqual({ lista: true, link: true, portal: true, planilha: true });
    vi.setSystemTime(AGORA);
  });

  /* ───────── contrato ───────── */

  const contrato = async (corpo: Record<string, unknown>) => {
    const r = await chamar("contratos", "POST", { clienteId: "c1", tipo: "MANUTENCAO_PREVENTIVA", status: "ATIVO", diaFaturamento: 5, ...corpo });
    expect(r.status, r.texto.slice(0, 400)).toBe(201);
    return r.json.id as string;
  };

  it("contrato: valor, equivalente no ano, reajuste e vigência iguais na lista, na ficha, na planilha, no backup e na Frivo IA", async () => {
    // Mensal: 3 × 33,33 = 99,99 + 1.144,57 = 1.244,56 − 10,00 = 1.234,56. No ano: × 12 = 14.814,72
    const mensal = await contrato({ numero: "CT-MEN", dataInicio: "2025-12-01", dataFim: "2027-11-30", periodicidade: "MENSAL", descontoTipo: "VALOR", desconto: 10,
      reajusteAtivo: true, reajusteIndice: "PERCENTUAL_FIXO", reajustePercentual: 5.5,
      itens: [{ servicoId: null, descricao: "Visita fictícia", quantidade: 3, valorUnitario: 33.33 }, { servicoId: null, descricao: "Manutenção fictícia", quantidade: 1, valorUnitario: 1144.57 }] });
    // Trimestral: 1.000,00 a cada 3 meses. 333,33 por mês, 4.000,00 no ano
    const tri = await contrato({ numero: "CT-TRI", dataInicio: "2026-10-01", dataFim: "2027-09-30", periodicidade: "TRIMESTRAL", itens: [{ servicoId: null, descricao: "Trimestral fictícia", quantidade: 1, valorUnitario: 1000 }] });
    // Quantidade com 3 casas: 0,333 → 0,33 × 10,01 = 3,30 (o gravado e o mostrado)
    const q = await contrato({ numero: "CT-QTD", status: "SUSPENSO", dataInicio: "2026-12-01", dataFim: "2027-11-30", periodicidade: "MENSAL", itens: [{ servicoId: null, descricao: "Fração fictícia", quantidade: 0.333, valorUnitario: 10.01 }] });
    expect(Number((await prisma.contrato.findUnique({ where: { id: q } })).valorMensal)).toBe(3.3);

    // Novembro é faturado antes do reajuste de dezembro
    const g = await chamar("medicoes/gerar-mes", "POST", { mes: 11, ano: 2026 });
    expect(g.status, g.texto).toBeLessThan(300);
    // 1.234,56 × 1,055 = 1.302,4608 → 1.302,46. No ano: 15.629,52
    const rj = await chamar("contratos/[id]/reajuste", "POST", { acao: "APLICAR", ano: 2026, valorEsperado: 1234.56 }, { id: mensal });
    expect(rj.status, rj.texto).toBe(200);
    const lista = texto(await abrir("(dashboard)/contratos", {}, { status: "TODOS" }));
    // Ativos: 1.302,46 + 333,33 = 1.635,79 por mês. Todos, com os 3,30 do suspenso: 1.639,09 por mês e
    // 15.629,52 + 4.000,00 + 39,60 = 19.669,12 por ano
    for (const v of ["1.302,46", "1.000,00 a cada 3 meses", "1.635,79", "1.639,09", "19.669,12"]) expect(lista, v).toContain(v);
    // Sem situação na URL a lista abre em Ativos: a soma do ano sai sem o suspenso (15.629,52 + 4.000,00)
    const ativos = texto(await abrir("(dashboard)/contratos"));
    expect(ativos).toContain("19.629,52"); expect(ativos).not.toContain("CT-QTD");
    const ficha = texto(await abrir("(dashboard)/contratos/[id]", { id: mensal }));
    expect(ficha).toContain("1.302,46");
    expect(ficha).toContain("01/12/2025"); expect(ficha).toContain("30/11/2027");

    const b = (await backup("contratos"));
    const doBackup = (n: string) => { const l = b.find((x) => Object.values(x).includes(n))!; return Object.values(l).filter((v) => /^\d+,\d\d$/.test(v)); };
    expect([doBackup("CT-MEN"), doBackup("CT-TRI")]).toEqual([["1302,46"], ["1000,00"]]);
    const { linhasExportacao } = await import("@/lib/acoes-massa/server");
    const massa = (await linhasExportacao("contratos", [mensal, tri], "e1")).slice(1);
    expect(Object.fromEntries(massa.map((l) => [l[0], [Number(l[5].replace(",", ".")), l[6], l[7]]]))).toEqual({ "CT-MEN": [1302.46, "01/12/2025", "30/11/2027"], "CT-TRI": [1000, "01/10/2026", "30/09/2027"] });

    const r = await ia("status_contrato", { cliente: "Hotel" });
    const de = (n: string) => r.contratos.find((c: any) => c.numero === n);
    expect([de("CT-MEN").inicio, de("CT-MEN").fim]).toEqual(["01/12/2025", "30/11/2027"]);
    expect(de("CT-MEN")).toMatchObject({ valorDaCobranca: 1302.46, valorPorMes: 1302.46, valorPorAno: 15629.52 });
    expect(de("CT-TRI")).toMatchObject({ valorDaCobranca: 1000, valorPorMes: 333.33, valorPorAno: 4000 });

    // A fatura de novembro cobrou 1.234,56: o relatório mensal que vai com ela diz o mesmo
    const { dadosRelatorioMensalContrato } = await import("@/lib/relatorio-mensal-contrato");
    const m = await prisma.medicao.findFirst({ where: { empresaId: "e1", mes: 11, ano: 2026 }, include: { itens: true } });
    expect(Number(m.valorLiquido)).toBe(1234.56);
    expect((await dadosRelatorioMensalContrato(m.id))!.valorMensal).toBe(1234.56);
  });

  it("contrato: o próximo vencimento da lista é o que falta receber, e a conta excluída não conta", async () => {
    const id = await contrato({ numero: "CT-PAR", dataInicio: "2027-01-01", dataFim: "2027-12-31", periodicidade: "MENSAL", itens: [{ servicoId: null, descricao: "Fictícia", quantidade: 1, valorUnitario: 1234.56 }] });
    const [primeira, segunda] = await prisma.contaReceber.findMany({ where: { contratoId: id }, orderBy: { dataVencimento: "asc" } });
    await prisma.contaReceber.update({ where: { id: primeira.id }, data: { excluidaEm: new Date() } });
    // 1.234,56 com 434,56 recebidos: faltam 800,00
    await prisma.contaReceber.update({ where: { id: segunda.id }, data: { status: "A_RECEBER", valorRecebido: 434.56 } });
    const lista = await abrir("(dashboard)/contratos", {}, { busca: "CT-PAR" });
    expect(lista.replace(/\u00a0/g, " ").match(/title="(Venc[^"]*)"/)?.[1]).toBe(`Vence em ${segunda.dataVencimento.toISOString().slice(0, 10).split("-").reverse().join("/")}: R$ 800,00`);
  });

  it("orçamento: material à parte em metros (2,345 m) e a quantidade do item na OS seguem a conta do documento", async () => {
    const { pecasDosMateriais } = await import("@/lib/orcamentos/materiais");
    // A linha do cliente tem 2 casas: 2,345 m → 2,35 × 10,00 = 23,50
    const m = { produtoId: null, descricao: "Tubo fictício", unidade: "m", comportamento: "VENDA_A_PARTE", quantidade: 2.345, quantidadePadrao: 0, valorVendaUnit: 10, origem: "AVULSO" } as any;
    expect(pecasDosMateriais([m]).map((p) => [p.quantidade, p.valorUnitario, p.valorTotal])).toEqual([[2.35, 10, 23.5]]);
    const id = await orcamento("Metros", { servicos: [{ descricao: "Instalação fictícia", quantidade: 1, valorUnitario: 100, materiais: [m] }] });
    const o = await orc(id);
    expect([Number(o.totalGeral), o.produtos.map((p: any) => [Number(p.quantidade), Number(p.valorTotal)])]).toEqual([123.5, [[2.35, 23.5]]]);
    expect(texto(await abrir("(publico)/orcamento/[token]", { token: o.tokenPublico }))).toContain("123,50");
  });

  it("contrato com o fim ontem: vencido na lista e na Frivo IA; no último dia às 23h30, ainda não", async () => {
    await contrato({ numero: "CT-FIM", dataInicio: "2026-01-01", dataFim: "2026-12-22", periodicidade: "MENSAL", itens: [{ servicoId: null, descricao: "Fictícia", quantidade: 1, valorUnitario: 10 }] });
    const situacao = async () => ({
      lista: texto(await abrir("(dashboard)/contratos", {}, { busca: "CT-FIM" })).split("CT-FIM").slice(1).some((t) => /Vencido/.test(t.slice(0, 200))),
      ia: (await ia("status_contrato", { numero: "CT-FIM" })).contratos[0].status === "Vencido",
    });
    vi.setSystemTime(br("2026-12-22", "23:30"));
    expect(await situacao()).toEqual({ lista: false, ia: false });
    vi.setSystemTime(br("2026-12-23", "00:10"));
    expect(await situacao()).toEqual({ lista: true, ia: true });
    vi.setSystemTime(AGORA);
  });
});
