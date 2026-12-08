/**
 * Velocidade (lib comum): o que cada pedido mudou e o que não pode mudar.
 *  - PEN-01: as contagens que só o painel de pendências usa começam junto com as do sino (antes rodavam uma depois
 *    da outra, depois de todas as do sino);
 *  - R2 (g1-05, g4-41): a chave do push é buscada uma vez por página; pedidos ao mesmo tempo esperam a mesma busca;
 *    falha de rede não fica guardada;
 *  - R1 (g2-71, g3-46): o jsQR não vem no pacote da tela; é baixado quando a câmera abre ou na leitura da foto.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { imagemQr } from "./qr-exemplo";

const RAIZ = path.resolve(__dirname, "../..");

/* ───────── PEN-01: sino ───────── */

const sino = vi.hoisted(() => ({ chamadas: [] as string[], liberarSino: null as null | (() => void) }));
vi.mock("@/lib/prisma", () => ({
  prisma: {
    // Única contagem do sino que roda sem flag: fica pendurada até o teste liberar
    pedidoCompraInterno: {
      findMany: vi.fn(() => new Promise((ok) => { sino.chamadas.push("sino:nf-pedidos"); sino.liberarSino = () => ok([]); })),
    },
  },
}));
vi.mock("@/lib/modulos/servidor", () => ({ modulosDesligados: vi.fn(async () => new Set<string>()) }));
vi.mock("@/lib/pmoc-avisos-server", async (original) => ({ ...(await original<object>()), contarAvisosPmoc: vi.fn(async () => ({ pmocsVencendo: 0, pmocsExpirados: 0 })) }));
vi.mock("@/lib/pmoc-laudos-server", async (original) => {
  const o = await original<typeof import("@/lib/pmoc-laudos-server")>();
  return { ...o, contarAvisosLaudo: vi.fn(async () => o.SEM_LAUDOS), contarLocaisSemLaudo: vi.fn(async () => o.SEM_LOCAIS_SEM_LAUDO) };
});
vi.mock("@/lib/pmoc-ocorrencias-auto-server", async (original) => {
  const o = await original<typeof import("@/lib/pmoc-ocorrencias-auto-server")>();
  return { ...o, contarOcorrenciasNovas: vi.fn(async () => o.SEM_OCORRENCIAS_NOVAS) };
});
vi.mock("@/lib/pmoc-cumprimento-server", async (original) => ({
  ...(await original<object>()),
  contarOsPmocAtrasadas: vi.fn(async () => { sino.chamadas.push("painel:pmoc-atrasadas"); return { os: 2, planos: ["p1"] }; }),
}));
vi.mock("@/lib/arts/art-server", async (original) => {
  const o = await original<typeof import("@/lib/arts/art-server")>();
  return { ...o, contarAvisosArt: vi.fn(async () => { sino.chamadas.push("painel:arts"); return o.SEM_ARTS; }) };
});

describe("PEN-01: contagens do painel em paralelo com as do sino", () => {
  async function escopoSoPmoc() {
    const { escopoDoSino } = await import("@/lib/alertas/sino");
    const tudo = escopoDoSino({ permissoes: null, role: "ADMIN", restrito: false });
    const nada = Object.fromEntries(Object.keys(tudo).map((k) => [k, false])) as unknown as typeof tudo;
    return { ...nada, pmoc: true, arts: true };
  }

  it("o painel começa a contar enquanto o sino ainda espera o banco, e o resultado é o mesmo", async () => {
    sino.chamadas.length = 0;
    const { contarSino } = await import("@/lib/alertas/sino-server");
    const entrada = { empresaId: "e1", usuarioId: "u1", escopo: await escopoSoPmoc(), filtroTecnico: {}, painel: true };
    const contando = contarSino(entrada);
    await vi.waitFor(() => expect(sino.liberarSino).toBeTruthy());
    await vi.waitFor(() => expect(sino.chamadas).toEqual(expect.arrayContaining(["painel:pmoc-atrasadas", "painel:arts"])));
    // As do painel já foram pedidas e a do sino nem respondeu: estão em paralelo
    expect(sino.chamadas.indexOf("sino:nf-pedidos")).toBeGreaterThanOrEqual(0);
    sino.liberarSino!();
    const r = await contando;
    expect(r.foraDoNumero.pmocOsAtrasadas).toBe(2);
    expect(r.foraDoNumero.pmocAtrasadoId).toBe("p1");
    expect(r.nfPedidos).toBe(0);
  });

  it("o sino (sem o painel) não pede nenhuma contagem do painel", async () => {
    sino.chamadas.length = 0; sino.liberarSino = null;
    const { contarSino } = await import("@/lib/alertas/sino-server");
    const contando = contarSino({ empresaId: "e1", usuarioId: "u1", escopo: await escopoSoPmoc(), filtroTecnico: {}, painel: false });
    await vi.waitFor(() => expect(sino.liberarSino).toBeTruthy());
    sino.liberarSino!();
    const r = await contando;
    expect(sino.chamadas).toEqual(["sino:nf-pedidos"]);
    expect(r.foraDoNumero.pmocOsAtrasadas).toBe(0);
  });
});

/* ───────── R2: chave do push ───────── */

describe("R2: a chave do push é buscada uma vez por página", () => {
  let respostas: Array<() => Promise<Response>>;
  let pedidos: number;
  beforeEach(async () => {
    pedidos = 0; respostas = [];
    vi.stubGlobal("fetch", vi.fn(async (url: string) => {
      expect(url).toBe("/api/push/chave");
      pedidos++;
      const r = respostas.shift();
      return r ? r() : new Response(JSON.stringify({ ligado: true, chave: "CHAVE-A" }), { status: 200 });
    }));
    (await import("@/lib/push")).esquecerChaveDoServidor();
  });
  afterEach(() => { vi.unstubAllGlobals(); });

  it("cinco pedidos ao mesmo tempo e depois mais um: uma ida ao servidor", async () => {
    const { chaveDoServidor } = await import("@/lib/push");
    const chaves = await Promise.all([1, 2, 3, 4, 5].map(() => chaveDoServidor()));
    expect(chaves).toEqual(Array(5).fill("CHAVE-A"));
    expect(await chaveDoServidor()).toBe("CHAVE-A");
    expect(pedidos).toBe(1);
  });

  it("servidor sem as chaves (push desligado) também fica guardado: a resposta é a mesma até recarregar", async () => {
    respostas.push(async () => new Response(JSON.stringify({ ligado: false }), { status: 200 }));
    const { chaveDoServidor } = await import("@/lib/push");
    expect(await chaveDoServidor()).toBeNull();
    expect(await chaveDoServidor()).toBeNull();
    expect(pedidos).toBe(1);
  });

  it("sem rede ou erro do servidor: nada fica guardado, a próxima chamada pergunta de novo", async () => {
    respostas.push(async () => { throw new TypeError("Failed to fetch"); });
    respostas.push(async () => new Response("erro", { status: 500 }));
    const { chaveDoServidor } = await import("@/lib/push");
    expect(await chaveDoServidor()).toBeNull();
    expect(await chaveDoServidor()).toBeNull();
    expect(await chaveDoServidor()).toBe("CHAVE-A");
    expect(await chaveDoServidor()).toBe("CHAVE-A");
    expect(pedidos).toBe(3);
  });
});

/* ───────── R1: jsQR fora do pacote ───────── */

describe("R1: o jsQR só desce quando vai ler", () => {
  it("lib/qr/leitor não importa o jsQR no topo (só com import())", () => {
    const fonte = fs.readFileSync(path.join(RAIZ, "lib/qr/leitor.ts"), "utf8");
    expect(fonte).not.toMatch(/^import\s+\w+\s+from\s+["']jsqr["']/m);
    expect(fonte).toMatch(/import\(["']jsqr["']\)/);
  });

  it("antes de carregar: null e o download começa; depois lê o mesmo QR", async () => {
    vi.resetModules();
    const leitor = await import("@/lib/qr/leitor");
    const img = imagemQr("QR-104");
    expect(leitor.lerQrDosPixels(img.dados, img.largura, img.altura)).toBeNull();
    expect(typeof (await leitor.carregarLeitorQr())).toBe("function");
    expect(leitor.lerQrDosPixels(img.dados, img.largura, img.altura)).toBe("QR-104");
  });

  it("abrir a câmera já começa a baixar o leitor (enquanto a pessoa responde ao pedido)", async () => {
    vi.resetModules();
    const leitor = await import("@/lib/qr/leitor");
    vi.stubGlobal("navigator", { mediaDevices: { getUserMedia: vi.fn(async () => ({ getTracks: () => [] })) } });
    try {
      await leitor.abrirCamera();
      await vi.waitFor(() => {
        const img = imagemQr("QR-2026-0500");
        expect(leitor.lerQrDosPixels(img.dados, img.largura, img.altura)).toBe("QR-2026-0500");
      });
    } finally { vi.unstubAllGlobals(); }
  });
});
