// @vitest-environment happy-dom
/**
 * FOTOS DO VEÍCULO PELO APP ("Pedir fotos ao responsável") — as regras puras e as telas, sem banco:
 *  - os ângulos do pedido, a substituição no cadastro (só os enviados; MAX_FOTOS_VEICULO), os textos e o motivo do
 *    botão apagado;
 *  - a op `fotosVeiculo` na fila: o esquema, não trava e não espera nada (as listas exatas), o rótulo no Perfil;
 *  - o Meu dia: a faixa "Fotos do veículo <placa>" com a câmera de 4 passos (Frente, Traseira, Lateral esquerda,
 *    Lateral direita), as fotos na fila (sem sinal também), a faixa some depois e volta com o motivo se recusada;
 *  - o checklist do veículo: o passo "Fotos do veículo" no fim, as fotos vão para a fila com o checklist;
 *  - o escritório: o botão (apagado com o motivo no ⓘ), a linha do pedido aberto e "Cancelar pedido".
 */
import "fake-indexeddb/auto";
import { IDBFactory } from "fake-indexeddb";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { BancoTecnico } from "@/lib/tecnico/offline/banco";
import { MotorSync, travaAtividade } from "@/lib/tecnico/offline/motor";
import { NAO_ESPERAM, NAO_TRAVAM, esperaRecusada } from "@/lib/tecnico/offline/trava";
import { operacaoSchema } from "@/lib/tecnico/sync";
import { CONFIG_APP_PADRAO } from "@/lib/tecnico/config-app";
import { MAX_FOTOS_VEICULO } from "@/lib/veiculo-fotos";
import {
  CHAVE_ENVIADOS, MOTIVO_INATIVO, MOTIVO_SEM_RESPONSAVEL, angulosDoPedido, comEnviados, fotosVeiculoSchema, motivoSemPedir, passosDoPedido,
  situacaoDoCartao, substituirAngulos, textoAngulos, textoPedidoAberto, textoPedidoAtendido, type PedidoFotosApp,
} from "@/lib/veiculos/pedido-fotos";
import type { OperacaoFila } from "@/lib/tecnico/offline/tipos";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("next-auth/react", () => ({ signOut: vi.fn(), useSession: () => ({ data: null, update: vi.fn() }) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }), usePathname: () => "/tecnico", useSearchParams: () => new URLSearchParams() }));
vi.mock("@/components/os/scanner-qr", () => ({ ScannerQR: () => null }));
// A câmera do app como está (outro trabalho mexe no disparo): aqui, uma câmera falsa que mostra os passos que recebeu
vi.mock("@/components/tecnico/camera-sequencia", async (original) => {
  const real = await original<typeof import("@/components/tecnico/camera-sequencia")>();
  const { createElement: h } = await import("react");
  const FOTO = "data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD";
  return {
    ...real,
    CameraSequencia: ({ passos, titulo, onFechar }: { passos: { chave: string; rotulo: string; onFoto: (d: string) => unknown }[]; titulo: string; onFechar: (c: boolean) => void }) =>
      h("div", { "data-camera-falsa": titulo, "data-passos": passos.map((p) => p.rotulo).join("|") },
        ...passos.map((p) => h("button", { key: p.chave, type: "button", "data-foto-falsa": p.chave, onClick: () => p.onFoto(`${FOTO}${p.chave}`) }, p.rotulo)),
        h("button", { key: "fechar", type: "button", "data-fechar-falsa": "", onClick: () => onFechar(true) }, "Fechar")),
  };
});

const FOTO = "data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD";
const QUATRO = ["FRENTE", "TRASEIRA", "LATERAL_ESQUERDA", "LATERAL_DIREITA"];

describe("regras puras", () => {
  it("os ângulos do pedido: só os 4 conhecidos, na ordem do cadastro, sem repetir; vazio = os 4", () => {
    expect(angulosDoPedido([])).toEqual(QUATRO);
    expect(angulosDoPedido(null)).toEqual(QUATRO);
    expect(angulosDoPedido(["LATERAL_DIREITA", "FRENTE", "FRENTE", "OUTRO", "x", 3])).toEqual(["FRENTE", "LATERAL_DIREITA"]);
    expect(passosDoPedido(QUATRO as any).map((p) => p.rotulo)).toEqual(["Frente", "Traseira", "Lateral esquerda", "Lateral direita"]);
  });

  it("substitui no cadastro só os ângulos enviados; os outros e os \"Outros\" ficam; Frente é a capa", () => {
    const r = substituirAngulos(["f", "t", "o1"], ["FRENTE", "TRASEIRA", "OUTRO"], [{ angulo: "TRASEIRA", dataUrl: "T2" }, { angulo: "LATERAL_DIREITA", dataUrl: "LD" }]);
    expect(r).toEqual({ fotos: ["f", "T2", "LD", "o1"], fotosRotulos: ["FRENTE", "TRASEIRA", "LATERAL_DIREITA", "OUTRO"] });
    // veículo antigo sem rótulos: as fotos viram "Outros" e a Frente nova é a capa
    expect(substituirAngulos(["a", "b"], [], [{ angulo: "FRENTE", dataUrl: "F" }])).toEqual({ fotos: ["F", "a", "b"], fotosRotulos: ["FRENTE", "OUTRO", "OUTRO"] });
    // nunca passa de MAX_FOTOS_VEICULO (o que sobra são "Outros" do fim)
    const cheio = substituirAngulos(Array.from({ length: 8 }, (_, i) => `o${i}`), [], QUATRO.map((a) => ({ angulo: a as any, dataUrl: a })));
    expect(cheio.fotos).toHaveLength(MAX_FOTOS_VEICULO);
    expect(cheio.fotos.slice(0, 5)).toEqual([...QUATRO, "o0"]);
  });

  it("os textos: ângulos, a linha do pedido aberto e do atendido; o motivo do botão apagado", () => {
    expect(textoAngulos(QUATRO as any)).toBe("Frente, traseira e laterais");
    expect(textoAngulos(["FRENTE"])).toBe("Frente");
    expect(textoAngulos(["TRASEIRA", "FRENTE", "LATERAL_DIREITA"])).toBe("Frente, traseira e lateral direita");
    expect(textoPedidoAberto("João", "2026-12-07T15:00:00.000Z")).toBe("Fotos pedidas a João em 07/12");
    expect(textoPedidoAtendido("João", "2026-12-08T02:00:00.000Z")).toBe("Fotos recebidas de João em 07/12"); // 23h de Brasília
    expect(motivoSemPedir({ responsavelId: null })).toBe(MOTIVO_SEM_RESPONSAVEL);
    expect(MOTIVO_SEM_RESPONSAVEL).toBe("Sem responsável no veículo");
    expect(motivoSemPedir({ responsavelId: "t1", status: "INATIVO" })).toBe(MOTIVO_INATIVO);
    expect(motivoSemPedir({ responsavelId: "t1", status: "ATIVO" })).toBeNull();
  });

  it("o envio do aparelho: 1 a 4 fotos, ângulo conhecido, sem repetir o lado", () => {
    const ok = { pedidoId: "p1", clientId: "c1", fotos: [{ angulo: "FRENTE", dataUrl: FOTO }] };
    expect(fotosVeiculoSchema.safeParse(ok).success).toBe(true);
    expect(fotosVeiculoSchema.safeParse({ ...ok, fotos: [] }).success).toBe(false);
    expect(fotosVeiculoSchema.safeParse({ ...ok, fotos: [{ angulo: "OUTRO", dataUrl: FOTO }] }).success).toBe(false);
    expect(fotosVeiculoSchema.safeParse({ ...ok, fotos: [{ angulo: "FRENTE", dataUrl: FOTO }, { angulo: "FRENTE", dataUrl: FOTO }] }).success).toBe(false);
    expect(operacaoSchema.safeParse({ id: crypto.randomUUID(), tipo: "fotosVeiculo", atividadeId: "sem-os", dados: ok }).success).toBe(true);
  });

  it("a faixa do Meu dia: some com a op na fila (ou já subida), volta com o motivo se recusada", () => {
    const op = (estado: string, seq = 1) => ({ tipo: "fotosVeiculo", estado, seq, dados: { pedidoId: "p1" } });
    expect(situacaoDoCartao([], "p1")).toBe("mostrar");
    expect(situacaoDoCartao([op("pendente")], "p1")).toBe("some");
    expect(situacaoDoCartao([op("enviada")], "p1")).toBe("some");
    expect(situacaoDoCartao([op("erro")], "p1")).toBe("recusado");
    expect(situacaoDoCartao([op("erro", 1), op("pendente", 2)], "p1")).toBe("some"); // tirou de novo
    expect(situacaoDoCartao([op("pendente")], "p2")).toBe("mostrar");
    expect(situacaoDoCartao([], "p1", ["p1"])).toBe("some");
    expect(comEnviados(Array.from({ length: 25 }, (_, i) => `x${i}`), ["p1"])).toHaveLength(20);
    expect(comEnviados(["a"], ["b", "a"])).toEqual(["b", "a"]);
  });
});

describe("a op na fila: não trava nada e não espera nada", () => {
  it("as listas exatas", () => {
    expect([...NAO_ESPERAM].sort()).toEqual(["comentario", "formularioAtividade", "fotosVeiculo"]);
    expect(NAO_TRAVAM.has("fotosVeiculo")).toBe(true);
    expect(travaAtividade({ estado: "erro", tipo: "fotosVeiculo" })).toBe(false);
    expect(esperaRecusada("fotosVeiculo")).toBe(false);
    expect(esperaRecusada("despesa")).toBe(true); // o resto como estava
  });

  it("o rótulo no Perfil: \"Fotos do veículo — sem OS\"", async () => {
    const { gravacaoRecusada } = await import("@/components/tecnico/perfil");
    const o = { tipo: "fotosVeiculo", atividadeId: "sem-os", estado: "erro", erro: "O escritório cancelou este pedido de fotos.", dados: { pedidoId: "p1", clientId: "c", fotos: [] } } as unknown as OperacaoFila;
    expect(gravacaoRecusada(o, {})).toEqual({ titulo: "Fotos do veículo — sem OS", motivo: "O escritório cancelou este pedido de fotos." });
  });
});

/* ───────── telas ───────── */
const PEDIDO: PedidoFotosApp = { id: "p1", veiculoId: "v1", placa: "ABC1D23", modelo: "Strada", angulos: QUATRO as any, pedidoEm: "2026-11-12T12:00:00.000Z" };
let online = true;
let pedidos: PedidoFotosApp[] = [PEDIDO];
let respostaSync: (o: any) => unknown = (o) => ({ id: o.id, ok: true, status: 200, dados: {} });
const enviadas: any[] = [];
const fetchFalso = vi.fn(async (url: string, init?: RequestInit) => {
  if (!online) throw new TypeError("Failed to fetch");
  const json = (c: unknown, status = 200) => new Response(JSON.stringify(c), { status, headers: { "content-type": "application/json" } });
  if (url === "/api/tecnico/meu-dia") return json({ tecnico: { id: "t1", nome: "João" }, dia: "2026-11-12", atividades: [], anteriores: [], pedidosFotos: pedidos });
  if (url === "/api/tecnico/sync") {
    const ops = JSON.parse(String(init!.body)).operacoes;
    enviadas.push(...ops);
    return json({ resultados: ops.map((o: any) => respostaSync(o)) });
  }
  return json({}, 404);
});

let root: Root | undefined; let caixa: HTMLDivElement; let banco: BancoTecnico; let motor: MotorSync;
beforeAll(async () => {
  await Promise.all([import("@/components/tecnico/contexto"), import("@/components/tecnico/meu-dia"), import("@/components/tecnico/porteiro"), import("@/components/ui/avisos"), import("@/components/veiculos/pedir-fotos-veiculo")]);
}, 120_000);
beforeEach(async () => {
  (globalThis as any).indexedDB = new IDBFactory();
  online = true; pedidos = [PEDIDO]; enviadas.length = 0; respostaSync = (o) => ({ id: o.id, ok: true, status: 200, dados: {} });
  fetchFalso.mockClear();
  vi.stubGlobal("fetch", fetchFalso);
  Object.defineProperty(window.navigator, "onLine", { configurable: true, get: () => online });
  banco = await BancoTecnico.abrir("uT");
  motor = new MotorSync(banco, { fetch: fetchFalso as unknown as typeof fetch, online: () => online, agora: () => Date.now() });
});
afterEach(() => {
  if (root) act(() => root!.unmount());
  root = undefined; caixa?.remove(); document.body.innerHTML = "";
  banco.fechar(); vi.unstubAllGlobals();
});

const USUARIO = { id: "uT", nome: "João", email: "joao@x.com", empresaNome: "Clima", podeGravar: true };
const esperar = async (n = 8) => { for (let i = 0; i < n; i++) await act(async () => { await new Promise((r) => setTimeout(r, 5)); }); };
async function esperarAte(cond: () => boolean, msg = "condição") {
  for (let i = 0; i < 150; i++) { if (cond()) return; await esperar(1); }
  throw new Error(`não aconteceu: ${msg}`);
}
const $ = (sel: string) => document.body.querySelector(sel) as HTMLElement | null;
const $$ = (sel: string) => [...document.body.querySelectorAll(sel)] as HTMLElement[];
const texto = (el: Element | null = document.body) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const clicar = async (el: Element | null | undefined) => { expect(el).toBeTruthy(); await act(async () => { (el as HTMLElement).click(); }); await esperar(); };
const fotosNaFila = async () => (await banco.fila()).filter((o) => o.tipo === "fotosVeiculo");

async function montar(filho: React.ReactElement) {
  const { ProvedorTecnico } = await import("@/components/tecnico/contexto");
  const { Avisos } = await import("@/components/ui/avisos");
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => { root!.render(createElement(ProvedorTecnico, { usuario: USUARIO, config: CONFIG_APP_PADRAO, motorPronto: motor, children: [createElement(Avisos, { key: "a" }), createElement("div", { key: "f" }, filho)] })); });
  await esperar();
}
async function abrirMeuDia() {
  const { MeuDia } = await import("@/components/tecnico/meu-dia");
  await montar(createElement(MeuDia));
  await esperarAte(() => !!$("[data-vista='dia']") && !$("[data-carregando]"), "Meu dia");
  await esperar();
}

describe("Meu dia: a faixa \"Fotos do veículo\"", () => {
  it("a faixa com a placa e os ângulos; a câmera com os 4 passos; as fotos vão para a fila sem OS e a faixa some", async () => {
    online = false; // sem sinal: as fotos ficam no aparelho
    await abrirMeuDia();
    // sem sinal o dia não baixa: abre com sinal para guardar a lista e segue sem sinal
    online = true;
    await act(async () => { await motor.baixarLista("meuDia", "/api/tecnico/meu-dia"); });
    act(() => root!.unmount()); caixa.remove(); document.body.innerHTML = "";
    online = false;
    await abrirMeuDia();
    const faixa = $("[data-fotos-veiculo='p1']");
    expect(texto(faixa?.querySelector("[data-fotos-veiculo-titulo]") ?? null)).toBe("Fotos do veículo ABC1D23");
    expect(texto(faixa?.querySelector("[data-fotos-veiculo-angulos]") ?? null)).toBe("Frente, traseira e laterais");
    await clicar(faixa?.querySelector("[data-fotografar-veiculo]"));
    expect($("[data-camera-falsa]")?.getAttribute("data-passos")).toBe("Frente|Traseira|Lateral esquerda|Lateral direita");
    expect($("[data-camera-falsa]")?.getAttribute("data-camera-falsa")).toBe("Fotos do veículo ABC1D23");
    for (const a of QUATRO) await clicar($(`[data-foto-falsa='${a}']`));
    await clicar($("[data-fechar-falsa]"));
    await esperarAte(() => !$("[data-fotos-veiculo='p1']"), "a faixa sumir");
    const [op] = await fotosNaFila();
    expect(op).toMatchObject({ atividadeId: "sem-os", estado: "pendente", dados: { pedidoId: "p1" } });
    expect(op.tipo === "fotosVeiculo" && op.dados.fotos.map((f) => f.angulo)).toEqual(QUATRO);
    expect(enviadas).toHaveLength(0);
    // o sinal volta: sobe, sai da fila (as fotos são pesadas) e o aparelho lembra o pedido atendido
    online = true;
    await act(async () => { await motor.sincronizar(true); });
    expect(enviadas.map((o) => o.tipo)).toEqual(["fotosVeiculo"]);
    expect(await fotosNaFila()).toEqual([]);
    expect(await banco.ler<string[]>(CHAVE_ENVIADOS)).toEqual(["p1"]);
    // a lista do dia ainda traz o pedido (o servidor não foi lido de novo): a faixa não volta
    act(() => root!.unmount()); caixa.remove(); document.body.innerHTML = "";
    await abrirMeuDia();
    expect($("[data-fotos-veiculo]")).toBeNull();
  });

  it("fechar a câmera no meio: só as fotos tiradas sobem; nenhuma foto, nada na fila", async () => {
    await abrirMeuDia();
    await clicar($("[data-fotografar-veiculo]"));
    await clicar($("[data-fechar-falsa]"));
    expect(await fotosNaFila()).toEqual([]);
    expect($("[data-fotos-veiculo='p1']")).not.toBeNull();
    online = false;
    await clicar($("[data-fotografar-veiculo]"));
    await clicar($("[data-foto-falsa='TRASEIRA']"));
    await clicar($("[data-fechar-falsa]"));
    const [op] = await fotosNaFila();
    expect(op.tipo === "fotosVeiculo" && op.dados.fotos.map((f) => f.angulo)).toEqual(["TRASEIRA"]);
  });

  it("recusada (o escritório cancelou): a faixa volta com o motivo curto e não trava nada", async () => {
    respostaSync = (o) => ({ id: o.id, ok: false, status: 409, erro: "O escritório cancelou este pedido de fotos." });
    await abrirMeuDia();
    await clicar($("[data-fotografar-veiculo]"));
    await clicar($("[data-foto-falsa='FRENTE']"));
    await clicar($("[data-fechar-falsa]"));
    await act(async () => { await motor.sincronizar(true); });
    await esperarAte(() => !!$("[data-fotos-veiculo-erro]"), "o motivo na faixa");
    expect(texto($("[data-fotos-veiculo-erro]"))).toBe("O escritório cancelou este pedido de fotos.");
    expect((await fotosNaFila())[0].estado).toBe("erro");
    expect(motor.atual.erros).toBe(1);
  });

  it("sem pedido (a empresa não usa, ou ninguém pediu): nada aparece", async () => {
    pedidos = [];
    await abrirMeuDia();
    expect($("[data-fotos-veiculo-dia]")).toBeNull();
    expect(texto($("[data-vista='dia']"))).not.toContain("Fotos do veículo");
  });
});

describe("checklist do veículo: o passo \"Fotos do veículo\"", () => {
  const RESUMO = {
    dias: [0, 1, 2, 3, 4, 5, 6], diaServidor: "2026-11-12", veiculo: { id: "v1", placa: "ABC1D23", modelo: "Strada" },
    modelo: { id: "tpl", nome: "Diário", itens: [{ id: "i1", categoria: "Pneus", descricao: "Calibragem", tipo: "OK_NOK", opcoes: ["OK", "NOK"], obrigatorio: false, ordem: 0 }] },
    registro: null,
  };
  const porteiro = () => ({
    aberto: true, carregando: false, hoje: "2026-11-12", situacaoHoje: null, erro: null, pendentes: 0, dispensarErro: () => {},
    registrar: vi.fn(async () => {}), reabrir: () => {}, fechar: () => {}, feitoHoje: null, corrigindo: false, corrigir: () => {},
  });

  it("é o último passo (depois dos itens); as fotos vão para a fila junto com o checklist", async () => {
    const { PorteiroChecklist } = await import("@/components/tecnico/porteiro");
    const p = porteiro();
    online = false; // sem sinal: as fotos ficam na fila do aparelho (com sinal subiriam na hora)
    await montar(createElement(PorteiroChecklist, { resumo: { ...RESUMO, fotosPedidas: { pedidoId: "p1", angulos: QUATRO as any } }, porteiro: p as any }));
    const passo = $("[data-passo-fotos-veiculo]");
    expect(passo).not.toBeNull();
    expect(texto(passo?.querySelector("h2") ?? null)).toBe("Fotos do veículo");
    // depois dos itens do checklist, antes da observação e do Enviar
    const ordem = $$("[data-passo-fotos-veiculo], [data-porteiro-observacao]");
    expect(ordem[0].hasAttribute("data-passo-fotos-veiculo")).toBe(true);
    expect($$("[data-angulo-veiculo]").map((b) => b.getAttribute("data-angulo-veiculo"))).toEqual(QUATRO);
    await clicar(passo?.querySelector("[data-fotografar-veiculo]"));
    expect($("[data-camera-falsa]")?.getAttribute("data-passos")).toBe("Frente|Traseira|Lateral esquerda|Lateral direita");
    await clicar($("[data-foto-falsa='FRENTE']"));
    await clicar($("[data-foto-falsa='LATERAL_DIREITA']"));
    await clicar($("[data-fechar-falsa]"));
    expect($$("[data-angulo-veiculo][data-com-foto]").map((b) => b.getAttribute("data-angulo-veiculo"))).toEqual(["FRENTE", "LATERAL_DIREITA"]);
    // um ângulo de novo: a câmera só dele
    await clicar($("[data-angulo-veiculo='TRASEIRA']"));
    expect($("[data-camera-falsa]")?.getAttribute("data-passos")).toBe("Traseira");
    await clicar($("[data-foto-falsa='TRASEIRA']"));
    await clicar($("[data-fechar-falsa]"));
    expect(await fotosNaFila()).toEqual([]); // nada sobe antes de enviar o checklist
    await clicar($("[data-porteiro-enviar]"));
    await esperarAte(() => p.registrar.mock.calls.length === 1, "o checklist");
    await esperar();
    const [op] = await fotosNaFila();
    expect(op.tipo === "fotosVeiculo" && op.dados).toMatchObject({ pedidoId: "p1", fotos: [{ angulo: "FRENTE" }, { angulo: "TRASEIRA" }, { angulo: "LATERAL_DIREITA" }] });
  });

  it("pular o passo não trava o checklist; sem pedido, o passo não existe", async () => {
    const { PorteiroChecklist } = await import("@/components/tecnico/porteiro");
    const p = porteiro();
    await montar(createElement(PorteiroChecklist, { resumo: { ...RESUMO, fotosPedidas: { pedidoId: "p1", angulos: QUATRO as any } }, porteiro: p as any }));
    await clicar($("[data-porteiro-enviar]"));
    await esperarAte(() => p.registrar.mock.calls.length === 1, "o checklist");
    expect(await fotosNaFila()).toEqual([]);
    act(() => root!.unmount()); caixa.remove(); document.body.innerHTML = ""; root = undefined;
    await montar(createElement(PorteiroChecklist, { resumo: RESUMO as any, porteiro: porteiro() as any }));
    expect($("[data-passo-fotos-veiculo]")).toBeNull();
  });
});

describe("escritório: \"Pedir fotos ao responsável\"", () => {
  let situacao: any;
  const chamadas: string[] = [];
  const fetchEscritorio = vi.fn(async (url: string, init?: RequestInit) => {
    const metodo = init?.method ?? "GET";
    chamadas.push(`${metodo} ${url}`);
    const json = (c: unknown, status = 200) => new Response(JSON.stringify(c), { status, headers: { "content-type": "application/json" } });
    if (metodo === "POST") { situacao = { ...situacao, aberto: { id: "p1", tecnico: { id: "t1", nome: "Carlos" }, pedidoEm: "2026-12-07T15:00:00.000Z", angulos: QUATRO } }; return json({ novo: true }, 201); }
    if (metodo === "DELETE") { situacao = { ...situacao, aberto: null }; return json({ cancelado: "p1" }); }
    return json(situacao);
  });
  async function montarEscritorio(permissoes: Record<string, string[]>) {
    const { PermissoesProvider } = await import("@/components/providers/permissoes-provider");
    const { PedirFotosVeiculo } = await import("@/components/veiculos/pedir-fotos-veiculo");
    const { Avisos } = await import("@/components/ui/avisos");
    const { montarPermissoes } = await import("@/lib/permissoes");
    vi.stubGlobal("fetch", fetchEscritorio);
    caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
    await act(async () => { root!.render(createElement(PermissoesProvider, { role: "OPERADOR", permissoes: montarPermissoes(permissoes as any), children: [createElement(Avisos, { key: "a" }), createElement(PedirFotosVeiculo, { key: "p", veiculoId: "v1" })] })); });
    await esperar();
  }
  beforeEach(() => { chamadas.length = 0; situacao = { responsavel: { id: "t1", nome: "Carlos" }, status: "ATIVO", motivoSemPedir: null, aberto: null, ultimoAtendido: null }; });

  it("pede, mostra \"Fotos pedidas a Carlos em 07/12\" e cancela (com confirmação)", async () => {
    await montarEscritorio({ veiculos: ["visualizar", "gerenciar"] });
    const botao = $("[data-pedir-fotos]") as HTMLButtonElement;
    expect(texto(botao)).toBe("Pedir fotos ao responsável");
    expect(botao.disabled).toBe(false);
    // 17/12: a linha diz para onde vai o pedido
    expect(texto($("[data-pedido-fotos-explica]"))).toBe("O pedido vai para o app do responsável, e as fotos voltam para este cadastro.");
    await clicar(botao);
    await esperarAte(() => !!$("[data-pedido-fotos-aberto]"), "a linha do pedido");
    expect(chamadas).toContain("POST /api/veiculos/v1/pedido-fotos");
    expect(texto($("[data-pedido-fotos-aberto]"))).toContain("Fotos pedidas a Carlos em 07/12");
    expect($("[data-pedir-fotos]")).toBeNull();
    await clicar($("[data-cancelar-pedido-fotos]"));
    // a confirmação do sistema (Avisos): "Cancelar o pedido de fotos?"
    const confirmar = [...document.body.querySelectorAll("button")].find((b) => /^(Confirmar|Sim|OK)$/i.test(texto(b)));
    await clicar(confirmar);
    await esperarAte(() => !!$("[data-pedir-fotos]"), "o botão de volta");
    expect(chamadas).toContain("DELETE /api/veiculos/v1/pedido-fotos");
  });

  it("sem responsável: o botão apagado com o motivo no ⓘ", async () => {
    situacao = { ...situacao, responsavel: null, motivoSemPedir: "Sem responsável no veículo" };
    await montarEscritorio({ veiculos: ["visualizar", "gerenciar"] });
    expect(($("[data-pedir-fotos]") as HTMLButtonElement).disabled).toBe(true);
    expect(texto($("[data-dica-texto]"))).toBe("Sem responsável no veículo");
    expect($("[data-pedido-fotos-explica]")).toBeNull();
  });

  it("sem a permissão de editar veículo: sem botão; com pedido aberto, só a linha (sem cancelar)", async () => {
    await montarEscritorio({ veiculos: ["visualizar"] });
    expect($("[data-pedir-fotos-veiculo]")).toBeNull();
    act(() => root!.unmount()); caixa.remove(); document.body.innerHTML = ""; root = undefined;
    situacao = { ...situacao, aberto: { id: "p1", tecnico: { id: "t1", nome: "Carlos" }, pedidoEm: "2026-12-07T15:00:00.000Z", angulos: QUATRO } };
    await montarEscritorio({ veiculos: ["visualizar"] });
    expect(texto($("[data-pedido-fotos-aberto]"))).toContain("Fotos pedidas a Carlos em 07/12");
    expect($("[data-cancelar-pedido-fotos]")).toBeNull();
  });
});

describe("17/12: \"Pedir fotos ao responsável\" fica junto do CRLV", () => {
  it("sai da faixa acima das abas e entra na aba Identificação, logo abaixo do cartão do CRLV", async () => {
    const { readFileSync } = await import("node:fs");
    const pagina = readFileSync("app/(dashboard)/veiculos/[id]/editar/page.tsx", "utf8");
    expect(pagina).not.toContain("PedirFotosVeiculo");
    const form = readFileSync("components/forms/veiculo-form.tsx", "utf8");
    const crlv = form.indexOf("<CrlvPorFoto compacto");
    const pedir = form.indexOf("<PedirFotosVeiculo veiculoId={veiculoId}");
    const fotos = form.indexOf('<FormSection title="Fotos do veículo">');
    expect(crlv).toBeGreaterThan(0);
    expect(pedir).toBeGreaterThan(crlv);
    expect(fotos).toBeGreaterThan(pedir);
    // só na edição (o veículo novo ainda não tem id)
    expect(form).toContain("{veiculoId && <PedirFotosVeiculo veiculoId={veiculoId}");
  });
});
