// ROBÔ — UM DIA INTEIRO: os prints de antes e depois das telas corrigidas, em 390 (Ana) e 360 (Bruno).
//   DATABASE_URL=… node tests/robo/dia/antes-depois.mjs dia.json <pasta> <antes|depois>
// Roda no servidor que estiver em localhost:3399 (o build antigo ou o novo), com o cenário recém-criado (seed-dia.ts).
import fs from "node:fs";
import { exigirBancoDeTeste } from "../seguranca.mjs";
import { ligarCelular } from "./celular.mjs";
import { acertar, hora } from "./relogio.mjs";
import * as P from "./passos.mjs";

exigirBancoDeTeste(process.env.DATABASE_URL);
const [arquivo, pasta, quando] = process.argv.slice(2);
const dia = JSON.parse(fs.readFileSync(arquivo, "utf8"));
const OS = new Map(dia.os.map((o) => [o.n, o]));
acertar(hora(dia.dia, 14, 0));

/** [pessoa, tamanho, preventiva simples, a que vai parar, a que o servidor não entrega] */
for (const [p, tamanho, simples, parada, falha] of [["Ana", 390, 4, 2, 6], ["Bruno", 360, 5, 3, 1]]) {
  const cel = await ligarCelular({ base: "http://localhost:3399", pessoa: p, email: dia.pessoas[p].email, pasta, tamanho });
  const { page } = cel, foto = (n) => cel.print(`${quando}-${n}`);
  const perto = (n) => { const l = dia.locais[OS.get(n).cliente]; return cel.ctx.setGeolocation({ latitude: l.lat, longitude: l.lon, accuracy: 10 }); };
  const passo = async (nome, fn) => { try { await fn(); console.log(`ok ${tamanho} ${nome}`); } catch (e) { console.log(`FALHOU ${tamanho} ${nome}: ${String(e.message).split("\n")[0]}`); await foto(`falha-${nome}`); await page.reload(); await cel.esperar(1500); } };
  await passo("concluir", async () => {
    await perto(simples); await P.chegar(cel, OS.get(simples)); await P.abrirEquipamento(cel, OS.get(simples).eqs[0]).catch(() => {}); await P.equipamento(cel); await P.voltarAOs(cel);
    await P.tocar(cel, page.getByRole("button", { name: /^Concluir atividade$/ }).last(), 1000);
    await P.tocar(cel, page.locator("[data-nao-usei-material]:visible"), 900);
    await P.tocar(cel, "[data-confirmar-conclusao]", 1200);
    await foto("concluir-com-menos");
    await P.tocar(cel, "[data-concluir-menos]", 5500);
    await page.locator("[data-aceite-assinar]").first().evaluate((e) => e.scrollIntoView({ block: "center" })); await cel.esperar(500);
    await foto("cliente-nao-assinou");
    const r = page.locator("[data-aceite-recusou]:visible");
    if (await r.count()) {
      await P.tocar(cel, r, 700); await P.tocar(cel, page.locator("[data-motivo-recusa]").nth(2), 300); await foto("cliente-nao-assinou-motivo");
      await P.tocar(cel, "[data-confirmar-recusa]", 5500); await foto("cliente-nao-assinou-registrado");
    }
  });
  await passo("parado", async () => {
    await perto(parada); await P.chegar(cel, OS.get(parada)); await P.pausar(cel, "Outro", "Atender outro local"); await P.irAoDia(cel); await cel.esperar(5000);
    await page.locator("[data-secao-parado]").first().evaluate((e) => e.scrollIntoView({ block: "center" })); await foto("cartao-parado");
  });
  await passo("nao-baixada", async () => {
    await page.route(`**/api/tecnico/atividades/${OS.get(falha).a}*`, (r) => r.fulfill({ status: 500, contentType: "application/json", body: "{}" }));
    await page.evaluate((a) => { history.pushState(null, "", `/tecnico?ver=os&a=${a}x`); dispatchEvent(new PopStateEvent("popstate")); }, OS.get(falha).a);
    await cel.esperar(2500); await foto("os-nao-baixada");
  });
  // O servidor lento: a lista de hoje já está no celular
  await passo("lista-lenta", async () => {
    await P.irAoDia(cel); await cel.esperar(4000);
    await page.route("**/api/tecnico/meu-dia*", async (r) => { await new Promise((x) => setTimeout(x, 12_000)); await r.continue().catch(() => {}); });
    await page.goto("http://localhost:3399/tecnico", { waitUntil: "load" }); await cel.esperar(3500); await foto("lista-com-servidor-lento");
  });
  await cel.desligar();
}
