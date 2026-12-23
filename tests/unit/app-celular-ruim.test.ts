// @vitest-environment happy-dom
/**
 * App do técnico — CELULAR RUIM (3ª rodada de QA, 22/12): Android barato (CPU 6x mais lenta, 3G), fila grande
 * (60 fotos, 47 equipamentos), dias sem sinal, bateria acabando no meio do envio. Nada se perde e o técnico
 * sempre sabe o que já foi e o que falta.
 */
import "fake-indexeddb/auto";
import { IDBFactory } from "fake-indexeddb";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { act, createElement } from "react";
import { readFileSync } from "node:fs";
import path from "node:path";
import { createRoot } from "react-dom/client";
import { Avisos, toast } from "@/components/ui/avisos";
import { BancoTecnico } from "@/lib/tecnico/offline/banco";
import { LIMITE_LOTE_BYTES, LOTE_MIN_BYTES, MAX_LOTE, MotorSync, limiteDoLote, type EstadoSync } from "@/lib/tecnico/offline/motor";
import { rotuloSync } from "@/components/tecnico/indicador-sync";
import type { NovaOperacao } from "@/lib/tecnico/offline/tipos";
import { CACHE_PAGINA_APP, renovarPaginaGuardada, useRenovarPaginaAoAtualizar } from "@/lib/tecnico/offline/pagina-guardada";
import { jaAvisado, marcarAvisado } from "@/lib/tecnico/offline/armazenamento";
import { DICA_GRAVACOES_DE_OUTRO, gravacoesDeOutros, textoGravacoesDeOutro } from "@/lib/tecnico/offline/outros-no-aparelho";

/** Servidor mínimo: grava tudo; `antesDeResponder` roda a cada envio, antes da resposta (o que a tela vê no meio) */
function servidor() {
  const s = {
    aplicadas: new Map<string, unknown>(),
    envios: 0,
    antesDeResponder: null as null | ((n: number) => void | Promise<void>),
    fetch: (async (url: string, init?: RequestInit) => {
      if (url === "/api/tecnico/sync") {
        const { operacoes } = JSON.parse(String(init!.body));
        s.envios += 1;
        await s.antesDeResponder?.(s.envios);
        const resultados = operacoes.map((o: { id: string }) => { s.aplicadas.set(o.id, o); return { id: o.id, ok: true, status: 200 }; });
        return new Response(JSON.stringify({ resultados }), { status: 200, headers: { "content-type": "application/json" } });
      }
      // retrato depois do envio: o servidor não tem (o aparelho segue com o que tem)
      return new Response("{}", { status: 404 });
    }) as unknown as typeof fetch,
  };
  return s;
}

const resposta = (i: number): NovaOperacao =>
  ({ tipo: "resposta", atividadeId: "aA", vinculoId: `v${i}`, itemId: "i1", dados: { status: "OK" } }) as unknown as NovaOperacao;

let banco: BancoTecnico;
let s: ReturnType<typeof servidor>;
let motor: MotorSync;
let relogio = 1_000;
let online = false;

beforeEach(async () => {
  (globalThis as unknown as { indexedDB: IDBFactory }).indexedDB = new IDBFactory();
  banco = await BancoTecnico.abrir("uRuim");
  s = servidor();
  relogio = 1_000;
  online = false;
  motor = new MotorSync(banco, { fetch: s.fetch, online: () => online, agora: () => (relogio += 10) });
});
afterEach(() => { motor.parar(); });

describe("fila grande subindo no 3G: o técnico vê o que já foi e o que falta", () => {
  it("a cada lote confirmado, o número desce e o indicador diz quantas já foram de quantas", async () => {
    // Dia sem sinal: 2 lotes e meio de gravações no aparelho
    const total = MAX_LOTE * 2 + 10;
    await motor.registrar(Array.from({ length: total }, (_, i) => resposta(i)));
    expect(motor.atual).toMatchObject({ situacao: "offline", pendentes: total });

    // O sinal volta: no meio do 2º envio, a tela lê o estado
    const visto: EstadoSync[] = [];
    s.antesDeResponder = (n) => { if (n <= 2) visto.push(motor.atual); };
    online = true;
    await motor.sincronizar(true);

    expect(s.aplicadas.size).toBe(total);
    // já no 1º envio (no 3G, ele leva o tempo da subida inteira), o total aparece
    expect(visto[0].envio).toEqual({ enviadas: 0, total });
    expect(rotuloSync(visto[0]).detalhe).toBe(`Enviadas 0 de ${total}`);
    const meio = visto[1];
    expect(meio.situacao).toBe("sincronizando");
    // o 1º lote já foi confirmado: não conta mais como "a enviar"
    expect(meio.pendentes).toBe(total - MAX_LOTE);
    expect(meio.envio).toEqual({ enviadas: MAX_LOTE, total });
    expect(rotuloSync(meio).detalhe).toBe(`Enviadas ${MAX_LOTE} de ${total}`);
    // no fim, tudo confirmado e o progresso some
    expect(motor.atual).toMatchObject({ situacao: "sincronizado", pendentes: 0 });
    expect(motor.atual.envio ?? null).toBeNull();
  });
});

describe("memória cheia com a câmera aberta: o aviso aparece por cima da câmera", () => {
  it("o aviso vai para o <body>, fora da área de rolagem do app (que fica atrás da câmera em tela cheia)", async () => {
    (globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    // Como no app: os avisos montados dentro da área de rolagem (fixa na tela: uma camada à parte)
    const rolagem = document.createElement("div");
    rolagem.className = "app-tecnico-rolagem";
    document.body.appendChild(rolagem);
    const raiz = createRoot(rolagem);
    // o app do técnico monta os avisos assim (components/tecnico/app-tecnico.tsx)
    await act(async () => { raiz.render(createElement(Avisos, { noCorpo: true })); });
    await act(async () => { toast("Não deu para guardar no aparelho (sem espaço?). Libere espaço e toque de novo.", "erro"); });
    const host = document.querySelector("[data-toasts]")!;
    expect(host.textContent).toContain("Libere espaço");
    expect(rolagem.contains(host)).toBe(false);
    expect(host.parentElement).toBe(document.body);
    await act(async () => { raiz.unmount(); });
    rolagem.remove();
  });

  it("um aviso só por problema: a falha de espaço já avisada não ganha um segundo aviso da câmera", () => {
    const cota = new DOMException("cota", "QuotaExceededError");
    expect(jaAvisado(cota)).toBe(false);
    expect(marcarAvisado(cota)).toBe(cota);
    expect(jaAvisado(cota)).toBe(true);
    expect(jaAvisado(new Error("outra falha"))).toBe(false);
    expect(jaAvisado(null)).toBe(false);
    const fonte = readFileSync(path.resolve(__dirname, "../../components/tecnico/camera-sequencia.tsx"), "utf8");
    expect(fonte.match(/if \(!jaAvisado\(e\)\) toast\(/g)?.length).toBe(3);
  });

  it("o app do técnico monta os avisos no <body>", () => {
    const fonte = readFileSync(path.resolve(__dirname, "../../components/tecnico/app-tecnico.tsx"), "utf8");
    expect(fonte).toMatch(/<Avisos noCorpo \/>/);
  });
});

describe("troca de técnico no mesmo celular com a fila do anterior", () => {
  it("quem entra depois vê quantas gravações do anterior o aparelho ainda guarda, e de quem", async () => {
    const fabrica = (globalThis as unknown as { indexedDB: IDBFactory }).indexedDB;
    // Carla gravou sem sinal e a sessão dela acabou (sem "Sair"): 6 na fila, 1 já confirmada
    const carla = await BancoTecnico.abrir("uCarla", fabrica);
    await carla.gravar("meuDia", { dados: { tecnico: { id: "tCarla", nome: "Carla Completa" } }, baixadoEm: 1 });
    const motorCarla = new MotorSync(carla, { fetch: s.fetch, online: () => false, agora: () => (relogio += 10) });
    await motorCarla.registrar(Array.from({ length: 7 }, (_, i) => resposta(i)));
    const [primeira] = await carla.fila();
    await carla.atualizar([{ ...primeira, estado: "enviada", enviadaEm: relogio }]);
    motorCarla.parar();
    carla.fechar();
    // Paulo entra no mesmo celular: o banco dele é outro
    const paulo = await BancoTecnico.abrir("uPaulo", fabrica);
    const outros = await gravacoesDeOutros("uPaulo", fabrica);
    expect(outros).toEqual([{ usuarioId: "uCarla", nome: "Carla Completa", pendentes: 6 }]);
    expect(textoGravacoesDeOutro(outros[0])).toBe("6 gravações de Carla Completa neste aparelho, ainda não enviadas.");
    expect(textoGravacoesDeOutro({ usuarioId: "x", nome: null, pendentes: 1 })).toBe("1 gravação de outra pessoa neste aparelho, ainda não enviada.");
    expect(DICA_GRAVACOES_DE_OUTRO.split(/\s+/).length).toBeLessThanOrEqual(25);
    // A própria fila não conta como "de outro"; e a leitura não cria banco de ninguém
    expect(await gravacoesDeOutros("uCarla", fabrica)).toEqual([]);
    expect((await fabrica.databases()).map((b) => b.name).sort()).toEqual(["frivo-tecnico-uCarla", "frivo-tecnico-uPaulo", "frivo-tecnico-uRuim"]);
    paulo.fechar();
  });

  it("navegador sem a lista de bancos: nenhum aviso, nada quebra", async () => {
    expect(await gravacoesDeOutros("uPaulo", {} as IDBFactory)).toEqual([]);
  });
});

describe("sinal fraco: o lote cabe no prazo do envio", () => {
  const foto = (i: number): NovaOperacao =>
    ({ tipo: "foto", atividadeId: "aA", vinculoId: "v1", dados: { dataUrl: `data:image/jpeg;base64,${"A".repeat(100_000)}`, clientId: `c${i}` } }) as unknown as NovaOperacao;

  it("depois de medir a rede lenta, os lotes seguintes ficam menores (antes: 3 MB por lote, que estouravam os 90 s)", async () => {
    await motor.registrar(Array.from({ length: 40 }, (_, i) => foto(i)));
    // Rede de 20 KB/s: o relógio anda com o tamanho do que sobe
    const lotes: number[] = [];
    const original = s.fetch;
    const lento = (async (url: string, init?: RequestInit) => {
      if (url === "/api/tecnico/sync") { const corpo = String(init!.body); lotes.push(JSON.parse(corpo).operacoes.length); relogio += corpo.length / 20; }
      return original(url, init);
    }) as unknown as typeof fetch;
    motor.parar();
    motor = new MotorSync(banco, { fetch: lento, online: () => true, agora: () => relogio });
    await motor.sincronizar(true);
    expect(s.aplicadas.size).toBe(40);
    // 1º lote: o limite de sempre (3 MB, 29 fotos de 100 KB); medida a rede, cerca de 600 KB (6 fotos)
    expect(lotes[0]).toBe(29);
    expect(Math.max(...lotes.slice(1))).toBeLessThanOrEqual(6);
    expect(lotes.reduce((a, b) => a + b, 0)).toBe(40);
  });

  it("o limite segue a rede, sem passar de 3 MB nem descer de 300 KB", () => {
    expect(limiteDoLote(null)).toBe(LIMITE_LOTE_BYTES);
    expect(limiteDoLote(20)).toBe(600_000); // 20 KB/s: 1/3 de 90 s
    expect(limiteDoLote(1)).toBe(LOTE_MIN_BYTES);
    expect(limiteDoLote(500)).toBe(LIMITE_LOTE_BYTES);
  });
});

describe("versão nova do app chegando com o app aberto", () => {
  /** CacheStorage mínimo (só o que a troca usa) */
  function armazem(inicial: Record<string, string>) {
    const guardado = new Map<string, Response>(Object.entries(inicial).map(([u, html]) => [u, new Response(html)]));
    const cache = {
      keys: async () => [...guardado.keys()].map((u) => new Request(`http://app${u}`)),
      delete: async (r: Request) => guardado.delete(new URL(r.url).pathname + new URL(r.url).search),
      put: async (u: string, res: Response) => { guardado.set(u, res); },
    };
    return { guardado, caches: { open: async (n: string) => { expect(n).toBe(CACHE_PAGINA_APP); return cache; } } as unknown as CacheStorage };
  }
  const html = (versao: string, extra: Partial<ResponseInit> = {}) => async () =>
    new Response(`<script src="/_next/static/chunks/app/tecnico/page-${versao}.js">`, { status: 200, headers: { "content-type": "text/html; charset=utf-8" }, ...extra });

  it("a página guardada para abrir sem sinal passa a ser a da versão nova (as cópias antigas saem todas)", async () => {
    const a = armazem({ "/tecnico": "page-velha", "/tecnico?ver=os&a=1": "page-velha" });
    expect(await renovarPaginaGuardada(a.caches, html("nova") as unknown as typeof fetch)).toBe(true);
    expect([...a.guardado.keys()]).toEqual(["/tecnico"]);
    expect(await a.guardado.get("/tecnico")!.text()).toContain("page-nova");
  });

  it("sessão vencida (veio a tela de entrada), erro ou sem sinal: a página guardada fica como está", async () => {
    const a = armazem({ "/tecnico": "page-velha" });
    const login = async () => { const r = new Response("<html>login", { status: 200, headers: { "content-type": "text/html" } }); Object.defineProperty(r, "redirected", { value: true }); return r; };
    expect(await renovarPaginaGuardada(a.caches, login as unknown as typeof fetch)).toBe(false);
    expect(await renovarPaginaGuardada(a.caches, html("nova", { status: 500 }) as unknown as typeof fetch)).toBe(false);
    expect(await renovarPaginaGuardada(a.caches, (async () => { throw new TypeError("Failed to fetch"); }) as unknown as typeof fetch)).toBe(false);
    expect(await a.guardado.get("/tecnico")!.text()).toBe("page-velha");
    expect(await renovarPaginaGuardada(undefined)).toBe(false);
  });

  it("o app troca a página quando a versão nova assume (controllerchange)", async () => {
    (globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    const sw = new EventTarget() as unknown as ServiceWorkerContainer;
    const a = armazem({ "/tecnico": "page-velha" });
    const cachesAntes = (globalThis as { caches?: CacheStorage }).caches;
    const fetchAntes = globalThis.fetch;
    (globalThis as { caches?: CacheStorage }).caches = a.caches;
    globalThis.fetch = html("nova") as unknown as typeof fetch;
    const div = document.createElement("div");
    const raiz = createRoot(div);
    function Ligado() { useRenovarPaginaAoAtualizar(sw); return null; }
    try {
      await act(async () => { raiz.render(createElement(Ligado)); });
      await act(async () => { sw.dispatchEvent(new Event("controllerchange")); await new Promise((ok) => setTimeout(ok, 10)); });
      expect(await a.guardado.get("/tecnico")!.text()).toContain("page-nova");
    } finally {
      await act(async () => { raiz.unmount(); });
      (globalThis as { caches?: CacheStorage }).caches = cachesAntes;
      globalThis.fetch = fetchAntes;
    }
  });
});
