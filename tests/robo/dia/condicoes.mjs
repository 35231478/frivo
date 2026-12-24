// ROBÔ — CONDIÇÕES RUINS: o que acontece na rua com o celular, uma condição por técnico, e a conferência no banco local.
//   1. seed-dia.ts e servidor.mjs, como no roteiro.mjs (docs/app-tecnico/uma-semana.md)
//   2. DATABASE_URL=… node tests/robo/dia/condicoes.mjs dia.json <pasta> [--so=envio,cheio,…] [--tamanho=360] [--motor=webkit] [--troca=pid]
// Em cada uma: tudo que o técnico gravou está no escritório, nada entrou em dobro e a tela diz o que falta subir.
import fs from "node:fs";
import { execFileSync } from "node:child_process";
import { exigirBancoDeTeste } from "../seguranca.mjs";
import { ligarCelular } from "./celular.mjs";
import { acertar, deslocamento, hhmm, hora } from "./relogio.mjs";
import * as P from "./passos.mjs";

exigirBancoDeTeste(process.env.DATABASE_URL);
const [arquivo, pasta, ...op] = process.argv.slice(2);
const opcao = (n) => op.find((x) => x.startsWith(`--${n}=`))?.split("=")[1];
const dia = JSON.parse(fs.readFileSync(arquivo, "utf8"));
const OS = new Map(dia.os.map((o) => [o.n, o]));
const base = "http://localhost:3399", tamanho = Number(opcao("tamanho") ?? 390), so = opcao("so")?.split(",");
const sql = (q) => JSON.parse(execFileSync("psql", [process.env.DATABASE_URL, "-Atc", `select coalesce(json_agg(x),'[]') from (${q}) x`], { maxBuffer: 1 << 28 }).toString());
const falhas = [], atual = {}; // o último celular de cada condição (o print de quando algo para no meio)
const conferir = (cond, texto, ok, extra = "") => { console.log(`${ok ? "ok    " : "FALHOU"} ${cond}: ${texto}${ok ? "" : ` ${extra}`}`); if (!ok) falhas.push(`${cond}: ${texto} ${extra}`); };

const ligar = async (p, sub = "") => { const cel = await ligarCelular({ base, pessoa: p, email: dia.pessoas[p].email, pasta: `${pasta}${sub}`, tamanho, motor: opcao("motor") ?? "chromium" }); await P.abrirODia(cel); atual[p] = cel; return cel; };
const perto = (cel, n) => { const l = dia.locais[OS.get(n).cliente]; return cel.ctx.setGeolocation({ latitude: l.lat, longitude: l.lon, accuracy: 10 }); };
const recarregar = async (cel) => { await cel.page.reload({ waitUntil: "load" }).catch(() => {}); await cel.esperar(2500); };
const botao = (cel, nome) => cel.page.getByRole("button", { name: nome });
const vis = async (l) => (await l.count()) > 0 && await l.first().isVisible().catch(() => false);
/** A fila do aparelho que ainda não subiu */
const fila = (cel) => cel.page.evaluate(async () => {
  const s = [];
  for (const d of (await indexedDB.databases()).filter((x) => x.name?.startsWith("frivo-tecnico-"))) {
    const db = await new Promise((ok) => { const r = indexedDB.open(d.name); r.onsuccess = () => ok(r.result); });
    for (const o of await new Promise((ok) => { const r = db.transaction("fila").objectStore("fila").getAll(); r.onsuccess = () => ok(r.result); })) if (o.estado !== "enviada") s.push({ tipo: o.tipo, estado: o.estado, c: o.dados?.clientId ?? null, item: o.dados?.itemId ?? null, erro: o.erro ?? null });
    db.close();
  }
  return s;
});
const fotosDe = (f) => f.filter((o) => /^foto/i.test(o.tipo)).map((o) => o.c);
const vazia = async (cel, ms = 45_000) => P.ate(async () => (await fila(cel)).length === 0, ms, 500);
const noBanco = (n) => ({
  fotos: sql(`select client_id c from fotos_atendimento where atividade_id='${OS.get(n).a}'`).map((x) => x.c),
  respostas: sql(`select equipamento_id e, item_id i from checklist_respostas where atividade_id='${OS.get(n).a}'`).map((x) => `${x.e}|${x.i}`),
  situacao: sql(`select status, concluida_em c, iniciada_em i from atividades_os where id='${OS.get(n).a}'`)[0],
});
/** Tudo que estava na fila está no banco, uma vez só */
function semPerda(cond, n, antes) {
  const b = noBanco(n), f = fotosDe(antes), faltam = f.filter((c) => !b.fotos.includes(c));
  conferir(cond, `${f.length} fotos no escritório`, f.length > 0 && !faltam.length, `faltam ${faltam.length}`);
  conferir(cond, "nenhuma foto em dobro", new Set(b.fotos).size === b.fotos.length, `${b.fotos.length} linhas`);
  conferir(cond, `${b.respostas.length} respostas, nenhuma em dobro`, b.respostas.length > 0 && new Set(b.respostas).size === b.respostas.length);
}
/** O serviço de um equipamento sem sinal */
async function servicoSemSinal(cel, n, antes = 3) {
  await perto(cel, n); await recarregar(cel); await cel.internet(false); await P.chegar(cel, OS.get(n));
  if (!/[&?]e=/.test(cel.page.url())) await P.abrirEquipamento(cel, OS.get(n).eqs[0]).catch(() => {});
  const a = botao(cel, /^(Câmera: fotos antes|Antes)$/); if (await vis(a)) await P.fotografar(cel, a, { quantas: antes });
  await P.equipamento(cel);
}

const CONDICOES = {
  /** O sinal cai no meio do envio: a resposta se perde (o servidor já gravou), o pedido não sai, o servidor falha */
  async envio(c) {
    const cel = await ligar("Caio"), n = 10; await servicoSemSinal(cel, n); await P.voltarAOs(cel);
    const antes = await fila(cel); await cel.print(`${c}-1-sem-sinal`);
    let vez = 0, recebidas = 0;
    await cel.page.route("**/api/tecnico/sync", async (r) => {
      vez++;
      if (vez <= 2) { await r.fetch().catch(() => {}); recebidas++; await cel.esperar(800); return r.abort("connectionreset"); } // o servidor gravou; o celular não soube
      if (vez === 3) return r.abort("internetdisconnected");
      if (vez === 4) return r.fulfill({ status: 503, body: "" });
      await new Promise((x) => setTimeout(x, 900)); return r.continue();
    });
    await cel.internet(true); await cel.esperar(700); await cel.print(`${c}-2-enviando`);
    for (let i = 0; i < 6; i++) { await cel.esperar(3000); await cel.page.evaluate(() => dispatchEvent(new Event("online"))); }
    conferir(c, "o servidor recebeu lotes sem o celular saber", recebidas === 2, String(recebidas));
    conferir(c, "a fila esvaziou", await vazia(cel), JSON.stringify((await fila(cel)).slice(0, 3)));
    await cel.print(`${c}-3-tudo-enviado`); semPerda(c, n, antes); await cel.desligar();
  },
  /** O armazenamento do celular cheio no meio das fotos */
  async cheio(c) {
    const cel = await ligar("Diego"), n = 9; await perto(cel, n); await recarregar(cel); await cel.internet(false); await P.chegar(cel, OS.get(n));
    if (!/[&?]e=/.test(cel.page.url())) await P.abrirEquipamento(cel, OS.get(n).eqs[0]).catch(() => {});
    await P.fotografar(cel, botao(cel, /^(Câmera: fotos antes|Antes)$/), { quantas: 2 });
    // Sem espaço, o navegador desfaz a gravação (a cota do Chromium simulado não se aplica ao banco já aberto)
    await cel.page.evaluate(() => { const g = window.__gravar = { add: IDBObjectStore.prototype.add, put: IDBObjectStore.prototype.put }; for (const k of ["add", "put"]) IDBObjectStore.prototype[k] = function (...x) { const r = g[k].apply(this, x); this.transaction.abort(); return r; }; });
    const ja = fotosDe(await fila(cel)).length;
    await P.fotografar(cel, botao(cel, /^(Câmera: fotos depois|Depois)$/), { semFechar: true });
    const avisou = await P.ate(async () => /Libere espaço/.test(await cel.texto()), 4000); await cel.print(`${c}-1-aviso`);
    const depois = fotosDe(await fila(cel)).length;
    conferir(c, "a foto que não coube é avisada", avisou && depois === ja, `fila ${ja} → ${depois}`);
    await cel.page.evaluate(() => Object.assign(IDBObjectStore.prototype, window.__gravar)); // liberou espaço
    for (let i = 0; i < 2; i++) { const f = botao(cel, /^(Pronto|Fechar a câmera)/); if (await vis(f)) await P.tocar(cel, f, 600); }
    await P.equipamento(cel); const antes = await fila(cel); await cel.internet(true);
    conferir(c, "a fila esvaziou", await vazia(cel)); semPerda(c, n, antes); await cel.desligar();
  },
  /** O relógio do celular um dia adiantado: a hora do escritório é a certa */
  async relogio(c) {
    const cel = await ligar("Elisa"), n = 15; await perto(cel, n);
    await cel.page.evaluate((d) => window.__acertar(d), deslocamento() + 26 * 3600_000); await recarregar(cel);
    conferir(c, "a lista é a de hoje", (await cel.texto()).includes(OS.get(n).numero)); await cel.print(`${c}-1-hoje`);
    await cel.internet(false); await P.chegar(cel, OS.get(n)); if (!/[&?]e=/.test(cel.page.url())) await P.abrirEquipamento(cel, OS.get(n).eqs[0]).catch(() => {});
    await P.equipamento(cel); const antes = await fila(cel); const certo = Date.now() + deslocamento();
    await P.concluir(cel).catch((e) => conferir(c, "concluiu", false, e.message)); await cel.internet(true);
    conferir(c, "a fila esvaziou", await vazia(cel)); semPerda(c, n, antes);
    const s = noBanco(n).situacao; const dif = (x) => Math.abs(new Date(`${String(x).replace(" ", "T").replace(/Z?$/, "")}Z`).getTime() - certo) / 60_000;
    conferir(c, "início e conclusão com a hora certa", dif(s.i) < 15 && dif(s.c) < 15, `${s.i} ${s.c}, agora ${new Date(certo).toISOString()}`); await cel.print(`${c}-2-concluida`); await cel.desligar();
  },
  /** O sistema fecha o app com a despesa e o serviço extra no meio, e com a câmera aberta (pouca memória) */
  async formulario(c) {
    let cel = await ligar("Fábio"); const n = 16; await servicoSemSinal(cel, n); await P.voltarAOs(cel);
    const extra = async () => { const a = cel.page.getByRole("tab", { name: /^Extras/ }); if (await vis(a)) await P.tocar(cel, a, 400); await P.tocar(cel, "[data-novo-adicional]", 1000); };
    await extra();
    await P.tocar(cel, "[data-modal-adicional] textarea", 50); await cel.page.keyboard.type("Troca do controle remoto da sala");
    await P.fotografar(cel, cel.page.locator("[data-modal-adicional]").getByRole("button", { name: /foto|câmera/i })); await cel.esperar(700);
    const url = cel.page.url(); await cel.desligar(); cel = await ligar("Fábio"); await cel.page.goto(url).catch(() => {}); await cel.esperar(2000); await cel.internet(false);
    await extra(); await cel.print(`${c}-1-extra-recuperado`);
    conferir(c, "o serviço extra volta com o texto e a foto", (await cel.page.locator("[data-modal-adicional] textarea").first().inputValue()) === "Troca do controle remoto da sala" && await cel.page.locator("[data-modal-adicional] img").count() === 1);
    if (await vis(cel.page.locator("[data-salvar-adicional]"))) await P.tocar(cel, "[data-salvar-adicional]", 1200);
    // a câmera aberta com duas fotos tiradas, sem tocar em Pronto
    const total = () => noBanco(n).fotos.length; await P.voltarAOs(cel); await P.tocar(cel, cel.page.getByRole("tab", { name: /^Equipamentos/ }), 500); await P.abrirEquipamento(cel, OS.get(n).eqs[0]); const ja = total() + fotosDe(await fila(cel)).length;
    await P.fotografar(cel, botao(cel, /^(Câmera: fotos depois|Depois)$/), { quantas: 2, semFechar: true }); await cel.print(`${c}-2-camera-aberta`);
    if (!opcao("motor")) await (await cel.ctx.newCDPSession(cel.page)).send("Memory.simulatePressureNotification", { level: "critical" }).catch(() => {});
    await cel.desligar(); cel = await ligar("Fábio");
    conferir(c, "a fila esvaziou", await vazia(cel));
    const extras = sql(`select s.id, (select count(*)::int from servicos_adicionais_fotos f where f.servico_id=s.id) fotos from servicos_adicionais s where s.atividade_id='${OS.get(n).a}'`);
    conferir(c, "um serviço extra, com a foto", extras.length === 1 && extras[0].fotos === 1, JSON.stringify(extras));
    conferir(c, `as 2 fotos da câmera aberta ficam (${ja + 2})`, total() === ja + 2, String(total())); await cel.print(`${c}-3-enviado`); await cel.desligar();
  },
  /** Dois celulares com o mesmo usuário, e a troca de aparelho com gravações no antigo */
  async aparelhos(c) {
    const a = await ligar("Helena"), n = 20; await servicoSemSinal(a, n); const antes = await fila(a);
    const b = await ligar("Helena", "/novo"); await perto(b, n); await recarregar(b); await b.print(`${c}-1-aparelho-novo`);
    conferir(c, "o aparelho novo mostra a OS", (await b.texto()).includes(OS.get(n).numero));
    await P.chegar(b, OS.get(n)); if (!/[&?]e=/.test(b.page.url())) await P.abrirEquipamento(b, OS.get(n).eqs[0]).catch(() => {});
    await P.fotografar(b, botao(b, /^(Câmera: fotos antes|Antes)$/), { quantas: 1 }); conferir(c, "o novo enviou", await vazia(b));
    await a.internet(true); await a.esperar(5000); await a.print(`${c}-2-aparelho-antigo`); await P.tocar(a, "[data-sync]:visible", 1200); await a.print(`${c}-3-antigo-sincronizacao`);
    conferir(c, "o antigo diz que nada foi perdido", /Nada foi perdido/i.test(await a.texto()), (await a.texto()).replace(/\n+/g, " | ").slice(0, 300));
    conferir(c, "a fila do antigo continua inteira", (await fila(a)).length === antes.length);
    await a.ctx.clearCookies(); await a.desligar(); const a2 = await ligar("Helena"); // entra de novo no antigo
    conferir(c, "o antigo envia ao entrar de novo", await vazia(a2)); semPerda(c, n, antes);
    conferir(c, "a foto do aparelho novo ficou", noBanco(n).fotos.length === fotosDe(antes).length + 1, `${noBanco(n).fotos.length} de ${fotosDe(antes).length + 1}`);
    await b.desligar(); await a2.desligar();
  },
  /** A bateria acaba com o Concluir aberto e preenchido; depois, no meio do envio da conclusão */
  async bateria(c) {
    let cel = await ligar("Ivo"); const n = 25; await servicoSemSinal(cel, n); const url0 = new URL(cel.page.url()), antesDeApagar = await fila(cel); await P.voltarAOs(cel);
    await P.tocar(cel, botao(cel, /^Concluir atividade$/).last(), 1000);
    if (await vis(cel.page.locator("[data-buscar-material]:visible, [data-acrescentar-material] button:visible"))) await P.acrescentarMaterial(cel, 2);
    await cel.esperar(700); await cel.print(`${c}-1-antes-de-apagar`);
    const linhas = await cel.page.locator("[data-linha-material-padrao]").count();
    await cel.desligar(); cel = await ligar("Ivo"); await cel.page.goto(`${base}/tecnico?ver=os&a=${url0.searchParams.get("a")}`).catch(() => {}); await cel.esperar(2000); await cel.internet(false);
    await P.tocar(cel, botao(cel, /^Concluir atividade$/).last(), 1200); await cel.print(`${c}-2-religado`);
    conferir(c, "o material da lista volta", (await cel.page.locator("[data-linha-material-padrao]").count()) === linhas, `${linhas} linhas antes`);
    await P.tocar(cel, cel.page.getByRole("dialog").last().getByRole("button", { name: "Fechar" }), 700);
    await P.concluir(cel).catch(async (e) => { conferir(c, "concluiu", false, e.message.slice(0, 200)); await cel.print(`${c}-x`); });
    await cel.page.route("**/api/tecnico/sync", async (r) => { await r.fetch().catch(() => {}); }); // o servidor recebe, o celular apaga
    await cel.internet(true); await cel.esperar(2500); await cel.desligar(); cel = await ligar("Ivo");
    conferir(c, "a fila esvaziou", await vazia(cel)); semPerda(c, n, antesDeApagar); const s = noBanco(n).situacao;
    conferir(c, "concluída uma vez", s.status === "CONCLUIDA", s.status);
    const mat = sql(`select descricao, quantidade::float q from atividade_materiais where atividade_id='${OS.get(n).a}' and removido_em is null`);
    conferir(c, "material uma vez", mat.length <= Math.max(1, linhas) && new Set(mat.map((m) => m.descricao)).size === mat.length, JSON.stringify(mat)); await cel.print(`${c}-3-enviado`); await cel.desligar();
  },
  /** Versão nova publicada com a OS em andamento (só com servidor-versoes.mjs: --so=versao --troca=<pid dele> [--nova=<pasta>]) */
  async versao(c) {
    const cel = await ligar("Ivo"), n = 25; const sw = () => cel.page.evaluate(() => !!navigator.serviceWorker?.controller);
    conferir(c, "o app instalado guardou os arquivos", await P.ate(async () => { if (await sw()) return true; await recarregar(cel); return sw(); }, 120_000, 4000));
    await cel.page.goto("about:blank"); await cel.page.goto(`${base}/tecnico`); await cel.esperar(2500); // aberto de novo, já pelos arquivos guardados
    await servicoSemSinal(cel, n); const antes = await fila(cel);
    // o app foi fechado e aberto em "Hoje", ainda sem sinal: a tela da OS não foi aberta nesta vez
    await cel.page.goto("about:blank"); await cel.page.goto(`${base}/tecnico`); await cel.esperar(3000); cel.erros.length = 0;
    const pagina = await cel.page.evaluate(() => (window.__aMesma = 1));
    process.kill(Number(opcao("troca")), "SIGUSR2"); await cel.esperar(15_000);
    await cel.internet(true); conferir(c, "a fila da versão antiga sobe para a nova", await vazia(cel)); semPerda(c, n, antes);
    // os arquivos guardados passam a ser os da versão nova (o navegador procura versão nova ao abrir, em aviso e a cada 24 h)
    const nova = fs.readFileSync(opcao("nova") ? `${opcao("nova")}/.next/BUILD_ID` : new URL("../../../.next/BUILD_ID", import.meta.url), "utf8").trim();
    const guardados = () => cel.page.evaluate(async () => { const s = []; for (const n of await caches.keys()) if (/precache/.test(n)) for (const r of await (await caches.open(n)).keys()) s.push(r.url); return s.filter((u) => /_buildManifest/.test(u)).map((u) => u.split("/static/")[1].split("/")[0]); });
    await cel.page.evaluate(() => { window.__trocou = 0; navigator.serviceWorker.addEventListener("controllerchange", () => window.__trocou++); });
    const trocou = await P.ate(async () => { await cel.page.evaluate(() => navigator.serviceWorker.getRegistration().then((r) => r.update()).then(() => 1, () => 0)); const g = await guardados(); return g.length === 1 && g[0] === nova; }, 90_000, 3000);
    conferir(c, "a versão nova assumiu com o app aberto", trocou, JSON.stringify([await guardados(), nova, await cel.page.evaluate(async () => { const r = await navigator.serviceWorker.getRegistration(); return [window.__trocou, r.installing?.state, r.waiting?.state, r.active?.state]; })])); await cel.esperar(3000); await cel.print(`${c}-1-versao-nova`);
    conferir(c, "o técnico segue na tela em que estava", (await cel.page.evaluate(() => window.__aMesma).catch(() => 0)) === pagina);
    // celular cheio: o navegador apaga os arquivos temporários, e os da versão antiga já não existem no servidor
    await (await cel.ctx.newCDPSession(cel.page)).send("Network.clearBrowserCache"); await cel.page.evaluate(() => caches.delete("frivo-assets"));
    for (const nome of ["Chat", "Perfil"]) {
      await P.tocar(cel, cel.page.locator("nav").last().getByText(nome, { exact: true }), 3000); await cel.print(`${c}-2-${nome}`);
      const t = await cel.texto(); conferir(c, `${nome} abre depois da troca`, !/ainda não está no celular|Página indisponível/.test(t) && !(await vis(cel.page.locator("[data-vista-carregando]"))), t.slice(0, 120));
    }
    await P.irAoDia(cel); await P.tocar(cel, botao(cel, /^Continuar/).first(), 5000); await cel.print(`${c}-3-os`);
    conferir(c, "a OS em andamento abre depois da troca", !(await vis(cel.page.locator("[data-tela-sem-sinal], [data-vista-carregando], [data-pagina-erro]"))), (await cel.texto()).slice(0, 160));
    await P.voltarAOs(cel); await P.abrirEquipamento(cel, OS.get(n).eqs[0]); const ja = noBanco(n).fotos.length;
    await P.fotografar(cel, botao(cel, /^(Câmera: fotos depois|Depois)$/)); conferir(c, "a câmera abre e a foto sobe", await P.ate(async () => noBanco(n).fotos.length === ja + 1, 20_000, 500)); await cel.print(`${c}-4-camera`);
    await P.voltarAOs(cel); await P.concluir(cel); conferir(c, "a fila esvaziou", await vazia(cel)); conferir(c, "concluída", noBanco(n).situacao.status === "CONCLUIDA", noBanco(n).situacao.status);
    await cel.internet(false); await cel.page.goto("about:blank"); await cel.page.goto(`${base}/tecnico`).catch(() => {}); await cel.esperar(6000); await cel.print(`${c}-5-aberto-sem-sinal`);
    conferir(c, "abre sem sinal na versão nova", /Meu dia/.test(await cel.texto().catch(() => "")), cel.erros.slice(0, 3).join(" | ")); await cel.desligar();
  },
};

const DE = { envio: "Caio", cheio: "Diego", relogio: "Elisa", formulario: "Fábio", aparelhos: "Helena", bateria: "Ivo", versao: "Ivo" };
acertar(hora(dia.dia, 9, 0));
const nomes = Object.keys(CONDICOES).filter((k) => (so ? so.includes(k) : k !== "versao"));
/** Três de cada vez: cada condição tem o próprio técnico e a própria OS */
const vez = [...nomes]; await Promise.all([0, 1, 2].map(async () => {
  for (let k; (k = vez.shift());) { const t = Date.now(); try { await CONDICOES[k](k); } catch (e) { await atual[DE[k]]?.print(`${k}-x`).catch(() => {}); conferir(k, "chegou ao fim", false, String(e.message).slice(0, 400)); } console.log(`— ${k}: ${Math.round((Date.now() - t) / 1000)} s (${hhmm()})`); }
}));
console.log(falhas.length ? `\n${falhas.length} falha(s)\n${falhas.join("\n")}` : "\nNenhuma perda e nada em dobro.");
process.exit(falhas.length ? 1 : 0);
