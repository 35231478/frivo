// @vitest-environment happy-dom
/**
 * D15 — O VOLTAR DO ANDROID, camada por camada, num DOM de verdade com um histórico do navegador simulado (o voltar do
 * aparelho = history.back(), que dispara o popstate como no celular):
 *  - modal, gaveta, modal dentro da gaveta, confirmação, dica (ⓘ), menu de ações, foto ampliada, câmera em sequência,
 *    câmera rápida e assinatura em tela cheia: o voltar fecha SÓ a camada de cima e o endereço/vista não mudam;
 *  - com alteração não salva dentro da camada, pergunta ("Descartar edições?"); voltar de novo com a pergunta = continuar;
 *  - fechar pelo X tira a entrada do histórico sem mexer na vista; trocar de vista logo depois não é desfeito;
 *  - na raiz (Meu dia): o 1º voltar avisa "Toque em voltar de novo para sair do app"; o 2º, em até 2,5 s, sai; depois
 *    de 2,5 s, avisa de novo; abrir o app direto numa OS: voltar cai no Meu dia, não fora do app;
 *  - no escritório (sem o app do técnico), nada muda: o modal não mexe no histórico.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement, useState, type ReactElement } from "react";
import { createRoot, type Root } from "react-dom/client";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }), usePathname: () => "/tecnico", useSearchParams: () => new URLSearchParams() }));
vi.mock("@/lib/qr/leitor", () => ({ abrirCamera: vi.fn(async () => { throw new Error("sem câmera"); }), pararCamera: vi.fn(), causaSemCamera: () => "sem câmera", lerQrDaFoto: vi.fn(), lerQrDoCanvas: vi.fn(),
  // o leitor de QR (A3)
  detectorNativo: vi.fn(async () => null), motivoSemCamera: () => "sem câmera", lerQrDoVideo: vi.fn(() => null), MSG_SEM_API_CAMERA: "sem câmera", MSG_FOTO_SEM_QR: "sem QR", MSG_FOTO_INVALIDA: "foto inválida" }));
vi.mock("react-signature-canvas", async () => {
  const { forwardRef, useImperativeHandle, createElement: el } = await import("react");
  return { default: forwardRef((_p: unknown, ref) => {
    useImperativeHandle(ref, () => ({ fromData: () => {}, toData: () => [], clear: () => {}, isEmpty: () => true, getCanvas: () => document.createElement("canvas"), toDataURL: () => "" }));
    return el("canvas", { "data-quadro": "" });
  }) };
});
vi.mock("@/components/tecnico/contexto", async (orig) => ({
  ...(await orig<typeof import("@/components/tecnico/contexto")>()),
  useTecnico: () => ({ config: { marcaDagua: {} }, motor: null, usuario: { id: "u1", nome: "João" } }),
}));

/** O histórico do navegador, de mentira: pushState/replaceState/back como no celular (o popstate chega depois) */
class Historico {
  entradas: { state: any; url: string }[] = [{ state: null, url: "/tecnico" }];
  i = 0;
  saiu = false;
  get state() { return this.entradas[this.i].state; }
  get length() { return this.entradas.length; }
  pushState(state: any, _t: string, url?: string) { this.entradas = this.entradas.slice(0, this.i + 1); this.entradas.push({ state, url: url ?? this.url }); this.i++; }
  replaceState(state: any, _t: string, url?: string) { this.entradas[this.i] = { state, url: url ?? this.url }; }
  get url() { return this.entradas[this.i].url; }
  /** Como o Chrome: o destino do back() é decidido NA CHAMADA (um pushState no meio não muda para onde ele vai) */
  alvoNaChamada = false;
  back() {
    const alvo = this.i - 1;
    setTimeout(() => {
      if (this.i === 0 && !this.alvoNaChamada) { this.saiu = true; return; }
      if (this.alvoNaChamada) { if (alvo < 0) { this.saiu = true; return; } this.i = alvo; } else this.i--;
      window.dispatchEvent(new PopStateEvent("popstate", { state: this.state }));
    }, 0);
  }
  /** T1 (19): voltar várias entradas de uma vez (o "Meu dia" de dentro de um equipamento) — um popstate só, no fim */
  go(n: number) {
    const alvo = this.i + n;
    setTimeout(() => {
      if (alvo < 0) { this.saiu = true; return; }
      this.i = Math.min(alvo, this.entradas.length - 1);
      window.dispatchEvent(new PopStateEvent("popstate", { state: this.state }));
    }, 0);
  }
}
let h: Historico;
let root: Root | null = null; let caixa: HTMLDivElement;
let camadas: typeof import("@/components/ui/camadas");
let Modal: any, Drawer: any, Dica: any, useVoltarDoApp: () => void;

beforeAll(async () => {
  await Promise.all([import("@/components/ui/modal"), import("@/components/ui/drawer"), import("@/components/ui/avisos"), import("@/components/ui/dica"),
    import("@/components/ui/menu-acoes"), import("@/components/ui/lightbox"), import("@/components/tecnico/camera-sequencia"), import("@/components/tecnico/camera-rapida"),
    import("@/components/os/assinatura-tela-cheia"), import("@/components/tecnico/voltar-raiz")]);
  camadas = await import("@/components/ui/camadas");
  ({ Modal } = await import("@/components/ui/modal"));
  ({ Drawer } = await import("@/components/ui/drawer"));
  ({ Dica } = await import("@/components/ui/dica"));
  ({ useVoltarDoApp } = await import("@/components/tecnico/voltar-raiz"));
}, 120_000);
beforeEach(() => {
  h = new Historico();
  Object.defineProperty(window, "history", { configurable: true, value: h });
  camadas._zerarVoltar();
  camadas.ligarVoltar(true); // o app do técnico
  // O endereço acompanha o histórico de mentira (como no navegador)
  Object.defineProperty(window, "location", { configurable: true, get: () => new URL(`http://localhost${h.url}`) });
  try { sessionStorage.clear(); } catch { /* */ }
});
afterEach(() => { if (root) act(() => root!.unmount()); caixa?.remove(); document.body.innerHTML = ""; root = null; camadas._zerarVoltar(); vi.useRealTimers(); });

const esperar = async (n = 6) => { for (let i = 0; i < n; i++) await act(async () => { await new Promise((r) => setTimeout(r, 5)); }); };
const $ = <T extends Element = HTMLElement>(sel: string) => document.body.querySelector(sel) as T | null;
const texto = (el: Element | null = document.body) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const clicar = async (el: Element | null | undefined) => { expect(el).toBeTruthy(); await act(async () => { (el as HTMLElement).click(); }); await esperar(); };
const voltar = async () => { await act(async () => { h.back(); }); await esperar(); };
const digitar = async (el: HTMLInputElement | null, v: string) => {
  expect(el).toBeTruthy();
  await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(el, v); el!.dispatchEvent(new Event("input", { bubbles: true })); });
  await esperar();
};
async function montar(el: ReactElement) {
  const { Avisos } = await import("@/components/ui/avisos");
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => { root!.render(createElement("div", null, createElement(Avisos), el)); });
  await esperar();
}

/** Uma tela com um modal (e, dentro, um campo e uma dica) e uma gaveta, abertos por botões */
function Tela() {
  const [modal, setModal] = useState(false);
  const [gaveta, setGaveta] = useState(false);
  const [modalNaGaveta, setModalNaGaveta] = useState(false);
  return createElement("div", null,
    createElement("button", { "data-abrir-modal": "", onClick: () => setModal(true) }, "abrir modal"),
    createElement("button", { "data-abrir-gaveta": "", onClick: () => setGaveta(true) }, "abrir gaveta"),
    createElement(Modal, { aberto: modal, onFechar: () => setModal(false), titulo: "Material" },
      createElement("input", { name: "qtd", "data-campo": "" }),
      createElement(Dica, { rotulo: "Ajuda", texto: "Explicação" })),
    gaveta && createElement("span", { "data-gaveta-aberta": "" }),
    createElement(Drawer, { aberto: gaveta, onFechar: () => setGaveta(false), titulo: "Cadastro" },
      createElement("button", { "data-abrir-modal-na-gaveta": "", onClick: () => setModalNaGaveta(true) }, "modal na gaveta"),
      createElement(Modal, { aberto: modalNaGaveta, onFechar: () => setModalNaGaveta(false), titulo: "Dentro" }, createElement("p", null, "dentro"))),
  );
}

/** "Mais opções › Concluir atividade": o mesmo toque fecha a folha e abre o modal */
function TrocaDeCamada() {
  const [folha, setFolha] = useState(false);
  const [concluir, setConcluir] = useState(false);
  return createElement("div", null,
    createElement("button", { "data-abrir-folha": "", onClick: () => setFolha(true) }, "mais ações"),
    createElement(Modal, { aberto: folha, folha: true, onFechar: () => setFolha(false), titulo: "Mais opções" },
      createElement("button", { "data-ir-concluir": "", onClick: () => { setFolha(false); setConcluir(true); } }, "Concluir atividade")),
    createElement(Modal, { aberto: concluir, onFechar: () => setConcluir(false), titulo: "Concluir atividade" }, createElement("p", { "data-concluir": "" }, "resumo")),
  );
}

describe("A1 (auditoria 05/12): fechar uma camada e abrir outra no mesmo toque", () => {
  it("o voltar do aparelho fecha o modal novo (não sai da tela); o histórico volta ao que era", async () => {
    h.alvoNaChamada = true;
    await montar(createElement(TrocaDeCamada));
    await clicar($("[data-abrir-folha]"));
    expect(h.i).toBe(1);
    await clicar($("[data-ir-concluir]"));
    expect($("[data-concluir]")).toBeTruthy();
    // a entrada do modal novo está no topo (não ficou à frente, fora do caminho do voltar)
    expect([h.i, h.length]).toEqual([1, 2]);
    await voltar();
    expect($("[data-modal]")).toBeNull();
    expect([h.i, h.url, h.saiu]).toEqual([0, "/tecnico", false]);
  });
});

describe("A2 (auditoria 05/12): o voltar DA TELA não empilha (o voltar do aparelho não volta em ciclo)", () => {
  const ir = async (f: () => void) => { await act(async () => { f(); }); await esperar(); };

  it("Perfil › Sincronização › 'Perfil' volta no histórico: o voltar do aparelho segue para trás, não para a Sincronização", async () => {
    const { irPara, voltarPara } = await import("@/components/tecnico/contexto");
    await ir(() => irPara({ ver: "perfil" }));
    await ir(() => irPara({ ver: "perfil", sec: "sincronizacao" }));
    expect([h.i, h.url]).toEqual([2, "/tecnico?ver=perfil&sec=sincronizacao"]);
    await ir(() => voltarPara({ ver: "perfil" }));
    expect([h.i, h.url]).toEqual([1, "/tecnico?ver=perfil"]);
    await voltar(); // o voltar do aparelho, no Perfil: volta para onde estava antes (o Meu dia), não para a Sincronização
    expect([h.i, h.url, h.saiu]).toEqual([0, "/tecnico", false]);
  });

  it("tocar a aba em que já se está não empilha outra entrada igual", async () => {
    const { irPara } = await import("@/components/tecnico/contexto");
    await ir(() => irPara({ ver: "agenda" }));
    await ir(() => irPara({ ver: "agenda" }));
    expect([h.i, h.length, h.url]).toEqual([1, 2, "/tecnico?ver=agenda"]);
    await ir(() => irPara({ ver: "dia" }));
    await ir(() => irPara({ ver: "dia" }));
    expect([h.i, h.length]).toEqual([2, 3]);
  });

  it("'Equipamentos da OS' depois de 'próximo equipamento' (que troca a entrada): volta para a lista da OS", async () => {
    const { irPara, voltarPara } = await import("@/components/tecnico/contexto");
    await ir(() => irPara({ ver: "os", a: "a1" }));
    await ir(() => irPara({ ver: "os", a: "a1", e: "e1" }));
    await ir(() => irPara({ ver: "os", a: "a1", e: "e2" }, true)); // o "Próximo equipamento"
    await ir(() => voltarPara({ ver: "os", a: "a1" }));
    expect([h.i, h.url]).toEqual([1, "/tecnico?ver=os&a=a1"]);
  });

  // T1 (19) mudou este caso: antes o "Meu dia" de uma OS aberta pela Agenda empilhava outro Meu dia (o voltar do
  // aparelho caía de novo na OS); agora ele VOLTA até o Meu dia que está mais embaixo (a pilha de cada entrada sabe)
  it("o Meu dia mais embaixo (ex.: OS aberta pela Agenda, 'Meu dia'): volta até ele, sem empilhar outro", async () => {
    const { irPara, voltarPara } = await import("@/components/tecnico/contexto");
    await ir(() => irPara({ ver: "agenda" }));
    await ir(() => irPara({ ver: "os", a: "a1" }));
    await ir(() => voltarPara({ ver: "dia" }));
    expect([h.i, h.url]).toEqual([0, "/tecnico"]);
  });

  it("sem a vista de destino embaixo (ex.: o histórico começou na Agenda): vai para ela como antes", async () => {
    const { irPara, voltarPara } = await import("@/components/tecnico/contexto");
    h.entradas = [{ state: null, url: "/tecnico?ver=agenda" }];
    await ir(() => irPara({ ver: "os", a: "a1" }));
    await ir(() => voltarPara({ ver: "dia" }));
    expect([h.i, h.url]).toEqual([2, "/tecnico"]);
  });

  it("app aberto direto numa OS: o 'Meu dia' da tela volta para a raiz (não empilha outra)", async () => {
    const { prepararRaiz } = await import("@/components/tecnico/voltar-raiz");
    const { voltarPara } = await import("@/components/tecnico/contexto");
    h.entradas = [{ state: null, url: "/tecnico?ver=os&a=a1" }];
    prepararRaiz(h as unknown as History, "/tecnico?ver=os&a=a1");
    expect([h.i, h.length]).toEqual([2, 3]);
    await ir(() => voltarPara({ ver: "dia" }));
    expect([h.i, h.url, h.state?.frivoRaiz]).toEqual([1, "/tecnico", true]);
  });
});

/** A vista atual na tela (o que o app desenha a partir do endereço) */
let usarVista: () => unknown = () => null;
function VistaNaTela() {
  const v = usarVista();
  return createElement("p", { "data-vista-atual": v ? JSON.stringify(v) : "" });
}

describe("T1 (19): 'Meu dia' de qualquer tela, o gesto de voltar, a posição da lista e o digitado não salvo", () => {
  const ir = async (f: () => void) => { await act(async () => { f(); }); await esperar(); };

  it("do equipamento, o 'Meu dia' volta DUAS entradas (o equipamento e a OS) — o voltar do aparelho não cai de novo na OS", async () => {
    const { irPara, voltarPara } = await import("@/components/tecnico/contexto");
    await ir(() => irPara({ ver: "os", a: "a1" }));
    await ir(() => irPara({ ver: "os", a: "a1", e: "e1" }));
    expect([h.i, h.length]).toEqual([2, 3]);
    await ir(() => voltarPara({ ver: "dia" }));
    expect([h.i, h.url]).toEqual([0, "/tecnico"]);
    // e abrir outra OS depois corta o que estava à frente (o histórico segue coerente)
    await ir(() => irPara({ ver: "os", a: "a2" }));
    expect([h.i, h.length, h.url]).toEqual([1, 2, "/tecnico?ver=os&a=a2"]);
  });

  it("a lista guarda onde estava rolada ao sair (para reabrir na mesma posição)", async () => {
    const { irPara, rolagemGuardada } = await import("@/components/tecnico/contexto");
    Object.defineProperty(window, "scrollY", { configurable: true, value: 640 });
    await ir(() => irPara({ ver: "os", a: "a1" }));
    expect(rolagemGuardada("/tecnico")).toBe(640);
    Object.defineProperty(window, "scrollY", { configurable: true, value: 0 });
  });

  it("com algo digitado e não salvo, o voltar da tela pergunta; 'Continuar' fica, 'Sair' vai", async () => {
    const { irPara, voltarPara, PERGUNTA_RASCUNHO } = await import("@/components/tecnico/contexto");
    await montar(createElement("textarea", { "data-rascunho": "" }));
    await ir(() => irPara({ ver: "os", a: "a1" }) );
    // irPara também pergunta (a navegação do técnico) — sai sem o campo: aqui só o voltar
    await clicar($("[data-confirmar-sim]"));
    expect(h.url).toBe("/tecnico?ver=os&a=a1");
    await ir(() => voltarPara({ ver: "dia" }));
    expect(texto($("[data-confirmacao]"))).toContain(PERGUNTA_RASCUNHO.titulo);
    await clicar($("[data-confirmar-nao]"));
    expect(h.url).toBe("/tecnico?ver=os&a=a1");
    await ir(() => voltarPara({ ver: "dia" }));
    await clicar($("[data-confirmar-sim]"));
    await esperar();
    expect(h.url).toBe("/tecnico");
  });

  it("sem nada digitado, nada é perguntado; a troca do próprio app (substituir) nunca pergunta", async () => {
    const { irPara } = await import("@/components/tecnico/contexto");
    await montar(createElement("p", null, "sem campo"));
    await ir(() => irPara({ ver: "os", a: "a1" }));
    expect($("[data-confirmacao]")).toBeNull();
    const campo = document.body.appendChild(document.createElement("input"));
    campo.setAttribute("data-rascunho", "");
    await ir(() => irPara({ ver: "os", a: "a1", e: "e1" }, true));
    expect($("[data-confirmacao]")).toBeNull();
    expect(h.url).toBe("/tecnico?ver=os&a=a1&e=e1");
  });

  it("o GESTO de voltar (popstate) com algo digitado: a tela fica e o app pergunta; 'Sair' completa o voltar", async () => {
    const { irPara, useVista } = await import("@/components/tecnico/contexto");
    usarVista = useVista;
    await montar(createElement(VistaNaTela));
    await ir(() => irPara({ ver: "os", a: "a1" }));
    expect($("[data-vista-atual]")!.getAttribute("data-vista-atual")).toContain("\"a\":\"a1\"");
    const campo = document.body.appendChild(document.createElement("input"));
    campo.setAttribute("data-rascunho", "");
    await voltar();
    // a entrada da OS voltou para o topo (e, por cima, a da pergunta) e a tela continua na OS
    expect(h.url).toMatch(/\/tecnico\?ver=os&a=a1$/);
    expect($("[data-vista-atual]")!.getAttribute("data-vista-atual")).toContain("\"a\":\"a1\"");
    expect(texto($("[data-confirmacao]"))).toContain("Descartar edições?");
    await clicar($("[data-confirmar-sim]"));
    await esperar();
    expect(h.url).toBe("/tecnico");
    expect($("[data-vista-atual]")!.getAttribute("data-vista-atual")).toContain("\"ver\":\"dia\"");
  });
});

/** O QR do Meu dia (A3): um botão que abre o leitor */
function TelaComLeitor({ ScannerQR }: { ScannerQR: any }) {
  const [aberto, setAberto] = useState(false);
  return createElement("div", null,
    createElement("button", { "data-abrir-leitor": "", onClick: () => setAberto(true) }, "Ler QR"),
    aberto && createElement(ScannerQR, { onFechar: () => setAberto(false), onLer: () => setAberto(false) }));
}

describe("A3 (auditoria 05/12): o leitor de QR é uma camada", () => {
  it("o voltar do aparelho fecha só a câmera do QR (não pede 'toque de novo para sair', não sai do app)", async () => {
    const { ScannerQR } = await import("@/components/os/scanner-qr");
    await montar(createElement(TelaComLeitor, { ScannerQR }));
    await clicar($("[data-abrir-leitor]"));
    expect($("[data-scanner-qr]")).toBeTruthy();
    expect(h.length).toBe(2);
    await voltar();
    expect($("[data-scanner-qr]")).toBeNull();
    expect([h.i, h.url, h.saiu]).toEqual([0, "/tecnico", false]);
  });

  it("fechar pelo X tira a entrada do histórico; o Esc também fecha", async () => {
    const { ScannerQR } = await import("@/components/os/scanner-qr");
    await montar(createElement(TelaComLeitor, { ScannerQR }));
    await clicar($("[data-abrir-leitor]"));
    await clicar($('[data-scanner-qr] button[aria-label="Fechar"]'));
    expect($("[data-scanner-qr]")).toBeNull();
    expect(h.i).toBe(0);
    await clicar($("[data-abrir-leitor]"));
    await act(async () => { document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); });
    await esperar();
    expect($("[data-scanner-qr]")).toBeNull();
    expect(h.i).toBe(0);
  });
});

describe("D15 — o voltar fecha só a camada de cima", () => {
  it("MODAL: o voltar fecha o modal (e só ele); o endereço não muda; o histórico volta ao que era", async () => {
    await montar(createElement(Tela));
    await clicar($("[data-abrir-modal]"));
    expect($("[data-modal]")).toBeTruthy();
    expect(h.length).toBe(2);
    await voltar();
    expect($("[data-modal]")).toBeNull();
    expect([h.i, h.url, h.saiu]).toEqual([0, "/tecnico", false]);
  });

  it("MODAL pelo X: tira a entrada do histórico (sem sair da tela); o próximo voltar não 'fecha' nada que não existe", async () => {
    await montar(createElement(Tela));
    await clicar($("[data-abrir-modal]"));
    await clicar($('[data-modal] button[aria-label="Fechar"]'));
    expect($("[data-modal]")).toBeNull();
    expect(h.i).toBe(0);
  });

  it("ALTERAÇÃO NÃO SALVA: o voltar pergunta; voltar de novo = continuar; 'Descartar edições' fecha", async () => {
    await montar(createElement(Tela));
    await clicar($("[data-abrir-modal]"));
    await digitar($<HTMLInputElement>("[data-campo]"), "3");
    await voltar();
    expect($("[data-modal]")).toBeTruthy();
    expect(texto($("[data-confirmacao]"))).toContain("Descartar edições?");
    expect(h.i).toBe(1); // a entrada do modal voltou: o próximo voltar ainda é dele
    await voltar(); // com a pergunta na tela: continuar editando
    expect($("[data-confirmacao]")).toBeNull();
    expect($("[data-modal]")).toBeTruthy();
    expect(($<HTMLInputElement>("[data-campo]"))!.value).toBe("3");
    await voltar();
    await clicar($("[data-confirmar-sim]"));
    await esperar();
    expect($("[data-modal]")).toBeNull();
    expect([h.i, h.saiu]).toEqual([0, false]);
  });

  it("MODAL DENTRO DA GAVETA: o 1º voltar fecha o modal; o 2º, a gaveta", async () => {
    await montar(createElement(Tela));
    await clicar($("[data-abrir-gaveta]"));
    await esperar();
    await clicar($("[data-abrir-modal-na-gaveta]"));
    expect(document.body.querySelectorAll("[data-modal]").length).toBe(1);
    await voltar();
    expect($("[data-modal]")).toBeNull();
    expect($("[data-abrir-modal-na-gaveta]")).toBeTruthy();
    expect($("[data-gaveta-aberta]")).toBeTruthy();
    await voltar();
    expect($("[data-gaveta-aberta]")).toBeNull();
    expect([h.i, h.saiu]).toEqual([0, false]);
  });

  it("DICA (ⓘ) dentro do modal: o voltar fecha só o balão; o seguinte, o modal", async () => {
    await montar(createElement(Tela));
    await clicar($("[data-abrir-modal]"));
    const dica = () => $('[data-modal] button[aria-label="Ajuda: Ajuda"]')!;
    await clicar(dica());
    expect(dica().getAttribute("aria-expanded")).toBe("true");
    await voltar();
    expect(dica().getAttribute("aria-expanded")).toBe("false");
    expect($("[data-modal]")).toBeTruthy();
    await voltar();
    expect($("[data-modal]")).toBeNull();
  });

  it("CONFIRMAÇÃO: o voltar é 'Cancelar' (a tela de trás fica)", async () => {
    const { confirmar } = await import("@/components/ui/avisos");
    await montar(createElement("p", null, "tela"));
    let resposta: boolean | null = null;
    await act(async () => { void confirmar({ titulo: "Excluir?", mensagem: "Tem certeza?" }).then((r) => { resposta = r; }); });
    await esperar();
    expect($("[data-confirmacao]")).toBeTruthy();
    await voltar();
    expect($("[data-confirmacao]")).toBeNull();
    expect(resposta).toBe(false);
    expect([h.i, h.saiu]).toEqual([0, false]);
  });

  it("MENU DE AÇÕES: o voltar fecha o menu", async () => {
    const { MenuAcoes, ItemMenu } = await import("@/components/ui/menu-acoes");
    const { Pencil } = await import("lucide-react");
    await montar(createElement(MenuAcoes, { children: () => createElement(ItemMenu as any, { icone: Pencil, onClick: () => {} }, "Editar") }));
    await clicar($('[data-acao="menu"]'));
    await esperar();
    expect($("[data-menu-acoes]")).toBeTruthy();
    await voltar();
    expect($("[data-menu-acoes]")).toBeNull();
  });

  it("FOTO AMPLIADA: o voltar fecha a foto", async () => {
    const { Lightbox } = await import("@/components/ui/lightbox");
    const fechou = vi.fn();
    await montar(createElement(Lightbox, { itens: [{ src: "data:image/png;base64,AA==", legenda: "Antes" }], indice: 0, onIndice: () => {}, onFechar: fechou } as any));
    await voltar();
    expect(fechou).toHaveBeenCalledTimes(1);
  });

  it("CÂMERA EM SEQUÊNCIA: o voltar fecha a câmera (como o X: sem completar)", async () => {
    const { CameraSequencia } = await import("@/components/tecnico/camera-sequencia");
    const fechou = vi.fn();
    await montar(createElement(CameraSequencia, { onde: "equipamento", passos: [{ chave: "a", rotulo: "Antes", onFoto: () => {} }], titulo: "Fotos", onFechar: fechou }));
    await voltar();
    expect(fechou).toHaveBeenCalledWith(false);
  });

  it("CÂMERA RÁPIDA: o voltar sai como o 'Pronto' (depois da última foto guardada)", async () => {
    const { CameraRapida } = await import("@/components/tecnico/camera-rapida");
    const pronto = vi.fn();
    await montar(createElement(CameraRapida, { atividadeId: "a1", resolverQr: () => null, nomeDoEquipamento: () => "Split", onPronto: pronto }));
    await voltar();
    await esperar(10);
    expect(pronto).toHaveBeenCalledTimes(1);
  });

  it("ASSINATURA EM TELA CHEIA: o voltar volta ao quadro (o aceite continua aberto)", async () => {
    const { AssinaturaTelaCheia } = await import("@/components/os/assinatura-tela-cheia");
    const aoVoltar = vi.fn();
    await montar(createElement(AssinaturaTelaCheia, { inicial: null, aoUsar: () => {}, aoVoltar } as any));
    await voltar();
    expect(aoVoltar).toHaveBeenCalledTimes(1);
  });

  it("trocar de vista logo depois de fechar pelo X não é desfeito pelo voltar atrasado", async () => {
    const { irPara } = await import("@/components/tecnico/contexto");
    await montar(createElement(Tela));
    await clicar($("[data-abrir-modal]"));
    await act(async () => { ($('[data-modal] button[aria-label="Fechar"]') as HTMLElement).click(); irPara({ ver: "agenda" }); });
    await esperar(10);
    // a vista nova tomou o lugar da entrada do modal: nada desfeito, nenhuma entrada "morta"
    expect(h.entradas.map((e) => e.url)).toEqual(["/tecnico", "/tecnico?ver=agenda"]);
    expect(h.i).toBe(1);
  });

  it("o voltar que é da camada (e o do X, ignorado) não chega na vista nem no roteador", async () => {
    await montar(createElement(Tela));
    const vista = vi.fn();
    window.addEventListener("popstate", vista);
    await clicar($("[data-abrir-modal]"));
    await voltar(); // fecha o modal
    await clicar($("[data-abrir-modal]"));
    await clicar($('[data-modal] button[aria-label="Fechar"]')); // o voltar do X
    window.removeEventListener("popstate", vista);
    expect(vista).not.toHaveBeenCalled();
  });

  it("trocar de vista com o voltar do X ainda a caminho: espera ele chegar (a navegação não é desfeita)", async () => {
    const { irPara } = await import("@/components/tecnico/contexto");
    await montar(createElement(Tela));
    await clicar($("[data-abrir-modal]"));
    act(() => { ($('[data-modal] button[aria-label="Fechar"]') as HTMLElement).click(); }); // o voltar do X saiu, ainda não chegou
    irPara({ ver: "perfil" });
    await esperar(10);
    expect(h.entradas.map((e) => e.url)).toEqual(["/tecnico", "/tecnico?ver=perfil"]);
    expect(h.url).toBe("/tecnico?ver=perfil");
  });

  it("digitar FORA da camada não conta como alteração dela (o voltar fecha sem perguntar)", async () => {
    await montar(createElement("div", null, createElement("input", { "data-fora": "" }), createElement(Tela)));
    await clicar($("[data-abrir-modal]"));
    await digitar($<HTMLInputElement>("[data-fora]"), "x");
    await voltar();
    expect($("[data-confirmacao]")).toBeNull();
    expect($("[data-modal]")).toBeNull();
  });

  it("no ESCRITÓRIO (fora do app do técnico) o modal não mexe no histórico", async () => {
    camadas.ligarVoltar(false);
    await montar(createElement(Tela));
    await clicar($("[data-abrir-modal]"));
    expect(h.length).toBe(1);
  });
});

describe("D15 — a raiz do app nunca sai sem querer", () => {
  function App() { useVoltarDoApp(); return createElement("p", null, "app"); }

  it("Meu dia: o 1º voltar avisa; o 2º em até 2,5 s sai do app", async () => {
    await montar(createElement(App));
    expect(h.entradas.map((e) => e.state && Object.keys(e.state).filter((k) => k.startsWith("frivo")))).toEqual([["frivoBase"], ["frivoRaiz"]]);
    await voltar();
    expect(texto($("[data-toasts]"))).toContain("Voltar de novo para sair");
    expect(h.saiu).toBe(false);
    expect(h.state.frivoRaiz).toBe(true); // a raiz voltou: o app continua no Meu dia
    await voltar();
    await esperar();
    expect(h.saiu).toBe(true);
  });

  it("depois de 2,5 s, o voltar só avisa de novo (não sai)", async () => {
    const agora = vi.spyOn(Date, "now");
    agora.mockReturnValue(1_000_000);
    await montar(createElement(App));
    await voltar();
    agora.mockReturnValue(1_000_000 + 2600);
    await voltar();
    expect(h.saiu).toBe(false);
    expect(h.state.frivoRaiz).toBe(true);
    agora.mockRestore();
  });

  it("app aberto direto numa OS (atalho/notificação): voltar cai no Meu dia, não fora do app", async () => {
    h.entradas = [{ state: null, url: "/tecnico?ver=os&a=a1" }];
    Object.defineProperty(window, "location", { configurable: true, value: new URL("http://localhost/tecnico?ver=os&a=a1") });
    await montar(createElement(App));
    expect(h.entradas.map((e) => e.url)).toEqual(["/tecnico", "/tecnico", "/tecnico?ver=os&a=a1"]);
    await voltar();
    expect([h.url, h.saiu]).toEqual(["/tecnico", false]);
  });
});

/** Primeira vez (23/12): "Mais opções › Lançar despesa": a folha do menu e a janela aberta por ela fecham no MESMO toque */
describe("D15 — duas camadas que fecham juntas não deixam entrada sobrando no histórico", () => {
  const vista = () => { h.pushState({ frivoDe: "/tecnico", frivoPilha: ["/tecnico"] }, "", "/tecnico?ver=os&a=x"); };
  const abrir = async (n: number) => {
    const soltar: (() => void)[] = [];
    for (let k = 0; k < n; k++) { soltar.push(camadas.registrarVoltar({ fechar: () => {} })); await esperar(); }
    return soltar;
  };

  for (const alvoNaChamada of [false, true]) {
    for (const [nome, ordem] of [["a de baixo primeiro", [0, 1]], ["a de cima primeiro", [1, 0]]] as const) {
      it(`${nome}${alvoNaChamada ? " (Chrome)" : ""}: o histórico volta para a vista`, async () => {
        h.alvoNaChamada = alvoNaChamada;
        vista();
        const s = await abrir(2);
        expect(h.i).toBe(3);
        for (const k of ordem) s[k]();
        await esperar();
        expect(h.i).toBe(1);
        expect(h.state.frivoVoltar).toBeUndefined();
      });
    }
  }

  it("três de uma vez (menu, despesa e câmera): volta para a vista", async () => {
    vista();
    const s = await abrir(3);
    s.forEach((f) => f());
    await esperar(10);
    expect(h.i).toBe(1);
  });

  it("fechar só a de baixo: quando a de cima fecha pelo voltar, a entrada morta sai junto", async () => {
    vista();
    const [baixo] = await abrir(2);
    baixo();
    await esperar();
    await voltar();
    expect(h.i).toBe(1);
  });

  it("trocar de vista logo depois espera o histórico ficar livre", async () => {
    vista();
    const s = await abrir(2);
    s.forEach((f) => f());
    let em = -1;
    camadas.quandoHistoricoLivre(() => { em = h.i; });
    await esperar();
    expect(em).toBe(1);
  });

  it("uma janela que continua aberta não perde a entrada dela", async () => {
    vista();
    const s = await abrir(3);
    s[2]();
    await esperar();
    expect(h.i).toBe(3);
    expect(camadas.camadasNoVoltar()).toBe(2);
  });
});
