// @vitest-environment happy-dom
/**
 * Formulário de contrato (contrato-form.tsx real, num DOM de verdade). Prova:
 *  - as abas, nesta ordem (a "Recorrência de OS" saiu: "Planos de manutenção" no lugar), cada uma com os campos certos; o que saiu (NFS-e, itens inclusos,
 *    visitas, RT na NFS-e) não aparece em lugar nenhum; Tipo, ajuste de dia não útil e período na nota
 *    ficam em "Mais opções"; a cobrança (periodicidade) fica à vista (PR3-A);
 *  - descrição dos serviços com limite (maxLength 1000) e contador "x/1000";
 *  - 1º local = endereço do cliente: vem preenchido, tem excluir, não duplica (usa o local que já
 *    existe), e é criado ao salvar; sem permissão de criar endereço, não sugere um novo;
 *  - salvar não manda os campos que saíram; tipo e periodicidade vão com o padrão.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { permissoesTotais, permissoesVazias, type Permissoes } from "@/lib/permissoes";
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
const painel = (id: string) => $(`[data-painel-contrato="${id}"]`)!;
const visivel = (id: string) => !painel(id).hasAttribute("hidden");

async function montar(permissoes: Permissoes = permissoesTotais(), initialData?: any, planosManutencao?: any, desligados: string[] = []) {
  const { ContratoForm } = await import("@/components/forms/contrato-form");
  const { PermissoesProvider } = await import("@/components/providers/permissoes-provider");
  const { ModulosProvider } = await import("@/components/providers/modulos-provider");
  caixa = document.createElement("div");
  document.body.appendChild(caixa);
  root = createRoot(caixa);
  await act(async () => {
    const form = createElement(ContratoForm, { initialData, planosManutencao });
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
const aba = (id: string) => clicar($(`[data-aba-contrato="${id}"]`));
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
describe("5 abas com os campos certos", () => {
  it("as abas, nesta ordem; a 1ª aberta. A \"Recorrência de OS\" saiu (anotação do dono, 30/11): no lugar, \"Planos de manutenção\" — só quando a página manda os planos (quem vê PMOC, com o módulo)", async () => {
    await montar();
    expect($$("[data-aba-contrato]").map((b) => b.textContent?.trim())).toEqual([
      "Contrato", "Escopo e locais", "Responsável técnico e documentos", "Gestão",
    ]);
    expect(visivel("contrato")).toBe(true);
    expect(["escopo", "rt", "gestao"].some(visivel)).toBe(false);
    expect(document.body.textContent).not.toContain("Recorrência de OS");
    await act(async () => root.unmount());
    caixa.parentNode?.removeChild(caixa);

    const { PlanosManutencaoDoContrato } = await import("@/components/pmoc/pmoc-do-contrato");
    await montar(permissoesTotais(), undefined, createElement(PlanosManutencaoDoContrato, {
      planos: [{ id: "p1", nome: "PMOC Bloco B", status: "PUBLICADO", dataInicio: "2026-12-01", dataExpiracao: "2099-11-30" }],
      novoHref: "/pmoc/novo?clienteId=c1&contratoId=ct1", recorrenciaAntiga: true,
    }));
    expect($$("[data-aba-contrato]").map((b) => b.textContent?.trim())).toEqual([
      "Contrato", "Escopo e locais", "Planos de manutenção", "Responsável técnico e documentos", "Gestão",
    ]);
    await aba("planos");
    const p = painel("planos");
    expect(p.querySelector("[data-pmoc-ligado='p1']")?.getAttribute("href")).toBe("/pmoc/p1");
    expect(p.textContent).toContain("Vigente");
    expect(p.querySelector("[data-novo-plano]")?.getAttribute("href")).toBe("/pmoc/novo?clienteId=c1&contratoId=ct1");
    expect(p.querySelector("[data-recorrencia-antiga]")?.textContent).toContain("não gera mais OS");
  });

  it("aba Contrato: cliente, número (+gerar), status, vigência, valores e o faturamento na ordem do CA; o resto em “Opções avançadas”", async () => {
    await montar();
    const t = painel("contrato").textContent!;
    for (const campo of ["Cliente", "Número do contrato", "Gerar automático", "Status", "Início da vigência", "Fim da vigência", "Valor mensal", "Valor total",
      "Repetir a cada", "Dia da geração das cobranças", "Classificação", "Categoria financeira", "Centro de custo", "Informações de pagamento",
      "Forma de pagamento", "Conta de recebimento", "1º vencimento", "Vencimento", "Observações de pagamento", "Observação da nota", "Envio automático", "Opções avançadas"])
      expect(t).toContain(campo);
    // PR2: a ordem do CA (cobrança → classificação → pagamento → envio automático → avançadas)
    const ordem = ["Repetir a cada", "Classificação", "Informações de pagamento", "Envio automático", "Opções avançadas"].map((x) => t.indexOf(x));
    expect([...ordem].sort((a, b) => a - b)).toEqual(ordem);
    // O que é só do Frivo fica fechado: avulsos e materiais na fatura, despesas de campo
    expect($("[data-faturamento-adicionais]")).toBeNull();
    expect($("[data-materiais-campo-contrato]")).toBeNull();
    expect($("[data-reembolsa-despesas-contrato]")).toBeNull();
    // À vista: a cobrança (PR3-A). Recolhidos: tipo, ajuste e período na nota
    expect($<HTMLSelectElement>('select[name="periodicidade"]')!.value).toBe("MENSAL");
    expect($('select[name="tipo"]')).toBeNull();
    expect($('select[name="nfseReferencia"]')).toBeNull();
    expect(t).not.toContain("Sábados, domingos e feriados");
    await clicar($("[data-mais-opcoes]"));
    expect($('select[name="tipo"]')).toBeTruthy();
    expect($<HTMLSelectElement>('select[name="tipo"]')!.value).toBe("MANUTENCAO_PREVENTIVA");
    expect($<HTMLSelectElement>('select[name="nfseReferencia"]')!.value).toBe("CORRENTE");
    expect(painel("contrato").textContent).toContain("Sábados, domingos e feriados");
    expect($("[data-faturamento-adicionais]")).toBeTruthy();
    expect($("[data-materiais-campo-contrato]")).toBeTruthy();
    expect($("[data-reembolsa-despesas-contrato]")).toBeTruthy();
  });

  it("cobrança: só mensal…anual; o detalhe fica na ⓘ, fora de botão", async () => {
    await montar();
    const sel = $<HTMLSelectElement>('select[name="periodicidade"]')!;
    expect([...sel.options].map((o) => o.textContent)).toEqual(["Mensal", "Bimestral", "Trimestral", "Semestral", "Anual"]);
    const campo = sel.closest("div")!.parentElement!;
    const dica = campo.querySelector<HTMLButtonElement>('button[aria-label*="Repetir a cada"]')!;
    expect(dica).toBeTruthy();
    expect(dica.parentElement!.closest("button, a")).toBeNull();
    expect(document.getElementById(dica.getAttribute("aria-describedby")!)!.textContent).toContain("o valor de cada cobrança, sem multiplicar");
  });

  it("cada aba mostra o seu conteúdo", async () => {
    await montar();
    await aba("escopo");
    expect(visivel("escopo") && !visivel("contrato")).toBe(true);
    expect(painel("escopo").textContent).toContain("Descrição dos serviços");
    expect(painel("escopo").textContent).toContain("Locais cobertos");
    await aba("rt");
    const rt = painel("rt").textContent!;
    // Anotações 01/12 (D): a ART vem do cadastro (o vencimento é o dela): um campo só, sem número/vencimento digitados
    for (const c of ["Responsável técnico", "Do cadastro de ARTs do cliente", "Contrato assinado e anexos"]) expect(rt).toContain(c);
    // D15: "RT e ART no PDF", alertas e renovação ainda sem rotina ficam fora da tela (tests/unit/decisoes-operacao-ui)
    expect(rt).not.toContain("PDF/relatório da OS");
    await aba("gestao");
    const g = painel("gestao").textContent!;
    for (const c of ["Reajuste anual", "Observações", "Histórico de status"]) expect(g).toContain(c);
    for (const c of ["Alertas de vencimento", "Renovação automática"]) expect(g).not.toContain(c);
  });

  it("o que saiu não aparece em lugar nenhum (NFS-e, itens inclusos, visitas, RT na NFS-e)", async () => {
    await montar();
    await clicar($("[data-mais-opcoes]"));
    // A única menção à NFS-e é a chave da rotina automática (PR3-B); os campos antigos da NFS-e saíram
    const tudo = caixa.textContent!.replace($("[data-automacao]")!.textContent!, "");
    for (const fora of ["NFS-e", "NFSe", "Itens inclusos", "Outros itens inclusos", "visitas", "Período das visitas", "período de referência", "Configurações da NFS-e"])
      expect(tudo).not.toContain(fora);
    expect(chamadas.some((c) => c.url.startsWith("/api/servicos"))).toBe(false);
  });
});

// ═════════════════════════ Descrição com limite ═════════════════════════
describe("descrição dos serviços: limite e contador", () => {
  it("maxLength 1000 e contador “x/1000” acompanhando", async () => {
    await montar();
    await aba("escopo");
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
    await aba("escopo");
    const pend = $("[data-local-pendente]")!;
    expect(pend).toBeTruthy();
    expect(pend.textContent).toContain("Rua A, 10, Centro, Belo Horizonte, MG");
    expect($('[data-excluir-local="pendente"]')).toBeTruthy();
    // Salvar: cria o local (uma vez) e manda o id no contrato; nada de campo que saiu
    await digitar($<HTMLInputElement>('input[aria-label="Início da vigência"]')!, "01/11/2026"); // campo pt-BR
    await clicar($$("button").find((b) => b.textContent?.trim() === "Salvar")!);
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
    await aba("escopo");
    await clicar($('[data-excluir-local="pendente"]'));
    expect($("[data-local-pendente]")).toBeNull();
    expect(painel("escopo").textContent).toContain("Nenhum local coberto ainda.");
    await digitar($<HTMLInputElement>('input[aria-label="Início da vigência"]')!, "01/11/2026"); // campo pt-BR
    await clicar($$("button").find((b) => b.textContent?.trim() === "Salvar")!);
    expect(chamadas.some((c) => c.metodo === "POST" && c.url === "/api/unidades")).toBe(false);
    expect(chamadas.find((c) => c.metodo === "POST" && c.url === "/api/contratos")!.corpo.unidadeIds).toEqual([]);
  });

  it("não duplica: se o cliente já tem um local com esse endereço, é ele que entra (com excluir)", async () => {
    rotas["GET /api/unidades?clienteId=c1"] = [
      { id: "u-filial", nome: "Filial", logradouro: "Rua B", numero: "5" },
      { id: "u-matriz", nome: "Matriz", logradouro: "RUA A", numero: "10", ativo: true },
    ];
    await montar();
    await aba("escopo");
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
    await aba("escopo");
    expect($("[data-local-pendente]")).toBeNull();
    expect($$("[data-local]")).toHaveLength(0);
  });

  it("contrato que já tem locais: não mexe", async () => {
    rotas["GET /api/unidades?clienteId=c1"] = [{ id: "u-filial", nome: "Filial", logradouro: "Rua B", numero: "5" }];
    nav.sp = new URLSearchParams();
    await montar(permissoesTotais(), {
      id: "ct1", clienteId: "c1", numero: "CT-1", tipo: "LOCACAO", status: "ATIVO", periodicidade: "TRIMESTRAL", dataInicio: new Date("2026-01-01"),
      unidades: [{ unidade: { id: "u-filial", nome: "Filial", logradouro: "Rua B", numero: "5" } }], anexos: [], reajustes: [], historicoStatus: [], recorrenciasLocais: [],
    });
    await aba("escopo");
    expect($("[data-local-pendente]")).toBeNull();
    expect($$("[data-local]").map((e) => e.getAttribute("data-local"))).toEqual(["u-filial"]);
    // Tipo e periodicidade do contrato existente são mantidos
    await aba("contrato");
    expect($<HTMLSelectElement>('select[name="periodicidade"]')!.value).toBe("TRIMESTRAL");
    await clicar($("[data-mais-opcoes]"));
    expect($<HTMLSelectElement>('select[name="tipo"]')!.value).toBe("LOCACAO");
  });

  it("sem permissão de cadastrar endereço: não sugere local novo (só o que já existe)", async () => {
    await montar({ ...permissoesVazias(), contratos: { visualizar: true }, clientes: { visualizar: true } });
    await aba("escopo");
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
    expect(document.getElementById(dica.getAttribute("aria-describedby")!)!.textContent).toContain("libera a emissão automática");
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
    await digitar($<HTMLInputElement>('input[aria-label="Início da vigência"]')!, "01/11/2026");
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
    expect(linhas().map((l) => l.querySelector<HTMLInputElement>('input[aria-label="Descrição do item"]')!.value)).toEqual(["Consultoria", "Relatório mensal"]);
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
    const sel = $<HTMLSelectElement>('select[name="periodicidade"]')!;
    await act(async () => { sel.value = v; sel.dispatchEvent(new Event("change", { bubbles: true })); });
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
    const p = painel("contrato");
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

  it("contrato antigo semanal/quinzenal abre como mensal (o seletor não oferece os dois)", async () => {
    nav.sp = new URLSearchParams();
    await montar(permissoesTotais(), editarCt({ periodicidade: "QUINZENAL" }));
    expect($<HTMLSelectElement>('select[name="periodicidade"]')!.value).toBe("MENSAL");
  });

  it("sem Financeiro › Medições: as chaves aparecem travadas, com o porquê; o salvar não mexe nelas", async () => {
    nav.sp = new URLSearchParams();
    rotas["PUT /api/contratos/ct1"] = { id: "ct1" };
    await montar({ ...permissoesVazias(), contratos: { visualizar: true, editar: true }, clientes: { visualizar: true } }, editarCt({ faturamentoAutomatico: true }));
    expect(sw("Faturamento automático").disabled).toBe(true);
    expect(sw("Faturamento automático").getAttribute("aria-checked")).toBe("true");
    expect(sw("Aprovar sem esperar o cliente").disabled).toBe(true);
    expect($("[data-automacao-sem-permissao]")!.textContent).toBe("Só quem tem a permissão Financeiro › Medições liga o faturamento automático.");
    await clicar(sw("Faturamento automático"));
    expect(sw("Faturamento automático").getAttribute("aria-checked")).toBe("true");
    const corpo = await salvar();
    expect([corpo.faturamentoAutomatico, corpo.aprovacaoAutomatica]).toEqual([true, false]); // o mesmo que estava gravado
  });

  it("com a permissão: liga o automático, libera a aprovação automática; desligar o automático desliga a aprovação; ⓘ fora de botão; período na nota vai junto", async () => {
    nav.sp = new URLSearchParams();
    rotas["PUT /api/contratos/ct1"] = { id: "ct1" };
    await montar(permissoesTotais(), editarCt());
    expect($("[data-automacao-sem-permissao]")).toBeNull();
    expect(sw("Aprovar sem esperar o cliente").disabled).toBe(true); // só com o automático ligado
    await clicar(sw("Faturamento automático"));
    expect(sw("Faturamento automático").getAttribute("aria-checked")).toBe("true");
    expect($("[data-automacao]")!.textContent).toContain("A medição sai sozinha no dia de faturamento, por mês.");
    expect(sw("Aprovar sem esperar o cliente").disabled).toBe(false);
    await clicar(sw("Aprovar sem esperar o cliente"));
    for (const rotulo of ["Faturamento automático", "Aprovar sem esperar o cliente"]) {
      const dica = $(`[data-automacao] button[aria-label*="${rotulo}"]`)!;
      expect(dica.parentElement!.closest("button, a")).toBeNull();
    }
    const dicaAuto = $<HTMLButtonElement>('[data-automacao] button[aria-label*="Faturamento automático"]')!;
    expect(document.getElementById(dicaAuto.getAttribute("aria-describedby")!)!.textContent).toContain("tenta de novo nos 2 dias seguintes e depois avisa no sino");
    await clicar($("[data-mais-opcoes]"));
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
    expect($("[data-nfse-desligada]")!.textContent).toContain("O módulo NFS-e está desligado");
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
    expect($("[data-nfse-quando-pago-aviso]")!.textContent).toContain("a nota sai na rodada do dia seguinte ao pagamento");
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
    rotas["PUT /api/contratos/ct1"] = { id: "ct1" };
    // Só Medições: as duas chaves travadas, com o porquê
    await montar({ ...permissoesVazias(), contratos: { visualizar: true, editar: true }, clientes: { visualizar: true }, financeiro: { visualizar: true, medicoes: true } }, editarCt({ faturamentoAutomatico: true }));
    expect([sw("Emitir a NFS-e sozinha").disabled, sw("Emitir e enviar o boleto sozinho").disabled]).toEqual([true, true]);
    expect($("[data-automacao-sem-permissao-etapa]")!.textContent).toBe("A NFS-e e o boleto automáticos pedem as permissões Financeiro › Fiscal e Contas a receber.");
    await act(async () => root.unmount());
    caixa.remove();
    // Medições + Fiscal: só o boleto travado
    await montar({ ...permissoesVazias(), contratos: { visualizar: true, editar: true }, clientes: { visualizar: true }, financeiro: { visualizar: true, medicoes: true, fiscal: true } }, editarCt({ faturamentoAutomatico: true, emitirNfseAuto: true, emitirBoletoAuto: true }));
    expect([sw("Emitir a NFS-e sozinha").disabled, sw("Emitir e enviar o boleto sozinho").disabled]).toEqual([false, true]);
    expect($("[data-automacao-sem-permissao-etapa]")!.textContent).toBe("O boleto automático pede a permissão Financeiro › Contas a receber.");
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
      await aba("gestao");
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
      await aba("gestao");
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
describe("prazo de atendimento do contrato (aba Escopo e locais)", () => {
  const horas = (nome: string) => $<HTMLInputElement>(`input[aria-label="${nome}"]`)!;
  const salvar = async () => {
    await digitar($<HTMLInputElement>('input[aria-label="Início da vigência"]')!, "01/11/2026");
    await clicar($$("button").find((b) => b.textContent?.trim() === "Salvar")!);
  };
  const enviado = () => chamadas.find((c) => c.metodo === "POST" && c.url === "/api/contratos")?.corpo;

  it("a seção fica na aba Escopo e locais, começa em branco e diz o horário comercial padrão; salvar sem prometer manda lista vazia", async () => {
    await montar();
    const secao = $("[data-prazos-atendimento]")!;
    expect(painel("escopo").contains(secao)).toBe(true);
    expect(secao.getAttribute("data-prazos-atendimento")).toBe("unico");
    expect([horas("Comparecer em (horas)").value, horas("Resolver em (horas)").value]).toEqual(["", ""]);
    expect(sp($("[data-horario-comercial]")!.textContent!)).toContain("segunda a sexta, das 8h às 18h");
    await salvar();
    expect(enviado().prazosAtendimento).toEqual([]);
  });

  it("preencheu o prazo: vai no salvar, uma linha por prioridade, com o marcador de horário comercial", async () => {
    await montar();
    await aba("escopo");
    await digitar(horas("Comparecer em (horas)"), "4");
    await digitar(horas("Resolver em (horas)"), "24");
    await clicar($("[data-so-horario-comercial]"));
    await salvar();
    expect(enviado().prazosAtendimento).toEqual(["BAIXA", "NORMAL", "ALTA", "URGENTE", "CRITICO"].map((prioridade) => ({ prioridade, comparecerHoras: 4, resolverHoras: 24, soHorarioComercial: true })));
  });

  it("resolver antes de comparecer: não envia, abre a aba e mostra o motivo no bloco; corrigiu, salva", async () => {
    await montar();
    await aba("escopo");
    await digitar(horas("Comparecer em (horas)"), "8");
    await digitar(horas("Resolver em (horas)"), "4");
    await aba("contrato");
    await salvar();
    expect(enviado()).toBeUndefined();
    expect(visivel("escopo")).toBe(true);
    expect(sp($("[data-erro-prazos-atendimento]")!.textContent!)).toBe("O prazo para resolver não pode ser menor que o de comparecer.");
    // ERRO NO CAMPO: a faixa do topo repete o erro (um só, de campo) e a aba ganha o ponto vermelho — saiu o
    // antigo "Verifique o prazo de atendimento na aba…"
    expect(sp($("[data-resumo-erros]")!.textContent!)).toBe("O prazo para resolver não pode ser menor que o de comparecer.");
    expect($('[data-aba-contrato="escopo"] [data-erro-aba]')).toBeTruthy();
    await digitar(horas("Resolver em (horas)"), "48");
    expect($("[data-erro-prazos-atendimento]")).toBeNull();
    await clicar($$("button").find((b) => b.textContent?.trim() === "Salvar")!);
    expect(enviado().prazosAtendimento).toHaveLength(5);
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
  const modal = () => [...document.querySelectorAll("h3")].find((h) => h.textContent?.startsWith("Mudar status para"))?.closest<HTMLElement>("[data-modal]") ?? null;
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
    await aba("gestao");
    const troca = $$("[data-historico-sem-troca]");
    expect(troca.map((e) => e.textContent)).toEqual(["Vendedor trocado"]);
    const cartao = troca[0].closest(".border")!;
    expect(cartao.textContent).toContain("Vendedor: Vitor → Paula. Motivo: Carteira nova");
    expect(cartao.textContent).not.toContain("→Ativo");
    // A mudança de status de verdade continua com as duas etiquetas (de → para)
    expect(painel("gestao").textContent).toContain("Aguardando");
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
  const montarD2 = async (initialData: any, proximaParcela: any) => {
    const { ContratoForm } = await import("@/components/forms/contrato-form");
    const { PermissoesProvider } = await import("@/components/providers/permissoes-provider");
    const { ModulosProvider } = await import("@/components/providers/modulos-provider");
    caixa = document.createElement("div");
    document.body.appendChild(caixa);
    root = createRoot(caixa);
    const catalogoServicos = [{ id: "s1", codigo: "MANU01", nome: "Manutenção preventiva", valorPadrao: 1000 }];
    await act(async () => {
      root.render(createElement(ModulosProvider, { desligados: [], children: createElement(PermissoesProvider, { role: "OPERADOR", permissoes: permissoesTotais(), children: createElement(ContratoForm, { initialData, catalogoServicos, proximaParcela }) }) }));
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

  it("Histórico: as linhas com o status igual têm o título pelo motivo (Valor alterado, Contrato renovado, Vendedor trocado)", async () => {
    nav.sp = new URLSearchParams();
    const h = (id: string, motivo: string) => ({ id, statusAnterior: "ATIVO", statusNovo: "ATIVO", motivo, createdAt: "2026-12-01T12:00:00Z", usuario: { id: "u", nome: "Ana" } });
    await montarD2(contrato({ historicoStatus: [
      h("h3", "Valor: R$ 1.000,00 → R$ 1.200,00, em todas as próximas parcelas (a partir da parcela 3/8, Ref. 11/2026)."),
      h("h2", "Renovação: vigência de 30/04/2027 para 30/04/2028"),
      h("h1", "Vendedor: Vitor → Paula. Motivo: Carteira nova"),
    ] }), PROXIMA);
    await aba("gestao");
    expect($$("[data-historico-sem-troca]").map((e) => e.textContent)).toEqual(["Valor alterado", "Contrato renovado", "Vendedor trocado"]);
  });
});

// ═════════════════════════ Topo fixo no celular (390) ═════════════════════════
describe("topo fixo do Editar contrato no celular: só Cancelar e Salvar à vista, o resto no ⋮", () => {
  const EDITANDO = { id: "ct1", clienteId: "c1", numero: "CT-1", tipo: "MANUTENCAO_PREVENTIVA", status: "ATIVO", periodicidade: "MENSAL",
    dataInicio: new Date("2026-11-01"), valorMensal: 1000, unidades: [], anexos: [], reajustes: [], historicoStatus: [], recorrenciasLocais: [] };

  it("no topo, Salvar e continuar e a documentação somem abaixo de sm; o ⋮ (só abaixo de sm) traz os dois", async () => {
    await montar(permissoesTotais(), EDITANDO);
    const topo = $("[data-botoes-contrato='topo']")!;
    expect(topo.className).toContain("max-sm:flex-nowrap");
    const continuar = [...topo.querySelectorAll("button")].find((b) => b.textContent?.includes("Salvar e continuar"))!;
    expect(continuar.className).toContain("max-sm:hidden");
    expect(topo.querySelector("[data-atalho-documentacao]")!.parentElement!.className).toContain("max-sm:hidden");
    expect(topo.querySelector("[data-cancelar-contrato]")).toBeTruthy();
    const gatilho = topo.querySelector("[data-mais-opcoes-topo]")!;
    expect(gatilho.closest(".sm\\:hidden")).toBeTruthy();
    await clicar(gatilho);
    const menu = document.querySelector("[data-menu-acoes]")!;
    expect([...menu.querySelectorAll("[role=menuitem]")].map((i) => i.textContent)).toEqual(["Salvar e continuar", "Enviar documentação da equipe"]);
    expect(menu.querySelector("[data-item='documentacao']")!.getAttribute("href")).toBe("/documentacao-equipe/novo?clienteId=c1&contratoId=ct1");
    // o rodapé continua com tudo à vista
    expect($("[data-botoes-contrato='rodape'] [data-mais-opcoes-topo]")).toBeNull();
  });

  it("sem a permissão de enviar documentos, o ⋮ só tem o Salvar e continuar", async () => {
    await montar({ ...permissoesTotais(), documentos: [] } as Permissoes, EDITANDO);
    await clicar($("[data-botoes-contrato='topo'] [data-mais-opcoes-topo]"));
    expect([...document.querySelectorAll("[data-menu-acoes] [role=menuitem]")].map((i) => i.textContent)).toEqual(["Salvar e continuar"]);
  });
});
