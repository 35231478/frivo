// @vitest-environment happy-dom
/**
 * PMOC PR C — as telas (happy-dom; o servidor simulado; dados fictícios):
 *  - C3: os laudos do local (o atual com a situação, o substituído marcado), registrar com o erro no campo (sem chamar o
 *    servidor), excluir com confirmação; o botão "Laudos do ar" de cada local da ficha só com a permissão (e abre sozinho
 *    pelo toque no aviso);
 *  - C1: o cartão do plano no portal (RT com o registro, ART, documento, OS feitas e próximas, laudo; sem "Ver OS", sem
 *    as OS);
 *  - C2: o bloco "Coberto pelo PMOC" no QR (e nada sem plano).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }), usePathname: () => "/x", useSearchParams: () => new URLSearchParams() }));

let root: Root | undefined;
let chamadas: { url: string; metodo: string; corpo?: unknown }[] = [];
let respostas: Record<string, { status: number; corpo: unknown }> = {};
beforeEach(() => {
  chamadas = []; respostas = {};
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit = {}) => {
    const metodo = String(init.method ?? "GET");
    chamadas.push({ url: String(url), metodo, corpo: init.body });
    const r = respostas[`${metodo} ${url}`] ?? { status: 200, corpo: {} };
    return new Response(JSON.stringify(r.corpo), { status: r.status, headers: { "Content-Type": "application/json" } });
  }));
});
afterEach(() => { if (root) act(() => root!.unmount()); root = undefined; vi.unstubAllGlobals(); document.body.innerHTML = ""; });

const esperar = () => act(async () => { for (let i = 0; i < 8; i++) await Promise.resolve(); await new Promise((r) => setTimeout(r, 0)); });
const $ = (s: string) => document.querySelector(s) as HTMLElement | null;
const $$ = (s: string) => [...document.querySelectorAll(s)] as HTMLElement[];
const txt = (el: Element | null) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
async function montar(el: React.ReactElement) {
  root = createRoot(document.body.appendChild(document.createElement("div")));
  await act(async () => { root!.render(el); });
  await esperar();
}
async function clicar(el: Element | null) { expect(el, "o elemento existe").toBeTruthy(); await act(async () => { (el as HTMLElement).click(); }); await esperar(); }

const LAUDOS = [
  { id: "l2", unidadeId: "u1", dataColeta: "2027-01-10", laboratorio: "Laboratório Ar Puro (fictício)", validade: "2027-03-22", resultado: "NAO_CONFORME", observacao: "Fungos acima do limite.",
    arquivoNome: "laudo.pdf", situacao: "VENCENDO", dias: 12, atual: true },
  { id: "l1", unidadeId: "u1", dataColeta: "2026-07-10", laboratorio: "Laboratório Ar Puro (fictício)", validade: "2027-01-10", resultado: "CONFORME", observacao: null,
    arquivoNome: "antigo.pdf", situacao: "VENCIDO", dias: -59, atual: false },
];

describe("C3 — os laudos do local", () => {
  async function tela(op: { podeRegistrar?: boolean; podeExcluir?: boolean; abrirRegistro?: boolean } = {}) {
    respostas["GET /api/pmocs/laudos?unidade=u1"] = { status: 200, corpo: { laudos: LAUDOS, diasAviso: 30 } };
    const { LaudosQualidadeAr } = await import("@/components/pmoc/laudos-qualidade-ar");
    await montar(createElement(LaudosQualidadeAr, { unidadeId: "u1", unidadeNome: "Sede", podeRegistrar: true, podeExcluir: true, ...op }));
  }

  it("a lista: o atual com a situação e o texto; o substituído marcado; o arquivo abre pela rota do escritório", async () => {
    await tela();
    expect($$("[data-laudo]").map((e) => e.getAttribute("data-laudo"))).toEqual(["l2", "l1"]);
    const atual = $("[data-laudo='l2']")!;
    expect(txt(atual.querySelector("[data-resultado-laudo]"))).toBe("Não conforme");
    expect(txt(atual.querySelector("[data-situacao-laudo]"))).toBe("Vencendo");
    expect(txt(atual)).toContain("válido até 22/03/2027 · Vence em 12 dias");
    expect(txt(atual)).toContain("Fungos acima do limite.");
    expect($("[data-laudo='l1'] [data-situacao-laudo]")).toBeNull();
    expect(txt($("[data-laudo='l1']"))).toContain("substituído por um laudo mais recente");
    expect(atual.querySelector("[data-abrir-laudo]")!.getAttribute("href")).toBe("/api/pmocs/laudos/l2/arquivo?inline=1");
    expect(document.body.textContent!.toLowerCase()).not.toMatch(/\bvocê\b/);
  });

  it("registrar sem nada: o erro em cada campo e nenhum envio; só ver: sem registrar nem excluir", async () => {
    await tela({ abrirRegistro: true });
    expect($("[data-form-laudo]")).toBeTruthy();
    await clicar($("[data-salvar-laudo]"));
    expect(chamadas.some((c) => c.metodo === "POST")).toBe(false);
    const erros = txt($("[data-form-laudo]"));
    for (const m of ["Informe a data da coleta.", "Informe o laboratório.", "Informe a validade do laudo.", "Escolha o resultado: conforme ou não conforme.", "Anexe o arquivo do laudo (PDF, JPG ou PNG)."])
      expect(erros).toContain(m);
    act(() => root!.unmount()); root = undefined; document.body.innerHTML = "";
    await tela({ podeRegistrar: false, podeExcluir: false });
    expect($("[data-registrar-laudo]")).toBeNull();
    expect($("[data-excluir-laudo]")).toBeNull();
    expect($$("[data-abrir-laudo]")).toHaveLength(2);
  });

  it("dentro de outro formulário (a ficha do cliente): registrar não envia o formulário de fora (o modal é um portal)", async () => {
    respostas["GET /api/pmocs/laudos?unidade=u1"] = { status: 200, corpo: { laudos: LAUDOS, diasAviso: 30 } };
    const { LaudosQualidadeAr } = await import("@/components/pmoc/laudos-qualidade-ar");
    const deFora = vi.fn((e: any) => e.preventDefault());
    await montar(createElement("form", { onSubmit: deFora, "data-form-de-fora": "" },
      createElement(LaudosQualidadeAr, { unidadeId: "u1", podeRegistrar: true, podeExcluir: true, abrirRegistro: true })));
    await clicar($("[data-salvar-laudo]"));
    expect(deFora).not.toHaveBeenCalled();
    expect(txt($("[data-form-laudo]"))).toContain("Informe o laboratório.");
    // o laudo não é um <form> dentro do outro (o navegador enviaria sozinho); Enter num campo também não chega ao de fora
    expect($("[data-form-de-fora] form")).toBeNull();
    const enter = new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true });
    await act(async () => { $("[data-form-laudo] input[aria-label='Laboratório']")!.dispatchEvent(enter); });
    expect(enter.defaultPrevented).toBe(true);
    expect(deFora).not.toHaveBeenCalled();
  });

  it("excluir pede confirmação; confirmado, apaga pela rota e recarrega a lista", async () => {
    await tela();
    respostas["DELETE /api/pmocs/laudos/l2"] = { status: 200, corpo: { ok: true } };
    await clicar($("[data-laudo='l2'] [data-excluir-laudo]"));
    expect(chamadas.some((c) => c.metodo === "DELETE")).toBe(false);
    respostas["GET /api/pmocs/laudos?unidade=u1"] = { status: 200, corpo: { laudos: [LAUDOS[1]], diasAviso: 30 } };
    await clicar($("[data-confirmar-excluir-laudo]"));
    expect(chamadas.filter((c) => c.metodo === "DELETE").map((c) => c.url)).toEqual(["/api/pmocs/laudos/l2"]);
    expect($$("[data-laudo]").map((e) => e.getAttribute("data-laudo"))).toEqual(["l1"]);
  });

  it("a ficha do cliente: 'Laudos do ar' em cada local só com a permissão; o toque no aviso abre os do local", async () => {
    respostas["GET /api/pmocs/laudos?unidade=u2"] = { status: 200, corpo: { laudos: [], diasAviso: 30 } };
    const { UnidadesManager } = await import("@/components/forms/unidades-manager");
    const unidades = [{ id: "u1", nome: "Sede", principal: true, ativo: true }, { id: "u2", nome: "Anexo", principal: false, ativo: true }] as any;
    await montar(createElement(UnidadesManager, { clienteId: "c1", unidadesIniciais: unidades, somenteLeitura: true, laudos: null }));
    expect($$("[data-laudos-endereco]")).toHaveLength(0);
    act(() => root!.unmount()); root = undefined; document.body.innerHTML = "";
    await montar(createElement(UnidadesManager, { clienteId: "c1", unidadesIniciais: unidades, somenteLeitura: true, laudos: { podeRegistrar: false, podeExcluir: false, abrir: "u2" } }));
    expect($$("[data-laudos-endereco]").map((b) => b.getAttribute("data-laudos-endereco"))).toEqual(["u1", "u2"]);
    // abriu sozinho com os laudos do Anexo
    expect($("[data-laudos-local='u2']")).toBeTruthy();
    expect(txt($("[data-sem-laudos]"))).toBe("Nenhum laudo registrado para este local.");
  });
});

describe("decisão 6 — alterar o laudo, com a trilha", () => {
  const COM_TRILHA = [{ ...LAUDOS[0], historico: [
    { id: "h2", acao: "EDITOU", usuarioNome: "Ana (fictícia)", detalhes: "Resultado: Conforme → Não conforme", criadoEm: "2027-02-01T13:00:00.000Z", temArquivo: false },
    { id: "h1", acao: "REGISTROU", usuarioNome: "Ana (fictícia)", detalhes: "laudo.pdf", criadoEm: "2027-01-12T13:00:00.000Z", temArquivo: false },
  ] }, LAUDOS[1]];
  beforeEach(() => { vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(new Date("2027-03-10T15:00:00Z")); });
  afterEach(() => { vi.useRealTimers(); });
  async function tela(podeEditar: boolean) {
    respostas["GET /api/pmocs/laudos?unidade=u1"] = { status: 200, corpo: { laudos: COM_TRILHA, diasAviso: 30 } };
    const { LaudosQualidadeAr } = await import("@/components/pmoc/laudos-qualidade-ar");
    await montar(createElement(LaudosQualidadeAr, { unidadeId: "u1", unidadeNome: "Sede", podeRegistrar: true, podeExcluir: true, podeEditar }));
  }
  const valor = (rotulo: string) => ($(`[data-form-laudo] [aria-label='${rotulo}']`) as HTMLInputElement).value;

  it("a trilha: quem fez o quê, do mais recente ao mais antigo; sem trilha, nada; sem PMOC › Editar, sem o lápis", async () => {
    await tela(false);
    expect($("[data-laudo='l2'] [data-trilha-laudo] summary")!.textContent).toBe("Histórico (2)");
    expect($$("[data-laudo='l2'] [data-trilha-item]").map((e) => e.getAttribute("data-trilha-item"))).toEqual(["EDITOU", "REGISTROU"]);
    expect(txt($("[data-laudo='l2'] [data-trilha-item='EDITOU']"))).toBe("01/02/2027, 10:00 · Ana (fictícia) · Editou os dados: Resultado: Conforme → Não conforme");
    expect($("[data-laudo='l1'] [data-trilha-laudo]")).toBeNull();
    expect($("[data-editar-laudo]")).toBeNull();
  });

  it("alterar: o formulário vem preenchido e o arquivo é opcional; salva pelo PATCH e não troca o arquivo sem escolher outro", async () => {
    await tela(true);
    respostas["PATCH /api/pmocs/laudos/l2"] = { status: 200, corpo: { mudou: true, detalhes: [] } };
    await clicar($("[data-laudo='l2'] [data-editar-laudo]"));
    expect($("[data-form-laudo]")!.getAttribute("aria-label")).toBe("Editar laudo da qualidade do ar");
    expect(valor("Laboratório")).toBe("Laboratório Ar Puro (fictício)");
    expect(valor("Resultado")).toBe("NAO_CONFORME");
    expect(valor("Observação")).toBe("Fungos acima do limite.");
    expect(txt($("[data-form-laudo]"))).toContain("Trocar o arquivo");
    await clicar($("[data-salvar-laudo]"));
    const patch = chamadas.filter((c) => c.metodo === "PATCH");
    expect(patch.map((c) => c.url)).toEqual(["/api/pmocs/laudos/l2"]);
    expect(JSON.parse(String(patch[0].corpo))).toMatchObject({ dataColeta: "2027-01-10", validade: "2027-03-22", resultado: "NAO_CONFORME", laboratorio: "Laboratório Ar Puro (fictício)" });
    expect(chamadas.some((c) => c.metodo === "PUT" || c.metodo === "POST")).toBe(false);
    expect($("[data-form-laudo]")).toBeNull();
  });

  it("alterar com arquivo novo: PATCH e depois PUT do arquivo; o erro do servidor volta ao campo", async () => {
    await tela(true);
    respostas["PATCH /api/pmocs/laudos/l2"] = { status: 200, corpo: { mudou: false, detalhes: [] } };
    respostas["PUT /api/pmocs/laudos/l2/arquivo"] = { status: 400, corpo: { erro: "Envie um PDF, JPG ou PNG.", campos: { arquivo: "Envie um PDF, JPG ou PNG." } } };
    await clicar($("[data-laudo='l2'] [data-editar-laudo]"));
    const input = $("[data-arquivo=\"laudo\"]") as HTMLInputElement;
    const arq = new File([new Uint8Array([1, 2, 3])], "novo.pdf", { type: "application/pdf" });
    Object.defineProperty(input, "files", { value: [arq], configurable: true });
    await act(async () => { input.dispatchEvent(new Event("change", { bubbles: true })); });
    await clicar($("[data-salvar-laudo]"));
    expect(chamadas.filter((c) => c.metodo !== "GET").map((c) => `${c.metodo} ${c.url}`)).toEqual(["PATCH /api/pmocs/laudos/l2", "PUT /api/pmocs/laudos/l2/arquivo"]);
    expect(txt($("[data-form-laudo]"))).toContain("Envie um PDF, JPG ou PNG.");
  });
});

describe("depois do PR C — A (abrir o anterior) e B (Carregar mais) na trilha", () => {
  const item = (id: string, acao: string, criadoEm: string, extra: object = {}) => ({ id, acao, usuarioNome: "Ana (fictícia)", detalhes: null, criadoEm, temArquivo: false, ...extra });
  const TRILHA = [
    item("h3", "TROCOU_ARQUIVO", "2027-02-02T13:00:00.000Z", { detalhes: "antigo.pdf → novo.png", temArquivo: true }),
    item("h2", "EDITOU", "2027-02-01T13:00:00.000Z"),
  ];
  async function tela(total: number) {
    respostas["GET /api/pmocs/laudos?unidade=u1"] = { status: 200, corpo: { laudos: [{ ...LAUDOS[0], historico: TRILHA, historicoTotal: total }], diasAviso: 30 } };
    const { LaudosQualidadeAr } = await import("@/components/pmoc/laudos-qualidade-ar");
    await montar(createElement(LaudosQualidadeAr, { unidadeId: "u1", unidadeNome: "Sede", podeRegistrar: false, podeExcluir: false }));
  }

  it("A: só a troca que guardou o arquivo ganha 'Abrir o anterior', pela rota da trilha", async () => {
    await tela(2);
    const links = $$("[data-abrir-anterior]");
    expect(links.map((a) => [a.getAttribute("data-abrir-anterior"), a.getAttribute("href"), txt(a)])).toEqual([["h3", "/api/pmocs/laudos/l2/historico/h3/arquivo?inline=1", "Abrir o anterior"]]);
    expect($("[data-trilha-item='EDITOU'] [data-abrir-anterior]")).toBeNull();
    // tudo carregado: sem o botão
    expect($("[data-carregar-trilha]")).toBeNull();
  });

  it("B: o título mostra o total; 'Carregar mais' pede depois da última e junta; sem mais, o botão some; erro mostra o aviso e deixa tentar de novo", async () => {
    await tela(4);
    expect($("[data-trilha-laudo] summary")!.textContent).toBe("Histórico (4)");
    respostas["GET /api/pmocs/laudos/l2/historico?depois=h2"] = { status: 500, corpo: { erro: "Falhou." } };
    await clicar($("[data-carregar-trilha]"));
    expect(txt($("[data-erro-trilha]"))).toBe("Falhou.");
    expect($$("[data-trilha-item]")).toHaveLength(2);
    respostas["GET /api/pmocs/laudos/l2/historico?depois=h2"] = { status: 200, corpo: { itens: [item("h1", "REGISTROU", "2027-01-12T13:00:00.000Z"), item("h0", "EDITOU", "2027-01-11T13:00:00.000Z")], temMais: false } };
    await clicar($("[data-carregar-trilha]"));
    expect($$("[data-trilha-item]").map((e) => e.getAttribute("data-trilha-item"))).toEqual(["TROCOU_ARQUIVO", "EDITOU", "REGISTROU", "EDITOU"]);
    expect($("[data-erro-trilha]")).toBeNull();
    expect($("[data-carregar-trilha]")).toBeNull();
    expect(chamadas.filter((c) => c.url.includes("/historico")).map((c) => c.url)).toEqual(["/api/pmocs/laudos/l2/historico?depois=h2", "/api/pmocs/laudos/l2/historico?depois=h2"]);
  });
});

describe("decisão 4 — laudo no portal do local sem plano", () => {
  it("o local sem plano ganha a lista dos laudos dele, que baixam pela rota do portal, sem excluir, alterar nem trilha", async () => {
    const { PmocDoPortal } = await import("@/components/portal/pmoc-portal");
    document.body.innerHTML = renderToStaticMarkup(createElement(PmocDoPortal, { planos: [], locaisSemPlano: [{ unidadeId: "u4", unidadeNome: "Depósito", laudos: [{ ...LAUDOS[0], id: "l9", unidadeId: "u4" }] }] as any }));
    const bloco = $("[data-laudos-local-portal='u4']")!;
    expect(txt(bloco)).toContain("Laudos da qualidade do ar · Depósito");
    expect(bloco.querySelector("[data-abrir-laudo]")!.getAttribute("href")).toBe("/api/portal/laudos/l9/arquivo?inline=1");
    expect(bloco.querySelector("[data-excluir-laudo], [data-editar-laudo], [data-trilha-laudo]")).toBeNull();
  });
});

describe("C1 — o plano no portal", () => {
  const PLANO = {
    id: "p1", nome: "PMOC 2027 — Sede", unidadeId: "u1", unidadeNome: "Sede", dataInicio: "2027-01-01", dataExpiracao: "2027-12-31", situacao: "VIGENTE",
    rtNome: "Eng. Rita Campos (fictícia)", rtCrea: "CREA-GO 12345", artNumero: "ART-2027-001", temArt: true,
    feitas: [{ id: "osFev", numero: "OS-102", data: "2027-02-12", relatorio: "tok-fev" }], proximas: [{ data: "2027-04-10", numero: "OS-104" }, { data: "2027-05-10", numero: null }],
    laudos: [{ ...LAUDOS[0] }],
  } as any;

  it("o cartão: vigência, RT com o registro, ART, documento, OS feitas e próximas e o laudo (baixa pela rota do portal)", async () => {
    const { PmocDoPortal } = await import("@/components/portal/pmoc-portal");
    document.body.innerHTML = renderToStaticMarkup(createElement(PmocDoPortal, { planos: [PLANO] }));
    const c = $("[data-plano-portal='p1']")!;
    expect(txt(c.querySelector("[data-situacao-plano]"))).toBe("Vigente");
    expect(txt(c)).toContain("Sede · vigência de 01/01/2027 a 31/12/2027");
    expect(txt(c.querySelector("[data-rt-plano]"))).toBe("Responsável técnico: Eng. Rita Campos (fictícia) · CREA-GO 12345 · ART 2027-001");
    expect(c.querySelector("[data-documento-plano]")!.getAttribute("href")).toBe("/api/portal/pmocs/p1/documento?inline=1");
    expect(c.querySelector("[data-art-plano]")!.getAttribute("href")).toBe("/api/portal/pmocs/p1/art?inline=1");
    expect(txt(c.querySelector("[data-os-feitas]"))).toContain("OS-102 · 12/02/2027");
    expect(c.querySelector("[data-os-feitas] a")!.getAttribute("href")).toBe("/relatorio/os/tok-fev?origem=portal");
    expect($$("[data-proxima]").map(txt)).toEqual(["10/04/2027 · OS-104", "10/05/2027 · a agendar"]);
    expect(c.querySelector("[data-abrir-laudo]")!.getAttribute("href")).toBe("/api/portal/laudos/l2/arquivo?inline=1");
    expect(c.querySelector("[data-excluir-laudo]")).toBeNull();
    expect(document.body.textContent).not.toMatch(/R\$/);
  });

  it("fiscalização: o contato do RT, o registro do mês (formulário GET que abre o PDF) e o aviso do laudo vencido", async () => {
    const { PmocDoPortal } = await import("@/components/portal/pmoc-portal");
    const meses = ["2027-03", "2027-02", "2027-01"];
    document.body.innerHTML = renderToStaticMarkup(createElement(PmocDoPortal, { planos: [{ ...PLANO, rtContato: "(62) 3333-0000 · rt@exemplo.test", meses, laudos: [{ ...LAUDOS[0], atual: true, situacao: "VENCIDO" }] }] }));
    expect(txt($("[data-rt-contato]"))).toBe("Contato do RT: (62) 3333-0000 · rt@exemplo.test");
    const f = $("[data-relatorio-mensal-plano='p1']") as HTMLFormElement;
    expect([f.getAttribute("action"), f.getAttribute("method"), f.getAttribute("target")]).toEqual(["/api/portal/pmocs/p1/relatorio-mensal", "get", "_blank"]);
    expect((f.querySelector("input[name='inline']") as HTMLInputElement).value).toBe("1");
    expect($$("[data-mes-pmoc] option").map((o) => o.getAttribute("value"))).toEqual(meses);
    expect(f.querySelector("[data-abrir-relatorio-mensal]")).not.toBeNull();
    expect(txt($("[data-laudo-vencido-aviso]"))).toBe("O laudo atual venceu. Peça nova coleta à empresa responsável.");
    expect($("[data-pedir-coleta]")).toBeNull(); // quem não abre chamado não vê o botão
    // Quem abre chamado pede a coleta ali mesmo, com o local já escolhido
    document.body.innerHTML = renderToStaticMarkup(createElement(PmocDoPortal, { podePedir: true, planos: [{ ...PLANO, laudos: [{ ...LAUDOS[0], atual: true, situacao: "VENCIDO" }] }] } as any));
    expect(txt($("[data-laudo-vencido-aviso]"))).toBe("O laudo atual venceu.");
    expect($("[data-pedir-coleta]")!.getAttribute("href")).toBe(`/portal/chamados/novo?local=${PLANO.unidadeId}&assunto=coleta-laudo`);
    // Sem mês (plano a iniciar) e sem contato: nada aparece
    document.body.innerHTML = renderToStaticMarkup(createElement(PmocDoPortal, { planos: [{ ...PLANO, meses: [] }] }));
    expect($("[data-relatorio-mensal-plano]")).toBeNull();
    expect($("[data-rt-contato]")).toBeNull();
    expect($("[data-laudo-vencido-aviso]")).toBeNull();
    expect($("[data-art-sem-arquivo]")).toBeNull(); // com o arquivo, sem aviso
  });

  it("sem 'Ver OS': sem as OS do plano; sem plano: a mensagem; sem ART: sem o botão", async () => {
    const { PmocDoPortal } = await import("@/components/portal/pmoc-portal");
    document.body.innerHTML = renderToStaticMarkup(createElement(PmocDoPortal, { planos: [{ ...PLANO, feitas: null, proximas: null, temArt: false, laudos: [] }] }));
    expect($("[data-os-feitas]")).toBeNull();
    expect($("[data-art-plano]")).toBeNull();
    expect(txt($("[data-art-sem-arquivo]"))).toBe("Arquivo da ART não anexado ao plano. Peça a cópia à empresa responsável.");
    expect(txt($("[data-laudos-portal]"))).toContain("Sem laudo da qualidade do ar neste local. Peça a coleta à empresa responsável.");
    document.body.innerHTML = renderToStaticMarkup(createElement(PmocDoPortal, { planos: [] }));
    expect(txt($("[data-pmoc-vazio]"))).toBe("Nenhum plano de manutenção (PMOC) publicado para os locais deste acesso.");
  });
});

describe("C2 — o QR do equipamento", () => {
  const DADOS = {
    token: "t", empresaNome: "Ventura (fictícia)", logo: null, boasVindas: "", cor: "#0f766e", equipamento: null, localizacao: null, historico: [], historicoOculto: false,
    proxima: null, botoes: { whatsapp: null, site: null, chamado: null, orcamento: null },
  } as any;
  it("coberto pelo PMOC: até quando, o RT e o registro, a última e a próxima; sem plano, nada", async () => {
    const { QrPublicoClient } = await import("@/components/public/qr-publico-client");
    await montar(createElement(QrPublicoClient, { dados: { ...DADOS, pmoc: { vigenteAte: "31/12/2027", rtNome: "Eng. Rita Campos (fictícia)", rtRegistro: "CREA-GO 12345", ultima: "12/02/2027", proxima: null } } }));
    expect(txt($("[data-qr-pmoc-vigencia]"))).toBe("Plano em vigor até 31/12/2027");
    expect(txt($("[data-qr-pmoc-rt]"))).toBe("Responsável técnico: Eng. Rita Campos (fictícia) · CREA-GO 12345");
    expect([txt($("[data-qr-pmoc-ultima]")), txt($("[data-qr-pmoc-proxima]"))]).toEqual(["12/02/2027", "Nenhuma prevista"]);
    act(() => root!.unmount()); root = undefined; document.body.innerHTML = "";
    await montar(createElement(QrPublicoClient, { dados: { ...DADOS, pmoc: null } }));
    expect($("[data-qr-pmoc]")).toBeNull();
  });
});
