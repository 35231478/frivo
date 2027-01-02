// @vitest-environment happy-dom
/**
 * Formulário de contrato (contrato-form.tsx real, num DOM de verdade). Prova:
 *  - uma página só, na ordem da Nova venda do Conta Azul; o que só a climatização tem fica recolhido em Atendimento; o que
 *    saiu (NFS-e, itens inclusos, visitas, RT na NFS-e) não aparece em lugar nenhum;
 *  - descrição dos serviços com limite (maxLength 1000) e contador "x/1000";
 *  - 1º local = endereço do cliente: vem preenchido, tem excluir, não duplica (usa o local que já
 *    existe), e é criado ao salvar; sem permissão de criar endereço, não sugere um novo;
 *  - salvar não manda os campos que saíram; tipo e periodicidade vão com o padrão.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { chaveHojeBR } from "@/lib/fuso";
import { permissoesTotais, permissoesVazias, type Permissoes } from "@/lib/permissoes";
import { blocoDe, escolherFrequencia, escolherIntervalo, passoNaTela } from "../util/contrato-form";
import { abrirBusca, escolherNaBusca, limparBusca, opcoesDaBusca, valorDaBusca } from "../util/busca-select";

const nav = vi.hoisted(() => ({ sp: new URLSearchParams(), push: [] as string[] }));
vi.mock("next/navigation", () => ({
  useSearchParams: () => nav.sp,
  usePathname: () => "/contratos/novo",
  useRouter: () => ({ push: (u: string) => nav.push.push(u), replace: () => {}, refresh: () => {} }),
}));

type Resp = unknown | ((init?: RequestInit) => unknown);
let rotas: Record<string, Resp> = {};
const chamadas: { url: string; metodo: string; corpo: any }[] = [];
const CLIENTE = { id: "c1", nome: "Hotel Mirante", endereco: "Rua A", numero: "10", bairro: "Centro", cidade: "Belo Horizonte", estado: "MG", cep: "30140-000" };

let root: Root;
let caixa: HTMLDivElement;
// O formulário é grande: carrega uma vez antes dos testes, para o tempo de importar não contar no primeiro
beforeAll(async () => { await import("@/components/forms/contrato-form"); }, 120_000);
const flush =async () => { for (let i = 0; i < 5; i++) await act(async () => { await new Promise((r) => setTimeout(r, 0)); }); };
const $ = <T extends Element = HTMLElement>(sel: string) => caixa.querySelector(sel) as T | null;
const $$ = (sel: string) => [...caixa.querySelectorAll(sel)];
const bloco = (dado: string) => blocoDe(caixa, dado);
const pagina = () => $("[data-formulario-contrato]")!;

async function montar(permissoes: Permissoes = permissoesTotais(), initialData?: any, planosManutencao?: any, desligados: string[] = [], outras: Record<string, unknown> = {}) {
  const { ContratoForm } = await import("@/components/forms/contrato-form");
  const { PermissoesProvider } = await import("@/components/providers/permissoes-provider");
  const { ModulosProvider } = await import("@/components/providers/modulos-provider");
  caixa = document.createElement("div");
  document.body.appendChild(caixa);
  root = createRoot(caixa);
  await act(async () => {
    const form = createElement(ContratoForm, { initialData, planosManutencao, ...outras });
    root.render(createElement(ModulosProvider, { desligados, children: createElement(PermissoesProvider, { role: "OPERADOR", permissoes, children: form }) }));
  });
  await flush();
}
async function clicar(el: Element | null) {
  expect(el).toBeTruthy();
  await act(async () => { (el as HTMLElement).click(); });
  await flush();
}
async function digitar(el: HTMLInputElement | HTMLTextAreaElement, valor: string) {
  const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  await act(async () => {
    Object.getOwnPropertyDescriptor(proto, "value")!.set!.call(el, valor);
    el.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await flush();
}
/** O contrato ativo não se salva sem item: uma linha com valor, para o teste que olha outra coisa */
async function umItem() {
  await clicar($$("button").find((b) => b.textContent?.includes("Linha em branco")) ?? null);
  await digitar($<HTMLInputElement>("[data-itens-contrato] [aria-label='Descrição do item']")!, "Visita mensal");
  await digitar($<HTMLInputElement>("[data-itens-contrato] [data-campo='unitario']")!, "100");
}
const sp = (t: string) => t.replace(/\u00a0/g, " ");

beforeEach(() => {
  (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
  nav.sp = new URLSearchParams("clienteId=c1");
  nav.push = [];
  chamadas.length = 0;
  rotas = {
    "GET /api/clientes": [{ id: "c1", nome: "Hotel Mirante" }],
    "GET /api/clientes/c1": CLIENTE,
    "GET /api/unidades?clienteId=c1": [],
    "GET /api/tecnicos?tipo=RESPONSAVEL_TECNICO": [],
    "GET /api/tipos-os": [],
    "GET /api/tecnicos": [],
    "POST /api/unidades": (init?: RequestInit) => ({ id: "u-novo", ...JSON.parse(String(init?.body)) }),
    "POST /api/contratos": { id: "ct-novo" },
    "GET /api/cadastros/servicos?ativo=todos": [
      { id: "s1", nome: "Manutenção preventiva", ativo: true }, { id: "s2", nome: "Consultoria", ativo: true }, { id: "s9", nome: "Antigo", ativo: false },
    ],
    "GET /api/contratos/previa-cobranca?servicoId=s1&valor=1000&clienteId=c1": {
      servico: { id: "s1", nome: "Manutenção preventiva", codigo: "MANU01", ativo: true }, bruto: 1000, total: 65, liquido: 935, pendenciasNfse: [],
      linhas: [{ chave: "iss", rotulo: "ISS retido", aliquota: 5, valor: 50 }, { chave: "ir", rotulo: "IR", aliquota: 1.5, valor: 15 }],
    },
    "GET /api/contratos/previa-cobranca?servicoId=s2&valor=1000&clienteId=c1": {
      servico: { id: "s2", nome: "Consultoria", codigo: "CONS01", ativo: true }, bruto: 1000, total: 0, liquido: 1000, linhas: [], pendenciasNfse: ["Código do serviço (LC 116)"],
    },
    "GET /api/contratos/previa-cobranca?servicoId=s9&valor=1000&clienteId=c1": {
      servico: { id: "s9", nome: "Antigo", codigo: null, ativo: false }, bruto: 1000, total: 0, liquido: 1000, linhas: [], pendenciasNfse: [],
    },
  };
  globalThis.fetch = vi.fn(async (u: any, init?: RequestInit) => {
    const metodo = (init?.method ?? "GET").toUpperCase();
    const url = String(u);
    chamadas.push({ url, metodo, corpo: init?.body ? JSON.parse(String(init.body)) : null });
    const r = rotas[`${metodo} ${url}`];
    if (r === undefined) return new Response("{}", { status: 404 });
    return new Response(JSON.stringify(typeof r === "function" ? (r as any)(init) : r), { status: 200, headers: { "Content-Type": "application/json" } });
  }) as any;
});
afterEach(async () => {
  await act(async () => root?.unmount());
  caixa?.remove();
});

// ═════════════════════════ Abas e campos ═════════════════════════
describe("uma página só, na ordem da venda", () => {
  it("tela cheia, com X, e só Cancelar e Salvar no rodapé; nada de abas, de status nem de Salvar e continuar", async () => {
    await montar();
    expect($("[data-tela-cheia]")).toBeTruthy();
    expect($$("[data-aba-contrato]")).toHaveLength(0);
    const rodape = $("[data-botoes-contrato='rodape']")!;
    expect([...rodape.querySelectorAll("button")].map((b) => b.textContent?.trim())).toEqual(["Cancelar", "Salvar"]);
    expect($$("button").filter((b) => b.textContent?.trim() === "Salvar")).toHaveLength(1);
    expect(document.body.textContent).not.toContain("Salvar e continuar");
    expect($('select[name="status"]')).toBeNull();
    expect(document.body.textContent).not.toContain("Recorrência de OS");
  });

  it("salvou: o Salvar fica travado até a tela trocar (outro clique não cria um segundo contrato); com erro, volta a valer", async () => {
    await montar();
    await umItem();
    rotas["POST /api/contratos"] = undefined; // a API recusa
    const salvar = () => $<HTMLButtonElement>("[data-salvar-contrato]")!;
    await clicar(salvar());
    expect([salvar().disabled, nav.push]).toEqual([false, []]);
    rotas["POST /api/contratos"] = { id: "ct-novo" };
    await clicar(salvar());
    expect(nav.push).toEqual(["/contratos/ct-novo"]);
    expect(salvar().disabled).toBe(true);
    await act(async () => { salvar().form!.requestSubmit(); });
    await flush();
    expect(chamadas.filter((c) => c.metodo === "POST" && c.url === "/api/contratos")).toHaveLength(2); // a recusada e a gravada
    expect(nav.push).toHaveLength(1);
  });

  it("os planos de manutenção ficam em Atendimento: no novo, o aviso; no salvo, os planos ligados e o atalho; sem o módulo PMOC, nada", async () => {
    await montar();
    expect(bloco("atendimento").querySelector("[data-planos-depois]")!.textContent).toContain("Salve o contrato para criar o plano de manutenção");
    await act(async () => root.unmount());
    caixa.remove();
    await montar(permissoesTotais(), undefined, undefined, ["pmoc"]);
    expect($("[data-planos-depois]")).toBeNull();
    await act(async () => root.unmount());
    caixa.remove();

    const { PlanosManutencaoDoContrato } = await import("@/components/pmoc/pmoc-do-contrato");
    nav.sp = new URLSearchParams("clienteId=c1&aba=planos");
    await montar(permissoesTotais(), undefined, createElement(PlanosManutencaoDoContrato, {
      planos: [{ id: "p1", nome: "PMOC Bloco B", status: "PUBLICADO", dataInicio: "2026-12-01", dataExpiracao: "2099-11-30" }],
      novoHref: "/pmoc/novo?clienteId=c1&contratoId=ct1", recorrenciaAntiga: true,
    }));
    const p = bloco("atendimento");
    expect(p.open).toBe(true); // ?aba=planos abre o bloco
    expect(p.querySelector("[data-pmoc-ligado='p1']")?.getAttribute("href")).toBe("/pmoc/p1");
    expect(p.textContent).toContain("Vigente");
    expect(p.querySelector("[data-novo-plano]")?.getAttribute("href")).toBe("/pmoc/novo?clienteId=c1&contratoId=ct1");
    expect(p.querySelector("[data-recorrencia-antiga]")?.textContent).toContain("não gera mais OS");
  });

  it("a ordem de preencher: informações, classificação, recorrência, itens, valor, pagamento; o resto recolhido", async () => {
    await montar();
    const marcas = ["data-informacoes-contrato", "data-classificacao", "data-recorrencia", "data-itens-do-contrato", "data-valor-do-contrato", "data-informacoes-pagamento"];
    const seletor = [...marcas.map((m) => `[${m}]`), "[data-bloco-recolhido]"].join(",");
    expect($$(seletor).map((e) => e.getAttribute("data-bloco-recolhido") ?? marcas.find((m) => e.hasAttribute(m)))).toEqual([
      ...marcas, "envio-automatico", "observacoes-pagamento", "informacoes-fiscais", "atendimento", "reajuste", "multa", "descricao", "opcoes-avancadas",
    ]);
    // Número antes do cliente, como no Conta Azul
    const rotulos = $$("[data-informacoes-contrato] label").map((l) => l.textContent!.replace("*", "").trim());
    expect(rotulos.findIndex((r) => r.startsWith("Número do contrato"))).toBeLessThan(rotulos.findIndex((r) => r.startsWith("Cliente")));
    for (const d of ["envio-automatico", "observacoes-pagamento", "informacoes-fiscais", "atendimento", "reajuste", "multa", "descricao", "opcoes-avancadas"]) expect(bloco(d).open).toBe(false);
    const t = pagina().textContent!;
    for (const campo of ["Cliente", "Número do contrato", "Repetir venda a cada", "Data de início", "Dia da geração das vendas", "Data da primeira venda", "Término", "Data de término",
      "Valor mensal", "Valor total", "Categoria financeira", "Centro de custo", "Forma de pagamento", "Conta de recebimento", "Vencer sempre no"]) expect(t).toContain(campo);
  });

  it("já vem preenchido como no Conta Azul: início e dia da geração de hoje, 12 meses, 30 dias para vencer, com as próximas datas", async () => {
    await montar();
    const hoje = chaveHojeBR();
    const br = (d: string) => d.split("-").reverse().join("/");
    expect($<HTMLInputElement>('input[aria-label="Data de início"]')!.value).toBe(br(hoje));
    expect($<HTMLSelectElement>("[data-dia-geracao]")!.value).toBe(String(Number(hoje.slice(8))));
    expect($("[data-primeira-venda]")!.textContent).toBe(br(hoje));
    expect($<HTMLSelectElement>("[data-termino]")!.value).toBe("12");
    expect(passoNaTela(caixa)).toBe(1);
    expect($<HTMLSelectElement>("[data-vencer-no]")!.value).toBe("DIAS");
    const datas = $("[data-vencimentos]")!.getAttribute("data-vencimentos")!.split(",");
    expect(datas).toHaveLength(4);
    expect(datas[0]).toBe(new Date(Date.parse(hoje) + 30 * 86_400_000).toISOString().slice(0, 10));
    // "No dia da geração", "Dias após a geração" e o dia fixo mudam as datas na hora
    const vencer = $<HTMLSelectElement>("[data-vencer-no]")!;
    await act(async () => { vencer.value = "GERACAO"; vencer.dispatchEvent(new Event("change", { bubbles: true })); });
    expect($("[data-vencimentos]")!.getAttribute("data-vencimentos")!.split(",")[0]).toBe(hoje);
    await act(async () => { vencer.value = "DIAS"; vencer.dispatchEvent(new Event("change", { bubbles: true })); });
    expect($<HTMLInputElement>('input[name="diasAposVencimento"]')!.value).toBe("30");
    await act(async () => { vencer.value = "10"; vencer.dispatchEvent(new Event("change", { bubbles: true })); });
    expect($("[data-vencimentos]")!.getAttribute("data-vencimentos")!.split(",").every((d) => d.endsWith("-10"))).toBe(true);
    expect($('input[name="diasAposVencimento"]')).toBeNull();
    // Início no passado: o primeiro vencimento é o que será criado (do mês atual em diante)
    const mes = Number(hoje.slice(0, 4)) * 12 + Number(hoje.slice(5, 7)) - 1;
    await digitar($<HTMLInputElement>('input[aria-label="Data de início"]')!, `01/01/${Number(hoje.slice(0, 4)) - 1}`);
    const termino = $<HTMLSelectElement>("[data-termino]")!;
    await act(async () => { termino.value = "24"; termino.dispatchEvent(new Event("change", { bubbles: true })); });
    await flush();
    expect($("[data-vencimentos]")!.getAttribute("data-vencimentos")!.split(",")[0]).toBe(`${Math.floor(mes / 12)}-${String((mes % 12) + 1).padStart(2, "0")}-10`);
  });

  it("No dia da geração grava 0 dias (vazio, no dia 1, valeria 30)", async () => {
    await montar();
    const vencer = $<HTMLSelectElement>("[data-vencer-no]")!;
    await act(async () => { vencer.value = "GERACAO"; vencer.dispatchEvent(new Event("change", { bubbles: true })); });
    await umItem(); await clicar($$("button").find((b) => b.textContent?.trim() === "Salvar")!);
    expect(chamadas.find((c) => c.metodo === "POST" && c.url === "/api/contratos")!.corpo).toMatchObject({ tipoVencimento: "DIAS_APOS_FATURAMENTO", diasAposVencimento: 0 });
  });

  it("licitação ganha: cliente, itens, vigência da ata e o aviso já vêm preenchidos; salvar liga a licitação", async () => {
    await montar(undefined, undefined, undefined, [], { daLicitacao: {
      licitacaoId: "lic1", numeroLicitacao: "PE-10/2027", clienteId: "c1", dataInicio: "2027-02-20", dataFim: "2028-02-19", descricaoServicos: "Manutenção dos aparelhos",
      itens: [{ servicoId: null, descricao: "Visita mensal", quantidade: 2, valorUnitario: 300 }], meses: 12, porMes: true, precoFinal: true,
    } });
    expect($("[data-contrato-da-licitacao=lic1]")!.textContent).toContain("PE-10/2027 (quantidades por mês, 12 meses de ata)");
    expect($<HTMLInputElement>('input[aria-label="Data de início"]')!.value).toBe("20/02/2027");
    expect($<HTMLSelectElement>("[data-termino]")!.value).toBe("12");
    await clicar($$("button").find((b) => b.textContent?.trim() === "Salvar")!);
    expect(chamadas.find((c) => c.metodo === "POST" && c.url === "/api/contratos")!.corpo).toMatchObject({
      origemLicitacaoId: "lic1", clienteId: "c1", dataInicio: "2027-02-20", dataFim: "2028-02-19",
      itens: [{ descricao: "Visita mensal", quantidade: 2, valorUnitario: 300 }],
    });
  });

  it("licitação ganha: um serviço só vale para todas as linhas da planilha", async () => {
    const linha = (descricao: string) => ({ servicoId: null, descricao, quantidade: 1, valorUnitario: 100 });
    await montar(undefined, undefined, undefined, [], { daLicitacao: {
      licitacaoId: "lic1", numeroLicitacao: "PE-10/2027", clienteId: "c1", dataInicio: "2027-02-20", dataFim: "2028-02-19", descricaoServicos: "Manutenção",
      itens: [linha("Preventiva"), linha("Corretiva")], meses: 12, porMes: true, precoFinal: true,
    }, catalogoServicos: [{ id: "s1", codigo: "MANU01", nome: "Manutenção preventiva", valorPadrao: 1000 }] });
    const sel = $<HTMLSelectElement>("[data-servico-da-licitacao] select")!;
    const servico = [...sel.options].find((o) => o.value)!.value;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")!.set!.call(sel, servico);
      sel.dispatchEvent(new Event("change", { bubbles: true }));
    });
    await clicar($$("button").find((b) => b.textContent?.trim() === "Salvar")!);
    const corpo = chamadas.find((c) => c.metodo === "POST" && c.url === "/api/contratos")!.corpo;
    expect(corpo.itens.map((i: { servicoId: string }) => i.servicoId)).toEqual([servico, servico]);
  });

  it("contrato comum não mostra o serviço da licitação", async () => {
    await montar();
    expect($("[data-servico-da-licitacao]")).toBeNull();
  });

  it("da licitação sem ata: as quantidades do edital são da vigência, e um clique divide pelas cobranças", async () => {
    const da = (porMes: boolean) => ({ daLicitacao: {
      licitacaoId: "lic1", numeroLicitacao: "PE-10/2027", clienteId: "c1", dataInicio: "2027-02-20", dataFim: "2028-02-19", descricaoServicos: "Manutenção",
      itens: [{ servicoId: null, descricao: "Preventiva", quantidade: 240, valorUnitario: 300 }], meses: 12, porMes, precoFinal: true,
    } });
    await montar(undefined, undefined, undefined, [], da(false));
    expect($("[data-total-da-licitacao]")!.textContent).toContain("12 cobranças");
    expect(sp($("[data-valor-cobranca]")!.textContent!)).toBe("R$ 72.000,00");
    await act(async () => { $<HTMLButtonElement>("[data-dividir-total]")!.click(); });
    await flush();
    expect(sp($("[data-valor-cobranca]")!.textContent!)).toBe("R$ 6.000,00");
    expect($("[data-total-da-licitacao]")).toBeNull();
    await act(async () => root.unmount());
    await montar(undefined, undefined, undefined, [], da(true));
    expect($("[data-total-da-licitacao]")).toBeNull();
  });

  it("o local da prestação sai do cadastro do cliente ou dos locais do contrato, sem digitar", async () => {
    await montar();
    expect($("[data-local-prestacao]")!.textContent).toContain("Belo Horizonte");
  });

  it("cobrança: 1, 2, 3 ou 6 meses e 1 ano", async () => {
    await montar();
    for (const n of [2, 3, 4, 6, 12, 18, 24, 60, 1]) { await escolherIntervalo(caixa, n); expect(passoNaTela(caixa)).toBe(n); }
  });

  it("os blocos recolhidos trazem o que saiu da frente: fiscal, atendimento, reajuste e opções avançadas", async () => {
    await montar();
    expect(bloco("informacoes-fiscais").querySelector<HTMLSelectElement>('select[name="nfseReferencia"]')!.value).toBe("CORRENTE");
    const at = bloco("atendimento").textContent!;
    // Anotações 01/12 (D): a ART vem do cadastro (o vencimento é o dela): um campo só, sem número/vencimento digitados
    for (const c of ["Locais cobertos", "Prazo de atendimento", "Responsável técnico", "Do cadastro de ARTs do cliente"]) expect(at).toContain(c);
    // D15: "RT e ART no PDF", alertas e renovação ainda sem rotina ficam fora da tela (tests/unit/decisoes-operacao-ui)
    expect(at).not.toContain("PDF/relatório da OS");
    const av = bloco("opcoes-avancadas");
    expect(av.querySelector<HTMLSelectElement>('select[name="tipo"]')!.value).toBe("MANUTENCAO_PREVENTIVA");
    expect(av.textContent).toContain("Sábados, domingos e feriados");
    expect(av.textContent).toContain("1º vencimento");
    for (const d of ["data-faturamento-adicionais", "data-materiais-campo-contrato", "data-reembolsa-despesas-contrato"]) expect(av.querySelector(`[${d}]`)).toBeTruthy();
    for (const c of ["Alertas de vencimento", "Renovação automática"]) expect(pagina().textContent).not.toContain(c);
  });

  it("nasce ativo; Aguardar a assinatura (nas opções avançadas) deixa as cobranças para quando for ativado", async () => {
    await montar();
    await clicar($("[data-aguardar-assinatura] button[role=switch]"));
    await umItem(); await clicar($$("button").find((b) => b.textContent?.trim() === "Salvar")!);
    const post = chamadas.find((c) => c.metodo === "POST" && c.url === "/api/contratos")!.corpo;
    expect(post).toMatchObject({ status: "AGUARDANDO_ASSINATURA", dataInicio: chaveHojeBR(), diaFaturamento: Number(chaveHojeBR().slice(8)) });
    expect(post.dataFim).toBeTruthy(); // 12 meses, calculado
  });

  it("a multa de rescisão (D5) é opcional: sem multa por padrão; em % ou em valor, vai no salvar", async () => {
    await montar();
    const m = bloco("multa");
    const tipo = m.querySelector<HTMLSelectElement>("[data-multa-rescisao-tipo]")!;
    expect(tipo.value).toBe("");
    expect(m.querySelector("[data-multa-rescisao]")).toBeNull();
    await act(async () => { tipo.value = "PERCENTUAL"; tipo.dispatchEvent(new Event("change", { bubbles: true })); });
    await flush();
    await digitar(m.querySelector<HTMLInputElement>("[data-multa-rescisao]")!, "12,5"); // com type="number", o navegador em inglês lia 125
    await umItem(); await clicar($$("button").find((b) => b.textContent?.trim() === "Salvar")!);
    expect(chamadas.find((c) => c.metodo === "POST" && c.url === "/api/contratos")!.corpo).toMatchObject({ multaRescisaoTipo: "PERCENTUAL", multaRescisao: 12.5 });
  });

  it("o que saiu não aparece em lugar nenhum (itens inclusos, visitas, RT na NFS-e)", async () => {
    await montar();
    for (const fora of ["Itens inclusos", "Outros itens inclusos", "Período das visitas", "período de referência", "Configurações da NFS-e"])
      expect(pagina().textContent).not.toContain(fora);
    expect(chamadas.some((c) => c.url.startsWith("/api/servicos"))).toBe(false);
  });
});

// ═════════════════════════ Descrição com limite ═════════════════════════
describe("nome do contrato e descrição nas OS (como no Field)", () => {
  it("o nome é opcional, até 50 letras; a chave nasce desligada; os dois vão no salvar", async () => {
    await montar();
    const nome = $<HTMLInputElement>("[data-nome-do-contrato]")!;
    expect([nome.value, nome.maxLength]).toEqual(["", 50]);
    const chave = $$("[role=switch]").find((b) => b.closest("label")?.textContent?.startsWith("Replicar descrição nas ordens de serviço"))!;
    expect(chave.getAttribute("aria-checked")).toBe("false");
    await digitar(nome, "  Lojas do centro ");
    await clicar(chave);
    await umItem(); await clicar($$("button").find((x) => x.textContent?.trim() === "Salvar")!);
    expect(chamadas.find((c) => c.metodo === "POST" && c.url === "/api/contratos")!.corpo).toMatchObject({ nome: "Lojas do centro", replicarDescricaoOs: true });
  });
});

describe("descrição dos serviços: limite e contador", () => {
  it("maxLength 1000 e contador “x/1000” acompanhando", async () => {
    await montar();
    const campo = $<HTMLTextAreaElement>("[data-descricao-servicos]")!;
    expect(campo.maxLength).toBe(1000);
    expect($("[data-contador-descricao]")!.textContent).toBe("0/1000");
    await digitar(campo, "Manutenção preventiva");
    expect($("[data-contador-descricao]")!.textContent).toBe("21/1000");
    await digitar(campo, "x".repeat(1000));
    expect($("[data-contador-descricao]")!.textContent).toBe("1000/1000");
  });
});

// ═════════════════════════ 1º local = endereço do cliente ═════════════════════════
describe("1º local coberto vem do cadastro do cliente", () => {
  it("cliente com endereço e sem local igual: vem preenchido, com excluir; salvar cria o local e liga ao contrato", async () => {
    await montar();
    const pend = $("[data-local-pendente]")!;
    expect(pend).toBeTruthy();
    expect(pend.textContent).toContain("Rua A, 10, Centro, Belo Horizonte, MG");
    expect($('[data-excluir-local="pendente"]')).toBeTruthy();
    // Salvar: cria o local (uma vez) e manda o id no contrato; nada de campo que saiu
    await umItem(); await clicar($$("button").find((b) => b.textContent?.trim() === "Salvar")!);
    const criarLocal = chamadas.filter((c) => c.metodo === "POST" && c.url === "/api/unidades");
    expect(criarLocal).toHaveLength(1);
    expect(criarLocal[0].corpo).toMatchObject({ clienteId: "c1", logradouro: "Rua A", numero: "10", cidade: "Belo Horizonte", principal: true });
    const post = chamadas.find((c) => c.metodo === "POST" && c.url === "/api/contratos")!;
    expect(post.corpo.unidadeIds).toEqual(["u-novo"]);
    expect(post.corpo).toMatchObject({ tipo: "MANUTENCAO_PREVENTIVA", periodicidade: "MENSAL", clienteId: "c1" });
    for (const k of ["servicosNFSeIds", "descricaoNFSe", "itensInclusos", "qtdVisitas", "periodoVisitas", "exibirRTNFSe", "adicionarPeriodoRef"]) expect(post.corpo).not.toHaveProperty(k);
  });

  it("excluir o local sugerido: some, não volta e não é criado ao salvar", async () => {
    await montar();
    await clicar($('[data-excluir-local="pendente"]'));
    expect($("[data-local-pendente]")).toBeNull();
    expect(bloco("atendimento").textContent).toContain("Nenhum local coberto.");
    await umItem(); await clicar($$("button").find((b) => b.textContent?.trim() === "Salvar")!);
    expect(chamadas.some((c) => c.metodo === "POST" && c.url === "/api/unidades")).toBe(false);
    expect(chamadas.find((c) => c.metodo === "POST" && c.url === "/api/contratos")!.corpo.unidadeIds).toEqual([]);
  });

  it("não duplica: se o cliente já tem um local com esse endereço, é ele que entra (com excluir)", async () => {
    rotas["GET /api/unidades?clienteId=c1"] = [
      { id: "u-filial", nome: "Filial", logradouro: "Rua B", numero: "5" },
      { id: "u-matriz", nome: "Matriz", logradouro: "RUA A", numero: "10", ativo: true },
    ];
    await montar();
    expect($("[data-local-pendente]")).toBeNull();
    expect($$("[data-local]").map((e) => e.getAttribute("data-local"))).toEqual(["u-matriz"]);
    expect($('[data-adicionar-local="u-filial"]')).toBeTruthy();
    await clicar($('[data-excluir-local="u-matriz"]'));
    expect($$("[data-local]")).toHaveLength(0);
    expect($('[data-adicionar-local="u-matriz"]')).toBeTruthy();
  });

  it("cliente sem endereço: nada é sugerido", async () => {
    rotas["GET /api/clientes/c1"] = { id: "c1", nome: "Hotel Mirante", endereco: null, cidade: null };
    await montar();
    expect($("[data-local-pendente]")).toBeNull();
    expect($$("[data-local]")).toHaveLength(0);
  });

  it("contrato que já tem locais: não mexe", async () => {
    rotas["GET /api/unidades?clienteId=c1&manter=u-filial"] = [{ id: "u-filial", nome: "Filial", logradouro: "Rua B", numero: "5" }];
    nav.sp = new URLSearchParams();
    await montar(permissoesTotais(), {
      id: "ct1", clienteId: "c1", numero: "CT-1", tipo: "LOCACAO", status: "ATIVO", periodicidade: "TRIMESTRAL", dataInicio: new Date("2026-01-01"),
      unidades: [{ unidade: { id: "u-filial", nome: "Filial", logradouro: "Rua B", numero: "5" } }], anexos: [], reajustes: [], historicoStatus: [], recorrenciasLocais: [],
    });
    expect($("[data-local-pendente]")).toBeNull();
    expect($$("[data-local]").map((e) => e.getAttribute("data-local"))).toEqual(["u-filial"]);
    // Tipo e periodicidade do contrato existente são mantidos
    expect(passoNaTela(caixa)).toBe(3);
    expect($<HTMLSelectElement>('select[name="tipo"]')!.value).toBe("LOCACAO");
  });

  it("sem permissão de cadastrar endereço: não sugere local novo (só o que já existe)", async () => {
    await montar({ ...permissoesVazias(), contratos: { visualizar: true }, clientes: { visualizar: true } });
    expect($("[data-local-pendente]")).toBeNull();
  });
});

// ═════════════════════════ Itens (Contratos 15/12) + prévia da cobrança (PR2) ═════════════════════════
describe("itens do contrato: valor e serviço da nota derivados; prévia cobrança − retenções = cobrado", () => {
  const esperar = async (ms = 300) => { await act(async () => { await new Promise((r) => setTimeout(r, ms)); }); await flush(); };
  const previas = () => chamadas.filter((c) => c.url.startsWith("/api/contratos/previa-cobranca"));
  const linhas = () => $$("[data-itens-contrato] [data-item-linha]");
  const celula = (linha: Element, c: string) => linha.querySelector<HTMLInputElement>(`[data-campo='${c}']`)!;
  const adicionar = async (nome: string) => {
    await digitar($<HTMLInputElement>("[data-itens-contrato] input[placeholder='Pesquisar serviço por nome ou código...']")!, nome.slice(0, 5));
    await clicar($$("button").find((b) => b.textContent?.includes(nome))!);
  };
  const editar = (extra: Record<string, unknown> = {}) => ({
    id: "ct1", clienteId: "c1", numero: "CT-1", tipo: "MANUTENCAO_PREVENTIVA", status: "ATIVO", periodicidade: "MENSAL",
    dataInicio: new Date("2026-11-01"), valorMensal: 1000, unidades: [], anexos: [], reajustes: [], historicoStatus: [], recorrenciasLocais: [], ...extra,
  });
  const montarComCatalogo = async (initialData?: any) => {
    const { ContratoForm } = await import("@/components/forms/contrato-form");
    const { PermissoesProvider } = await import("@/components/providers/permissoes-provider");
    const { ModulosProvider } = await import("@/components/providers/modulos-provider");
    caixa = document.createElement("div");
    document.body.appendChild(caixa);
    root = createRoot(caixa);
    const catalogoServicos = [
      { id: "s1", codigo: "MANU01", nome: "Manutenção preventiva", valorPadrao: 1000 },
      { id: "s2", codigo: "CONS01", nome: "Consultoria", valorPadrao: 250 },
    ];
    await act(async () => {
      root.render(createElement(ModulosProvider, { desligados: [], children: createElement(PermissoesProvider, { role: "OPERADOR", permissoes: permissoesTotais(), children: createElement(ContratoForm, { initialData, catalogoServicos }) }) }));
    });
    await flush();
  };

  it("contrato novo: sem itens, o valor é “—”, a prévia avisa que falta o serviço; nada é calculado; o seletor “Serviço da nota” saiu", async () => {
    await montarComCatalogo();
    expect(sp($("[data-valor-cobranca]")!.textContent!)).toBe("—");
    expect($('[data-servico-padrao] [name="servicoId"]')).toBeNull();
    const aviso = $("[data-sem-servico]")!;
    expect(aviso.textContent).toContain("Sem serviço do catálogo nos itens, a nota da cobrança fica pendente até alguém escolher o serviço.");
    const dica = aviso.querySelector<HTMLButtonElement>('button[aria-label*="Serviço padrão"]')!;
    expect(dica.parentElement!.closest("button, a")).toBeNull();
    expect(document.getElementById(dica.getAttribute("aria-describedby")!)!.textContent).toContain("a emissão automática fica liberada");
    expect(previas()).toHaveLength(0);
  });

  it("adicionar itens: subtotal, desconto em R$ e em %, total líquido = valor da cobrança (só leitura); o POST leva os itens e o desconto, não o valor", async () => {
    await montarComCatalogo();
    await adicionar("Manutenção preventiva");
    await adicionar("Consultoria");
    expect(linhas()).toHaveLength(2);
    await digitar(celula(linhas()[1], "quantidade"), "2");
    expect(sp($("[data-total-itens]")!.textContent!)).toBe("R$ 1.500,00");
    expect(sp($("[data-valor-cobranca]")!.textContent!)).toBe("R$ 1.500,00");
    await digitar($<HTMLInputElement>("[data-campo-desconto]")!, "100");
    expect(sp($("[data-total-desconto]")!.textContent!)).toBe("R$ 100,00");
    expect(sp($("[data-total-liquido]")!.textContent!)).toBe("R$ 1.400,00");
    await clicar($('[data-tipo-desconto="PERCENTUAL"]'));
    expect(sp($("[data-total-desconto]")!.textContent!)).toBe("R$ 1.500,00"); // 100% (o campo ficou em 100)
    await digitar($<HTMLInputElement>("[data-campo-desconto]")!, "10");
    expect(sp($("[data-total-liquido]")!.textContent!)).toBe("R$ 1.350,00");
    expect(sp($("[data-valor-cobranca]")!.textContent!)).toBe("R$ 1.350,00");
    // o serviço da nota é o do 1º item: a prévia usa ele e o valor líquido
    await esperar();
    expect(previas().at(-1)!.url).toBe("/api/contratos/previa-cobranca?servicoId=s1&valor=1350&clienteId=c1");
    await clicar($$("button").find((b) => b.textContent?.trim() === "Salvar")!);
    const post = chamadas.find((c) => c.metodo === "POST" && c.url === "/api/contratos")!.corpo;
    expect(post.itens).toEqual([
      { servicoId: "s1", descricao: "Manutenção preventiva", quantidade: 1, valorUnitario: 1000 },
      { servicoId: "s2", descricao: "Consultoria", quantidade: 2, valorUnitario: 250 },
    ]);
    expect([post.descontoTipo, post.desconto]).toEqual(["PERCENTUAL", 10]);
    expect([post.valorMensal, post.valorTotal, post.servicoId]).toEqual([undefined, undefined, undefined]);
  });

  it("contrato de antes (sem item): abre com o item único de sempre (o valor e o serviço da nota); a prévia é a dele", async () => {
    nav.sp = new URLSearchParams();
    rotas["PUT /api/contratos/ct1"] = { id: "ct1" };
    await montarComCatalogo(editar({ servicoId: "s1" }));
    await esperar();
    expect(linhas()).toHaveLength(1);
    // (o item do catálogo mostra o nome e o detalhe em partes; o texto inteiro vai no PUT, abaixo)
    expect(previas().at(-1)!.url).toBe("/api/contratos/previa-cobranca?servicoId=s1&valor=1000&clienteId=c1");
    expect($("[data-previa-cobranca]")!.textContent!.replace(/\s+/g, " ")).toContain("Cobrança R$ 1.000,00 − retenções R$ 65,00 = cobrado R$ 935,00");
    await clicar($$("button").find((b) => b.textContent?.trim() === "Salvar")!);
    const put = chamadas.find((c) => c.metodo === "PUT" && c.url === "/api/contratos/ct1")!.corpo;
    expect(put.itens).toEqual([{ servicoId: "s1", descricao: "Contrato CT-1 — mensalidade", quantidade: 1, valorUnitario: 1000 }]);
  });

  it("os itens gravados abrem na ordem; item com quantidade zero não sai: o erro fica na célula e nada vai ao servidor", async () => {
    nav.sp = new URLSearchParams();
    rotas["PUT /api/contratos/ct1"] = { id: "ct1" };
    await montarComCatalogo(editar({
      valorMensal: 900, descontoTipo: "VALOR", desconto: 100,
      itens: [
        { id: "i1", servicoId: "s2", descricao: "Consultoria", quantidade: 2, valorUnitario: 250 },
        { id: "i2", servicoId: null, descricao: "Relatório mensal", quantidade: 1, valorUnitario: 500 },
      ],
    }));
    expect(linhas().map((l) => l.querySelector<HTMLInputElement>('[aria-label="Descrição do item"]')!.value)).toEqual(["Consultoria", "Relatório mensal"]);
    expect(sp($("[data-total-liquido]")!.textContent!)).toBe("R$ 900,00");
    await digitar(celula(linhas()[0], "quantidade"), "0");
    await clicar($$("button").find((b) => b.textContent?.trim() === "Salvar")!);
    expect(chamadas.some((c) => c.metodo === "PUT")).toBe(false);
    expect(celula(linhas()[0], "quantidade").getAttribute("aria-invalid")).toBe("true");
  });
});

// ═════════════════════════ PR3-A: cobrança e faturamento automático ═════════════════════════
describe("PR3-A: cobrança a cada N meses e faturamento automático", () => {
  const editarCt = (extra: Record<string, unknown> = {}) => ({
    id: "ct1", clienteId: "c1", numero: "CT-1", tipo: "MANUTENCAO_PREVENTIVA", status: "ATIVO", periodicidade: "MENSAL",
    dataInicio: new Date("2026-09-01T00:00:00"), dataFim: new Date("2027-08-31T00:00:00"), valorMensal: 900,
    unidades: [], anexos: [], reajustes: [], historicoStatus: [], recorrenciasLocais: [], ...extra,
  });
  const escolherCobranca = async (v: string) => {
    await escolherFrequencia(caixa, v);
    await flush();
  };
  const sw = (rotulo: string) => $$('button[role="switch"]').find((b) => document.getElementById(b.getAttribute("aria-labelledby")!)?.textContent === rotulo) as HTMLButtonElement;
  const salvar = async () => {
    await clicar($$("button").find((b) => b.textContent?.trim() === "Salvar")!);
    return chamadas.find((c) => c.metodo === "PUT" && c.url === "/api/contratos/ct1")!.corpo;
  };

  it("mensal: “Valor mensal” e total = 12 meses; trimestral: “Valor da cobrança”, “R$ 900,00 · a cada 3 meses” e total = 4 cobranças", async () => {
    nav.sp = new URLSearchParams();
    await montar(permissoesTotais(), editarCt());
    const p = pagina();
    expect(p.textContent).toContain("Valor mensal (R$)");
    expect(sp($("[data-valor-total]")!.textContent!)).toBe("R$ 10.800,00");
    await escolherCobranca("TRIMESTRAL");
    expect(p.textContent).not.toContain("Valor mensal (R$)");
    expect(p.textContent).toContain("Valor da cobrança (R$)");
    expect(sp(p.textContent!)).toContain("R$ 900,00 · a cada 3 meses");
    expect(sp($("[data-valor-total]")!.textContent!)).toBe("R$ 3.600,00(4 cobranças)");
    await escolherCobranca("ANUAL");
    expect(sp(p.textContent!)).toContain("R$ 900,00 · por ano");
    expect(sp($("[data-valor-total]")!.textContent!)).toBe("R$ 900,00(1 cobrança)");
    rotas["PUT /api/contratos/ct1"] = { id: "ct1" };
    expect((await salvar()).periodicidade).toBe("ANUAL");
  });

  it("visitas separadas da cobrança: abre Igual à cobrança; Outra frequência grava os meses e não muda o valor; volta a seguir", async () => {
    nav.sp = new URLSearchParams();
    await montar(permissoesTotais(), editarCt());
    rotas["PUT /api/contratos/ct1"] = { id: "ct1" };
    const escolha = () => $("[data-frequencia-visitas]") as HTMLSelectElement;
    expect(escolha().value).toBe("IGUAL");
    expect($("[data-visitas-quantidade]")).toBeNull();
    await act(async () => { Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")!.set!.call(escolha(), "OUTRA"); escolha().dispatchEvent(new Event("change", { bubbles: true })); });
    await digitar($("[data-visitas-quantidade]") as HTMLInputElement, "3");
    expect(sp($("[data-valor-total]")!.textContent!)).toBe("R$ 10.800,00");
    const corpo = await salvar();
    expect([corpo.periodicidade, corpo.intervaloMeses, corpo.intervaloVisitas]).toEqual(["MENSAL", null, 3]);
  });

  it("caçada, 38ª volta: sem ajuste gravado (veio de orçamento ou de planilha), abrir e salvar mantém a data; antes gravava Antecipar", async () => {
    nav.sp = new URLSearchParams();
    await montar(permissoesTotais(), editarCt({ ajusteFinsDeSemana: null }));
    rotas["PUT /api/contratos/ct1"] = { id: "ct1" };
    expect((await salvar()).ajusteFinsDeSemana).toBe("MANTER");
  });

  it("contrato antigo semanal/quinzenal abre como mensal (o seletor não oferece os dois)", async () => {
    nav.sp = new URLSearchParams();
    await montar(permissoesTotais(), editarCt({ periodicidade: "QUINZENAL" }));
    expect(passoNaTela(caixa)).toBe(1);
  });

  it("sem Financeiro › Medições: as chaves aparecem travadas, com o porquê; o salvar não mexe nelas", async () => {
    nav.sp = new URLSearchParams();
    rotas["PUT /api/contratos/ct1"] = { id: "ct1" };
    await montar({ ...permissoesVazias(), contratos: { visualizar: true, editar: true }, clientes: { visualizar: true } }, editarCt({ faturamentoAutomatico: true }));
    expect(sw("Faturamento automático").disabled).toBe(true);
    expect(sw("Faturamento automático").getAttribute("aria-checked")).toBe("true");
    expect(sw("Aprovar sem esperar o cliente").disabled).toBe(true);
    expect($("[data-automacao-sem-permissao]")!.textContent).toBe("Só quem tem a permissão Financeiro › Faturamento de contratos liga o faturamento automático.");
    await clicar(sw("Faturamento automático"));
    expect(sw("Faturamento automático").getAttribute("aria-checked")).toBe("true");
    const corpo = await salvar();
    expect([corpo.faturamentoAutomatico, corpo.aprovacaoAutomatica]).toEqual([true, false]); // o mesmo que estava gravado
  });

  it("com a permissão: liga o automático, libera a aprovação automática; desligar o automático desliga a aprovação; ⓘ fora de botão; período na nota vai junto", async () => {
    nav.sp = new URLSearchParams();
    // Sem a resposta do PUT: a gravação é recusada e a tela continua aberta, para salvar mais de uma vez
    await montar(permissoesTotais(), editarCt());
    expect($("[data-automacao-sem-permissao]")).toBeNull();
    expect(sw("Aprovar sem esperar o cliente").disabled).toBe(true); // só com o automático ligado
    await clicar(sw("Faturamento automático"));
    expect(sw("Faturamento automático").getAttribute("aria-checked")).toBe("true");
    expect($("[data-automacao]")!.textContent).toContain("A fatura sai sozinha no dia de faturamento, por mês.");
    expect(sw("Aprovar sem esperar o cliente").disabled).toBe(false);
    await clicar(sw("Aprovar sem esperar o cliente"));
    for (const rotulo of ["Faturamento automático", "Aprovar sem esperar o cliente"]) {
      const dica = $(`[data-automacao] button[aria-label*="${rotulo}"]`)!;
      expect(dica.parentElement!.closest("button, a")).toBeNull();
    }
    const dicaAuto = $<HTMLButtonElement>('[data-automacao] button[aria-label*="Faturamento automático"]')!;
    expect(document.getElementById(dicaAuto.getAttribute("aria-describedby")!)!.textContent).toContain("tenta por 2 dias e avisa no sino");
    const ref = $<HTMLSelectElement>('select[name="nfseReferencia"]')!;
    await act(async () => { ref.value = "ANTERIOR"; ref.dispatchEvent(new Event("change", { bubbles: true })); });
    await flush();
    let corpo = await salvar();
    expect([corpo.faturamentoAutomatico, corpo.aprovacaoAutomatica, corpo.nfseReferencia]).toEqual([true, true, "ANTERIOR"]);
    chamadas.length = 0;
    await clicar(sw("Faturamento automático"));
    expect(sw("Aprovar sem esperar o cliente").getAttribute("aria-checked")).toBe("false");
    corpo = await salvar();
    expect([corpo.faturamentoAutomatico, corpo.aprovacaoAutomatica]).toEqual([false, false]);
  });

  it("Loja de Módulos: NFS-e desligada — a chave da NFS-e automática trava (o valor salvo não muda) e diz o porquê; o boleto segue", async () => {
    nav.sp = new URLSearchParams();
    rotas["PUT /api/contratos/ct1"] = { id: "ct1" };
    chamadas.length = 0;
    await montar(permissoesTotais(), editarCt({ faturamentoAutomatico: true, emitirNfseAuto: true, emitirBoletoAuto: true }), undefined, ["fiscal"]);
    expect([sw("Emitir a NFS-e sozinha").disabled, sw("Emitir e enviar o boleto sozinho").disabled]).toEqual([true, false]);
    expect(sw("Emitir a NFS-e sozinha").getAttribute("aria-checked")).toBe("true");
    expect($("[data-nfse-desligada]")!.textContent).toContain("Módulo NFS-e desligado");
    expect($("[data-automacao-sem-permissao-etapa]")).toBeNull();
    const corpo = await salvar();
    expect([corpo.emitirNfseAuto, corpo.emitirBoletoAuto]).toEqual([true, true]);
    await act(async () => root.unmount());
    caixa.remove();
  });

  it("PR2b (como no CA): com a NFS-e automática, escolhe quando emitir (assim que gerada / só quando paga); o dia do e-mail com os detalhes vai no salvar", async () => {
    nav.sp = new URLSearchParams();
    rotas["PUT /api/contratos/ct1"] = { id: "ct1" };
    chamadas.length = 0;
    await montar(permissoesTotais(), editarCt({ faturamentoAutomatico: true }));
    expect($("[data-nfse-quando]")).toBeNull(); // só com a NFS-e automática
    await clicar(sw("Emitir a NFS-e sozinha"));
    const radios = $$('[data-nfse-quando] input[type="radio"]') as HTMLInputElement[];
    expect(radios.map((r) => r.parentElement!.textContent)).toEqual(["Assim que a cobrança for gerada", "Só quando a cobrança for paga"]);
    expect(radios.map((r) => r.checked)).toEqual([true, false]);
    expect($("[data-nfse-quando-pago-aviso]")).toBeNull();
    await clicar(radios[1]);
    expect($("[data-nfse-quando-pago-aviso]")!.textContent).toContain("A nota sai no dia seguinte ao pagamento");
    const dia = $<HTMLInputElement>('[data-email-detalhes] input[name="emailDetalhesDia"]')!;
    expect(dia.disabled).toBe(false);
    await digitar(dia, "5");
    const corpo = await salvar();
    expect([corpo.emitirNfseAuto, corpo.nfseSoQuandoPago, Number(corpo.emailDetalhesDia)]).toEqual([true, true, 5]);
    await act(async () => root.unmount());
    caixa.remove();
  });

  it("PR3-B: NFS-e e boleto automáticos — cada um pede a sua permissão; ligam com o automático; desligar o automático desliga os dois; sem serviço avisa", async () => {
    nav.sp = new URLSearchParams();
    // Sem a resposta do PUT: a gravação é recusada e a tela continua aberta, para salvar mais de uma vez
    // Só Medições: as duas chaves travadas, com o porquê
    await montar({ ...permissoesVazias(), contratos: { visualizar: true, editar: true }, clientes: { visualizar: true }, financeiro: { visualizar: true, medicoes: true } }, editarCt({ faturamentoAutomatico: true }));
    expect([sw("Emitir a NFS-e sozinha").disabled, sw("Emitir e enviar o boleto sozinho").disabled]).toEqual([true, true]);
    expect($("[data-automacao-sem-permissao-etapa]")!.textContent).toBe("Faltam as permissões Financeiro › Fiscal e Contas a receber.");
    await act(async () => root.unmount());
    caixa.remove();
    // Medições + Fiscal: só o boleto travado
    await montar({ ...permissoesVazias(), contratos: { visualizar: true, editar: true }, clientes: { visualizar: true }, financeiro: { visualizar: true, medicoes: true, fiscal: true } }, editarCt({ faturamentoAutomatico: true, emitirNfseAuto: true, emitirBoletoAuto: true }));
    expect([sw("Emitir a NFS-e sozinha").disabled, sw("Emitir e enviar o boleto sozinho").disabled]).toEqual([false, true]);
    expect($("[data-automacao-sem-permissao-etapa]")!.textContent).toBe("Falta a permissão Financeiro › Contas a receber.");
    // Desligar o automático desliga só o que esta pessoa pode mexer (o boleto fica como está: o servidor recusaria)
    chamadas.length = 0;
    await clicar(sw("Faturamento automático"));
    const semCr = await salvar();
    expect([semCr.faturamentoAutomatico, semCr.emitirNfseAuto, semCr.emitirBoletoAuto]).toEqual([false, false, true]);
    await act(async () => root.unmount());
    caixa.remove();
    // Tudo: liga as duas; sem serviço da nota, a NFS-e avisa
    chamadas.length = 0;
    await montar(permissoesTotais(), editarCt());
    expect([sw("Emitir a NFS-e sozinha").disabled, sw("Emitir e enviar o boleto sozinho").disabled]).toEqual([true, true]); // só com o automático ligado
    expect($("[data-automacao-sem-permissao-etapa]")).toBeNull();
    await clicar(sw("Faturamento automático"));
    await clicar(sw("Emitir a NFS-e sozinha"));
    await clicar(sw("Emitir e enviar o boleto sozinho"));
    expect($("[data-automacao]")!.textContent).toContain("Escolha o serviço do catálogo nos itens: sem ele, a NFS-e fica pendente.");
    for (const rotulo of ["Emitir a NFS-e sozinha", "Emitir e enviar o boleto sozinho"]) {
      const dica = $(`[data-automacao] button[aria-label*="${rotulo}"]`)!;
      expect(dica.parentElement!.closest("button, a")).toBeNull();
    }
    let corpo = await salvar();
    expect([corpo.emitirNfseAuto, corpo.emitirBoletoAuto]).toEqual([true, true]);
    chamadas.length = 0;
    await clicar(sw("Faturamento automático"));
    expect([sw("Emitir a NFS-e sozinha").getAttribute("aria-checked"), sw("Emitir e enviar o boleto sozinho").getAttribute("aria-checked")]).toEqual(["false", "false"]);
    corpo = await salvar();
    expect([corpo.faturamentoAutomatico, corpo.emitirNfseAuto, corpo.emitirBoletoAuto]).toEqual([false, false, false]);
  });

  it("PR4: reajuste anual — sugere no aniversário (com link para decidir), mostra o próximo, histórico com quem decidiu; índice mostra o mês", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-11-15T15:00:00.000Z"));
    try {
      nav.sp = new URLSearchParams();
      // Aniversário chegou (nov/2026, 12 meses depois de nov/2025) e ninguém decidiu
      await montar(permissoesTotais(), editarCt({ dataInicio: new Date("2025-11-01T00:00:00"), dataFim: null, valorMensal: 1000, reajusteAtivo: true, reajusteIndice: "PERCENTUAL_FIXO", reajustePercentual: 5 }));
      expect(sw("Reajuste anual")).toBeTruthy();
      const dica = $('button[aria-label*="Reajuste anual"]')!;
      expect(dica.parentElement!.closest("button, a")).toBeNull();
      const pend = $("[data-proximo-reajuste]")!;
      expect([pend.getAttribute("data-proximo-reajuste"), sp(pend.textContent!)]).toEqual(["pendente", "Aniversário de nov/2026: R$ 1.000,00 → R$ 1.050,00. Decidir em Contratos › Reajustes"]);
      expect(pend.querySelector("a")!.getAttribute("href")).toBe("/contratos/reajustes");
      // Mês de aniversário em março: o 1º só depois de 12 meses (mar/2027)
      const mes = $<HTMLSelectElement>('select[name="reajusteMesAniversario"]')!;
      await act(async () => { mes.value = "3"; mes.dispatchEvent(new Event("change", { bubbles: true })); });
      await flush();
      expect(sp($("[data-proximo-reajuste]")!.textContent!)).toBe("Próximo reajuste: mar/2027 · R$ 1.000,00 → R$ 1.050,00");
      // Índice (IPCA): mostra o mês; o percentual é informado em Reajustes
      const ind = $<HTMLSelectElement>('select[name="reajusteIndice"]')!;
      await act(async () => { ind.value = "IPCA"; ind.dispatchEvent(new Event("change", { bubbles: true })); });
      await flush();
      expect($("[data-proximo-reajuste]")!.textContent).toBe("Próximo reajuste: mar/2027 · IPCA");
      expect(caixa.textContent).toContain("O percentual é informado em Contratos › Reajustes.");
      await act(async () => root.unmount());
      caixa.remove();

      // Já decidido este ano: mostra o do ano que vem; histórico com a decisão e quem decidiu
      await montar(permissoesTotais(), editarCt({
        dataInicio: new Date("2025-11-01T00:00:00"), dataFim: null, valorMensal: 1050, reajusteAtivo: true, reajusteIndice: "PERCENTUAL_FIXO", reajustePercentual: 5,
        reajustes: [
          { id: "r2", data: "2026-11-10T12:00:00.000Z", indice: "PERCENTUAL_FIXO", percentual: 5, valorAnterior: 1000, valorNovo: 1050, anoReferencia: 2026, situacao: "APLICADO", usuario: { nome: "Ana" } },
          { id: "r1", data: "2025-11-10T12:00:00.000Z", indice: "PERCENTUAL_FIXO", percentual: 4.5, valorAnterior: 1000, valorNovo: 1000, anoReferencia: 2025, situacao: "DISPENSADO", motivo: "cliente pediu", usuario: { nome: "Bia" } },
        ],
      }));
      expect(sp($("[data-proximo-reajuste]")!.textContent!)).toBe("Próximo reajuste: nov/2027 · R$ 1.050,00 → R$ 1.102,50");
      const linhas = [...caixa.querySelectorAll("[data-reajuste-historico]")].map((tr) => [...tr.querySelectorAll("td")].map((td) => td.textContent));
      expect(linhas).toEqual([
        ["10/11/2026", "2026", "Aplicado", "5%", "1.000,00", "1.050,00", "Ana"],
        ["10/11/2025", "2025", "Dispensado · cliente pediu", "4,5%", "1.000,00", "1.000,00", "Bia"],
      ]);
    } finally { vi.useRealTimers(); }
  });
});

// ═════════════════════════ Prazos da OS — PR 4: prazo de atendimento ═════════════════════════
describe("prazo de atendimento do contrato (em Atendimento)", () => {
  const horas = (nome: string) => $<HTMLInputElement>(`input[aria-label="${nome}"]`)!;
  const salvar = async () => {
    await umItem(); await clicar($$("button").find((b) => b.textContent?.trim() === "Salvar")!);
  };
  const enviado = () => chamadas.find((c) => c.metodo === "POST" && c.url === "/api/contratos")?.corpo;

  it("a seção fica em Atendimento, começa em branco e diz o horário comercial padrão; salvar sem prometer manda lista vazia", async () => {
    await montar();
    const secao = $("[data-prazos-atendimento]")!;
    expect(bloco("atendimento").contains(secao)).toBe(true);
    expect(secao.getAttribute("data-prazos-atendimento")).toBe("unico");
    expect([horas("Comparecer em (horas)").value, horas("Resolver em (horas)").value]).toEqual(["", ""]);
    expect(sp($("[data-horario-comercial]")!.textContent!)).toContain("segunda a sexta, das 8h às 18h");
    await salvar();
    expect(enviado().prazosAtendimento).toEqual([]);
  });

  it("preencheu o prazo: vai no salvar, uma linha por prioridade, com o marcador de horário comercial", async () => {
    await montar();
    await digitar(horas("Comparecer em (horas)"), "4");
    await digitar(horas("Resolver em (horas)"), "24");
    await clicar($("[data-so-horario-comercial]"));
    await salvar();
    expect(enviado().prazosAtendimento).toEqual(["BAIXA", "NORMAL", "ALTA", "URGENTE", "CRITICO"].map((prioridade) => ({ prioridade, comparecerHoras: 4, resolverHoras: 24, soHorarioComercial: true })));
  });

  it("resolver antes de comparecer: não envia, abre o bloco e mostra o motivo no bloco; corrigiu, salva", async () => {
    await montar();
    await digitar(horas("Comparecer em (horas)"), "8");
    await digitar(horas("Resolver em (horas)"), "4");
    await umItem(); await clicar($$("button").find((b) => b.textContent?.trim() === "Salvar")!);
    expect(enviado()).toBeUndefined();
    expect(bloco("atendimento").open).toBe(true); // o bloco recolhido abre sozinho no erro
    expect(sp($("[data-erro-prazos-atendimento]")!.textContent!)).toBe("O prazo para resolver não pode ser menor que o de comparecer.");
    // ERRO NO CAMPO: a faixa do topo repete o erro (um só, de campo); saiu o
    // antigo "Verifique o prazo de atendimento na aba…"
    expect(sp($("[data-resumo-erros]")!.textContent!)).toBe("O prazo para resolver não pode ser menor que o de comparecer.");
    await digitar(horas("Resolver em (horas)"), "48");
    expect($("[data-erro-prazos-atendimento]")).toBeNull();
    await clicar($$("button").find((b) => b.textContent?.trim() === "Salvar")!);
    expect(enviado().prazosAtendimento).toHaveLength(5);
  });

  it("contrato sem o ajuste de dia não útil gravado abre em Manter: vazio, o campo ia para Antecipar e salvar mudava os vencimentos", async () => {
    const contrato = (ajusteFinsDeSemana: string | null) => ({
      id: "ct1", clienteId: "c1", numero: "CT-1", tipo: "MANUTENCAO_PREVENTIVA", status: "ATIVO", periodicidade: "MENSAL", ajusteFinsDeSemana,
      dataInicio: new Date("2026-09-01T00:00:00"), dataFim: new Date("2027-08-31T00:00:00"), valorMensal: 900,
      unidades: [], anexos: [], reajustes: [], historicoStatus: [], recorrenciasLocais: [], prazosAtendimento: [],
    });
    for (const [gravado, naTela] of [[null, "MANTER"], ["POSTERGAR", "POSTERGAR"]] as const) {
      await montar(undefined, contrato(gravado));
      for (const b of $$("[data-dado='opcoes-avancadas'] button, [data-bloco='opcoes-avancadas'] button")) if (b.getAttribute("aria-expanded") === "false") await clicar(b);
      expect($<HTMLSelectElement>("select[name='ajusteFinsDeSemana']")!.value).toBe(naTela);
      act(() => root.unmount()); caixa.remove();
    }
  });

  it("edição: o contrato abre com o que tem gravado (por prioridade quando difere) e o horário comercial da empresa", async () => {
    const { ContratoForm } = await import("@/components/forms/contrato-form");
    const { PermissoesProvider } = await import("@/components/providers/permissoes-provider");
    const initialData = {
      id: "ct1", clienteId: "c1", numero: "CT-1", tipo: "MANUTENCAO_PREVENTIVA", status: "ATIVO", periodicidade: "MENSAL",
      dataInicio: new Date("2026-09-01T00:00:00"), dataFim: new Date("2027-08-31T00:00:00"), valorMensal: 900,
      unidades: [], anexos: [], reajustes: [], historicoStatus: [], recorrenciasLocais: [],
      prazosAtendimento: [
        { prioridade: "NORMAL", comparecerHoras: 24, resolverHoras: 72, soHorarioComercial: true },
        { prioridade: "URGENTE", comparecerHoras: 4, resolverHoras: null, soHorarioComercial: true },
      ],
    };
    caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
    await act(async () => {
      root.render(createElement(PermissoesProvider, { role: "OPERADOR", permissoes: permissoesTotais(), children:
        createElement(ContratoForm, { initialData, horarioComercial: "segunda a sexta, das 8h às 18h; sábado, das 8h às 12h" } as any) }));
    });
    await flush();
    expect($("[data-prazos-atendimento]")!.getAttribute("data-prazos-atendimento")).toBe("por-prioridade");
    expect([horas("Comparecer em (horas), prioridade Normal").value, horas("Resolver em (horas), prioridade Normal").value, horas("Comparecer em (horas), prioridade Urgente").value, horas("Resolver em (horas), prioridade Urgente").value])
      .toEqual(["24", "72", "4", ""]);
    expect($<HTMLInputElement>("[data-so-horario-comercial]")!.checked).toBe(true);
    expect(sp($("[data-horario-comercial]")!.textContent!)).toContain("sábado, das 8h às 12h");
  });
});

// ═════════════════════════ Cancelar: permissão própria e impacto antes ═════════════════════════
// Anotações 02/12: a troca de status é AÇÃO da visualização (/contratos/[id]) — o mesmo componente
// (components/contratos/status-contrato), montado aqui direto; a edição mostra só a pílula
describe("troca de status (visualização): cancelar pede Contratos › Excluir; o que cai aparece antes de confirmar", () => {
  async function montarStatus(podeCancelar: boolean, status = "ATIVO", podeMudar = true) {
    const { MudarStatusContrato } = await import("@/components/contratos/status-contrato");
    caixa = document.createElement("div");
    document.body.appendChild(caixa);
    root = createRoot(caixa);
    await act(async () => { root.render(createElement(MudarStatusContrato, { contratoId: "ct1", status, podeMudar, podeCancelar })); });
    await flush();
  }
  const opcoesMenu = () => $$("div.absolute button");
  const opcoesStatus = async () => {
    await clicar($('button[title="Mudar situação do contrato"]'));
    return opcoesMenu().map((b) => b.querySelector("span span")?.textContent?.trim());
  };
  // A confirmação usa o Modal da casa (pontas soltas PR 3, N11): o título fica no cabeçalho do [data-modal]
  const modal = () => [...document.querySelectorAll("h3")].find((h) => h.textContent?.startsWith("Mudar a situação para"))?.closest<HTMLElement>("[data-modal]") ?? null;
  const confirmarBtn = () => [...modal()!.querySelectorAll("button")].find((b) => b.textContent?.trim() === "Confirmar") as HTMLButtonElement;

  it("sem Contratos › Excluir, a opção Cancelado não aparece (as outras sim)", async () => {
    await montarStatus(false);
    // CT-07: "Aguardando assinatura" passou a ser um status de verdade, no menu
    expect(await opcoesStatus()).toEqual(["Ativo (atual)", "Aguardando assinatura", "Suspenso", "Em renovação", "Encerrado"]);
  });

  it("sem Contratos › editar: só a pílula, sem menu", async () => {
    await montarStatus(true, "ATIVO", false);
    expect($('button[title="Mudar situação do contrato"]')).toBeNull();
    expect($("[data-status-contrato='ATIVO']")?.textContent).toBe("Ativo");
  });

  it("com a permissão: Cancelado abre o modal com o impacto; confirmar manda o status e o motivo", async () => {
    rotas["GET /api/contratos/ct1/impacto?status=CANCELADO"] = { bloqueio: null, avisos: ["Cancela 1 OS agendada que ainda não começou (OS-7): sai da agenda.", "Cancela 6 previsões de cobrança em aberto (R$ 6.000,00): o que já foi faturado ou recebido não muda."] };
    rotas["PATCH /api/contratos/ct1/status"] = { ok: true, status: "CANCELADO", historico: { id: "h1", statusAnterior: "ATIVO", statusNovo: "CANCELADO", motivo: "Distrato", createdAt: "2026-11-27T12:00:00Z", usuario: { id: "u1", nome: "Ana" } } };
    await montarStatus(true);
    expect(await opcoesStatus()).toEqual(["Ativo (atual)", "Aguardando assinatura", "Suspenso", "Em renovação", "Encerrado", "Cancelado"]);
    await clicar(opcoesMenu().find((b) => b.textContent?.startsWith("Cancelado"))!);
    expect(chamadas.map((c) => `${c.metodo} ${c.url}`)).toContain("GET /api/contratos/ct1/impacto?status=CANCELADO");
    expect([...modal()!.querySelectorAll("[data-avisos] li")].map((l) => sp(l.textContent!))).toEqual([
      "Cancela 1 OS agendada que ainda não começou (OS-7): sai da agenda.",
      "Cancela 6 previsões de cobrança em aberto (R$ 6.000,00): o que já foi faturado ou recebido não muda.",
    ]);
    await digitar(modal()!.querySelector("textarea")!, "Distrato");
    await clicar(confirmarBtn());
    expect(chamadas.filter((c) => c.metodo === "PATCH")).toEqual([{ url: "/api/contratos/ct1/status", metodo: "PATCH", corpo: { status: "CANCELADO", motivo: "Distrato" } }]);
    expect($('button[title="Mudar situação do contrato"]')!.textContent).toContain("Cancelado");
  });

  it("voltar a Ativo: sem avisos (nada é cancelado) e o Confirmar liberado", async () => {
    rotas["GET /api/contratos/ct1/impacto?status=ATIVO"] = { bloqueio: null, avisos: [] };
    await montarStatus(true, "SUSPENSO");
    await opcoesStatus();
    await clicar(opcoesMenu().find((b) => b.textContent?.startsWith("Ativo"))!);
    expect(modal()!.querySelector("[data-avisos]")).toBeNull();
    expect(confirmarBtn().disabled).toBe(false);
  });

  it("com a ART encerrada, o campo abre sem ART e salvar não mexe nela; com a atual, ela vai no salvar", async () => {
    const dados = { id: "ct1", clienteId: "c1", numero: "CT-1", tipo: "MANUTENCAO_PREVENTIVA", status: "ATIVO", periodicidade: "MENSAL", artNumero: "SP-1",
      dataInicio: new Date("2026-11-01"), valorMensal: 1000, unidades: [], anexos: [], reajustes: [], historicoStatus: [], recorrenciasLocais: [], artItens: [] };
    rotas["PUT /api/contratos/ct1"] = { id: "ct1" };
    await montar(permissoesTotais(), dados, undefined, [], { artAnterior: { numero: "SP-1", encerrada: true } });
    expect($("[data-campo-art]")!.textContent).not.toContain("SP-1");
    expect(document.body.textContent).toContain("Anterior: ART SP-1 (encerrada)");
    const salvo = async () => { chamadas.length = 0; await clicar($$("button").find((b) => b.textContent?.trim() === "Salvar")!); return chamadas.find((c) => c.metodo === "PUT")!.corpo; };
    const corpo = await salvo();
    expect("artId" in corpo).toBe(false);
    expect(corpo.artNumero).toBe("SP-1");
    await act(async () => root!.unmount()); caixa!.remove();
    await montar(permissoesTotais(), { ...dados, artItens: [{ artId: "a1" }] });
    expect(await salvo()).toMatchObject({ artId: "a1", artNumero: "SP-1" });
  });

  it("a ART do plano vigente é só sugestão: sem tocar em Usar, salvar não a leva; com Usar, ela entra no campo e vai no salvar", async () => {
    const dados = { id: "ct1", clienteId: "c1", numero: "CT-1", tipo: "MANUTENCAO_PREVENTIVA", status: "ATIVO", periodicidade: "MENSAL", artNumero: "SP-1",
      dataInicio: new Date("2026-11-01"), valorMensal: 1000, unidades: [], anexos: [], reajustes: [], historicoStatus: [], recorrenciasLocais: [], artItens: [] };
    rotas["PUT /api/contratos/ct1"] = { id: "ct1" };
    const abrir = () => montar(permissoesTotais(), dados, undefined, [], { artAnterior: { numero: "SP-1", encerrada: true }, artsSugeridas: [{ id: "a2", numero: "SP-2", termino: "2027-12-31", planos: ["PMOC 2027"] }] });
    await abrir();
    const salvo = async () => { chamadas.length = 0; await clicar($$("button").find((b) => b.textContent?.trim() === "Salvar")!); return chamadas.find((c) => c.metodo === "PUT")!.corpo; };
    expect($("[data-art-sugerida='SP-2']")!.textContent).toBe("Usar a ART SP-2 PMOC 2027, término 31/12/2027");
    expect("artId" in (await salvo())).toBe(false);
    await act(async () => root!.unmount()); caixa!.remove();
    await abrir();
    chamadas.length = 0;
    await clicar($("[data-usar-art]")!);
    expect(chamadas.filter((c) => c.metodo !== "GET")).toEqual([]);
    expect($("[data-art-sugerida]")).toBeNull();
    expect(await salvo()).toMatchObject({ artId: "a2", artNumero: "SP-2" });
  });

  it("a edição não tem o menu: o status é informação (muda na visualização)", async () => {
    await montar(permissoesTotais(), { id: "ct1", clienteId: "c1", numero: "CT-1", tipo: "MANUTENCAO_PREVENTIVA", status: "SUSPENSO", periodicidade: "MENSAL",
      dataInicio: new Date("2026-11-01"), valorMensal: 1000, unidades: [], anexos: [], reajustes: [], historicoStatus: [], recorrenciasLocais: [] });
    expect($('button[title="Mudar situação do contrato"]')).toBeNull();
    expect($$("[data-status-contrato='SUSPENSO']").length).toBeGreaterThan(0);
  });
});

// ═════════════════════════ COM-1.2: o vendedor do contrato ═════════════════════════
describe("COM-1.2: vendedor do contrato no cabeçalho e a troca no histórico", () => {
  it("o vendedor (travado) aparece no cabeçalho; a troca fica no histórico como 'Vendedor trocado', sem setas de status", async () => {
    const { ContratoForm } = await import("@/components/forms/contrato-form");
    const { PermissoesProvider } = await import("@/components/providers/permissoes-provider");
    const initialData = {
      id: "ct1", clienteId: "c1", numero: "CT-1", tipo: "MANUTENCAO_PREVENTIVA", status: "ATIVO", periodicidade: "MENSAL",
      dataInicio: new Date("2026-11-01"), valorMensal: 1000, unidades: [], anexos: [], reajustes: [], recorrenciasLocais: [],
      historicoStatus: [
        { id: "h2", statusAnterior: "ATIVO", statusNovo: "ATIVO", motivo: "Vendedor: Vitor → Paula. Motivo: Carteira nova", createdAt: "2026-12-01T12:00:00Z", usuario: { id: "u", nome: "Ana" } },
        { id: "h1", statusAnterior: "AGUARDANDO_ASSINATURA", statusNovo: "ATIVO", motivo: null, createdAt: "2026-11-01T12:00:00Z", usuario: { id: "u", nome: "Ana" } },
      ],
    };
    caixa = document.createElement("div");
    document.body.appendChild(caixa);
    root = createRoot(caixa);
    await act(async () => {
      root.render(createElement(PermissoesProvider, { role: "OPERADOR", permissoes: permissoesTotais(),
        children: createElement(ContratoForm, { initialData, vendedor: createElement("span", { "data-vendedor-contrato": "" }, "Vendedor: Paula") } as any) }));
    });
    await flush();
    expect($("[data-vendedor-contrato]")?.textContent).toBe("Vendedor: Paula");
    const troca = $$("[data-historico-sem-troca]");
    expect(troca.map((e) => e.textContent)).toEqual(["Vendedor trocado"]);
    const cartao = troca[0].closest(".border")!;
    expect(cartao.textContent).toContain("Vendedor: Vitor → Paula. Motivo: Carteira nova");
    expect(cartao.textContent).not.toContain("→Ativo");
    // A mudança de status de verdade continua com as duas etiquetas (de → para)
    expect(pagina().textContent).toContain("Aguardando");
  });
});

// ═════════════════════════ D2: valor no meio da vigência, como no CA ═════════════════════════
describe("D2: mudar o valor de um contrato Ativo pergunta onde vale (apenas a parcela prevista ou todas as próximas), como no CA", () => {
  const PROXIMA = { id: "cr-nov", refAno: 2026, refMes: 11, vencimento: "2026-11-10", valor: 1000, numero: 3, total: 8 };
  const contrato = (extra: Record<string, unknown> = {}) => ({
    id: "ct1", clienteId: "c1", numero: "CT-1", tipo: "MANUTENCAO_PREVENTIVA", status: "ATIVO", periodicidade: "MENSAL",
    dataInicio: new Date("2026-09-01T00:00:00"), dataFim: new Date("2027-04-30T00:00:00"), valorMensal: 1000, servicoId: "s1",
    unidades: [], anexos: [], reajustes: [], historicoStatus: [], recorrenciasLocais: [], ...extra,
  });
  const montarD2 = async (initialData: any, proximaParcela: any, aplicar?: "PROXIMA" | "TODAS") => {
    const { ContratoForm } = await import("@/components/forms/contrato-form");
    const { PermissoesProvider } = await import("@/components/providers/permissoes-provider");
    const { ModulosProvider } = await import("@/components/providers/modulos-provider");
    caixa = document.createElement("div");
    document.body.appendChild(caixa);
    root = createRoot(caixa);
    const catalogoServicos = [{ id: "s1", codigo: "MANU01", nome: "Manutenção preventiva", valorPadrao: 1000 }];
    await act(async () => {
      root.render(createElement(ModulosProvider, { desligados: [], children: createElement(PermissoesProvider, { role: "OPERADOR", permissoes: permissoesTotais(), children: createElement(ContratoForm, { initialData, catalogoServicos, proximaParcela, aplicar }) }) }));
    });
    await flush();
  };
  const valorDoItem = () => $<HTMLInputElement>("[data-itens-contrato] [data-item-linha] [data-campo='unitario']")!;
  const botao = (t: string) => $$("button").find((b) => b.textContent?.trim() === t)!;
  const puts = () => chamadas.filter((c) => c.metodo === "PUT" && c.url === "/api/contratos/ct1");

  it("valor novo: o diálogo pergunta, nenhuma opção marcada; 'apenas a parcela prevista' manda PROXIMA", async () => {
    nav.sp = new URLSearchParams();
    rotas["PUT /api/contratos/ct1"] = { id: "ct1" };
    await montarD2(contrato(), PROXIMA);
    await digitar(valorDoItem(), "1200");
    await clicar(botao("Salvar"));
    expect(puts()).toHaveLength(0);
    const dialogo = document.querySelector("[data-dialogo-aplicar-valor]")!;
    expect(dialogo).toBeTruthy();
    expect(sp(dialogo.textContent!)).toContain("O valor de cada cobrança muda de R$ 1.000,00 para R$ 1.200,00. Onde vale o valor novo?");
    const opcoes = [...dialogo.querySelectorAll("[data-aplicar-valor]")].map((l) => sp(l.textContent!));
    expect(opcoes).toEqual([
      "Apenas a parcela prevista para 10/11/2026Só a parcela 3/8, Ref. 11/2026 passa a R$ 1.200,00. O contrato e as demais parcelas seguem com R$ 1.000,00.",
      "Todas as próximas parcelas do contratoO contrato passa a R$ 1.200,00 e as parcelas previstas acompanham, a partir da 3/8.",
    ]);
    expect([...dialogo.querySelectorAll<HTMLInputElement>("input[type=radio]")].some((r) => r.checked)).toBe(false);
    const confirmar = dialogo.querySelector<HTMLButtonElement>("[data-confirmar-aplicar-valor]")!;
    expect(confirmar.disabled).toBe(true);
    await clicar(dialogo.querySelector("[data-aplicar-valor='PROXIMA'] input"));
    expect(confirmar.disabled).toBe(false);
    await clicar(confirmar);
    expect(puts()).toHaveLength(1);
    expect(puts()[0].corpo.aplicarValor).toBe("PROXIMA");
    expect(puts()[0].corpo.itens[0].valorUnitario).toBe(1200);
  });

  it("'todas as próximas' manda TODAS; Cancelar fecha sem salvar", async () => {
    nav.sp = new URLSearchParams();
    rotas["PUT /api/contratos/ct1"] = { id: "ct1" };
    await montarD2(contrato(), PROXIMA);
    await digitar(valorDoItem(), "1200");
    await clicar(botao("Salvar"));
    await clicar([...document.querySelectorAll("[data-dialogo-aplicar-valor] button")].find((b) => b.textContent?.trim() === "Cancelar")!);
    expect(document.querySelector("[data-dialogo-aplicar-valor]")).toBeNull();
    expect(puts()).toHaveLength(0);
    await clicar(botao("Salvar"));
    await clicar(document.querySelector("[data-aplicar-valor='TODAS'] input"));
    await clicar(document.querySelector("[data-confirmar-aplicar-valor]"));
    expect(puts().map((p) => p.corpo.aplicarValor)).toEqual(["TODAS"]);
  });

  it("sem pergunta: valor igual, sem parcela prevista ou contrato fora de Ativo (o PUT vai direto, sem aplicarValor)", async () => {
    nav.sp = new URLSearchParams();
    rotas["PUT /api/contratos/ct1"] = { id: "ct1" };
    await montarD2(contrato(), PROXIMA);
    await clicar(botao("Salvar"));
    expect(document.querySelector("[data-dialogo-aplicar-valor]")).toBeNull();
    expect(puts()).toHaveLength(1);
    expect("aplicarValor" in puts()[0].corpo).toBe(false);
    for (const [dados, proxima] of [[contrato(), null], [contrato({ status: "SUSPENSO" }), PROXIMA]] as const) {
      await act(async () => root.unmount()); caixa.remove(); chamadas.length = 0;
      await montarD2(dados, proxima);
      await digitar(valorDoItem(), "1300");
      await clicar(botao("Salvar"));
      expect(document.querySelector("[data-dialogo-aplicar-valor]")).toBeNull();
      expect(puts()).toHaveLength(1);
      expect("aplicarValor" in puts()[0].corpo).toBe(false);
    }
  });

  it("a escolha feita ao clicar em Editar vale: com TODAS não pergunta de novo; com PROXIMA a tela é só dos itens e do valor da cobrança", async () => {
    nav.sp = new URLSearchParams();
    rotas["PUT /api/contratos/ct1"] = { id: "ct1" };
    await montarD2(contrato(), PROXIMA, "TODAS");
    await digitar(valorDoItem(), "1300");
    await clicar(botao("Salvar"));
    expect(document.querySelector("[data-dialogo-aplicar-valor]")).toBeNull();
    expect(puts()[0].corpo.aplicarValor).toBe("TODAS");

    await act(async () => root.unmount()); caixa.remove(); chamadas.length = 0;
    await montarD2(contrato(), PROXIMA, "PROXIMA");
    expect($("[data-so-proxima]")).toBeTruthy();
    expect($("[data-itens-do-contrato]")).toBeTruthy();
    for (const fora of ["[data-valor-do-contrato]", "[data-recorrencia]", "[data-informacoes-pagamento]", "[data-bloco-recolhido]"]) expect($(fora)).toBeNull();
    await clicar(botao("Salvar")); // nada mudou: diz o que falta, sem salvar
    expect(puts()).toHaveLength(0);
    expect(document.body.textContent).toContain("o valor desta cobrança continua o mesmo");
    await digitar(valorDoItem(), "1300");
    await clicar(botao("Salvar"));
    expect(puts()[0].corpo.aplicarValor).toBe("PROXIMA");
  });

  it("editar: o cliente e a data de início aparecem travados", async () => {
    nav.sp = new URLSearchParams();
    await montarD2(contrato({ cliente: { nome: "Hotel Mirante Ltda", nomeFantasia: "Hotel Mirante" } }), PROXIMA);
    expect($("[data-cliente-travado]")!.textContent).toBe("Hotel Mirante");
    expect($("[data-inicio-travado]")).toBeTruthy();
    expect($('input[aria-label="Data de início"]')).toBeNull();
  });

  it("Histórico: as linhas com o status igual têm o título pelo motivo (Valor alterado, Contrato renovado, Vendedor trocado)", async () => {
    nav.sp = new URLSearchParams();
    const h = (id: string, motivo: string) => ({ id, statusAnterior: "ATIVO", statusNovo: "ATIVO", motivo, createdAt: "2026-12-01T12:00:00Z", usuario: { id: "u", nome: "Ana" } });
    await montarD2(contrato({ historicoStatus: [
      h("h3", "Valor: R$ 1.000,00 → R$ 1.200,00, em todas as próximas parcelas (a partir da parcela 3/8, Ref. 11/2026)."),
      h("h2", "Renovação: vigência de 30/04/2027 para 30/04/2028"),
      h("h1", "Vendedor: Vitor → Paula. Motivo: Carteira nova"),
    ] }), PROXIMA);
    expect($$("[data-historico-sem-troca]").map((e) => e.textContent)).toEqual(["Valor alterado", "Contrato renovado", "Vendedor trocado"]);
  });
});
