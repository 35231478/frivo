// @vitest-environment happy-dom
/**
 * FRIVO IA, FASE 2 — "Ler documento" na Nova despesa, num DOM de verdade.
 *  - Um botão Ler documento no cabeçalho, ao lado do título, com um painel pequeno: Enviar XML da NF-e e Colar linha do boleto.
 *  - O XML abre a despesa JÁ PREENCHIDA e marcada; no topo, uma linha só ("Preenchido pela NF-e 4521. Confira os campos
 *    marcados."); a chave no campo dela; a descrição com o nome do cadastro; o Salvar é a confirmação (sem caixa de
 *    conferência) e grava as parcelas da nota e a chave. Nada é gravado na leitura.
 *  - Fornecedor não cadastrado: "Cadastrar fornecedor" no próprio campo, com o cadastro já preenchido pelo XML; salvo,
 *    já fica escolhido.
 *  - Boleto: forma Boleto com a linha; o que o boleto não traz fica vazio e marcado "Não encontrado".
 *  - Foto ou PDF (PR2): vai para a leitura com IA; o aviso é o mesmo (sem cara de IA); o que ela leu com dúvida fica a conferir.
 *  - Módulo Frivo IA desligado ou Clonar: sem o botão.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { readFileSync } from "node:fs";
import path from "node:path";
import { permissoesTotais } from "@/lib/permissoes";
import { camposDaLeitura, lerBoletoDespesa, lerXmlNfeDespesa, type LeituraDocumento } from "@/lib/financeiro/documento-despesa";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

const nav = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn() }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: nav.push, refresh: nav.refresh, replace: vi.fn(), back: () => {} }),
  usePathname: () => "/financeiro", useSearchParams: () => new URLSearchParams(),
}));
const avisos = vi.hoisted(() => ({ toast: vi.fn() }));
vi.mock("@/components/ui/avisos", async (original) => ({ ...(await original<object>()), toast: avisos.toast }));

const XML_4521 = readFileSync(path.resolve(__dirname, "fixtures/nfe/nfe-4521-frigelar.xml"), "utf8");
const CHAVE_4521 = "35261011222333000181550010000045211000045217";
const BOLETO = "10492006506100010004200997263900989810000021403";
const completa = (l: LeituraDocumento, fornecedor: { id: string; nome: string; ativo: boolean } | null, avisosLeitura: string[] = [],
  categoria: { id: string; nome: string; vezes: number; de: number } | null = null, duplicadas: unknown[] = []) =>
  ({ leitura: l, ...camposDaLeitura(l), conferir: ["valor", "vencimento"], fornecedor, categoria, duplicadas, avisos: avisosLeitura });

let root: Root;
let caixa: HTMLDivElement;
const chamadas: { url: string; metodo: string; corpo: any }[] = [];
let leituraResposta: { status: number; corpo: unknown } = { status: 200, corpo: {} };
const respostas: Record<string, { status: number; corpo: unknown }> = {
  "GET /api/cadastros/contas-bancarias": { status: 200, corpo: [{ id: "cb1", nome: "Conta principal", ativo: true }] },
  "GET /api/cadastros/centros-custo": { status: 200, corpo: [] },
  "GET /api/cadastros/fornecedores": { status: 200, corpo: [{ id: "f1", nome: "Frigelar", ativo: true }] },
  "POST /api/cadastros/fornecedores": { status: 201, corpo: { id: "f9", nome: "Frigelar Comercio e Distribuicao S.A.", documento: "11222333000181", ativo: true } },
  "GET /api/cadastros/categorias-financeiras": { status: 200, corpo: [{ id: "cat1", nome: "Peças", cor: "#0E7490", ativo: true }] },
  "POST /api/contas-pagar": { status: 201, corpo: { ok: true } },
  "GET /api/pedidos-compra": { status: 200, corpo: [] },
  "GET /api/tecnicos": { status: 200, corpo: [] },
  "GET /api/projetos": { status: 200, corpo: [] },
};

beforeAll(async () => {
  await import("@/components/ui/avisos");
  await import("@/components/providers/permissoes-provider");
  await import("@/components/providers/modulos-provider");
  await import("@/components/financeiro/lancamento/nova-despesa");
}, 120_000);
beforeEach(() => {
  chamadas.length = 0;
  nav.push.mockClear(); avisos.toast.mockClear();
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit = {}) => {
    const metodo = String(init.method ?? "GET");
    const corpo = init.body instanceof FormData ? init.body : init.body ? JSON.parse(String(init.body)) : null;
    chamadas.push({ url, metodo, corpo });
    const r = url === "/api/contas-pagar/ler-documento" ? leituraResposta
      : respostas[Object.keys(respostas).filter((k) => { const [m, u] = k.split(" "); return m === metodo && url.startsWith(u); }).sort((a, b) => b.length - a.length)[0]] ?? { status: 200, corpo: [] };
    return new Response(JSON.stringify(r.corpo), { status: r.status, headers: { "Content-Type": "application/json" } });
  }));
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-10-20T15:00:00.000Z"));
});
afterEach(() => { act(() => root?.unmount()); caixa?.remove(); vi.unstubAllGlobals(); vi.useRealTimers(); document.body.innerHTML = ""; });

const CABECALHO = { titulo: "Nova despesa", dica: "Despesa avulsa", voltar: "/financeiro/contas-pagar" };
const esperar = () => act(async () => { for (let i = 0; i < 8; i++) await new Promise((r) => setTimeout(r, 0)); });
async function montar(props: Record<string, unknown> = {}, desligados: string[] = []) {
  const { PermissoesProvider } = await import("@/components/providers/permissoes-provider");
  const { ModulosProvider } = await import("@/components/providers/modulos-provider");
  const { NovaDespesa } = await import("@/components/financeiro/lancamento/nova-despesa");
  caixa = document.createElement("div");
  document.body.appendChild(caixa);
  root = createRoot(caixa);
  await act(async () => {
    root.render(createElement(ModulosProvider, { desligados, children:
      createElement(PermissoesProvider, { role: "OPERADOR", permissoes: permissoesTotais(), children:
        createElement(NovaDespesa, { contaPadraoId: "cb1", cabecalho: CABECALHO, ...props }) }) }));
  });
  await esperar();
}
const $ = <T extends Element = HTMLElement>(sel: string) => document.querySelector(sel) as T | null;
const txt = (el: Element | null) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const clicar = async (el: Element | null) => { expect(el).not.toBeNull(); await act(async () => { (el as HTMLElement).click(); }); await esperar(); };
async function digitar(el: Element | null, v: string) {
  expect(el).not.toBeNull();
  await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(el, v); el!.dispatchEvent(new Event("input", { bubbles: true })); });
  await esperar();
}
async function enviarArquivo(conteudo: string, nome: string, entrada = "[data-arquivo-documento]", tipo = "text/xml") {
  await clicar($("[data-botao-ler-documento]"));
  const input = $<HTMLInputElement>(entrada)!;
  const arquivo = new File([conteudo], nome, { type: tipo });
  Object.defineProperty(input, "files", { value: [arquivo], configurable: true });
  await act(async () => { input.dispatchEvent(new Event("change", { bubbles: true })); });
  await esperar();
}
const campo = (nome: string) => $(`[data-campo-nome="${nome}"]`);
const valorDe = (nome: string) => ($(`[data-campo-nome="${nome}"] input`) as HTMLInputElement).value;
const posts = (url: string) => chamadas.filter((c) => c.metodo === "POST" && c.url === url);
async function escolherCategoria() {
  await clicar($('[data-campo-nome="categoriaId"] [data-busca-select]'));
  await clicar($('[data-opcao="cat1"]'));
}

describe("Ler documento: o botão no cabeçalho", () => {
  it("fica ao lado do título e abre um painel pequeno com as duas opções; Esc fecha", async () => {
    await montar();
    const botao = $("[data-botao-ler-documento]")!;
    expect(txt(botao)).toBe("Ler documento"); // no celular só o ícone; o nome fica para o leitor de tela
    // No cabeçalho, junto do título (não um bloco no formulário)
    expect(botao.closest("[data-form-lancamento]")).toBeNull();
    expect(txt(botao.closest(".justify-between")!.querySelector("h1"))).toContain("Nova despesa");
    expect($("[data-painel-ler-documento]")).toBeNull();
    await clicar(botao);
    expect(txt($("[data-enviar-xml]"))).toBe("Enviar XML da NF-e");
    expect(txt($("[data-colar-linha]"))).toBe("Colar linha do boleto");
    expect(txt($("[data-enviar-foto]"))).toBe("Foto ou PDF do documento");
    expect($("[data-linha-documento]")).toBeNull();
    await act(async () => { document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" })); });
    await esperar();
    expect($("[data-painel-ler-documento]")).toBeNull();
  });
});

describe("Ler documento: XML da NF-e", () => {
  it("preenche e marca; uma linha no topo; chave no campo dela; descrição com o nome do cadastro; o Salvar grava parcelas e chave", async () => {
    leituraResposta = { status: 200, corpo: completa(lerXmlNfeDespesa(XML_4521), { id: "f1", nome: "Frigelar", ativo: true }) };
    await montar();
    await enviarArquivo(XML_4521, "nfe-4521.xml");

    expect((posts("/api/contas-pagar/ler-documento")[0].corpo as FormData).get("arquivo")).toBeInstanceOf(File);
    expect(posts("/api/contas-pagar")).toHaveLength(0);
    expect($("[data-painel-ler-documento]")).toBeNull();

    // A linha do topo: curta, sem a lista de campos, sem a chave por extenso e sem "Nada foi gravado"
    expect(txt($("[data-aviso-leitura]"))).toBe("Preenchido pela NF-e 4521. Confira os campos marcados.");
    expect(document.body.textContent).not.toContain("Nada foi gravado");
    expect(document.body.textContent).not.toContain("Preenchido:");
    // A chave no campo dela
    expect(($("[data-chave-nfe]") as HTMLTextAreaElement).value).toBe("3526 1011 2223 3300 0181 5500 1000 0045 2110 0004 5217");
    expect(txt(campo("chaveNfe"))).toContain("Lido do documento");

    expect(valorDe("descricao")).toBe("NF-e 4521 · Frigelar");
    expect(valorDe("codigoReferencia")).toBe("4521");
    expect(($("[data-parcelamento]") as HTMLSelectElement).value).toBe("3");
    expect(txt(campo("fornecedorId"))).toContain("Lido do documento");
    expect(txt(campo("valor"))).toContain("Lido do documento: confira");
    expect(txt(campo("dataVencimento"))).toContain("Lido do documento: confira");
    expect(campo("valor")!.className).toContain("bg-atencao-claro");
    // Sem a caixa de conferência: o destaque basta e o Salvar é a confirmação
    expect(document.body.textContent).not.toContain("Conferi o valor");
    expect($("[data-cadastro-sugerido]")).toBeNull();

    await escolherCategoria();
    await clicar($("[data-salvar]"));
    const gravadas = posts("/api/contas-pagar");
    expect(gravadas).toHaveLength(1);
    expect(gravadas[0].corpo).toMatchObject({
      fornecedorId: "f1", valorTotal: 1749.3, dataCompetencia: "2026-10-15", codigoReferencia: "4521", descricao: "NF-e 4521 · Frigelar", chaveNfe: CHAVE_4521,
    });
    expect(gravadas[0].corpo.parcelas.map((p: any) => [p.vencimento, p.valor])).toEqual([["2026-11-14", 583.1], ["2026-12-14", 583.1], ["2027-01-13", 583.1]]);
  });

  it("aviso de NF-e emitida para outro CNPJ: aparece embaixo da linha do topo", async () => {
    leituraResposta = { status: 200, corpo: completa(lerXmlNfeDespesa(XML_4521), { id: "f1", nome: "Frigelar", ativo: true }, ["Esta NF-e foi emitida para o CNPJ/CPF 12.345.678/0001-90, não para a sua empresa. Confira antes de salvar."]) };
    await montar();
    await enviarArquivo(XML_4521, "nfe-4521.xml");
    expect(txt($("[data-aviso-leitura-extra]"))).toContain("não para a sua empresa");
  });

  it("fornecedor não cadastrado: Cadastrar fornecedor no próprio campo, já preenchido pelo XML; salvo, fica escolhido", async () => {
    leituraResposta = { status: 200, corpo: completa(lerXmlNfeDespesa(XML_4521), null) };
    await montar();
    await enviarArquivo(XML_4521, "nfe-4521.xml");
    // Sem a frase laranja: o botão no campo Fornecedor
    expect(document.body.textContent).not.toContain("não está cadastrado");
    const botao = campo("fornecedorId")!.querySelector("[data-cadastro-sugerido]");
    expect(txt(botao)).toBe("Cadastrar fornecedor");
    expect(valorDe("descricao")).toBe("NF-e 4521 · Frigelar Comercio e Distribuicao S.A.");

    await clicar(botao);
    const campoModal = (rotulo: string) => [...document.querySelectorAll("[role=dialog] label")]
      .find((l) => txt(l.querySelector("span")).replace(/\s*\*$/, "") === rotulo && l.querySelector("input, textarea"))!.querySelector("input, textarea") as HTMLInputElement;
    expect(txt($("[role=dialog]"))).toContain("Cadastro rápido com os dados da NF-e 4521.");
    expect(campoModal("Nome / razão social").value).toBe("Frigelar Comercio e Distribuicao S.A.");
    expect(campoModal("CNPJ / CPF").value).toBe("11.222.333/0001-81");
    expect(campoModal("Observações").value).toBe("Endereço (NF-e 4521): Av das Nacoes Unidas, 4777, Pinheiros, Sao Paulo/SP, CEP 05477-000");
    await clicar([...document.querySelectorAll("button")].find((b) => txt(b).includes("Salvar e selecionar")) ?? null);

    const criado = posts("/api/cadastros/fornecedores");
    expect(criado).toHaveLength(1);
    expect(criado[0].corpo).toMatchObject({ nome: "Frigelar Comercio e Distribuicao S.A.", documento: "11.222.333/0001-81" });
    // Já escolhido, e o botão sai
    expect($("[data-cadastro-sugerido]")).toBeNull();
    await escolherCategoria();
    await clicar($("[data-salvar]"));
    expect(posts("/api/contas-pagar")[0].corpo).toMatchObject({ fornecedorId: "f9", chaveNfe: CHAVE_4521 });
  });
});

describe("Ler documento: boleto", () => {
  it("Colar linha do boleto: forma Boleto com a linha; competência = vencimento, a conferir; o resto que o boleto não traz fica vazio e marcado", async () => {
    leituraResposta = { status: 200, corpo: completa(lerBoletoDespesa(BOLETO, new Date("2022-05-01T12:00:00Z")), null) };
    await montar();
    await clicar($("[data-botao-ler-documento]"));
    await clicar($("[data-colar-linha]"));
    await digitar($("[data-linha-documento]"), BOLETO);
    await clicar($("[data-ler-linha]"));
    expect((posts("/api/contas-pagar/ler-documento")[0].corpo as FormData).get("texto")).toBe(BOLETO);
    expect(txt($("[data-aviso-leitura]"))).toBe("Preenchido pelo boleto. Confira os campos marcados.");
    expect(($('[data-campo-boleto="boleto"] input') as HTMLInputElement).value).toBe(BOLETO);
    // Sem data de emissão no boleto: a competência é o vencimento, marcada para conferir
    expect(txt(campo("dataCompetencia"))).toContain("Igual ao vencimento: confira");
    expect(campo("dataCompetencia")!.className).toContain("bg-atencao-claro");
    expect(valorDe("dataCompetencia")).toBe(valorDe("dataVencimento"));
    expect(valorDe("dataCompetencia")).not.toBe("");
    expect(txt(campo("codigoReferencia"))).toContain("Não encontrado no documento");
    expect(txt(campo("fornecedorId"))).toContain("Não encontrado no documento");
    expect(txt(campo("valor"))).toContain("Lido do documento: confira");
    expect(campo("chaveNfe")).toBeNull();
    expect($("[data-cadastro-sugerido]")).toBeNull();
  });
});

describe("Ler documento: foto ou PDF, lidos pela IA (PR2)", () => {
  it("a foto vai para a leitura; o aviso é o mesmo de sempre (sem falar de IA); o que ela leu com dúvida também fica a conferir", async () => {
    const l = { ...lerXmlNfeDespesa(XML_4521), origem: "ia" as const, duvidosos: ["numeroDocumento" as const] };
    leituraResposta = { status: 200, corpo: { ...completa(l, { id: "f1", nome: "Frigelar", ativo: true }), conferir: ["valor", "vencimento", "numeroDocumento"] } };
    await montar();
    await enviarArquivo("foto", "danfe.jpg", "[data-arquivo-foto]", "image/jpeg");
    expect((posts("/api/contas-pagar/ler-documento")[0].corpo as FormData).get("arquivo")).toBeInstanceOf(Blob);
    expect(txt($("[data-aviso-leitura]"))).toBe("Preenchido pela NF-e 4521. Confira os campos marcados.");
    expect(txt(campo("codigoReferencia"))).toContain("Lido do documento: confira");
    expect(txt(campo("dataCompetencia"))).not.toContain("confira");
    expect(valorDe("descricao")).toBe("NF-e 4521 · Frigelar");
    expect(posts("/api/contas-pagar")).toHaveLength(0);
  });

  it("recibo lido pela IA: 'pelo recibo', e o que ele não traz fica vazio e marcado", async () => {
    const l = { ...lerXmlNfeDespesa(XML_4521), origem: "ia" as const, tipo: "RECIBO" as const, numeroDocumento: "12", chaveNfe: null, parcelas: [], dataEmissao: null };
    leituraResposta = { status: 200, corpo: completa(l, null) };
    await montar();
    await enviarArquivo("%PDF-1.4", "recibo.pdf", "[data-arquivo-foto]", "application/pdf");
    expect(txt($("[data-aviso-leitura]"))).toBe("Preenchido pelo recibo 12. Confira os campos marcados.");
    expect(txt(campo("dataCompetencia"))).toContain("Não encontrado no documento");
    expect(campo("chaveNfe")).toBeNull();
  });

  it("a IA não conseguiu ler: a mensagem da rota aparece no painel e nada muda", async () => {
    leituraResposta = { status: 422, corpo: { erro: "Não foi possível ler este documento (foto borrada). Tente outra foto ou preencha à mão.", fallback: true } };
    await montar();
    await enviarArquivo("foto", "borrada.jpg", "[data-arquivo-foto]", "image/jpeg");
    expect(txt($("[data-painel-ler-documento] [data-erro-leitura]"))).toContain("foto borrada");
    expect($("[data-aviso-leitura]")).toBeNull();
  });
});

describe("Ler documento: categoria pelo histórico e documento anexado (PR3)", () => {
  const criada = { status: 201, corpo: { id: "cp1" } };
  const anexado = { status: 201, corpo: [{ id: "a1", nome: "nfe-4521.xml", tipo: "application/xml", tamanho: 10, contaId: "cp1" }] };
  let antes: typeof respostas;
  beforeEach(() => { antes = { ...respostas }; respostas["POST /api/contas-pagar"] = criada; respostas["POST /api/contas-pagar/cp1/anexos"] = anexado; });
  afterEach(() => { for (const k of Object.keys(respostas)) delete respostas[k]; Object.assign(respostas, antes); });
  const anexosNaTela = () => [...document.querySelectorAll("[data-aba-anexo] [data-anexo]")].map((li) => txt(li.querySelector("[title]")));

  it("a categoria vem escolhida e marcada como sugestão; o XML já está na aba Anexo e sobe com a conta, no Salvar", async () => {
    leituraResposta = { status: 200, corpo: completa(lerXmlNfeDespesa(XML_4521), { id: "f1", nome: "Frigelar", ativo: true }, [], { id: "cat1", nome: "Peças", vezes: 3, de: 4 }) };
    await montar();
    await enviarArquivo(XML_4521, "nfe-4521.xml");
    expect(txt(campo("categoriaId"))).toContain("Peças");
    expect(txt(campo("categoriaId"))).toContain("Sugerida: usada em 3 de 4 contas do fornecedor");
    expect(campo("categoriaId")!.className).toContain("bg-acento-claro");
    expect(anexosNaTela()).toEqual(["nfe-4521.xml"]);
    // Nada sobe antes do Salvar
    expect(chamadas.filter((c) => c.url.includes("/anexos"))).toHaveLength(0);

    await clicar($("[data-salvar]"));
    expect(posts("/api/contas-pagar")[0].corpo).toMatchObject({ categoriaId: "cat1", fornecedorId: "f1" });
    const up = posts("/api/contas-pagar/cp1/anexos");
    expect(up).toHaveLength(1);
    const enviado = (up[0].corpo as FormData).get("arquivo") as File;
    expect(enviado.name).toBe("nfe-4521.xml");
    expect(await enviado.text()).toBe(XML_4521);
  });

  it("a foto que não deu para ler fica no Anexo, sem apagar o que já foi digitado; outra foto troca a anterior", async () => {
    leituraResposta = { status: 503, corpo: { erro: "Leitura de foto e PDF indisponível. Preencha à mão ou tente de novo.", fallback: true } };
    await montar();
    await digitar($('[data-campo-nome="descricao"] input'), "Almoço da equipe");
    await enviarArquivo("foto", "cupom.pdf", "[data-arquivo-foto]", "application/pdf");
    expect(txt($("[data-erro-leitura]"))).toBe("Leitura de foto e PDF indisponível. Preencha à mão ou tente de novo. O arquivo está no Anexo.");
    expect(anexosNaTela()).toEqual(["cupom.pdf"]);
    expect(valorDe("descricao")).toBe("Almoço da equipe");
    await clicar($("[data-botao-ler-documento]"));
    await enviarArquivo("foto 2", "cupom-2.pdf", "[data-arquivo-foto]", "application/pdf");
    expect(anexosNaTela()).toEqual(["cupom-2.pdf"]);
    expect(valorDe("descricao")).toBe("Almoço da equipe");
    // A linha do boleto que não confere não tem arquivo: a mensagem não fala em Anexo
    await clicar($("[data-colar-linha]"));
    await digitar($("[data-linha-documento]"), "123");
    await clicar($("[data-ler-linha]"));
    expect(txt($("[data-erro-leitura]"))).not.toContain("Anexo");
  });

  it("a pessoa pode tirar o documento da aba Anexo antes de salvar: aí nada é anexado", async () => {
    leituraResposta = { status: 200, corpo: completa(lerXmlNfeDespesa(XML_4521), { id: "f1", nome: "Frigelar", ativo: true }) };
    await montar();
    await enviarArquivo(XML_4521, "nfe-4521.xml");
    // Sem histórico: a categoria fica em branco, sem marca
    expect(txt(campo("categoriaId"))).not.toContain("Sugerida");
    await clicar($("[data-aba-anexo] [data-remover-anexo]"));
    expect(anexosNaTela()).toEqual([]);
    await escolherCategoria();
    await clicar($("[data-salvar]"));
    expect(posts("/api/contas-pagar")).toHaveLength(1);
    expect(posts("/api/contas-pagar/cp1/anexos")).toHaveLength(0);
  });

  it("foto e PDF lidos pela IA também vão anexados; boleto colado não tem arquivo", async () => {
    const l = { ...lerXmlNfeDespesa(XML_4521), origem: "ia" as const };
    leituraResposta = { status: 200, corpo: completa(l, { id: "f1", nome: "Frigelar", ativo: true }) };
    await montar();
    await enviarArquivo("%PDF-1.4 recibo", "recibo-37.pdf", "[data-arquivo-foto]", "application/pdf");
    expect(anexosNaTela()).toEqual(["recibo-37.pdf"]);

    leituraResposta = { status: 200, corpo: completa(lerBoletoDespesa(BOLETO, new Date("2022-05-01T12:00:00Z")), null) };
    await clicar($("[data-botao-ler-documento]"));
    await clicar($("[data-colar-linha]"));
    await digitar($("[data-linha-documento]"), BOLETO);
    await clicar($("[data-ler-linha]"));
    expect(anexosNaTela()).toEqual([]);
  });

  it("PDF acima de 5 MB: lido, mas não vai anexado (e a linha do topo avisa)", async () => {
    const l = { ...lerXmlNfeDespesa(XML_4521), origem: "ia" as const };
    leituraResposta = { status: 200, corpo: completa(l, { id: "f1", nome: "Frigelar", ativo: true }) };
    await montar();
    await clicar($("[data-botao-ler-documento]"));
    const input = $<HTMLInputElement>("[data-arquivo-foto]")!;
    const grande = new File([new Uint8Array(6 * 1024 * 1024)], "nota-escaneada.pdf", { type: "application/pdf" });
    Object.defineProperty(input, "files", { value: [grande], configurable: true });
    await act(async () => { input.dispatchEvent(new Event("change", { bubbles: true })); });
    await esperar();
    expect(anexosNaTela()).toEqual([]);
    expect(txt($("[data-aviso-leitura]"))).toContain("O arquivo tem mais de 5 MB e não vai anexado na conta.");
  });
});

describe("Ler documento: aviso de duplicidade e o documento vindo do chat (PR4)", () => {
  const DUP_CHAVE = { tipo: "conta", id: "cp-velha", numero: "CP-0041", descricao: "NF-e 4521 · Frigelar", vencimento: "2026-11-14", valor: 583.1, motivo: "chave" };
  const DUP_VALOR = { tipo: "conta", id: "cp-mao", numero: "CP-0050", descricao: "Gás R-410A", vencimento: "2026-12-05", valor: 1453, motivo: "valor" };
  const criada = { status: 201, corpo: { id: "cp1" } };
  let antes: typeof respostas;
  beforeEach(() => { antes = { ...respostas }; respostas["POST /api/contas-pagar"] = criada; respostas["POST /api/contas-pagar/cp1/anexos"] = { status: 201, corpo: [] }; });
  afterEach(() => { for (const k of Object.keys(respostas)) delete respostas[k]; Object.assign(respostas, antes); });

  it("mesma chave: o aviso no topo com a conta que já existe (abre em outra aba); sem cara de IA", async () => {
    leituraResposta = { status: 200, corpo: completa(lerXmlNfeDespesa(XML_4521), { id: "f1", nome: "Frigelar", ativo: true }, [], null, [DUP_CHAVE]) };
    await montar();
    await enviarArquivo(XML_4521, "nfe-4521.xml");
    const aviso = $("[data-aviso-duplicidade]")!;
    expect(aviso).not.toBeNull();
    expect(txt(aviso)).toContain("Esta NF-e já foi lançada em outra conta.");
    expect(txt(aviso)).toContain("Conta CP-0041 · NF-e 4521 · Frigelar · R$ 583,10 · vence 14/11/2026");
    const link = aviso.querySelector("a")!;
    expect(link.getAttribute("href")).toBe("/financeiro/contas-pagar?conta=cp-velha");
    expect(link.getAttribute("target")).toBe("_blank");
    expect(txt($("[data-aviso-leitura]"))).not.toMatch(/\bIA\b|intelig/i);
  });

  it("Salvar pergunta antes; 'Voltar e conferir' não grava nada; 'Salvar mesmo assim' grava", async () => {
    leituraResposta = { status: 200, corpo: completa(lerXmlNfeDespesa(XML_4521), { id: "f1", nome: "Frigelar", ativo: true }, [], { id: "cat1", nome: "Peças", vezes: 1, de: 1 }, [DUP_CHAVE]) };
    const perguntas: string[] = [];
    let resposta = false;
    vi.stubGlobal("confirm", vi.fn((m: string) => { perguntas.push(m); return resposta; }));
    await montar();
    await enviarArquivo(XML_4521, "nfe-4521.xml");
    await clicar($("[data-salvar]"));
    expect(perguntas).toEqual(["Esta NF-e já foi lançada em outra conta. Salvar mesmo assim?"]);
    expect(posts("/api/contas-pagar")).toHaveLength(0);
    // A tela continua como estava (nada perdido)
    expect($("[data-aviso-duplicidade]")).not.toBeNull();
    resposta = true;
    await clicar($("[data-salvar]"));
    expect(perguntas).toHaveLength(2);
    expect(posts("/api/contas-pagar")).toHaveLength(1);
  });

  it("sem duplicidade: nenhum aviso e o Salvar não pergunta", async () => {
    leituraResposta = { status: 200, corpo: completa(lerXmlNfeDespesa(XML_4521), { id: "f1", nome: "Frigelar", ativo: true }, [], { id: "cat1", nome: "Peças", vezes: 1, de: 1 }) };
    const confirm = vi.fn(() => true);
    vi.stubGlobal("confirm", confirm);
    await montar();
    await enviarArquivo(XML_4521, "nfe-4521.xml");
    expect($("[data-aviso-duplicidade]")).toBeNull();
    await clicar($("[data-salvar]"));
    expect(confirm).not.toHaveBeenCalled();
    expect(posts("/api/contas-pagar")).toHaveLength(1);
  });

  it("os textos por motivo: boleto, mesmo fornecedor + valor + vencimento e a NF-e em Notas de compra", async () => {
    const { tituloDuplicidade, linhaDuplicidade } = await import("@/components/financeiro/lancamento/ler-documento");
    expect(tituloDuplicidade([])).toBeNull();
    expect(tituloDuplicidade([{ ...DUP_CHAVE, motivo: "boleto" } as any])).toBe("Este boleto já foi lançado em outra conta.");
    expect(tituloDuplicidade([DUP_VALOR as any])).toBe("Já existe conta deste fornecedor com o mesmo valor e vencimento.");
    expect(tituloDuplicidade([DUP_CHAVE, { ...DUP_CHAVE, id: "x" }] as any)).toBe("Esta NF-e já foi lançada em outras contas.");
    const nota = { tipo: "nota", id: "n1", numero: "4855", descricao: "REFRIGAS", vencimento: null, valor: 2856, motivo: "chave" } as any;
    expect(tituloDuplicidade([nota])).toBe("Esta NF-e já está em Notas de compras (nº 4855).");
    expect(linhaDuplicidade(nota).replace(/\s/g, " ")).toBe("NF-e 4855 · REFRIGAS · R$ 2.856,00");
  });

  it("vindo do chat (?documento=): abre preenchida com a leitura guardada na aba, com o arquivo na aba Anexo", async () => {
    const { guardarDocumento } = await import("@/components/financeiro/lancamento/documento-pendente");
    const lc = completa(lerXmlNfeDespesa(XML_4521), { id: "f1", nome: "Frigelar", ativo: true }, [], null, [DUP_CHAVE]);
    const id = guardarDocumento(lc as any, new File([XML_4521], "nfe-4521.xml", { type: "text/xml" }));
    await montar({ documentoId: id });
    expect(txt($("[data-aviso-leitura]"))).toContain("Preenchido pela NF-e 4521. Confira os campos marcados.");
    expect($("[data-aviso-duplicidade]")).not.toBeNull();
    expect(valorDe("descricao")).toBe("NF-e 4521 · Frigelar");
    expect([...document.querySelectorAll("[data-aba-anexo] [data-anexo]")].map((li) => txt(li.querySelector("[title]")))).toEqual(["nfe-4521.xml"]);
    // A leitura veio da memória da aba: nenhuma chamada nova à leitura
    expect(posts("/api/contas-pagar/ler-documento")).toHaveLength(0);
  });

  it("documento que não está mais na aba (recarregou) ou módulo desligado: a Nova abre em branco", async () => {
    const { guardarDocumento } = await import("@/components/financeiro/lancamento/documento-pendente");
    await montar({ documentoId: "nao-existe" });
    expect($("[data-aviso-leitura]")).toBeNull();
    act(() => root.unmount()); caixa.remove();
    const id = guardarDocumento(completa(lerXmlNfeDespesa(XML_4521), null) as any, null);
    await montar({ documentoId: id }, ["frivoIa"]);
    expect($("[data-aviso-leitura]")).toBeNull();
  });
});

describe("Ler documento: limites", () => {

  it("módulo Frivo IA desligado: sem o botão (o cabeçalho continua)", async () => {
    await montar({}, ["frivoIa"]);
    expect($("[data-botao-ler-documento]")).toBeNull();
    expect(txt($("h1"))).toContain("Nova despesa");
    expect($("[data-form-lancamento]")).not.toBeNull();
  });

  it("Clonar lançamento: sem o botão", async () => {
    await montar({ copia: { contraparteId: "f1", competencia: "2026-10-01", descricao: "Aluguel", valor: 100, categoriaId: null, centroCustoId: null, codigoReferencia: null, vencimento: "2026-10-10", forma: null, contaBancariaId: "cb1", observacao: null } });
    expect($("[data-botao-ler-documento]")).toBeNull();
  });
});
