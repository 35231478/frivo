/** O Frivo como aplicativo: compartilhar para o Frivo, atalhos do ícone, ícones, avisos do financeiro e instalar */
import { existsSync, readFileSync } from "node:fs";
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { guardarCompartilhados, lerCompartilhados, receberCompartilhados } from "@/lib/compartilhar/guardados";
import { CAMPO_ARQUIVOS, ROTA_ENVIO, VALIDADE_MS, ehEnvio, motivoRecusa } from "@/lib/compartilhar/regras";
import { PAGINAS_DO_PAINEL } from "@/lib/navegacao/paginas-painel";
import { permissoesTotais } from "@/lib/permissoes";
import { lerPush } from "@/lib/push/sw";
import { deveReceber, msgContasDoDia, tiposDoUsuario } from "@/lib/push/tipos";

const ler = (c: string) => readFileSync(c, "utf8");
const manifesto = JSON.parse(ler("public/manifest.json"));

/** O Cache Storage do navegador, em memória */
function armazemFalso() {
  const caches = new Map<string, Map<string, Response>>();
  return {
    delete: async (n: string) => caches.delete(n),
    open: async (n: string) => {
      const c = caches.get(n) ?? caches.set(n, new Map()).get(n)!;
      return { put: async (k: string, r: Response) => { c.set(k, r); }, match: async (k: string) => c.get(k)?.clone() };
    },
  } as unknown as CacheStorage;
}
const envio = (arquivos: File[]) => {
  const f = new FormData();
  for (const a of arquivos) f.append(CAMPO_ARQUIVOS, a);
  return new Request(`https://frivo.exemplo${ROTA_ENVIO}`, { method: "POST", body: f });
};

describe("compartilhar do celular para o Frivo", () => {
  it("o manifesto manda o arquivo para a rota e o campo que o service worker lê", () => {
    const s = manifesto.share_target;
    expect([s.action, s.method, s.enctype]).toEqual([ROTA_ENVIO, "POST", "multipart/form-data"]);
    expect(s.params.files[0].name).toBe(CAMPO_ARQUIVOS);
    expect(s.params.files[0].accept).toEqual(expect.arrayContaining(["application/pdf", "image/*", "application/xml"]));
    expect(ler("worker/index.ts")).toMatch(/ehEnvio\(event\.request, sw\.location\.origin\)\) event\.respondWith\(receberCompartilhados/);
  });

  it("só o POST do Compartilhar, desta origem, é do service worker", () => {
    const o = "https://frivo.exemplo";
    expect(ehEnvio({ method: "POST", url: `${o}${ROTA_ENVIO}` }, o)).toBe(true);
    expect(ehEnvio({ method: "GET", url: `${o}${ROTA_ENVIO}` }, o)).toBe(false);
    expect(ehEnvio({ method: "POST", url: `${o}/api/contas-pagar` }, o)).toBe(false);
    expect(ehEnvio({ method: "POST", url: `https://outro.exemplo${ROTA_ENVIO}` }, o)).toBe(false);
  });

  it("guarda no aparelho, com nome e tipo, no lugar do que havia, e abre a tela", async () => {
    const a = armazemFalso();
    await receberCompartilhados(envio([new File(["velho"], "velho.pdf", { type: "application/pdf" }), new File(["2"], "2.pdf", { type: "application/pdf" })]), a);
    const r = await receberCompartilhados(envio([new File(["recibo"], "recibo ação.pdf", { type: "application/pdf" })]), a);
    expect([r.status, r.headers.get("Location")]).toEqual([303, "/compartilhar"]);
    const lidos = await lerCompartilhados(a);
    expect(lidos.map((f) => [f.name, f.type])).toEqual([["recibo ação.pdf", "application/pdf"]]);
    expect(await lidos[0].text()).toBe("recibo");
  });

  it("envio estragado pede para compartilhar de novo; o esquecido some depois do prazo", async () => {
    const ruim = await receberCompartilhados(new Request(`https://frivo.exemplo${ROTA_ENVIO}`, { method: "POST", body: "x" }), armazemFalso());
    expect(ruim.headers.get("Location")).toBe("/compartilhar?falhou=1");
    const a = armazemFalso();
    await guardarCompartilhados([new File(["x"], "x.pdf")], a, 1000);
    expect(await lerCompartilhados(a, 1000 + VALIDADE_MS + 1)).toEqual([]);
    expect(await lerCompartilhados(a, 1000)).toEqual([]);
  });

  it("recusa o que não é documento, o vazio e o grande demais, com o motivo", () => {
    const f = (name: string, type: string, size = 10) => ({ name, type, size });
    expect(motivoRecusa(f("a.pdf", "application/pdf"))).toBeNull();
    expect(motivoRecusa(f("IMG.HEIC", ""))).toBeNull();
    expect(motivoRecusa(f("a.zip", "application/zip"))).toBe("Só PDF, foto ou XML.");
    expect(motivoRecusa(f("a.pdf", "application/pdf", 0))).toBe("O arquivo está vazio.");
    expect(motivoRecusa(f("a.pdf", "application/pdf", 11 * 1024 * 1024))).toBe("O arquivo tem mais de 10 MB.");
  });
});

describe("atalhos e ícones", () => {
  it("cada atalho abre uma página que existe, com nome curto e ícone próprio", () => {
    expect(manifesto.shortcuts).toHaveLength(4);
    for (const s of manifesto.shortcuts) {
      expect(PAGINAS_DO_PAINEL).toContain(s.url.split("?")[0]);
      expect(s.name.length).toBeLessThanOrEqual(16);
      expect(existsSync(`public${s.icons[0].src}`)).toBe(true);
    }
  });

  it("todo ícone do manifesto existe no tamanho que diz; há o recortável e o de uma cor", async () => {
    for (const i of [...manifesto.icons, ...manifesto.shortcuts.flatMap((s: any) => s.icons)]) {
      const m = await sharp(`public${i.src}`).metadata();
      expect(`${m.width}x${m.height}`).toBe(i.sizes);
    }
    expect(manifesto.icons.filter((i: any) => i.purpose === "maskable").map((i: any) => i.sizes)).toEqual(["192x192", "512x512"]);
    expect(manifesto.icons.some((i: any) => i.purpose === "monochrome")).toBe(true);
    // O iPhone pinta de preto o que for transparente
    expect((await sharp("public/icons/apple-touch-icon.png").stats()).isOpaque).toBe(true);
  });

  it("o aviso usa na barra do Android um desenho sem fundo (o ícone cheio vira um quadrado branco)", async () => {
    const { badge, icon } = lerPush(JSON.stringify({ titulo: "x" })).opcoes;
    expect(icon).toBe("/icons/icon-192.png");
    expect((await sharp(`public${badge}`).stats()).isOpaque).toBe(false);
  });

  it("no iPhone, a faixa leva ao passo a passo e o relógio tem fundo", () => {
    expect(ler("components/pwa/install-banner.tsx")).toMatch(/iphone \? \(\s*<Link href="\/instalar"/);
    expect(ler("app/(dashboard)/layout.tsx")).toMatch(/h-\[var\(--area-segura-topo\)\] bg-acento[^"]*lg:hidden[^"]*" data-faixa-relogio/);
  });
});

describe("avisos do financeiro", () => {
  const q = (financeiro: Record<string, boolean>, restrito = false) => ({ permissoes: { ...permissoesTotais(), financeiro } as any, role: "FINANCEIRO", restrito });
  const ve = (x: ReturnType<typeof q>) => tiposDoUsuario(x).map((t) => t.id).filter((t) => t === "PAGAMENTO_RECEBIDO" || t === "CONTA_VENCE");

  it("só para quem vê cada lado do financeiro, e nunca no modo técnico", () => {
    expect(ve(q({ visualizar: true, contasReceber: true }))).toEqual(["PAGAMENTO_RECEBIDO", "CONTA_VENCE"]);
    expect(ve(q({ visualizar: true, contasReceber: false }))).toEqual(["CONTA_VENCE"]);
    expect(ve(q({ visualizar: false, contasReceber: false }))).toEqual([]);
    expect(ve(q({ visualizar: true, contasReceber: true }, true))).toEqual([]);
  });

  it("quem desliga não recebe", () => {
    const eu = q({ visualizar: true, contasReceber: true });
    expect(deveReceber(eu, {}, "PAGAMENTO_RECEBIDO")).toBe(true);
    expect(deveReceber(eu, { PAGAMENTO_RECEBIDO: false }, "PAGAMENTO_RECEBIDO")).toBe(false);
  });

  it("dia sem conta não avisa; com um lado só, abre a lista dele", () => {
    const urls = { pagar: "/p", receber: "/r" };
    expect(msgContasDoDia({ pagar: { q: 0, v: 0 }, receber: null, urls })).toBeNull();
    expect(msgContasDoDia({ pagar: { q: 0, v: 0 }, receber: { q: 1, v: 10 }, urls })).toMatchObject({ titulo: "1 conta vence hoje", url: "/r" });
    expect(msgContasDoDia({ pagar: { q: 2, v: 5 }, receber: { q: 1, v: 10 }, urls })).toMatchObject({ titulo: "3 contas vencem hoje", url: "/financeiro" });
  });
});
