// @vitest-environment happy-dom
/**
 * Projetos / obras (O-4, PR B): a aba Medições num DOM de verdade (o servidor é um substituto; as regras de dinheiro e o
 * banco estão em projetos-medicao e projetos-medicoes-pg):
 *  - a aba só aparece quando o plano de recebimento mede (Por medição ou Misto);
 *  - o resumo e a lista; Nova medição bloqueada com o motivo; quem só visualiza não emite nem configura;
 *  - a medição em rascunho: passar de 100% do item marca a linha e não salva; medir por % converte; os valores ao vivo;
 *  - enviar, marcar como aprovada (nome e arquivo no campo), a recusa à vista; a configuração com erro no campo.
 * Dados fictícios.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { montarPermissoes, permissoesTotais, type Permissoes } from "@/lib/permissoes";
import type { ProjetoTela as Projeto, OpcoesProjeto } from "@/lib/projetos/servidor";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
Object.defineProperty(window, "innerWidth", { configurable: true, value: 1366 });
const navegacao = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn() }));
vi.mock("next-auth/react", () => ({ signOut: () => {}, useSession: () => ({ data: null, update: vi.fn() }) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: navegacao.refresh, push: navegacao.push, replace: vi.fn() }), usePathname: () => "/projetos/p1", useSearchParams: () => new URLSearchParams() }));

const AGORA = new Date("2026-12-30T15:00:00.000Z");
let root: Root; let caixa: HTMLDivElement;
let pedidos: { url: string; metodo: string; corpo: any }[];
let respostas: Record<string, { status: number; corpo: unknown }>;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(AGORA);
  navegacao.push.mockClear(); navegacao.refresh.mockClear();
  pedidos = []; respostas = {};
  vi.stubGlobal("fetch", vi.fn(async (entrada: RequestInfo | URL, init?: RequestInit) => {
    const url = String(entrada); const metodo = init?.method ?? "GET";
    let corpo: any;
    if (init?.body instanceof FormData) corpo = Object.fromEntries([...init.body.entries()].map(([k, v]) => [k, typeof v === "string" ? v : (v as File).name]));
    else corpo = init?.body ? JSON.parse(String(init.body)) : undefined;
    pedidos.push({ url, metodo, corpo });
    const r = respostas[`${metodo} ${url}`] ?? { status: 200, corpo: {} };
    return new Response(JSON.stringify(r.corpo), { status: r.status, headers: { "content-type": "application/json" } });
  }));
});
afterEach(() => { if (root) act(() => root.unmount()); caixa?.remove(); document.body.innerHTML = ""; root = undefined as unknown as Root; vi.unstubAllGlobals(); vi.restoreAllMocks(); vi.useRealTimers(); });

const $ = <T extends Element = HTMLElement>(s: string) => (document.body.querySelector(s) as T | null);
const $$ = (s: string) => [...document.body.querySelectorAll(s)] as HTMLElement[];
const texto = (el: Element | null) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const esperar = async () => { for (let i = 0; i < 6; i++) await act(async () => { await new Promise((r) => setTimeout(r, 2)); }); };
const clicar = async (el: Element | null | undefined) => { expect(el).toBeTruthy(); await act(async () => { (el as HTMLElement).click(); }); await esperar(); };
const digitar = async (el: Element | null, valor: string) => {
  expect(el).toBeTruthy();
  const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  await act(async () => { Object.getOwnPropertyDescriptor(proto, "value")!.set!.call(el, valor); el!.dispatchEvent(new Event("input", { bubbles: true })); });
  await esperar();
};
const escolher = async (el: Element | null, valor: string) => {
  expect(el).toBeTruthy();
  await act(async () => { Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")!.set!.call(el, valor); el!.dispatchEvent(new Event("change", { bubbles: true })); });
  await esperar();
};
async function montar(elemento: React.ReactElement) {
  if (root) { act(() => root.unmount()); caixa.remove(); document.body.innerHTML = ""; }
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => { root.render(elemento); });
  await esperar();
}

const OPCOES: OpcoesProjeto = {
  usuarios: [{ id: "uA", nome: "Gabriela (fictícia)" }], tecnicos: [{ id: "tRita", nome: "Rita Campos (fictícia)" }],
  equipes: [{ id: "eqNorte", nome: "Norte" }], tiposOs: [{ id: "toInst", nome: "Instalação" }],
};
const ETAPA = (extra: Partial<Projeto["etapas"][number]> = {}): Projeto["etapas"][number] => ({
  id: "et1", ordem: 1, nome: "Instalação dos aparelhos", descricao: null, peso: 60, dataInicio: "2027-01-15", dataFim: "2027-03-05", tecnicoId: null, equipeId: "eqNorte",
  tipoOsId: "toInst", tecnicoNome: null, equipeNome: "Norte", tipoOsNome: "Instalação", quantidadePrevista: 50, unidadeQuantidade: "aparelhos", frequenciaOs: "DIARIA", valor: null,
  avancoManual: null, avancoManualMotivo: null, avanco: 24, origemAvanco: "QUANTIDADE", execucao: { osTotal: 0, osConcluidas: 0, quantidadeExecutada: 12 }, ...extra,
});
const PROJETO = (extra: Partial<Projeto> = {}): Projeto => ({
  id: "p1", numero: "OBR-7", titulo: "Climatização do edifício-sede (fictício)", descricao: null, clienteId: "c1", unidadeId: "u1", responsavelId: "uA",
  clienteNome: "Condomínio Aurora (fictício)", unidadeNome: "Torre A", unidadeEndereco: "Rua Exemplo, 100 — Centro — Goiânia/GO", responsavelNome: "Gabriela (fictícia)",
  dataInicio: "2026-12-01", dataFim: "2027-03-30", dataInicioReal: "2026-12-01", dataEntrega: null, valorFechado: 480000, formaRecebimento: "MEDICAO", recebimentoObs: "Saldo por medição mensal", planoRecebimento: null,
  situacao: "EM_EXECUCAO", situacaoMotivo: null, situacaoEm: null, incluiSabado: true, incluiDomingo: false, avancoManual: null, avancoManualMotivo: null,
  avanco: 14.4, avancoEhManual: false, avancoCalculado: 14.4, ativo: true, criadoEm: "2026-11-20T12:00:00.000Z",
  etapas: [ETAPA({ id: "et0", ordem: 1, nome: "Infraestrutura", peso: 40, quantidadePrevista: null, unidadeQuantidade: null, avanco: 0, origemAvanco: "SEM_DADOS", execucao: { osTotal: 0, osConcluidas: 0, quantidadeExecutada: 0 } }), ETAPA({ ordem: 2 })],
  documentos: [], historico: [{ id: "h1", acao: "CRIOU", usuarioNome: "Gabriela (fictícia)", detalhes: "OBR-7 — Climatização", criadoEm: "2026-11-20T12:00:00.000Z" }],
  ...extra,
});
async function abrir(projeto: Projeto = PROJETO(), permissoes: Permissoes = permissoesTotais(), abaInicial?: string) {
  const { Avisos } = await import("@/components/ui/avisos");
  const [{ ProjetoTela }, { PermissoesProvider }] = await Promise.all([import("@/components/projetos/projeto-tela"), import("@/components/providers/permissoes-provider")]);
  await montar(createElement(PermissoesProvider, { role: "OPERADOR", permissoes, children: createElement("div", null, createElement(ProjetoTela, { projeto, opcoes: OPCOES, abaInicial }), createElement(Avisos)) }));
}

const MEDICOES = (extra: Record<string, unknown> = {}) => ({
  mede: true, plano: "MISTO", config: { periodicidade: "MENSAL", diasVencimento: 10, retencaoPercentual: 5, assinatura: false }, base: "PLANILHA",
  resumo: { contratado: 100000, medido: 46950, saldo: 53050, retido: 1643.25, descontoEntrada: 14085, entrada: 30000 },
  medicoes: [{ id: "m1", numero: 1, titulo: "Medição 1", periodoInicio: "2027-01-01", periodoFim: "2027-01-31", situacao: "ENVIADA", valorBruto: 46950, descontoEntrada: 14085, retencaoValor: 1643.25, valorLiquido: 31221.75 }],
  bloqueioNova: null, periodoSugerido: { inicio: "2027-02-01", fim: "2027-02-28" }, ...extra,
});
const LINHA = (extra: Record<string, unknown>) => ({ itemId: null, etapaId: null, capitulo: "1 Dutos", codigo: null, unidade: "m", quantidadeAnterior: 0, valorPeriodo: 0, ...extra });
const MEDICAO = (extra: Record<string, unknown> = {}) => ({
  id: "m2", numero: 2, titulo: "Medição 2", situacao: "RASCUNHO", base: "PLANILHA", periodoInicio: "2027-02-01", periodoFim: "2027-02-28", observacao: null,
  linhas: [
    LINHA({ id: "lA", codigo: "1.1", descricao: "Duto galvanizado", quantidadeContratada: 120, valorUnitario: 250, quantidadeAnterior: 48, quantidadePeriodo: 72, limite: 72, valorPeriodo: 18000 }),
    LINHA({ id: "lC", capitulo: "2 Equipamentos", codigo: "2.1", descricao: "Split 36.000 BTU/h", unidade: "un", quantidadeContratada: 10, valorUnitario: 6990, quantidadeAnterior: 5, quantidadePeriodo: 0, limite: 5 }),
  ],
  valores: { valorBruto: 18000, descontoEntrada: 5400, retencaoPercentual: 5, retencaoValor: 630, valorLiquido: 11970 },
  calculo: { plano: "MISTO", entrada: 30000, valorFechado: 100000, brutoAnterior: 46950, descontoAnterior: 14085, retencaoPercentual: 5 },
  documentos: null, plano: "MISTO", enviadaEm: null, aprovadaEm: null, aprovacaoOrigem: null, aprovadoPorNome: null, recusadaEm: null, recusaMotivo: null,
  canceladaEm: null, cancelamentoMotivo: null, podeEditar: true, podeExcluir: true, podeCancelar: true, versao: "2027-02-28T12:00:00.000Z",
  eventos: [{ id: "ev1", acao: "Criou", usuarioNome: "Gabriela (fictícia)", detalhes: "Período 01/02/2027 a 28/02/2027.", criadoEm: "2027-02-28T12:00:00.000Z" }],
  ...extra,
});
const BASE = "/api/projetos/p1/medicoes";
async function abrirMedicao(extra: Record<string, unknown> = {}, permissoes: Permissoes = permissoesTotais()) {
  respostas[`GET ${BASE}`] = { status: 200, corpo: MEDICOES({ medicoes: [...MEDICOES().medicoes, { ...MEDICOES().medicoes[0], id: "m2", numero: 2, titulo: "Medição 2", situacao: "RASCUNHO" }] }) };
  respostas[`GET ${BASE}/m2`] = { status: 200, corpo: MEDICAO(extra) };
  await abrir(PROJETO({ planoRecebimento: "MISTO" }), permissoes, "medicoes");
  await clicar($("[data-medicao='2']"));
}

describe("a aba Medições", () => {
  it("só aparece quando o plano mede (Por medição ou Misto)", async () => {
    await abrir(PROJETO({ planoRecebimento: "ENTRADA_PARCELAS" }), permissoesTotais(), "medicoes");
    expect($("[data-aba='medicoes']")).toBeNull();
    expect($("[data-aba-medicoes]")).toBeNull();
    await abrir(PROJETO({ planoRecebimento: null }));
    expect($("[data-aba='medicoes']")).toBeNull();
    respostas[`GET ${BASE}`] = { status: 200, corpo: MEDICOES() };
    await abrir(PROJETO({ planoRecebimento: "MEDICAO" }), permissoesTotais(), "medicoes");
    expect(texto($("[data-aba='medicoes']"))).toBe("Medições");
    expect($("[data-aba-medicoes]")).toBeTruthy();
  });

  it("o resumo e a lista; Nova medição bloqueada mostra o motivo; quem só visualiza não emite nem configura", async () => {
    respostas[`GET ${BASE}`] = { status: 200, corpo: MEDICOES() };
    await abrir(PROJETO({ planoRecebimento: "MISTO" }), permissoesTotais(), "medicoes");
    expect(texto($("[data-resumo='contratado']"))).toContain("100.000,00");
    expect(texto($("[data-resumo='saldo']"))).toContain("53.050,00");
    expect(texto($("[data-resumo='entrada']"))).toContain("14.085,00 de R$ 30.000,00");
    expect(texto($("[data-resumo='retido']"))).toContain("1.643,25");
    expect(texto($("[data-medicao='1']"))).toContain("01/01/2027 a 31/01/2027");
    expect(texto($("[data-medicao='1']"))).toContain("Enviada ao cliente");
    expect(texto($("[data-config-resumo]"))).toBe("Mensal · vencimento 10 dias após a aprovação · retenção 5%");
    expect(($("[data-nova-medicao]") as HTMLButtonElement).disabled).toBe(false);
    respostas[`GET ${BASE}`] = { status: 200, corpo: MEDICOES({ bloqueioNova: "Já existe uma medição em rascunho. Conclua ou exclua antes de criar outra." }) };
    await abrir(PROJETO({ planoRecebimento: "MISTO" }), permissoesTotais(), "medicoes");
    expect(($("[data-nova-medicao]") as HTMLButtonElement).disabled).toBe(true);
    expect(texto($("[data-bloqueio-nova]"))).toBe("Já existe uma medição em rascunho. Conclua ou exclua antes de criar outra.");
    await abrir(PROJETO({ planoRecebimento: "MISTO" }), montarPermissoes({ projetos: ["visualizar", "editar"] }), "medicoes");
    expect($("[data-nova-medicao]")).toBeNull();
    expect($("[data-config-medicoes]")).toBeNull();
  });

  it("nova medição: o período sugerido; cria e abre a medição", async () => {
    respostas[`GET ${BASE}`] = { status: 200, corpo: MEDICOES() };
    respostas[`POST ${BASE}`] = { status: 201, corpo: { id: "m2", numero: 2 } };
    respostas[`GET ${BASE}/m2`] = { status: 200, corpo: MEDICAO() };
    await abrir(PROJETO({ planoRecebimento: "MISTO" }), permissoesTotais(), "medicoes");
    await clicar($("[data-nova-medicao]"));
    await clicar($("[data-criar-medicao]"));
    expect(pedidos.find((p) => p.metodo === "POST")).toMatchObject({ url: BASE, corpo: { periodoInicio: "2027-02-01", periodoFim: "2027-02-28" } });
    expect($("[data-medicao-aberta='2']")).toBeTruthy();
  });

  it("o rascunho: passar do saldo marca a linha e não salva; os valores refazem ao vivo; o % converte para quantidade", async () => {
    await abrirMedicao();
    expect(texto($("[data-valor='liquido']"))).toContain("11.970,00");
    await digitar($("[data-campo-quantidade='lA']"), "73");
    expect(texto($("[data-erro-linha='lA']"))).toBe("Passa de 100% do item: o saldo é 72 m.");
    expect($("[data-campo-quantidade='lA']")?.getAttribute("aria-invalid")).toBe("true");
    await clicar($("[data-salvar-medicao]"));
    expect(pedidos.some((p) => p.metodo === "PUT")).toBe(false);
    // 36 m: R$ 9.000,00; desconto 30.000 × (46.950 + 9.000) ÷ 100.000 = 16.785 − 14.085 = 2.700,00
    // retenção 5% de 6.300,00 = 315,00; a faturar 5.985,00
    await digitar($("[data-campo-quantidade='lA']"), "36");
    expect($("[data-erro-linha='lA']")).toBeNull();
    expect(texto($("[data-valor-linha='lA']"))).toContain("9.000,00");
    expect(texto($("[data-valor='entrada']"))).toContain("2.700,00");
    expect(texto($("[data-valor='retencao']"))).toContain("315,00");
    expect(texto($("[data-valor='liquido']"))).toContain("5.985,00");
    // em %: 36 de 120 m = 30%; 20% do Split (10 un) = 2 un
    await clicar($("[data-modo='PCT']"));
    expect(($("[data-campo-quantidade='lA']") as HTMLInputElement).value).toBe("30");
    await digitar($("[data-campo-quantidade='lC']"), "20");
    respostas[`PUT ${BASE}/m2`] = { status: 200, corpo: { ok: true } };
    await clicar($("[data-salvar-medicao]"));
    expect(pedidos.find((p) => p.metodo === "PUT")).toMatchObject({ url: `${BASE}/m2`, corpo: { versao: "2027-02-28T12:00:00.000Z", linhas: [{ id: "lA", quantidadePeriodo: 36 }, { id: "lC", quantidadePeriodo: 2 }] } });
  });

  it("o erro de cada linha que o servidor devolve fica na linha", async () => {
    await abrirMedicao();
    respostas[`PUT ${BASE}/m2`] = { status: 400, corpo: { erro: "Passa de 100% do item: o saldo é 0 m.", campos: { "linha:lA": "Passa de 100% do item: o saldo é 0 m." } } };
    await digitar($("[data-campo-quantidade='lA']"), "10");
    await clicar($("[data-salvar-medicao]"));
    expect(texto($("[data-erro-linha='lA']"))).toBe("Passa de 100% do item: o saldo é 0 m.");
  });

  it("enviar pelo link; marcar como aprovada pede o nome e o arquivo, no campo", async () => {
    vi.stubGlobal("navigator", { ...navigator, clipboard: { writeText: vi.fn(async () => {}) } });
    await abrirMedicao();
    expect($("[data-ver-boletim]")?.getAttribute("href")).toBe(`${BASE}/m2/boletim`);
    await clicar($("[data-enviar-medicao]"));
    expect($("[data-modal-enviar-medicao] [data-ver-pdf]")?.getAttribute("href")).toBe(`${BASE}/m2/boletim`);
    respostas[`POST ${BASE}/m2/enviar`] = { status: 200, corpo: { publicUrl: "http://localhost/obra/medicao/tok" } };
    await clicar($("[data-canal='LINK']"));
    expect(pedidos.find((p) => p.url.endsWith("/enviar"))?.corpo).toEqual({ canal: "LINK" });
    await clicar($("[data-aprovar-medicao]"));
    await clicar($("[data-confirmar-aprovacao]"));
    expect(texto($("[data-aprovar-dialogo]"))).toContain("Informe o nome de quem aprova.");
    expect(texto($("[data-aprovar-dialogo]"))).toContain("Anexe o arquivo.");
    expect(pedidos.some((p) => p.url.endsWith("/aprovar"))).toBe(false);
  });

  it("a recusa à vista no rascunho; a enviada não edita e oferece a recusa; quem só visualiza só vê o boletim", async () => {
    await abrirMedicao({ recusaMotivo: "O duto do 3º andar não foi concluído", recusadaEm: "2027-03-02T14:00:00.000Z" });
    expect(texto($("[data-aviso-recusa]"))).toContain("O duto do 3º andar não foi concluído");
    await abrirMedicao({ situacao: "ENVIADA", podeEditar: false, podeExcluir: false, calculo: null });
    expect($("[data-campo-quantidade='lA']")).toBeNull();
    expect($("[data-recusar-medicao]")).toBeTruthy();
    expect(texto($("[data-enviar-medicao]"))).toContain("Enviar de novo");
    expect($("[data-excluir-medicao]")).toBeNull();
    await abrirMedicao({}, montarPermissoes({ projetos: ["visualizar"] }));
    expect($("[data-ver-boletim]")).toBeTruthy();
    expect($("[data-campo-quantidade='lA']")).toBeNull();
    expect($("[data-enviar-medicao]")).toBeNull();
    expect($("[data-aprovar-medicao]")).toBeNull();
  });

  it("configurar: retenção ligada pede o %, no campo; o corpo que vai ao servidor", async () => {
    respostas[`GET ${BASE}`] = { status: 200, corpo: MEDICOES({ config: { periodicidade: "MENSAL", diasVencimento: null, retencaoPercentual: null, assinatura: false } }) };
    await abrir(PROJETO({ planoRecebimento: "MEDICAO" }), permissoesTotais(), "medicoes");
    await clicar($("[data-config-medicoes]"));
    await clicar($("[data-config-dialogo] [role='switch']"));
    await clicar($("[data-salvar-config]"));
    expect(texto($("[data-config-dialogo]"))).toContain("A retenção vai de 0,01% a 99,99%.");
    expect(pedidos.some((p) => p.metodo === "PUT")).toBe(false);
    await digitar($("[data-campo-retencao]"), "5");
    await escolher($("[data-campo-periodicidade]"), "QUINZENAL");
    await digitar($("[data-campo-dias-vencimento]"), "15");
    respostas[`PUT ${BASE}/config`] = { status: 200, corpo: { ok: true } };
    await clicar($("[data-salvar-config]"));
    expect(pedidos.find((p) => p.metodo === "PUT")).toMatchObject({ url: `${BASE}/config`, corpo: { periodicidade: "QUINZENAL", diasVencimento: "15", retencao: true, retencaoPercentual: "5", assinatura: false } });
  });
});
