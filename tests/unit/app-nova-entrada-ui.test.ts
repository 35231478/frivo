// @vitest-environment happy-dom
/**
 * App do técnico: 7 dias sem contato com o servidor pedem nova entrada, com aviso a partir do 5º (decisão do Edione,
 * 22/12/2026). A condição dele: nada gravado e não enviado se apaga, e depois da entrada sobe sozinho. Tela, banco do
 * aparelho e motor reais; o servidor é de mentira e guarda o que recebeu.
 */
import "fake-indexeddb/auto";
import { IDBFactory } from "fake-indexeddb";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { BancoTecnico } from "@/lib/tecnico/offline/banco";
import { MotorSync } from "@/lib/tecnico/offline/motor";
import { situacaoContato, textoAvisoContato } from "@/lib/tecnico/offline/contato";
import { esquecerCopiasDoAparelho } from "@/lib/tecnico/offline/esquecer";
import { FilaDiario, armazemDoBanco } from "@/lib/checklist-diario/aparelho";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
const sair = vi.hoisted(() => vi.fn(async () => undefined));
vi.mock("next-auth/react", () => ({ signOut: sair, useSession: () => ({ data: null, update: vi.fn() }) }));
import { ProvedorTecnico, useTecnico } from "@/components/tecnico/contexto";

const DIA = 86_400_000, T0 = Date.parse("2026-12-01T12:00:00Z"), LOGIN1 = T0 - DIA;
const FOTO = `data:image/jpeg;base64,${"A".repeat(4000)}`;
const json = (d: unknown, status = 200) => new Response(JSON.stringify(d), { status, headers: { "content-type": "application/json" } });
const OPS = [
  { tipo: "iniciar", atividadeId: "aA" },
  { tipo: "foto", atividadeId: "aA", equipamentoId: "eqA", dados: { dataUrl: FOTO, itemId: "i1", clientId: "f1" } },
  { tipo: "concluir", atividadeId: "aA", dados: {} },
] as any[];

let online = true, pedidos: string[] = [], recebidas: any[] = [];
const servidor = async (url: string, init?: RequestInit) => {
  if (!online) throw new TypeError("Failed to fetch");
  pedidos.push(url);
  if (url === "/api/tecnico/sync") {
    const { operacoes } = JSON.parse(String(init!.body)); recebidas.push(...operacoes);
    return json({ resultados: operacoes.map((o: any) => ({ id: o.id, ok: true, status: 200 })) });
  }
  if (url === "/api/tecnico/meu-dia") return json({ atividades: [] });
  return json({ erro: "x" }, 404);
};

let root: Root | null = null, caixa: HTMLDivElement;
const esperar = async (n = 6) => { for (let i = 0; i < n; i++) await act(async () => { await new Promise((r) => setTimeout(r, 5)); }); };
const $ = (s: string) => caixa.querySelector(s) as HTMLElement | null;
let motorDaTela: MotorSync | null = null;
function Miolo() { const { motor, estado } = useTecnico(); motorDaTela = motor; return createElement("div", { "data-app": motor ? "pronto" : "" }, estado.contato?.fase ?? "", createElement("p", null, "Cliente Sigiloso")); }
async function abrirApp(entrouEm: number | null) {
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  const usuario = { id: "u1", nome: "João", email: "j@x.test", empresaNome: "Clima", podeGravar: true, entrouEm };
  await act(async () => { root!.render(createElement(ProvedorTecnico, { usuario, children: createElement(Miolo) } as any)); });
  await esperar();
}
async function fecharApp() { await act(async () => root?.unmount()); root = null; caixa?.remove(); }
const noAparelho = async <T,>(ver: (b: BancoTecnico) => Promise<T>) => { const b = await BancoTecnico.abrir("u1"); try { return await ver(b); } finally { b.fechar(); } };
const passar = (dias: number) => vi.setSystemTime(T0 + dias * DIA);

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(T0);
  (globalThis as any).indexedDB = new IDBFactory();
  online = true; pedidos = []; recebidas = []; sair.mockClear();
  vi.stubGlobal("fetch", vi.fn(servidor));
  Object.defineProperty(window.navigator, "onLine", { configurable: true, get: () => online });
});
afterEach(async () => { await fecharApp(); document.body.innerHTML = ""; vi.unstubAllGlobals(); vi.useRealTimers(); });

/** O técnico usa o app com sinal, perde o sinal e grava */
async function usarEGravarSemSinal() {
  await abrirApp(LOGIN1);
  await motorDaTela!.baixarLista("meuDia", "/api/tecnico/meu-dia");
  online = false;
  await act(async () => { await motorDaTela!.registrar(OPS); });
  await esperar(2); await fecharApp();
  await noAparelho(async (b) => {
    await b.gravar("rapida:aA", { fotos: [FOTO] });
    await armazemDoBanco(b).gravar({ pendentes: [{ clientId: "ck1", dia: "2026-12-01", situacao: "NAO_VAI_USAR" } as any], registros: [], erro: null });
  });
  return noAparelho((b) => b.fila());
}

describe("7 dias sem contato com o servidor", () => {
  it("a conta e o texto do aviso", () => {
    const em = (d: number) => situacaoContato({ em: T0, entrada: 1, visto: T0 }, T0 + d * DIA);
    expect([4.9, 5, 6.9, 7, 30].map((d) => em(d).fase)).toEqual(["ok", "aviso", "aviso", "entrada", "entrada"]);
    expect(textoAvisoContato(em(5))).toBe("Sem contato com o servidor há 5 dias. Em 2 dias, o app pede nova entrada.");
    expect(textoAvisoContato(em(6))).toBe("Sem contato com o servidor há 6 dias. Em 1 dia, o app pede nova entrada.");
  });

  it("no 4º dia nada muda; no 5º avisa e o app segue; com sinal, o aviso sai e a conta recomeça", async () => {
    await usarEGravarSemSinal();
    passar(4); await abrirApp(LOGIN1); expect($("[data-app]")!.textContent).toContain("ok"); await fecharApp();
    passar(5); await abrirApp(LOGIN1);
    expect($("[data-app]")!.textContent).toContain("aviso");
    expect($("[data-entrada-necessaria]")).toBeNull();
    online = true;
    await act(async () => { window.dispatchEvent(new Event("online")); }); await esperar();
    expect($("[data-app]")!.textContent).toContain("ok");
    expect(recebidas.map((o) => o.tipo)).toEqual(["iniciar", "foto", "concluir"]);
    await fecharApp();
    passar(11); online = false; await abrirApp(LOGIN1);
    expect($("[data-entrada-necessaria]")).toBeNull(); // 6 dias desde o novo contato
  });

  it("no 7º pede a entrada: a tela some, nada se apaga e, depois de entrar, tudo sobe sozinho, uma vez", async () => {
    const antes = await usarEGravarSemSinal();
    expect(antes).toHaveLength(3);
    passar(7); await abrirApp(LOGIN1);
    expect($("[data-entrada-necessaria]")!.textContent).toContain("4 gravações guardadas no aparelho"); // 3 + o checklist
    expect(caixa.textContent).not.toContain("Cliente Sigiloso");
    // Sem internet, o botão avisa e não sai
    await act(async () => { $("[data-entrar]")!.click(); }); await esperar(2);
    expect(sair).not.toHaveBeenCalled();
    // O sinal volta com a mesma sessão: continua pedindo a entrada, sem enviar nem apagar
    online = true; pedidos = [];
    await act(async () => { window.dispatchEvent(new Event("online")); }); await esperar();
    expect($("[data-entrada-necessaria]")).not.toBeNull();
    expect(pedidos).toEqual([]);
    await act(async () => { $("[data-entrar]")!.click(); }); await esperar(2);
    expect(sair).toHaveBeenCalledWith({ callbackUrl: expect.stringContaining("callbackUrl=%2Ftecnico") });
    await fecharApp();
    expect(await noAparelho((b) => b.fila())).toEqual(antes);
    // A página guardada (o login de antes) não destrava
    await abrirApp(LOGIN1); expect($("[data-entrada-necessaria]")).not.toBeNull(); await fecharApp();
    // A tela de entrar limpa só as cópias do servidor
    await esquecerCopiasDoAparelho();
    expect(await noAparelho((b) => b.fila())).toEqual(antes);
    // Entrou de novo: ninguém toca em nada
    await abrirApp(T0 + 7 * DIA + 60_000); await esperar();
    expect($("[data-entrada-necessaria]")).toBeNull();
    expect(caixa.textContent).toContain("Cliente Sigiloso");
    expect(recebidas.map((o) => [o.id, o.tipo])).toEqual(antes.map((o) => [o.id, o.tipo]));
    expect(recebidas[1].dados.dataUrl).toBe(FOTO);
    // O que não é da fila também continua: a câmera rápida e o checklist do veículo, que sobe pela fila dele
    await noAparelho(async (b) => {
      expect(await b.ler("rapida:aA")).toEqual({ fotos: [FOTO] });
      const enviados: string[] = [];
      const diario = new FilaDiario(armazemDoBanco(b), { fetch: (async (_u: string, i: RequestInit) => { enviados.push(JSON.parse(String(i.body)).clientId); return json({ ok: true }); }) as any });
      await diario.enviar();
      expect(enviados).toEqual(["ck1"]);
    });
  });

  it("atrasar o relógio do aparelho não estica o prazo", async () => {
    await usarEGravarSemSinal();
    passar(6.9); await abrirApp(LOGIN1); await fecharApp();
    passar(7.1); await abrirApp(LOGIN1); await fecharApp();
    passar(2); await abrirApp(LOGIN1);
    expect($("[data-entrada-necessaria]")).not.toBeNull();
  });

  it("com o app aberto: espera o texto digitado ser gravado, e o que for gravado depois do prazo também fica", async () => {
    const banco = await BancoTecnico.abrir("u9");
    let agora = T0, digitando = true;
    const m = new MotorSync(banco, { online: () => false, agora: () => agora });
    m.podeTravar = () => !digitando;
    await m.abrirContato(LOGIN1);
    agora = T0 + 8 * DIA; await m.conferirContato();
    expect(m.atual.contato).toMatchObject({ fase: "entrada", travado: false });
    await m.registrar([OPS[0]]);
    digitando = false; await m.conferirContato();
    expect(m.atual.contato).toMatchObject({ travado: true });
    await m.registrar([OPS[1]]);
    expect((await banco.fila()).map((o) => [o.tipo, o.estado])).toEqual([["iniciar", "pendente"], ["foto", "pendente"]]);
    banco.fechar();
  });

  it("aparelho que já usava o app antes desta versão: a conta começa na primeira abertura", async () => {
    await noAparelho((b) => b.gravar("meuDia", { dados: {}, baixadoEm: T0 - 30 * DIA }));
    online = false; await abrirApp(null);
    expect($("[data-app]")!.textContent).toContain("ok");
  });
});
