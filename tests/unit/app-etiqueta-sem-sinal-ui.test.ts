// @vitest-environment happy-dom
/**
 * A23 (segunda rodada, item 10): a etiqueta SEM SINAL — a tela do app num DOM de verdade, com o banco do aparelho de
 * verdade (IndexedDB via fake-indexeddb), o motor de sincronização real e o leitor das fotos guardadas do app:
 *  - sem sinal, a frase é curta e em cinza (não é erro), com "Ler de novo"; o tipo mostra 4 botões dos mais usados;
 *  - o sinal volta com o cadastro aberto: a MESMA foto é lida sozinha e só preenche o vazio;
 *  - "Ler de novo" lê a mesma foto (sem tirar outra, sem reduzir de novo);
 *  - salvar sem esperar: sem sinal, a foto fica guardada no aparelho e, quando o sinal volta, a leitura vira a gravação
 *    "etiquetaLida" (o servidor só preenche o vazio); com a leitura a caminho, ela entra quando voltar, sem ler duas vezes;
 *  - tudo digitado: nada é guardado (não há o que ler);
 *  - o leitor "Ler etiqueta ou QR" sem sinal: a mesma frase, "Ler de novo", lê sozinho quando o sinal volta e leva a
 *    foto para o cadastro.
 * Dados fictícios.
 */
import "fake-indexeddb/auto";
import { IDBFactory } from "fake-indexeddb";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { BancoTecnico } from "@/lib/tecnico/offline/banco";
import { MotorSync } from "@/lib/tecnico/offline/motor";
import { CHAVE_ETIQUETAS_GUARDADAS, etiquetasGuardadas } from "@/lib/tecnico/offline/etiqueta-guardada";
import { lerRegrasTipo, type ConhecimentoTipos } from "@/lib/tecnico/tipo-sugestao";
import type { RetratoAtividade } from "@/lib/tecnico/offline/tipos";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
const imagem = vi.hoisted(() => ({
  reduzir: vi.fn(async (f: File, _lado?: number, _q?: number) => ({ imagem: { dataUrl: `data:image/jpeg;base64,/9j/${f.name}`, largura: 10, altura: 10, bytes: 9 }, qualidade: {} })),
}));
vi.mock("@/lib/imagem-cliente", () => ({
  FOTO_GALERIA: { ladoMax: 1280, qualidade: 0.8 },
  FOTO_ETIQUETA: { ladoMax: 1600, qualidade: 0.82 },
  reduzirImagem: imagem.reduzir,
  aplicarMarcaDagua: async (d: string) => d,
}));
vi.mock("next-auth/react", () => ({ signOut: vi.fn(), useSession: () => ({ data: null, update: vi.fn() }) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }), usePathname: () => "/tecnico", useSearchParams: () => new URLSearchParams() }));
vi.mock("@/components/os/scanner-qr", async () => {
  const { createElement: h, Fragment } = await import("react");
  return { ScannerQR: ({ extra }: { extra?: unknown }) => h("div", { "data-scanner-falso-caixa": "" }, h(Fragment, null, extra as never)) };
});
vi.mock("@/lib/qr/leitor", async (orig) => ({
  ...(await orig<typeof import("@/lib/qr/leitor")>()),
  lerCodigosDaFoto: vi.fn(async () => ({ qr: null, barras: [] })),
}));

/* ───────── dados ───────── */
const item = (id: string, texto: string) => ({ id, texto, pedirFoto: false, pedirObservacao: false, ativo: true, ordem: 1, tipoResposta: "OK_ATENCAO_NA" as const, unidade: null });
const vazio = { semResposta: [], semFoto: [], semObservacao: [], formulario: null };
const info = (id: string, titulo: string) => ({ id, titulo, descricao: titulo, fabricante: null, tag: null, numeroSerie: null, local: "Sala 1", unidade: "Matriz", ativo: true, tipo: { id: "te1", nome: "Split" }, marca: "Daikin", modelo: "FTXS" });
const TIPOS = [
  { valor: "AR_CONDICIONADO_SPLIT", nome: "Split Hi-Wall", tipoEquipamentoId: "te1" },
  { valor: "CASSETE", nome: "Cassete", tipoEquipamentoId: "teCas" },
  { valor: "CONDENSADORA", nome: "Condensadora", tipoEquipamentoId: null },
  { valor: "PISO_TETO", nome: "Piso-Teto", tipoEquipamentoId: null },
  { valor: "custom:teCam", nome: "Câmara fria", tipoEquipamentoId: "teCam" },
];
const SABER: ConhecimentoTipos = {
  regras: lerRegrasTipo(null),
  uso: { AR_CONDICIONADO_SPLIT: 40, CONDENSADORA: 22, CASSETE: 12, PISO_TETO: 3 },
  modelos: [],
};
function retrato(atividadeId = "aA"): RetratoAtividade {
  return {
    cartao: {
      atividadeId, osId: "os1", osNumero: "OS-0001", titulo: "Preventiva", tipoOs: null, status: "EM_ANDAMENTO", prioridade: "NORMAL", dataAgendada: null, dia: null, hora: "08:30", duracaoMin: 60,
      cliente: "Cliente Fictício", telefone: null, unidade: "Matriz", endereco: "Rua Fictícia, 100", rota: null, descricao: "Preventiva", equipamentos: 1, atendidos: 0, adicionais: 0,
    },
    execucao: {
      atividade: { id: atividadeId, titulo: "Preventiva", status: "EM_ANDAMENTO", tipoOs: null }, os: { id: "os1", numero: "OS-0001", status: "ABERTA", clienteId: "c1", unidadeId: "un1" },
      bloqueada: false, adicionais: [],
      equipamentos: [{ vinculoId: "v1", feito: false, observacao: null, equipamento: info("eqA", "Split Sala 1"), itens: [item("i1", "Limpeza")], respostas: {}, fotos: [], formulario: null, faltas: vazio, completo: false }],
      conclusao: { ok: false, semEquipamento: true, pendencias: [], atendidos: 0, naoAtendidos: 1, mensagem: null },
    },
    equipamentosUnidade: [{ ...info("eqA", "Split Sala 1"), tipoEquipamentoId: "te1", qr: null }],
    checklistsPorTipo: { te1: [item("i1", "Limpeza")], teCas: [item("iC", "Bandeja")] },
    modulos: { equipamentos: true, qrcodes: true },
    cadastro: { unidadeId: "un1", tipos: TIPOS, setores: [], ambientes: [], sugestaoTipo: SABER },
    geradoEm: new Date().toISOString(),
  } as unknown as RetratoAtividade;
}

/* ───────── servidor simulado + aparelho ───────── */
let online = true;
let enviadas: any[] = [];
let pedidos: { url: string; corpo: any }[] = [];
const LIDA = { legivel: true, unidade: "INTERNA", campos: { numero_serie: "FIC-0001", marca: "Marca Fictícia", modelo: "MF-12", capacidade_valor: "12000", capacidade_unidade: "BTU/h", tipo: null }, duvidosos: [] };
let respostaEtiqueta: { status: number; corpo: unknown } = { status: 200, corpo: LIDA };
let segurarEtiqueta: Promise<void> | null = null;
const fetchFalso = vi.fn(async (url: string, init?: RequestInit) => {
  if (!online) throw new TypeError("Failed to fetch");
  const json = (c: unknown, status = 200) => new Response(JSON.stringify(c), { status, headers: { "content-type": "application/json" } });
  pedidos.push({ url, corpo: init?.body ? JSON.parse(String(init.body)) : null });
  if (url.includes("/serie?")) return json({ doCliente: [], outrosClientes: 0 });
  if (url.endsWith("/etiqueta")) { if (segurarEtiqueta) await segurarEtiqueta; return json(respostaEtiqueta.corpo, respostaEtiqueta.status); }
  if (url.startsWith("/api/tecnico/atividades/")) return json(retrato(decodeURIComponent(url.split("/").pop()!)));
  if (url === "/api/tecnico/sync") {
    const { operacoes } = JSON.parse(String(init!.body));
    enviadas.push(...operacoes);
    return json({ resultados: operacoes.map((o: any) => ({ id: o.id, ok: true, status: 200, dados: {} })) });
  }
  return json({}, 404);
});

let root: Root; let caixa: HTMLDivElement; let banco: BancoTecnico; let motor: MotorSync;
beforeAll(async () => {
  await Promise.all([import("@/components/tecnico/contexto"), import("@/components/tecnico/execucao"), import("@/components/tecnico/cadastro-equipamento")]);
}, 120_000);
beforeEach(async () => {
  (globalThis as any).indexedDB = new IDBFactory();
  online = true; enviadas = []; pedidos = []; segurarEtiqueta = null; fetchFalso.mockClear(); imagem.reduzir.mockClear();
  respostaEtiqueta = { status: 200, corpo: LIDA };
  vi.stubGlobal("fetch", fetchFalso);
  Object.defineProperty(window.navigator, "onLine", { configurable: true, get: () => online });
  banco = await BancoTecnico.abrir("uT");
  motor = new MotorSync(banco, { fetch: fetchFalso as unknown as typeof fetch, online: () => online });
  window.history.replaceState(null, "", "/tecnico?ver=os&a=aA");
});
afterEach(async () => {
  // o envio que ainda está subindo termina antes de o banco do aparelho fechar
  await motor.aguardar().catch(() => undefined);
  if (root) act(() => root.unmount());
  caixa?.remove(); document.body.innerHTML = "";
  root = undefined as unknown as Root;
  banco.fechar(); vi.unstubAllGlobals();
});

const USUARIO = { id: "uT", nome: "Técnico Fictício", email: "t@ficticio.test", empresaNome: "Empresa Fictícia", podeGravar: true };
const esperar = async (n = 8) => { for (let i = 0; i < n; i++) await act(async () => { await new Promise((r) => setTimeout(r, 5)); }); };
async function esperarAte(cond: () => boolean | Promise<boolean>, msg = "condição") {
  for (let i = 0; i < 160; i++) { if (await cond()) return; await esperar(1); }
  throw new Error(`não aconteceu: ${msg}`);
}
const $ = <T extends Element = HTMLElement>(sel: string) => document.body.querySelector(sel) as T | null;
const $$ = (sel: string) => [...document.body.querySelectorAll(sel)] as HTMLElement[];
const texto = (el: Element | null = document.body) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const clicar = async (el: Element | null | undefined) => { expect(el).toBeTruthy(); await act(async () => { (el as HTMLElement).click(); }); await esperar(); };
// app-06 (19/12): as opções de incluir equipamento ficam na folha do "+ Adicionar equipamento"
const opcaoAdicionar = async (sel: string) => { await clicar(document.querySelector("[data-adicionar-equipamento]")); await clicar(document.querySelector(`[data-folha-adicionar] ${sel}`)); };
async function digitar(el: Element | null, v: string) {
  expect(el).toBeTruthy();
  const proto = el instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
  await act(async () => {
    Object.getOwnPropertyDescriptor(proto, "value")!.set!.call(el, v);
    el!.dispatchEvent(new Event(el instanceof HTMLSelectElement ? "change" : "input", { bubbles: true }));
  });
  await esperar(2);
}
const modal = () => $("[data-modal-cadastro-equipamento]");
const secao = (rotulo: string) => [...(modal()?.querySelectorAll("div.space-y-2") ?? [])].find((d) => d.firstElementChild?.textContent?.startsWith(rotulo)) ?? null;
async function escolherArquivo(input: HTMLInputElement | null, nome: string) {
  expect(input).toBeTruthy();
  await act(async () => {
    Object.defineProperty(input, "files", { configurable: true, value: [new File([new Uint8Array([1, 2, 3])], nome, { type: "image/jpeg", lastModified: Date.now() })] });
    input!.dispatchEvent(new Event("change", { bubbles: true }));
  });
  await esperar();
}
const fotografarEtiqueta = () => escolherArquivo(secao("Etiqueta do equipamento")?.querySelector("[data-foto-input]") as HTMLInputElement, "etiqueta.jpg");
const valor = (sel: string) => ($(sel) as HTMLInputElement).value;
const sugestoes = () => $$("[data-sugestao-tipo]").map((b) => texto(b));
/** As reduções para a LEITURA (1600 px, 0,82); a foto guardada no cadastro usa outra qualidade */
const reducoesParaLeitura = () => imagem.reduzir.mock.calls.filter(([, lado, q]) => lado === 1600 && q === 0.82).length;
const pedidosEtiqueta = () => pedidos.filter((p) => p.url === "/api/tecnico/atividades/aA/etiqueta");
async function gravadas(tipo: string): Promise<any[]> {
  const vistas = new Set<string>();
  return [...(await banco.fila()), ...enviadas].filter((o: any) => o.tipo === tipo && !vistas.has(o.id) && vistas.add(o.id));
}
async function voltaOSinal() {
  online = true;
  await act(async () => { window.dispatchEvent(new Event("online")); });
  await esperar();
}

async function abrirOs() {
  const { ProvedorTecnico } = await import("@/components/tecnico/contexto");
  const { VistaOs } = await import("@/components/tecnico/execucao");
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => { root.render(createElement(ProvedorTecnico, { usuario: USUARIO, motorPronto: motor, children: createElement(VistaOs, { atividadeId: "aA" }) })); });
  await esperarAte(() => !!$("[data-vista]"), "OS carregada");
  await esperar();
}
async function abrirCadastro() {
  await abrirOs();
  await opcaoAdicionar("[data-abrir-lista-unidade]");
  await clicar($("[data-cadastrar-equipamento]"));
  expect(modal()).toBeTruthy();
}

describe("A23 — sem sinal no cadastro", () => {
  it("a frase é curta e em cinza (sem cor de erro), com 'Ler de novo'; o tipo mostra 4 botões dos mais usados", async () => {
    await abrirCadastro();
    expect(sugestoes()).toEqual(["Split Hi-Wall", "Condensadora", "Cassete"]); // A16: a dúvida comum, 3
    online = false;
    await fotografarEtiqueta();
    await esperarAte(() => !!$("[data-leitura]"), "aviso da etiqueta");
    const aviso = $("[data-leitura]")!;
    expect(texto(aviso)).toBe("Sem sinal: a etiqueta será lida quando o sinal voltar.");
    expect(aviso.getAttribute("data-leitura")).toBe("aviso");
    expect(aviso.hasAttribute("data-leitura-espera-sinal")).toBe(true);
    expect(aviso.className).toContain("text-ink-muted");
    expect(aviso.className).not.toMatch(/atrasado|danger|red|erro/);
    expect($("[data-erro-cadastro]")).toBeNull();
    expect(texto($("[data-ler-de-novo]"))).toBe("Ler de novo");
    expect($("[data-ler-de-novo]")!.className).toContain("touch-target");
    // sem leitura: 4 botões, os mais usados da empresa (a mesma ordem do A16)
    expect(sugestoes()).toEqual(["Split Hi-Wall", "Condensadora", "Cassete", "Piso-Teto"]);
    // em 2 × 2 (em 4 colunas o nome longo não cabe a 390 px)
    expect($("[data-sugestoes-tipo]")!.className).toContain("grid-cols-2");
    expect($("[data-sugestoes-tipo]")!.className).not.toContain("grid-cols-4");
    expect(pedidosEtiqueta()).toEqual([]);
    // a foto continua no cadastro
    expect(secao("Etiqueta do equipamento")!.querySelector("[data-miniatura]")).toBeTruthy();
  });

  it("o sinal volta com o cadastro aberto: a MESMA foto é lida sozinha e só preenche o vazio", async () => {
    await abrirCadastro();
    online = false;
    await digitar($("[data-marca]"), "Marca Digitada");
    await fotografarEtiqueta();
    await voltaOSinal();
    await esperarAte(() => $("[data-leitura]")?.getAttribute("data-leitura") === "ok", "leitura");
    expect(pedidosEtiqueta()).toHaveLength(1);
    expect(pedidosEtiqueta()[0].corpo).toEqual({ imagem: "data:image/jpeg;base64,/9j/etiqueta.jpg" });
    expect(reducoesParaLeitura()).toBe(1); // a mesma foto: não reduz de novo
    expect(texto($("[data-leitura]"))).toBe("Lido da etiqueta: confira os campos.");
    expect(valor("[data-marca]")).toBe("Marca Digitada");
    expect(valor("[data-modelo]")).toBe("MF-12");
    expect(valor("[data-serie]")).toBe("FIC-0001");
    expect(valor("[data-capacidade]")).toBe("12000");
    expect($("[data-ler-de-novo]")).toBeNull();
    // com a leitura (sem tipo), volta a dúvida comum do A16: 3 botões
    expect(sugestoes()).toHaveLength(3);
  });

  it("'Ler de novo' lê a mesma foto depois de uma leitura que não deu", async () => {
    respostaEtiqueta = { status: 502, corpo: { erro: "A leitura automática não respondeu.", fallback: true } };
    await abrirCadastro();
    await fotografarEtiqueta();
    await esperarAte(() => !!$("[data-leitura]"), "1ª leitura");
    expect(texto($("[data-leitura]"))).toBe("Não foi possível ler a etiqueta. Digite os dados.");
    expect($("[data-leitura]")!.hasAttribute("data-leitura-espera-sinal")).toBe(false);
    expect(sugestoes()).toHaveLength(4);
    respostaEtiqueta = { status: 200, corpo: LIDA };
    await clicar($("[data-ler-de-novo]"));
    await esperarAte(() => $("[data-leitura]")?.getAttribute("data-leitura") === "ok", "2ª leitura");
    expect(pedidosEtiqueta().map((p) => p.corpo.imagem)).toEqual(["data:image/jpeg;base64,/9j/etiqueta.jpg", "data:image/jpeg;base64,/9j/etiqueta.jpg"]);
    expect(reducoesParaLeitura()).toBe(1);
    expect(valor("[data-modelo]")).toBe("MF-12");
  });

  it("'Ler de novo' sem sinal: continua esperando, sem pedir nada", async () => {
    await abrirCadastro();
    online = false;
    await fotografarEtiqueta();
    await clicar($("[data-ler-de-novo]"));
    expect(texto($("[data-leitura]"))).toBe("Sem sinal: a etiqueta será lida quando o sinal voltar.");
    expect(pedidosEtiqueta()).toEqual([]);
  });

  it("tirar a foto: o aviso e a leitura saem (o sinal que volta não lê nada)", async () => {
    await abrirCadastro();
    online = false;
    await fotografarEtiqueta();
    vi.stubGlobal("confirm", () => true); // "Excluir foto?" (sem a caixa do app neste teste: a nativa)
    await clicar(secao("Etiqueta do equipamento")!.querySelector("[data-excluir-foto]"));
    await esperar();
    expect($("[data-leitura]")).toBeNull();
    await voltaOSinal();
    expect(pedidosEtiqueta()).toEqual([]);
  });
});

describe("A23 — salvar sem esperar", () => {
  it("sem sinal: salva na hora; a foto fica guardada no aparelho e, quando o sinal volta, a leitura sobe como 'etiquetaLida'", async () => {
    await abrirCadastro();
    online = false;
    await digitar($("[data-marca]"), "Marca Digitada");
    await fotografarEtiqueta();
    await clicar($("[data-sugestao-tipo='CASSETE']"));
    expect(($("[data-salvar-equipamento]") as HTMLButtonElement).disabled).toBe(false);
    await clicar($("[data-salvar-equipamento]"));
    const [cad] = await gravadas("cadastrarEquipamento");
    expect(cad.dados).toMatchObject({ tipo: "CASSETE", marca: "Marca Digitada", fotos: ["data:image/jpeg;base64,/9j/etiqueta.jpg"] });
    await esperarAte(async () => (await etiquetasGuardadas(banco)).length === 1, "foto guardada");
    const [g] = await etiquetasGuardadas(banco);
    expect(g).toMatchObject({ atividadeId: "aA", equipamentoId: cad.dados.id, onde: "equipamento", imagem: "data:image/jpeg;base64,/9j/etiqueta.jpg", tentativas: 0 });
    expect(await gravadas("etiquetaLida")).toEqual([]);
    expect(pedidosEtiqueta()).toEqual([]);

    // o sinal volta: o cadastro sobe e a foto guardada é lida pela mesma rota; a leitura vai pela fila
    await voltaOSinal();
    await esperarAte(async () => (await gravadas("etiquetaLida")).length === 1, "etiquetaLida");
    const [lida] = await gravadas("etiquetaLida");
    expect(lida).toMatchObject({
      atividadeId: "aA", equipamentoId: cad.dados.id,
      dados: { onde: "equipamento", unidade: "INTERNA", campos: { numero_serie: "FIC-0001", marca: "Marca Fictícia", modelo: "MF-12", capacidade_valor: "12000", capacidade_unidade: "BTU/h" } },
    });
    expect(pedidosEtiqueta()).toHaveLength(1);
    expect(pedidosEtiqueta()[0].corpo).toEqual({ imagem: "data:image/jpeg;base64,/9j/etiqueta.jpg" });
    expect(await banco.ler(CHAVE_ETIQUETAS_GUARDADAS)).toEqual([]);
    // na ordem: o cadastro antes da leitura
    await esperarAte(() => enviadas.some((o) => o.tipo === "etiquetaLida"), "subiu");
    expect(enviadas.findIndex((o) => o.tipo === "cadastrarEquipamento")).toBeLessThan(enviadas.findIndex((o) => o.tipo === "etiquetaLida"));
  });

  it("com a leitura a caminho: salvar não espera; a leitura entra quando voltar, sem ler duas vezes nem guardar a foto", async () => {
    let soltar: () => void = () => {};
    segurarEtiqueta = new Promise<void>((ok) => { soltar = ok; });
    await abrirCadastro();
    await fotografarEtiqueta();
    await esperarAte(() => !!$("[data-lendo-etiqueta]"), "lendo a etiqueta");
    expect($("[data-salvar-equipamento]")!.hasAttribute("data-leitura-a-caminho")).toBe(true);
    expect(($("[data-salvar-equipamento]") as HTMLButtonElement).disabled).toBe(false);
    await clicar($("[data-sugestao-tipo='AR_CONDICIONADO_SPLIT']"));
    await clicar($("[data-salvar-equipamento]"));
    expect(modal()).toBeNull();
    const [cad] = await gravadas("cadastrarEquipamento");
    await act(async () => soltar());
    await esperarAte(async () => (await gravadas("etiquetaLida")).length === 1, "etiquetaLida");
    const [lida] = await gravadas("etiquetaLida");
    expect(lida).toMatchObject({ equipamentoId: cad.dados.id, dados: { onde: "equipamento", campos: { modelo: "MF-12" } } });
    expect(pedidosEtiqueta()).toHaveLength(1);
    expect(await etiquetasGuardadas(banco)).toEqual([]);
  });

  it("tudo já digitado: nada fica guardado (não há o que a etiqueta preencheria)", async () => {
    await abrirCadastro();
    online = false;
    await fotografarEtiqueta();
    await digitar($("[data-serie]"), "SER-1");
    await digitar($("[data-marca]"), "Marca");
    await digitar($("[data-modelo]"), "Modelo");
    await digitar($("[data-capacidade]"), "9000");
    await clicar($("[data-abrir-externa]"));
    await digitar($("[data-externa-serie]"), "EXT-1");
    await digitar($("[data-externa-marca]"), "Marca");
    await digitar($("[data-externa-modelo]"), "Externa");
    await clicar($("[data-sugestao-tipo='AR_CONDICIONADO_SPLIT']"));
    await clicar($("[data-salvar-equipamento]"));
    expect(await gravadas("cadastrarEquipamento")).toHaveLength(1);
    await esperar();
    expect(await etiquetasGuardadas(banco)).toEqual([]);
  });
});

describe("A23 — o leitor 'Ler etiqueta ou QR' sem sinal", () => {
  async function fotografarNoLeitor() {
    await opcaoAdicionar("[data-ler-etiqueta]");
    await escolherArquivo($("[data-leitor-foto-input]") as HTMLInputElement, "etiqueta-leitor.jpg");
    await esperarAte(() => !!$('[data-leitor-resultado="naoAchou"]'), "sem leitura");
  }

  it("a frase em cinza com o título do leitor, 'Ler de novo' e a leitura sozinha quando o sinal volta", async () => {
    respostaEtiqueta = { status: 200, corpo: { legivel: true, campos: { marca: "Daikin", modelo: "FTXS" } } };
    await abrirOs();
    online = false;
    await fotografarNoLeitor();
    expect($("[data-leitor-resultado]")!.getAttribute("data-leitor-sem-leitura")).toBe("semSinal");
    expect(texto($("[data-leitor-motivo]"))).toBe("Sem sinal: a etiqueta será lida quando o sinal voltar.");
    expect($("[data-leitor-motivo]")!.className).toContain("text-ink-muted");
    expect(texto(document.body)).not.toContain("Etiqueta não lida");
    expect(texto($("[data-ler-de-novo]"))).toBe("Ler de novo");
    // o sinal volta: a mesma foto é lida e o equipamento da OS (mesma marca e modelo) abre
    await voltaOSinal();
    await esperarAte(() => new URLSearchParams(window.location.search).get("e") === "eqA", "abriu o equipamento");
    expect(pedidosEtiqueta().map((p) => p.corpo.imagem)).toEqual(["data:image/jpeg;base64,/9j/etiqueta-leitor.jpg"]);
  });

  it("'Cadastrar este equipamento' leva a foto: o cadastro já mostra a espera e lê sozinho quando o sinal volta", async () => {
    await abrirOs();
    online = false;
    await fotografarNoLeitor();
    await clicar($("[data-leitor-cadastrar]"));
    expect(modal()).toBeTruthy();
    expect(texto($("[data-leitura]"))).toBe("Sem sinal: a etiqueta será lida quando o sinal voltar.");
    expect(sugestoes()).toHaveLength(4);
    await voltaOSinal();
    await esperarAte(() => $("[data-leitura]")?.getAttribute("data-leitura") === "ok", "leitura no cadastro");
    expect(pedidosEtiqueta().map((p) => p.corpo.imagem)).toEqual(["data:image/jpeg;base64,/9j/etiqueta-leitor.jpg"]);
    expect(valor("[data-modelo]")).toBe("MF-12");
  });
});
