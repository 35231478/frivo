// @vitest-environment happy-dom
/**
 * Licitações de ponta a ponta: a ficha na tela (happy-dom), API simulada. Dados fictícios.
 *  - abas Resumo, Edital, Habilitação, Planilha, Disputa; Execução só na ganha; a aba vem da URL;
 *  - o achado mostra a página (link para o PDF nessa página) e o trecho; aceitar manda a ação certa; o bloqueado não
 *    tem Aceitar; "Ler o edital" só com o Frivo IA e a permissão de editar;
 *  - quem só vê não tem Editar, Mover, Nova linha nem Aceitar;
 *  - o lance abaixo do piso avisa antes de registrar; a planilha mostra o piso e o aviso de referência;
 *  - erro da API aparece com a mensagem dela, sem falar de IA.
 */
import fs from "node:fs";
import path from "node:path";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement, type ReactElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { permissoesTotais } from "@/lib/permissoes";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.setConfig({ testTimeout: 30_000 });
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => {}, refresh: () => {}, replace: () => {}, back: () => {} }),
  usePathname: () => "/licitacoes/l1", useSearchParams: () => new URLSearchParams(),
}));

const LINHA = {
  id: "l1", numero: "PE 45/2027", orgao: "Prefeitura fictícia de Rio Claro", objeto: "Manutenção de ar-condicionado", etapa: "ANALISE",
  modalidade: "PREGAO_ELETRONICO", regulamento: "LEI_14133", portal: null, linkEdital: null, valorEstimado: 90000, valorProposta: null,
  sessaoEm: "2027-03-20T12:00:00.000Z", responsavelId: null, responsavelNome: null, observacao: null, arquivo: { nome: "edital.pdf", tamanho: 1000 },
  posicao: null, valorVencedor: null, vencedor: null, motivo: null, resultadoObs: null, encerradaEm: null, criadoEm: "2027-01-01T12:00:00.000Z", proxima: null,
  clienteId: null, contratoId: null, resumo: "Pregão para 60 aparelhos.", leituraEm: "2027-01-02T12:00:00.000Z", ataNumero: null, ataAssinadaEm: null, ataValidaAte: null,
};
const BDI = { administracao: 4, seguro: 0.8, risco: 1.27, garantia: 0, despesasFinanceiras: 1.23, lucro: 7.4, pis: 0.65, cofins: 3, iss: 5, cprb: 0 };
const achado = (id: string, tipo: string, texto: string, extra: Record<string, unknown> = {}) => ({
  id, tipo, texto, detalhe: {}, pagina: 3, trecho: "trecho do edital", situacao: "SUGERIDO", bloqueio: null, origem: "Página 3", ...extra,
});
const FICHA = (extra: Record<string, unknown> = {}, linha: Record<string, unknown> = {}) => ({
  licitacao: { ...LINHA, ...linha }, bdi: BDI, proposta: { validadeDias: 60, prazo: null, condicoes: null },
  totais: { bdi: 0.2624, custo: 61200, proposta: 77260.32, piso: 70000, referencia: 86400, semCusto: 0, acimaDaReferencia: 1, descontoSobreReferencia: 0.1058 },
  itens: [{ id: "i1", lote: "1", numero: "1", descricao: "Manutenção preventiva mensal", unidade: "un", quantidade: 720, custoUnitario: 85, precoReferencia: 100, precoFinal: null,
    pagina: 4, trecho: "720 un", preco: 107.3, total: 77256, acimaDaReferencia: true, consumido: 0, saldo: 720, valorSaldo: 77256, percentualUsado: 0 }],
  exigencias: [{ id: "x1", descricao: "CRF do FGTS", grupo: "FISCAL", tipoDocumento: "CRF_FGTS", documentoId: null, conferidaEm: null, pagina: 3, trecho: "CRF", situacao: "FALTA", documento: null }],
  lances: [], pedidos: [],
  achados: [
    achado("a1", "RISCO", "Multa de 10% por atraso"),
    achado("a2", "ITEM", "Instalação sob demanda", { pagina: 4, bloqueio: "Sem quantidade no edital: cadastre na planilha." }),
    achado("a3", "PRAZO", "Visita técnica", { detalhe: { tipoData: "VISITA", data: "2027-03-15", hora: null }, situacao: "ACEITO" }),
  ],
  cliente: null, contrato: null, documentos: [], pessoas: [], veContratos: true, veDocumentos: false, ...extra,
});

const chamadas: { url: string; metodo: string; corpo: any }[] = [];
let resposta: (url: string, metodo: string) => { status: number; corpo: unknown };
let root: Root | null = null;
let caixa: HTMLDivElement | null = null;

beforeAll(async () => { await import("@/components/licitacoes/ficha/ficha-licitacao"); }, 180_000);
beforeEach(() => {
  chamadas.length = 0;
  resposta = (url) => ({ status: 200, corpo: url.endsWith("/ficha") ? FICHA() : url.includes("/datas") ? { licitacao: { sessaoEm: null, etapa: "ANALISE" }, datas: [], documentos: [], pessoas: [] } : { ok: true } });
  vi.stubGlobal("fetch", vi.fn(async (u: string, init: RequestInit = {}) => {
    const url = String(u);
    const metodo = String(init.method ?? "GET").toUpperCase();
    chamadas.push({ url, metodo, corpo: typeof init.body === "string" ? JSON.parse(init.body) : null });
    const r = resposta(url, metodo);
    return new Response(JSON.stringify(r.corpo), { status: r.status, headers: { "Content-Type": "application/json" } });
  }));
});
afterEach(async () => {
  await act(async () => root?.unmount());
  caixa?.remove(); root = null; caixa = null;
  vi.unstubAllGlobals();
  document.body.innerHTML = "";
});

const esperar = () => act(async () => { for (let i = 0; i < 8; i++) await new Promise((r) => setTimeout(r, 0)); });
const $ = (sel: string) => document.querySelector(sel) as HTMLElement | null;
const $$ = (sel: string) => [...document.querySelectorAll(sel)] as HTMLElement[];
const txt = (el: Element | null | undefined) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const clicar = async (el: Element | null | undefined) => { expect(el).toBeTruthy(); await act(async () => { (el as HTMLElement).click(); }); await esperar(); };
const aba = (rotulo: string) => $$("nav button").find((b) => txt(b).startsWith(rotulo));
const digitar = async (el: Element | null, valor: string) => {
  const input = el as HTMLInputElement;
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
  await act(async () => { setter.call(input, valor); input.dispatchEvent(new Event("input", { bubbles: true })); });
};

async function montar(props: Record<string, unknown> = {}) {
  const { FichaLicitacaoTela } = await import("@/components/licitacoes/ficha/ficha-licitacao");
  const { PermissoesProvider } = await import("@/components/providers/permissoes-provider");
  const { ModulosProvider } = await import("@/components/providers/modulos-provider");
  const { Avisos } = await import("@/components/ui/avisos");
  caixa = document.createElement("div"); document.body.appendChild(caixa);
  root = createRoot(caixa);
  const el: ReactElement = createElement(FichaLicitacaoTela, { id: "l1", podeEditar: true, temIA: true, podeCriarContrato: true, podeCriarOS: true, ...props } as any);
  await act(async () => {
    root!.render(createElement(ModulosProvider as any, { desligados: [] }, createElement(PermissoesProvider, { role: "OPERADOR", permissoes: permissoesTotais(), children: [el, createElement(Avisos, { key: "avisos" })] })));
  });
  await esperar();
}

describe("Licitações: a ficha na tela", () => {
  it("abas da licitação aberta (sem Execução); o Resumo mostra o resumo e os indicadores", async () => {
    await montar();
    expect($$("nav button").map((b) => txt(b).replace(/\d+$/, ""))).toEqual(["Resumo", "Edital", "Habilitação", "Planilha", "Disputa"]);
    expect(txt($("[data-resumo-texto]"))).toBe("Pregão para 60 aparelhos.");
    expect(txt($('[data-dado="ind-exigencias"] dd'))).toBe("1");
    expect(txt($('[data-dado="ind-achados"] dd'))).toBe("2");
    expect($("[data-editar-ficha]")).toBeTruthy();
    expect($("[data-mover-ficha]")).toBeTruthy();
  });

  it("Edital: a página do achado leva ao PDF nessa página; aceitar manda a ação; bloqueado não tem Aceitar", async () => {
    await montar({ abaInicial: "edital" });
    const risco = $('[data-achado="a1"]')!;
    const link = risco.querySelector("[data-origem-pagina]") as HTMLAnchorElement;
    expect(link.getAttribute("href")).toBe("/api/licitacoes/l1/arquivo?inline=1#page=3");
    expect(txt(risco)).toContain("“trecho do edital”");
    expect($('[data-aceitar="a2"]')).toBeNull();
    expect(txt($('[data-achado="a2"] [data-achado-bloqueio]'))).toMatch(/Sem quantidade/);
    expect(txt($('[data-achado="a3"] [data-achado-detalhe]'))).toBe("Visita · 15/03/2027");
    expect($('[data-desfazer="a3"]')).toBeTruthy();
    await clicar($('[data-aceitar="a1"]'));
    const post = chamadas.find((c) => c.metodo === "POST");
    expect(post).toMatchObject({ url: "/api/licitacoes/l1/ficha", corpo: { acao: "achado.aceitar", alvoId: "a1" } });
    expect(chamadas.filter((c) => c.url.endsWith("/ficha") && c.metodo === "GET").length).toBe(2); // recarrega depois de gravar
  });

  it("Ler o edital: só com o Frivo IA; erro da API aparece com a mensagem dela", async () => {
    await montar({ abaInicial: "edital", temIA: false });
    expect($("[data-ler-edital]")).toBeNull();
    expect(txt($("[data-sem-ia]"))).toMatch(/Frivo IA/);
    await act(async () => root?.unmount()); caixa?.remove();
    resposta = (url) => (url.endsWith("/edital/ler") ? { status: 422, corpo: { erro: "Não foi possível ler este edital. Tente de novo." } } : { status: 200, corpo: url.endsWith("/ficha") ? FICHA({ achados: [] }) : {} });
    await montar({ abaInicial: "edital" });
    expect(txt($("[data-ler-edital]"))).toBe("Ler o edital");
    await clicar($("[data-ler-edital]"));
    expect(chamadas.some((c) => c.url === "/api/licitacoes/l1/edital/ler" && c.metodo === "POST")).toBe(true);
    expect(document.body.textContent).toContain("Não foi possível ler este edital. Tente de novo.");
    expect(document.body.textContent).not.toMatch(/Anthropic|chave/);
  });

  it("quem só vê: sem Editar, Mover, Nova linha, Aceitar nem Nova exigência", async () => {
    await montar({ podeEditar: false, abaInicial: "edital" });
    expect($("[data-editar-ficha]")).toBeNull();
    expect($("[data-mover-ficha]")).toBeNull();
    expect($("[data-aceitar]")).toBeNull();
    expect($("[data-ler-edital]")).toBeNull();
    await clicar(aba("Planilha"));
    expect($("[data-nova-linha]")).toBeNull();
    expect($("[data-salvar-bdi]")).toBeNull();
    await clicar(aba("Habilitação"));
    expect($("[data-nova-exigencia]")).toBeNull();
  });

  it("Planilha: total, piso, aviso de referência e o BDI calculado na hora", async () => {
    await montar({ abaInicial: "planilha" });
    expect(txt($('[data-dado="piso"] dd'))).toMatch(/70\.000,00/);
    expect(txt($("[data-aviso-referencia]"))).toMatch(/1 linha acima da referência/);
    expect(txt($("[data-bdi-calculado]"))).toBe("26,24%");
    await digitar($('[data-campo-bdi="lucro"]'), "0");
    expect(txt($("[data-bdi-calculado]"))).not.toBe("26,24%");
    expect($("[data-imprimir-proposta]")?.getAttribute("href")).toBe("/licitacoes/l1/proposta");
  });

  it("Disputa e proposta no celular: o nome do lance tem espaço próprio e a coluna Total não sai da folha", () => {
    // A largura não existe no DOM de teste: a guarda é na fonte (conferido em 390 px)
    const ler = (p: string) => fs.readFileSync(path.join(process.cwd(), p), "utf8");
    const disputa = ler("components/licitacoes/ficha/aba-disputa.tsx");
    expect(disputa).toMatch(/className="flex flex-wrap [^"]*sm:flex-nowrap" data-lance=/);
    expect(disputa).toMatch(/basis-\[calc\(100%-9rem\)\] truncate/);
    const proposta = ler("app/(impressao)/licitacoes/[id]/proposta/page.tsx");
    expect(proposta).toContain('const SO_LARGO = "hidden sm:table-cell print:table-cell";');
    // Item, Unidade, Quantidade e Valor unitário: no cabeçalho e na linha
    expect(proposta.match(/, SO_LARGO\)\}/g)).toHaveLength(8);
    expect(proposta).toMatch(/sm:hidden print:hidden" data-proposta-item-celular/);
    // Na folha: o valor global sai uma vez só, e o rodapé não cria uma última folha vazia
    expect(proposta).not.toContain("<tfoot");
    expect(proposta).toMatch(/<CorpoTabela [\s\S]*?rotulo="Valor global"/);
    expect(proposta).toContain("<RodapeDocumento empresa={empresa} documento={");
  });

  it("Disputa: lance abaixo do piso avisa antes de registrar", async () => {
    await montar({ abaInicial: "disputa" });
    await digitar($("[data-campo-lance]"), "65.000,00");
    expect(txt($("[data-aviso-piso]"))).toMatch(/abaixo do piso/);
    await digitar($("[data-campo-lance]"), "75.000,00");
    expect($("[data-aviso-piso]")).toBeNull();
    expect($("[data-encerrar-ficha]")).toBeTruthy();
  });

  it("ganha: aparece a Execução com cliente, ata, saldo e pedidos; sem cliente não há Gerar contrato", async () => {
    resposta = (url) => ({ status: 200, corpo: url.endsWith("/ficha") ? FICHA({}, { etapa: "GANHA", encerradaEm: "2027-03-21T12:00:00.000Z" }) : url === "/api/clientes" ? [{ id: "c1", nome: "Prefeitura fictícia de Rio Claro" }] : {} });
    await montar({ abaInicial: "execucao" });
    expect(aba("Execução")).toBeTruthy();
    expect($("[data-aba-execucao]")).toBeTruthy();
    expect($("[data-gerar-contrato]")).toBeNull();
    expect($("[data-abrir-os]")).toBeNull();
    expect($('[data-saldo-item="i1"]')).toBeTruthy();
    expect(txt($("[data-sem-pedidos]"))).toBe("Nenhum pedido contra a ata.");
  });

  it("ganha com o órgão vinculado: Gerar contrato e Abrir OS levam o cliente (e a descrição na OS)", async () => {
    resposta = (url) => ({ status: 200, corpo: url.endsWith("/ficha") ? FICHA({ cliente: { id: "c1", nome: "Prefeitura" } }, { etapa: "GANHA", encerradaEm: "2027-03-21T12:00:00.000Z", clienteId: "c1" }) : url.endsWith("/contratos") ? { contratos: [] } : url === "/api/clientes" ? [] : {} });
    await montar({ abaInicial: "execucao" });
    expect($("[data-gerar-contrato]")?.getAttribute("href")).toBe("/contratos/novo?licitacaoId=l1&clienteId=c1"); // anotado O9 do Pacote F: o contrato sai da licitação
    const os = $("[data-abrir-os]")!.getAttribute("href")!;
    expect(os.startsWith("/ordens/nova?clienteId=c1&descricao=")).toBe(true);
    expect(decodeURIComponent(os.split("descricao=")[1])).toBe("PE 45/2027: Manutenção de ar-condicionado");
  });

  /* A passagem da licitação para o contrato público: o órgão nasce (ou é marcado) como órgão público */
  const comCliente = (orgaoPublico: boolean, linha: Record<string, unknown> = {}) => (url: string) => ({
    status: 200,
    corpo: url.endsWith("/ficha")
      ? FICHA({ cliente: { id: "c1", nome: "Prefeitura", orgaoPublico } }, { etapa: "GANHA", encerradaEm: "2027-03-21T12:00:00.000Z", clienteId: "c1", ...linha })
      : url.endsWith("/contratos") ? { contratos: [] } : url === "/api/clientes" ? [{ id: "c1", nome: "Prefeitura" }] : {},
  });

  it("órgão já cadastrado sem a marca: avisa e marca num toque", async () => {
    resposta = comCliente(false);
    await montar({ abaInicial: "execucao", podeEditarCliente: true });
    await clicar($("[data-marcar-orgao-publico]"));
    expect(chamadas.find((c) => c.metodo === "PATCH")).toMatchObject({ url: "/api/clientes/c1", corpo: { orgaoPublico: true } });
  });

  it.each([
    ["já marcado", true, {}, true],
    ["Sistema S, que não é órgão público", false, { regulamento: "SISTEMA_S" }, true],
    ["quem não edita clientes", false, {}, false],
  ])("sem o aviso de órgão público: %s", async (_nome, publico, linha, podeEditarCliente) => {
    resposta = comCliente(publico, linha);
    await montar({ abaInicial: "execucao", podeEditarCliente });
    expect($("[data-aba-execucao]")).toBeTruthy();
    expect($("[data-cliente-nao-publico]")).toBeNull();
  });

  it("o cliente criado pela licitação leva a marca de órgão público; o cadastro rápido comum, não", async () => {
    const { CLIENTE } = await import("@/components/cadastro-rapido/definicoes");
    await CLIENTE.criar({ tipoPessoa: "JURIDICA", nome: "Fundo fictício", orgaoPublico: "SIM" });
    await CLIENTE.criar({ tipoPessoa: "JURIDICA", nome: "Padaria fictícia" });
    const criados = chamadas.filter((c) => c.metodo === "POST" && c.url === "/api/clientes").map((c) => c.corpo);
    expect(criados[0]).toMatchObject({ nome: "Fundo fictício", orgaoPublico: true });
    expect(criados[1]).not.toHaveProperty("orgaoPublico");
  });
});
