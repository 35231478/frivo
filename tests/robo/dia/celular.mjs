// ROBÔ — UM DIA INTEIRO: o celular de um técnico (perfil guardado em disco: religar é o mesmo aparelho), com o relógio
// do dia, a internet que cai e a contagem dos toques de verdade.
import fs from "node:fs";
import path from "node:path";
import { carregarPlaywright } from "../../e2e/ambiente.mjs";
import { SENHA_DEMO } from "../perfis.mjs";
import { deslocamento, scriptRelogio, agoraDoDia, hhmm } from "./relogio.mjs";

const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=", "base64");
/** O que o celular do dia já deu ao app; `negar` tira (a recusa de verdade, o navegador não pergunta mais) */
const PERMISSOES = (chromium) => ["geolocation", ...(chromium ? ["camera", "microphone", "notifications"] : [])];
const NOME_NO_CHROME = { camera: "videoCapture" };
export const TAMANHOS = { 390: { largura: 390, altura: 844, topo: 47, baixo: 34 }, 360: { largura: 360, altura: 800, topo: 24, baixo: 0 } };

/** Na página: cada toque de verdade (isTrusted), com o rótulo, a folha aberta e o endereço, vai para o robô. */
function contarToques() {
  addEventListener("click", (e) => {
    if (!e.isTrusted) return;
    const el = e.target.closest?.("button, a, [role=button], [role=tab], [role=radio], [role=checkbox], label, input, textarea, select, canvas") ?? e.target;
    const dlg = [...document.querySelectorAll("[role=dialog]")].filter((d) => d.getBoundingClientRect().height > 60).pop();
    const u = new URL(location.href);
    window.__toque?.({
      r: (el.getAttribute?.("aria-label") || el.innerText || el.placeholder || el.getAttribute?.("name") || el.tagName || "").trim().replace(/\s+/g, " ").slice(0, 60),
      d: dlg ? (dlg.getAttribute("aria-label") || dlg.querySelector("h1,h2,h3")?.innerText || "folha").trim().slice(0, 50) : "",
      u: u.pathname + (u.searchParams.get("ver") ? `?${u.searchParams.get("ver")}` : "") + (u.searchParams.get("e") ? "/equipamento" : ""), a: u.searchParams.get("a"), e: u.searchParams.get("e"),
    });
  }, true);
}
/** O toque é de foto (a câmera ou o botão que abre a câmera)? Fica fora da conta da preventiva simples. */
export const toqueDeFoto = (t) => !!t.foto || /^c[âa]mera/i.test(t.d) || /fotograf|^c[âa]mera|foto|obturador/i.test(t.r);

export async function ligarCelular({ base, pessoa, email, pasta, tamanho = 390, motor = "chromium", local = [-16.6869, -49.2648], convite = null, negar = [], lento = false }) {
  const pw = await carregarPlaywright();
  const t = TAMANHOS[tamanho];
  const chromium = motor === "chromium";
  const perfil = path.join(pasta, "perfis", pessoa.normalize("NFD").replace(/[^a-zA-Z]/g, ""));
  fs.mkdirSync(perfil, { recursive: true });
  const ctx = await pw[motor].launchPersistentContext(perfil, {
    ...(chromium ? {} : { serviceWorkers: "block" }), // no WebKit, o que passa pelo service worker não pode ser cortado por aqui
    viewport: { width: t.largura, height: t.altura }, hasTouch: true, deviceScaleFactor: Number(process.env.ROBO_ESCALA) || 1, ...(chromium ? { isMobile: true, args: ["--use-fake-device-for-media-stream", ...(negar.includes("camera") ? [] : ["--use-fake-ui-for-media-stream"])] } : {}),
    userAgent: chromium ? "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36"
      : "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1",
    locale: "pt-BR", timezoneId: "America/Sao_Paulo", permissions: PERMISSOES(chromium).filter((p) => !negar.includes(p)), geolocation: { latitude: local[0], longitude: local[1], accuracy: 10 },
  });
  const cel = { pessoa, ctx, toques: [], erros: [], respostas: [], os: null, semSinal: false, tamanho, pasta, ligado: true };
  await ctx.exposeBinding("__toque", (_, x) => { cel.toques.push({ ...x, foto: !!cel.naFoto, os: cel.os, h: hhmm(), t: Date.now() }); });
  await ctx.addInitScript(scriptRelogio(deslocamento()));
  await ctx.addInitScript(`(${contarToques})();`);
  // O WebKit do Playwright não tem câmera de mentira: um desenho que muda faz as vezes dela (sem isso, o primeiro acesso para na câmera)
  if (!chromium) await ctx.addInitScript((negada) => {
    const abrir = async () => {
      if (negada) throw new DOMException("The request is not allowed by the user agent", "NotAllowedError");
      const c = Object.assign(document.createElement("canvas"), { width: 1280, height: 960 }), x = c.getContext("2d"); let i = 0;
      const pintar = () => { x.fillStyle = `hsl(${(i += 7) % 360} 70% 45%)`; x.fillRect(0, 0, 1280, 960); x.fillStyle = "#fff"; x.fillRect((i * 9) % 1200, 400, 80, 160); }; pintar(); setInterval(pintar, 150);
      return c.captureStream(10);
    };
    const md = navigator.mediaDevices ?? {}; md.getUserMedia = abrir; if (!navigator.mediaDevices) Object.defineProperty(navigator, "mediaDevices", { value: md });
    const p = navigator.permissions, q = p?.query?.bind(p); if (p) p.query = async (d) => (d.name === "camera" ? { state: negada ? "denied" : "granted", addEventListener() {}, removeEventListener() {} } : q(d));
  }, negar.includes("camera"));
  await ctx.addInitScript(`(() => { const f = () => { if (document.getElementById("__seg")) return; const s = document.createElement("style"); s.id = "__seg"; s.textContent = "html:root{--area-segura-topo:${t.topo}px;--area-segura-baixo:${t.baixo}px}"; document.documentElement?.appendChild(s); }; f(); document.addEventListener("DOMContentLoaded", f); })();`);
  await ctx.route("**/*", (r) => {
    const u = new URL(r.request().url());
    if (["data:", "blob:"].includes(u.protocol) || ["localhost", "127.0.0.1"].includes(u.hostname)) return r.continue();
    return r.request().resourceType() === "image" ? r.fulfill({ status: 200, contentType: "image/png", body: PNG }) : r.abort("blockedbyclient");
  });
  const page = cel.page = ctx.pages()[0] ?? await ctx.newPage();
  page.setDefaultTimeout(lento ? 30_000 : 8000);
  page.on("pageerror", (e) => cel.erros.push(`${hhmm()} ${String(e).slice(0, 200)}`));
  page.on("response", (r) => { if (r.status() >= 400 && r.status() !== 401) cel.respostas.push(`${hhmm()} ${r.status()} ${r.request().method()} ${new URL(r.url()).pathname}`); });
  cel.relogio = () => page.evaluate((d) => window.__acertar?.(d), deslocamento()).catch(() => {});
  // Sem internet. No WebKit do Playwright, setOffline também derruba as imagens do próprio aparelho (blob:), o que o iPhone
  // de verdade não faz: lá a rede cai por aqui e o navegador é avisado
  const semRede = (r) => r.abort("internetdisconnected");
  cel.internet = async (tem) => {
    cel.semSinal = !tem;
    if (chromium) return ctx.setOffline(!tem);
    if (tem) await ctx.unroute("http://**", semRede); else await ctx.route("http://**", semRede);
    await page.evaluate((t) => { Object.defineProperty(navigator, "onLine", { configurable: true, get: () => t }); dispatchEvent(new Event(t ? "online" : "offline")); }, tem);
  };
  cel.esperar = (ms) => page.waitForTimeout(ms);
  cel.print = async (nome) => { const d = path.join(pasta, "prints"); fs.mkdirSync(d, { recursive: true }); await page.screenshot({ path: path.join(d, `${tamanho}-${nome}.png`) }).catch(() => {}); };
  cel.texto = () => page.evaluate(() => document.body.innerText);
  // O sistema mata o app: nada de despedida
  cel.desligar = async () => { cel.ligado = false; await ctx.close().catch(() => {}); };
  // Permissão negada de verdade (o navegador não pergunta mais), e o aparelho simples: processador 6 vezes mais lento e 3G
  if (chromium) {
    const cdp = await ctx.newCDPSession(page);
    for (const p of negar) await cdp.send("Browser.setPermission", { permission: { name: NOME_NO_CHROME[p] ?? p }, setting: "denied", origin: base }).catch((e) => cel.erros.push(String(e)));
    if (lento) {
      await cdp.send("Emulation.setCPUThrottlingRate", { rate: 6 });
      await cdp.send("Network.enable");
      cel.rede = (o) => cdp.send("Network.emulateNetworkConditions", { offline: false, latency: 400, downloadThroughput: 50_000, uploadThroughput: 30_000, ...o });
      await cel.rede({});
    }
  }
  // Quem acabou de receber o convite: o celular nunca abriu o Frivo, e a primeira tela é a do link
  if (convite) { await page.goto(convite, { waitUntil: "load", timeout: 60_000 }); await cel.relogio(); return cel; }
  await page.goto(`${base}/tecnico`, { waitUntil: "load" });
  if (/\/login/.test(page.url())) {
    await page.waitForLoadState("networkidle").catch(() => {});
    await page.locator("input[type=email]").first().fill(email);
    await page.locator("input[type=password]").first().fill(SENHA_DEMO);
    await page.locator("button[type=submit]").first().click();
    await page.waitForURL((u) => !/\/login$/.test(u.pathname), { timeout: 60_000 });
    await page.goto(`${base}/tecnico`, { waitUntil: "load" });
  }
  await cel.relogio();
  cel.toques.length = 0;
  return cel;
}
/** O que está na fila do aparelho (IndexedDB), por estado */
export const filaDoCelular = (cel) => cel.page.evaluate(async () => {
  const saida = {};
  for (const d of (await indexedDB.databases()).filter((x) => x.name?.startsWith("frivo-tecnico-"))) {
    const db = await new Promise((ok, err) => { const r = indexedDB.open(d.name); r.onsuccess = () => ok(r.result); r.onerror = () => err(r.error); });
    if (db.objectStoreNames.contains("fila")) for (const op of await new Promise((ok) => { const r = db.transaction("fila").objectStore("fila").getAll(); r.onsuccess = () => ok(r.result); })) saida[op.estado] = (saida[op.estado] ?? 0) + 1;
    db.close();
  }
  return saida;
});
export { agoraDoDia };
