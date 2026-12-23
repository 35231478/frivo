// @vitest-environment happy-dom
/**
 * O Meu dia pedido junto com a página (velocidade, 23/12 — lib/tecnico/dia-adiantado).
 * O que não pode acontecer: a página guardada no aparelho, ou a tela, mostrar o dia de ontem ou o de outra pessoa.
 */
import "fake-indexeddb/auto";
import { IDBFactory } from "fake-indexeddb";
import { readFileSync } from "node:fs";
import path from "node:path";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { chaveDiaBR } from "@/lib/fuso";
import { CHAVE_DIA_NO_APARELHO, anotarDiaGuardado, primeiraListaDoDia, scriptDoDia } from "@/lib/tecnico/dia-adiantado";
import { BancoTecnico } from "@/lib/tecnico/offline/banco";
import { MotorSync } from "@/lib/tecnico/offline/motor";
import { CABECALHO_ANTES, baixarMeuDia } from "@/lib/tecnico/saiu-do-dia";
import { avisoDaConexao } from "@/components/tecnico/inicio-dia";

vi.mock("next-auth/react", () => ({ signOut: vi.fn(), useSession: () => ({ data: null, update: vi.fn() }) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }), usePathname: () => "/tecnico", useSearchParams: () => new URLSearchParams() }));

const RAIZ = path.resolve(__dirname, "../..");
const HOJE = () => chaveDiaBR(new Date());
const ONTEM = () => chaveDiaBR(new Date(Date.now() - 86_400_000));

const cartao = (id: string, cliente: string, dia = HOJE()) => ({
  atividadeId: id, osId: `os-${id}`, osNumero: `OS-${id}`, titulo: "Preventiva", tipoOs: { nome: "Preventiva", cor: "#0EA5E9" }, status: "AGENDADA", prioridade: "NORMAL",
  dataAgendada: `${dia}T11:30:00.000Z`, dia, hora: "08:30", duracaoMin: 60, cliente, telefone: null, unidade: "Matriz", endereco: "Rua A, 1", rota: null, descricao: "",
  equipamentos: 0, atendidos: 0, adicionais: 0,
});
const lista = (usuarioId: string, clientes: string[], dia = HOJE()) =>
  ({ usuarioId, tecnico: { id: `t-${usuarioId}`, nome: usuarioId }, dia, atividades: clientes.map((c, i) => cartao(`${usuarioId}${i}`, c, dia)), anteriores: [], saidas: [], outroAparelho: null });

/** O servidor simulado: quem está com a sessão aberta neste navegador, e o que ele responde */
let sessao = "uA";
let clientes: Record<string, string[]> = {};
let online = true;
let segurar: Promise<void> | null = null;
let pedidos: { url: string; antes: string | null }[] = [];
const servidor = vi.fn(async (url: string, init?: RequestInit) => {
  if (!online) throw new TypeError("Failed to fetch");
  const json = (c: unknown, status = 200) => new Response(JSON.stringify(c), { status, headers: { "content-type": "application/json" } });
  if (url !== "/api/tecnico/meu-dia") return json({}, 404);
  pedidos.push({ url, antes: new Headers(init?.headers).get(CABECALHO_ANTES) });
  const r = lista(sessao, clientes[sessao] ?? []);
  if (segurar) await segurar;
  return json(r);
});

const bancos: BancoTecnico[] = [];
async function aparelho(usuarioId: string) {
  const banco = await BancoTecnico.abrir(usuarioId);
  bancos.push(banco);
  return new MotorSync(banco, { fetch: servidor as unknown as typeof fetch, online: () => online, usuarioId });
}
/** O HTML chegou: o script da página roda antes do React */
const chegouPagina = (usuarioId: string) => { new Function("fetch", scriptDoDia(usuarioId))(servidor); };

beforeEach(() => {
  (globalThis as any).indexedDB = new IDBFactory();
  window.localStorage.clear();
  delete window.__frivoDia;
  window.history.replaceState(null, "", "/tecnico");
  sessao = "uA"; clientes = { uA: ["Padaria da Ana"], uB: ["Escola do Beto"] }; online = true; segurar = null; pedidos = [];
  servidor.mockClear();
});
afterEach(() => { vi.restoreAllMocks(); for (const b of bancos.splice(0)) b.fechar(); });

describe("o script da página", () => {
  it("pede a lista uma vez; com a de hoje DESTE login já no aparelho, não pede", () => {
    chegouPagina("uA");
    expect(pedidos).toHaveLength(1);
    delete window.__frivoDia;
    anotarDiaGuardado("uA", HOJE());
    chegouPagina("uA");
    expect(pedidos).toHaveLength(1);
    expect(window.__frivoDia).toBeUndefined();
  });
  it("a guardada de ontem ou de outra pessoa não conta: pede", () => {
    anotarDiaGuardado("uA", ONTEM());
    chegouPagina("uA");
    anotarDiaGuardado("uB", HOJE());
    chegouPagina("uA");
    expect(pedidos).toHaveLength(2);
  });
  it("sem internet, ou aberto em outra tela do app: não pede", () => {
    vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    chegouPagina("uA");
    vi.restoreAllMocks();
    window.history.replaceState(null, "", "/tecnico?ver=agenda");
    chegouPagina("uA");
    expect(pedidos).toHaveLength(0);
  });
  it("o dia é o de Brasília em qualquer hora do relógio (o mesmo de chaveDiaBR)", () => {
    vi.useFakeTimers();
    try {
      for (const h of ["2026-12-23T02:59:59.000Z", "2026-12-23T03:00:00.000Z", "2027-01-01T01:00:00.000Z"]) {
        vi.setSystemTime(new Date(h));
        delete window.__frivoDia;
        const n = pedidos.length;
        anotarDiaGuardado("uA", chaveDiaBR(new Date(h)));
        chegouPagina("uA");
        expect(pedidos, h).toHaveLength(n);
      }
    } finally { vi.useRealTimers(); }
  });
  it("a página guardada no aparelho leva só o pedido, nunca a lista (nem o marcador leva dado de OS)", async () => {
    const pagina = readFileSync(path.join(RAIZ, "app/tecnico/page.tsx"), "utf8");
    expect(pagina).toContain("scriptDoDia(u.id)");
    expect(pagina).not.toMatch(/tecnico\/dia"|meuDia\(/);
    expect(scriptDoDia("</script><x>")).not.toContain("</script>");
    anotarDiaGuardado("uA", HOJE());
    expect(localStorage.getItem(CHAVE_DIA_NO_APARELHO)).toBe(`uA:${HOJE()}`);
  });
});

describe("a primeira lista que aparece", () => {
  it("a guardada de hoje; sem ela, a adiantada (que já fica guardada, e só vale uma vez)", async () => {
    const m = await aparelho("uA");
    chegouPagina("uA");
    const a = await primeiraListaDoDia<ReturnType<typeof lista>>(m, "uA", HOJE());
    expect(a).toMatchObject({ doAparelho: false, dados: { usuarioId: "uA" } });
    expect(window.__frivoDia).toBeUndefined();
    const b = await primeiraListaDoDia<ReturnType<typeof lista>>(m, "uA", HOJE());
    expect(b).toMatchObject({ doAparelho: true, dados: { usuarioId: "uA" } });
  });
  it("a guardada de ontem não aparece como a de hoje", async () => {
    const m = await aparelho("uA");
    await m.banco.gravar("meuDia", { dados: lista("uA", ["Cliente de ontem"], ONTEM()), baixadoEm: Date.now() - 86_400_000 });
    expect(await primeiraListaDoDia(m, "uA", HOJE())).toBeNull();
  });
  it("troca de técnico: página guardada da Ana, sessão do Beto — a resposta é dele e não entra na tela nem no banco dela", async () => {
    const m = await aparelho("uA");
    sessao = "uB";
    chegouPagina("uA");
    expect(await primeiraListaDoDia(m, "uA", HOJE())).toBeNull();
    const abrirADeQuemEntrou = vi.fn();
    m.aoTrocarDeDono = abrirADeQuemEntrou;
    const x = await baixarMeuDia<ReturnType<typeof lista>>(m, HOJE);
    expect(abrirADeQuemEntrou).toHaveBeenCalledTimes(1);
    expect(x).toMatchObject({ dados: null, doAparelho: true });
    expect(await m.banco.ler("meuDia")).toBeFalsy();
    expect(m.atual.situacao).toBe("sessao");
  });
  it("a adiantada que chega depois de uma mais nova não passa por cima dela", async () => {
    const m = await aparelho("uA");
    let soltar!: () => void;
    segurar = new Promise((ok) => { soltar = ok; });
    chegouPagina("uA");
    const espera = primeiraListaDoDia<ReturnType<typeof lista>>(m, "uA", HOJE());
    await new Promise((ok) => setTimeout(ok, 10));
    await m.banco.gravar("meuDia", { dados: lista("uA", ["Lista mais nova"]), baixadoEm: Date.now() + 1 });
    soltar();
    expect((await espera)!.dados.atividades[0].cliente).toBe("Lista mais nova");
    expect((await m.banco.ler<any>("meuDia")).dados.atividades[0].cliente).toBe("Lista mais nova");
  });
});

describe("o aviso com a hora", () => {
  const ok = { situacao: "sincronizado" as const, pendentes: 0, erros: 0, recusaEnvio: null };
  const agora = Date.parse("2026-12-23T12:00:00.000Z");
  it("enquanto a nova vem, nenhum aviso; sem internet com a de ontem, diz o dia e a hora", () => {
    const deHoje = { baixadoEm: agora - 60_000, doAparelho: true, dados: {} };
    expect(avisoDaConexao(ok, { ...deHoje, conferindo: true }, agora)).toBeNull();
    expect(avisoDaConexao(ok, deHoje, agora)?.texto).toBe("Não foi possível atualizar. Lista das 08:59.");
    const deOntem = { baixadoEm: Date.parse("2026-12-22T21:02:00.000Z"), doAparelho: true, dados: {} };
    expect(avisoDaConexao({ ...ok, situacao: "offline" }, deOntem, agora)?.texto).toBe("Sem internet. Lista guardada em 22/12 às 18:02.");
    expect(avisoDaConexao(ok, deOntem, agora)?.texto).toBe("Não foi possível atualizar. Lista de 22/12, 18:02.");
  });
});

describe("a tela", () => {
  let root: Root | undefined; let caixa: HTMLDivElement;
  beforeAll(async () => { await Promise.all([import("@/components/tecnico/contexto"), import("@/components/tecnico/meu-dia")]); }, 120_000);
  afterEach(() => { if (root) act(() => root!.unmount()); caixa?.remove(); root = undefined; });
  const passo = () => act(async () => { await new Promise((ok) => setTimeout(ok, 5)); });
  const ate = async (cond: () => boolean, msg: string) => { for (let i = 0; i < 120; i++) { if (cond()) return; await passo(); } throw new Error(`não aconteceu: ${msg}`); };
  const texto = () => caixa.textContent ?? "";
  const cartoes = () => caixa.querySelectorAll("[data-cartao]").length;
  async function abrir(usuarioId: string, motor: MotorSync) {
    const { ProvedorTecnico } = await import("@/components/tecnico/contexto");
    const { MeuDia } = await import("@/components/tecnico/meu-dia");
    const usuario = { id: usuarioId, nome: usuarioId, email: `${usuarioId}@x.exemplo`, empresaNome: "X", podeGravar: true };
    caixa = document.createElement("div");
    document.body.appendChild(caixa);
    root = createRoot(caixa);
    await act(async () => { root!.render(createElement(ProvedorTecnico, { usuario, motorPronto: motor, children: createElement(MeuDia) } as any)); });
  }

  it("segunda abertura: a guardada aparece antes da resposta, sem aviso, e a nova entra sem voltar ao esqueleto", async () => {
    const m = await aparelho("uA");
    await baixarMeuDia(m, HOJE);
    clientes.uA = ["Padaria da Ana", "Hotel Novo"];
    let soltar!: () => void;
    segurar = new Promise((ok) => { soltar = ok; });
    await abrir("uA", m);
    await ate(() => cartoes() === 1, "a guardada na tela");
    expect(caixa.querySelector("[data-aviso-conexao]")).toBeNull();
    // o pedido de sempre leva o "antes" (a faixa "Saiu do seu dia" continua valendo)
    expect(pedidos.at(-1)!.antes).toBe("uA0");
    let sumiu = false;
    const olho = new MutationObserver(() => { if (!cartoes()) sumiu = true; });
    olho.observe(caixa, { childList: true, subtree: true });
    soltar();
    await ate(() => cartoes() === 2, "a nova na tela");
    olho.disconnect();
    expect(sumiu).toBe(false);
    expect(localStorage.getItem(CHAVE_DIA_NO_APARELHO)).toBe(`uA:${HOJE()}`);
  });

  it("primeira abertura: a adiantada aparece antes de o pedido de sempre voltar", async () => {
    const m = await aparelho("uA");
    chegouPagina("uA");
    segurar = new Promise(() => { /* o pedido de sempre nunca volta neste teste */ });
    await abrir("uA", m);
    await ate(() => cartoes() === 1, "a adiantada na tela");
    expect(texto()).toContain("Padaria da Ana");
  });

  it("virada do dia: com internet, a lista de ontem não aparece enquanto a de hoje não chega", async () => {
    const m = await aparelho("uA");
    await m.banco.gravar("meuDia", { dados: lista("uA", ["Cliente de ontem"], ONTEM()), baixadoEm: Date.now() - 86_400_000 });
    anotarDiaGuardado("uA", ONTEM());
    let soltar!: () => void;
    segurar = new Promise((ok) => { soltar = ok; });
    chegouPagina("uA");
    await abrir("uA", m);
    for (let i = 0; i < 20; i++) { await passo(); expect(texto()).not.toContain("Cliente de ontem"); }
    soltar();
    await ate(() => texto().includes("Padaria da Ana"), "a de hoje");
  });

  it("virada do dia sem internet: vale a guardada, com o dia e a hora dela", async () => {
    const m = await aparelho("uA");
    const em = Date.now() - 86_400_000;
    await m.banco.gravar("meuDia", { dados: lista("uA", ["Cliente de ontem"], ONTEM()), baixadoEm: em });
    online = false;
    vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    chegouPagina("uA");
    await abrir("uA", m);
    await ate(() => texto().includes("Cliente de ontem"), "a guardada");
    await ate(() => !!caixa.querySelector("[data-aviso-conexao=sem-internet]"), "o aviso");
    expect(caixa.querySelector("[data-aviso-conexao]")!.textContent).toContain(`Lista guardada em ${ONTEM().split("-").slice(1).reverse().join("/")} às `);
  });

  it("dois técnicos no mesmo aparelho: o segundo nunca vê a lista do primeiro", async () => {
    await baixarMeuDia(await aparelho("uA"), HOJE);
    anotarDiaGuardado("uA", HOJE());
    sessao = "uB";
    chegouPagina("uB");
    const visto: string[] = [];
    const mB = await aparelho("uB");
    await abrir("uB", mB);
    await ate(() => { visto.push(texto()); return texto().includes("Escola do Beto"); }, "a do Beto");
    expect(visto.join(" ")).not.toContain("Padaria da Ana");
  });
});
