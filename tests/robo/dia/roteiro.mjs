// ROBÔ — UM DIA INTEIRO DA EQUIPE: 5 equipes, 9 técnicos, 30 OS, das 7h às 18h (e a volta no dia seguinte).
//   1. ROBO_DIA=AAAA-MM-DD ROBO_SAIDA=dia.json DATABASE_URL=… npx vite-node --config vitest.config.ts tests/robo/seed-dia.ts
//   2. DATABASE_URL=… node tests/robo/dia/servidor.mjs AAAA-MM-DD
//   3. DATABASE_URL=… node tests/robo/dia/roteiro.mjs dia.json <pasta de saída> [--so=Ana,Bruno] [--de=9] [--ate=12]
// Cada técnico anda no próprio celular; o relógio do dia só anda quando todos terminam o que era daquela hora.
import fs from "node:fs";
import path from "node:path";
import { carregarPlaywright } from "../../e2e/ambiente.mjs";
import { chamar, entrarNaApi } from "../api.mjs";
import { exigirBancoDeTeste } from "../seguranca.mjs";
import { filaDoCelular, ligarCelular } from "./celular.mjs";
import { acertar, hhmm, hora } from "./relogio.mjs";
import * as P from "./passos.mjs";

exigirBancoDeTeste(process.env.DATABASE_URL);
const [arquivo, pasta, ...op] = process.argv.slice(2);
const dia = JSON.parse(fs.readFileSync(arquivo, "utf8"));
const opcao = (n) => op.find((x) => x.startsWith(`--${n}=`))?.split("=")[1];
const so = opcao("so")?.split(","), ateH = Number(opcao("ate") ?? 99), deH = Number(opcao("de") ?? 0);
const base = "http://localhost:3399";
fs.mkdirSync(pasta, { recursive: true });
const OS = new Map(dia.os.map((o) => [o.n, o]));
const CELULAR = { // tamanho da tela e aparelho: Elisa e Ivo com iPhone (WebKit)
  Ana: [390], Bruno: [360], Caio: [360], Diego: [390], Elisa: [390, "webkit"], "Fábio": [360], Gustavo: [390], Helena: [360], Ivo: [390, "webkit"],
};
const cel = {}, falhas = [], anotado = [], feito = {}, tempos = {};
const log = (m) => { console.log(`${hhmm()} ${m}`); };
const nota = (n, texto, quem) => { anotado.push({ h: hhmm(), n, quem, texto }); log(`  OS ${n} ${quem ?? ""}: ${texto}`); };
/** O que o técnico fez de verdade na OS (para comparar com o que cada um vê depois) */
const reg = (n) => (feito[n] ??= { equipamentos: {}, material: [], despesas: [], pausas: [], assinatura: null, encerrada: null, concluida: null, tecnicos: [] });
const fez = (n, quem, id, tudo = true) => { const r = reg(n); r.equipamentos[id] = { quem, tudo }; if (!r.tecnicos.includes(quem)) r.tecnicos.push(quem); };

async function ligar(p) {
  const [tamanho, motor] = CELULAR[p];
  cel[p] = await ligarCelular({ base, pessoa: p, email: dia.pessoas[p].email, pasta, tamanho, motor });
  return cel[p];
}
const irPara = (p, n) => { const l = dia.locais[OS.get(n).cliente]; return cel[p].ctx.setGeolocation({ latitude: l.lat, longitude: l.lon, accuracy: 10 }); };

/* ── blocos ── */
async function chegarEm(p, n) { await irPara(p, n); await P.chegar(cel[p], OS.get(n)); }
async function lote(p, n, de, ate) {
  const c = cel[p], ids = OS.get(n).eqs.slice(de - 1, ate);
  for (const id of ids) {
    const aberto = () => new URL(c.page.url()).searchParams.get("e") === id;
    if (!(await P.ate(aberto, 1500))) await P.abrirEquipamento(c, id);
    if (!(await P.ate(aberto, 5000))) throw new Error("o equipamento não abriu");
    await c.esperar(350); // a tela do anterior sai
    const falta = await P.equipamento(c);
    if (falta) nota(n, `o equipamento ficou com "${falta}"`, p);
    fez(n, p, id);
    if (id !== ids.at(-1)) await P.proximo(c);
  }
}
async function fechar(p, n, { usado = 0, assina = true, foto = null } = {}) {
  const c = cel[p];
  const avisos = await P.concluir(c, { usado, foto });
  for (const a of avisos) nota(n, `ao concluir: ${a}`, p);
  if (!/Conclu[ií]da/.test(await c.texto())) throw new Error("a OS não ficou concluída no app");
  reg(n).concluida = { quem: p, h: hhmm() };
  if (usado) reg(n).material.push(usado);
  if (assina) { const ok = await P.assinar(c); reg(n).assinatura = ok ? "sim" : "falhou"; if (!ok) throw new Error("a assinatura não fechou"); }
}
/** A OS inteira de um equipamento, do Cheguei à assinatura */
const inteira = (p, n, o = {}) => async () => { await chegarEm(p, n); await lote(p, n, 1, 1); await fechar(p, n, o); };

/* ── o escritório ── */
let admin;
const escritorio = async (metodo, url, corpo) => { const r = await chamar(admin, metodo, url, corpo); if (r.status >= 300) throw new Error(`escritório ${metodo} ${url}: ${r.status} ${r.corpo.slice(0, 160)}`); return r.json; };
const trocarTecnico = (n, p) => escritorio("PUT", `/api/ordens/${OS.get(n).os}/atividades/${OS.get(n).a}`, { tecnicoIds: [dia.pessoas[p].tecnicoId], responsavelId: dia.pessoas[p].tecnicoId, equipeId: null });
async function abrirEmergencia() {
  const l = dia.locais.hotel, eq = l.equipamentos[0];
  const p = dia.pessoas.Ivo;
  const os = await escritorio("POST", "/api/ordens", { clienteId: l.clienteId, unidadeId: l.unidadeId, prioridade: "URGENTE", descricao: "Emergência: recepção sem refrigeração", chamadoDoCliente: true, equipamentoIds: [eq],
    execucao: { titulo: "Emergência na recepção", tipoOsId: dia.tipos["Manutenção corretiva"], tecnicoIds: [p.tecnicoId], responsavelId: p.tecnicoId, equipeId: null, veiculoId: p.veiculoId, dataAgendada: hora(dia.dia, 11, 15).toISOString() } });
  const a = (await escritorio("GET", `/api/ordens/${os.id}`)).atividades[0];
  OS.set(27, { n: 27, os: os.id, numero: os.numero, a: a.id, tipo: "Manutenção corretiva", cliente: "hotel", qtd: 1, quem: "Ivo", com: null, eqs: [eq], valor: 0 });
  nota(27, `emergência aberta: ${os.numero}`, "escritório");
}

/* ── o dia ── */
const passos = [];
const as = (h, quem, n, nome, fn) => passos.push({ h, quem, n, nome, fn });
const DIA2 = 24;
const pares = [["Ana", "Bruno"], ["Caio", "Diego"], ["Elisa", "Fábio"], ["Gustavo", "Helena"], ["Ivo"]];
for (const p of pares.flat()) as(7, p, null, "abre o app", async () => { await cel[p].print(`dia-${p}`); });

// Equipe 1: a preventiva de 45, com duas horas sem internet
as(7.5, "Ana", 1, "chega e faz 1 a 6", async () => { await chegarEm("Ana", 1); await lote("Ana", 1, 1, 6); });
as(7.5, "Bruno", 1, "entra na mesma OS e faz 24 a 29", async () => { await cel.Bruno.esperar(4000); await chegarEm("Bruno", 1); await lote("Bruno", 1, 24, 29); });
as(9, "Ana", 1, "sem internet: 7 a 15", async () => { await cel.Ana.internet(false); await lote("Ana", 1, 7, 15); });
as(9, "Bruno", 1, "sem internet: 30 a 38 e a despesa", async () => { await cel.Bruno.internet(false); await lote("Bruno", 1, 30, 38); await P.despesa(cel.Bruno, "24,00", 2); reg(1).despesas.push(24); });
as(10, "Ana", 1, "sem internet: 16 a 23", async () => { await lote("Ana", 1, 16, 23); await cel.Ana.print("sem-internet"); });
as(10, "Bruno", 1, "sem internet: 39 a 45", async () => { await lote("Bruno", 1, 39, 45); });
for (const p of ["Ana", "Bruno"]) as(11, p, 1, "a internet volta: a fila sobe", async () => {
  nota(1, `fila antes de voltar: ${JSON.stringify(await filaDoCelular(cel[p]))}`, p);
  await cel[p].internet(true); const t = Date.now();
  const ok = await P.ate(async () => !Object.keys(await filaDoCelular(cel[p])).length, 120_000, 700);
  nota(1, ok ? `a fila subiu inteira em ${Math.round((Date.now() - t) / 1000)} s` : `a fila NÃO esvaziou: ${JSON.stringify(await filaDoCelular(cel[p]))}`, p);
});
as(11.5, "Ana", 1, "conclui e o cliente assina", async () => { await fechar("Ana", 1, { foto: "concluir-45" }); });
as(14, "Ana", 2, "corretiva, com material a mais (3)", inteira("Ana", 2, { usado: 3 }));
as(14, "Bruno", 3, "vistoria", inteira("Bruno", 3));
as(15.5, "Ana", 4, "preventiva simples", inteira("Ana", 4));
as(16, "Bruno", 5, "preventiva simples", inteira("Bruno", 5));
as(17, "Ana", 6, "começa a corretiva e não termina", async () => { await chegarEm("Ana", 6); await P.equipamento(cel.Ana, { medir: false, semDepois: true, pedidas: false }); reg(6).tecnicos.push("Ana"); nota(6, "o expediente acaba com a OS em andamento", "Ana"); });

// Equipe 2: a preventiva de 20, com o celular reiniciado no meio da foto; depois a peça a mais e a assinatura recusada
as(8, "Caio", 7, "chega e faz 1 a 5", async () => { await chegarEm("Caio", 7); await lote("Caio", 7, 1, 5); });
as(8, "Diego", 7, "entra na mesma OS e faz 11 a 15", async () => { await cel.Diego.esperar(4000); await chegarEm("Diego", 7); await lote("Diego", 7, 11, 15); });
as(9, "Diego", 7, "faz 16 a 20", async () => { await lote("Diego", 7, 16, 20); });
as(9, "Caio", 7, "o celular reinicia no meio de uma foto", async () => {
  const id = OS.get(7).eqs[5];
  await P.abrirEquipamento(cel.Caio, id);
  const antes = cel.Caio.page.getByRole("button", { name: /^Câmera: fotos antes$/ });
  await P.abrirCamera(cel.Caio, antes); await cel.Caio.esperar(900);
  await cel.Caio.page.getByRole("dialog").last().getByRole("button", { name: /^Fotografar/ }).click();
  await cel.Caio.esperar(120); // o aparelho morre logo depois do toque
  const toques = [...cel.Caio.toques]; await cel.Caio.desligar();
  await ligar("Caio"); cel.Caio.toques.push(...toques); cel.Caio.os = 7;
  await cel.Caio.esperar(2500); await cel.Caio.print("religado");
  nota(7, `religado em ${cel.Caio.page.url().slice(base.length)}; tela: ${(await cel.Caio.texto()).replace(/\s+/g, " ").slice(0, 120)}`, "Caio");
  await chegarEm("Caio", 7); await P.abrirEquipamento(cel.Caio, id);
  const tem = await cel.Caio.page.getByRole("button", { name: "Excluir foto 1" }).count();
  nota(7, tem ? "a foto tirada antes de reiniciar está lá" : "a foto tirada no instante do desligamento não ficou", "Caio");
  await lote("Caio", 7, 6, 8);
});
as(10, "Caio", 7, "faz 9 e 10, conclui e o cliente assina", async () => { await lote("Caio", 7, 9, 10); await cel.Caio.esperar(3000); await fechar("Caio", 7); });
as(11.5, "Caio", 8, "corretiva", inteira("Caio", 8));
as(13, "Diego", 9, "instalação, com 2 a mais que o previsto", async () => { await chegarEm("Diego", 9); await lote("Diego", 9, 1, 1); await fechar("Diego", 9, { usado: 2 }); reg(9).previsto = 1; });
as(14, "Caio", 10, "preventiva simples", inteira("Caio", 10));
as(15, "Diego", 11, "vistoria", inteira("Diego", 11));
as(16, "Caio", 12, "preventiva; o cliente recusa a assinatura", async () => {
  await chegarEm("Caio", 12); await lote("Caio", 12, 1, 1); await fechar("Caio", 12, { assina: false });
  await P.recusarAssinatura(cel.Caio, "Quer falar com o gestor antes"); reg(12).assinatura = "recusada";
  await cel.Caio.print("assinatura-recusada");
});

// Equipe 3: a preventiva de 20, a peça que falta e o técnico trocado com gravação no celular
as(8, "Elisa", 13, "chega e faz 1 a 5", async () => { await chegarEm("Elisa", 13); await lote("Elisa", 13, 1, 5); });
as(8, "Fábio", 13, "entra na mesma OS e faz 11 a 15", async () => { await cel["Fábio"].esperar(4000); await chegarEm("Fábio", 13); await lote("Fábio", 13, 11, 15); });
as(9, "Elisa", 13, "faz 6 a 10", async () => { await lote("Elisa", 13, 6, 10); });
as(9, "Fábio", 13, "faz 16 a 20", async () => { await lote("Fábio", 13, 16, 20); });
as(10, "Elisa", 13, "conclui e o cliente assina", async () => { await cel.Elisa.esperar(2000); await fechar("Elisa", 13); });
as(11, "Fábio", 14, "corretiva: falta a peça", async () => {
  await chegarEm("Fábio", 14); await P.equipamento(cel["Fábio"], { medir: false, semDepois: true });
  await P.pausar(cel["Fábio"], "Falta de peça/material", "Capacitor queimado, sem outro no veículo"); reg(14).pausas.push("Falta de peça/material"); reg(14).tecnicos.push("Fábio");
});
as(13, "Elisa", 15, "instalação", inteira("Elisa", 15));
as(14.5, "Fábio", 16, "preventiva simples", inteira("Fábio", 16));
as(15, "Fábio", 14, "a peça chegou: retoma, troca e conclui", async () => {
  await irPara("Fábio", 14); await P.abrirOs(cel["Fábio"], OS.get(14)); await P.retomar(cel["Fábio"]); await P.abrirEquipamento(cel["Fábio"], OS.get(14).eqs[0]);
  await lote("Fábio", 14, 1, 1); await fechar("Fábio", 14, { usado: 1 });
});
as(15.5, "Elisa", 17, "começa sem internet", async () => {
  await chegarEm("Elisa", 17); await cel.Elisa.esperar(1500); await cel.Elisa.internet(false);
  await P.equipamento(cel.Elisa, { semDepois: true }); reg(17).tecnicos.push("Elisa");
  nota(17, `gravado no celular da Elisa: ${JSON.stringify(await filaDoCelular(cel.Elisa))}`, "Elisa");
});
as(15.75, "escritório", 17, "troca o técnico: sai a Elisa, entra o Fábio", async () => { await trocarTecnico(17, "Fábio"); });
as(16, "Elisa", 17, "a internet volta depois da troca", async () => {
  await cel.Elisa.internet(true); await cel.Elisa.esperar(8000);
  nota(17, `fila da Elisa depois de voltar: ${JSON.stringify(await filaDoCelular(cel.Elisa))}; tela: ${(await cel.Elisa.texto()).replace(/\s+/g, " ").slice(0, 220)}`, "Elisa");
  await cel.Elisa.print("trocado-elisa"); await P.irAoDia(cel.Elisa); await cel.Elisa.esperar(3000); await cel.Elisa.print("trocado-elisa-dia");
});
// (a 17 chegou ao Fábio já em andamento: ele termina primeiro; com ela aberta, a 18 pediria para pausar)
as(17.25, "Fábio", 18, "preventiva simples", inteira("Fábio", 18));
as(16.5, "Fábio", 17, "termina a OS que era da Elisa", async () => { await cel["Fábio"].page.reload(); await cel["Fábio"].esperar(1500); await chegarEm("Fábio", 17); await cel["Fábio"].print("trocado-fabio"); await lote("Fábio", 17, 1, 1); await fechar("Fábio", 17); });

// Equipe 4: cliente ausente e técnico trocado antes de chegar
as(8, "Gustavo", 19, "corretiva", inteira("Gustavo", 19));
as(9, "Helena", 20, "instalação", inteira("Helena", 20));
as(10.5, "Gustavo", 21, "cliente ausente: encerra sem concluir", async () => {
  await chegarEm("Gustavo", 21); await P.pausar(cel.Gustavo, "Cliente ausente", "Portão fechado, ninguém atende"); reg(21).pausas.push("Cliente ausente"); reg(21).tecnicos.push("Gustavo");
  await P.encerrarSemConcluir(cel.Gustavo, "Ligar antes de ir"); reg(21).encerrada = "Cliente ausente"; await cel.Gustavo.print("cliente-ausente");
});
as(13, "Helena", 22, "vistoria", inteira("Helena", 22));
as(13.5, "escritório", 23, "troca o técnico antes da visita: Gustavo por Helena", async () => { await trocarTecnico(23, "Helena"); });
as(14, "Gustavo", 23, "vê que a OS saiu do dia", async () => { await cel.Gustavo.page.reload(); await cel.Gustavo.esperar(2500); await cel.Gustavo.print("trocado-gustavo"); nota(23, `Meu dia do Gustavo: ${(await cel.Gustavo.texto()).replace(/\s+/g, " ").slice(0, 260)}`, "Gustavo"); });
as(14, "Helena", 23, "atende a OS que veio na troca", async () => { await cel.Helena.page.reload(); await cel.Helena.esperar(2500); await inteira("Helena", 23)(); });
as(16, "Helena", 24, "instalação, sem material previsto", inteira("Helena", 24, { usado: 1 }));

// Equipe 5: a emergência no meio de outra OS
as(8, "Ivo", 25, "preventiva simples", inteira("Ivo", 25));
as(9.5, "Ivo", 26, "começa a corretiva", async () => { await chegarEm("Ivo", 26); await P.equipamento(cel.Ivo, { semDepois: true, medir: false }); });
as(11, "escritório", 27, "abre a emergência para o Ivo", abrirEmergencia);
as(11.25, "Ivo", 27, "larga a 26, atende a emergência", async () => {
  await cel.Ivo.page.reload(); await cel.Ivo.esperar(2500); await cel.Ivo.print("emergencia");
  await irPara("Ivo", 27); await P.irAoDia(cel.Ivo); await P.chegar(cel.Ivo, OS.get(27), { pausarOutra: "Outro" }); reg(26).pausas.push("Outro");
  await lote("Ivo", 27, 1, 1); await fechar("Ivo", 27, { usado: 1 });
});
as(12, "Ivo", 26, "volta, lança a despesa com cupom e conclui", async () => {
  await irPara("Ivo", 26); await P.abrirOs(cel.Ivo, OS.get(26)); await P.retomar(cel.Ivo); await P.abrirEquipamento(cel.Ivo, OS.get(26).eqs[0]);
  await lote("Ivo", 26, 1, 1); await P.despesa(cel.Ivo, "38,50"); reg(26).despesas.push(38.5); await fechar("Ivo", 26);
});
as(13.5, "Ivo", 28, "preventiva simples", inteira("Ivo", 28));
as(15, "Ivo", 29, "vistoria", inteira("Ivo", 29));
as(16.5, "Ivo", 30, "instalação", inteira("Ivo", 30));

as(18, "todos", null, "fim do expediente", async () => {
  for (const [p, c] of Object.entries(cel)) { const f = await filaDoCelular(c).catch(() => "?"); if (Object.keys(f).length) nota(null, `fila às 18h: ${JSON.stringify(f)}`, p); await c.print(`fim-${p}`); }
});
// No dia seguinte: a OS que virou a noite e a volta ao cliente ausente
as(DIA2 + 7.5, "escritório", 21, "remarca a visita do cliente ausente", async () => {
  const o = OS.get(21);
  // a mesma atividade, com a nova data (reagendar, como o escritório faz)
  await escritorio("PUT", `/api/ordens/${o.os}/atividades/${o.a}`, { dataAgendada: hora(dia.dia, DIA2 + 9).toISOString() });
});
as(DIA2 + 8, "Ana", 6, "abre a OS que virou a noite e conclui", async () => {
  await cel.Ana.desligar(); const t = [...cel.Ana.toques]; await ligar("Ana"); cel.Ana.toques.push(...t); cel.Ana.os = 6; await cel.Ana.esperar(2000); await cel.Ana.print("virou-a-noite");
  await irPara("Ana", 6); await P.abrirOs(cel.Ana, OS.get(6)); await P.abrirEquipamento(cel.Ana, OS.get(6).eqs[0]); await lote("Ana", 6, 1, 1); await fechar("Ana", 6, { foto: "concluir-virou-a-noite" });
});
as(DIA2 + 9, "Gustavo", 21, "volta ao cliente ausente e conclui", async () => { await cel.Gustavo.page.reload(); await cel.Gustavo.esperar(2500); await inteira("Gustavo", 21)(); });
as(DIA2 + 10, "todos", null, "confere as filas", async () => { for (const [p, c] of Object.entries(cel)) { const f = await filaDoCelular(c).catch(() => "?"); if (Object.keys(f).length) nota(null, `fila no fim: ${JSON.stringify(f)}`, p); } });

/* ── a execução ── */
const gravar = () => fs.writeFileSync(path.join(pasta, "dia-feito.json"), JSON.stringify({ dia: dia.dia, empresaId: dia.empresaId, os: [...OS.values()], pessoas: dia.pessoas, feito, falhas, anotado, tempos,
  toques: Object.fromEntries(Object.entries(cel).map(([p, c]) => [p, c.toques])), erros: Object.fromEntries(Object.entries(cel).map(([p, c]) => [p, { js: c.erros, rede: c.respostas }])) }, null, 1));
const pw = await carregarPlaywright();
acertar(hora(dia.dia, 6, 50));
admin = await entrarNaApi(pw.request, base, "marina@polarclima.exemplo");
const doDia = passos.filter((x) => x.h <= ateH && x.h >= deH && (!so || so.includes(x.quem) || x.quem === "todos" || x.quem === "escritório"));
const gente = pares.flat().filter((p) => !so || so.includes(p));
for (let i = 0; i < gente.length; i += 3) await Promise.all(gente.slice(i, i + 3).map((p) => ligar(p)));
for (const h of [...new Set(doDia.map((x) => x.h))].sort((a, b) => a - b)) {
  acertar(hora(dia.dia, Math.floor(h), Math.round((h % 1) * 60)));
  await Promise.all(Object.values(cel).map((c) => c.relogio()));
  const agora = doDia.filter((x) => x.h === h);
  log(`── ${agora.length} passo(s)`);
  await Promise.all([...new Set(agora.map((x) => x.quem))].map(async (quem) => {
    for (const x of agora.filter((y) => y.quem === quem)) {
      const c = cel[quem]; if (c) c.os = x.n;
      const t = Date.now();
      try { await x.fn(); log(`  ok ${quem} · OS ${x.n ?? "-"} · ${x.nome} (${Math.round((Date.now() - t) / 1000)} s)`); }
      catch (e) {
        const msg = String(e.message).replace(/\u001b\[\d+m/g, "").split("\n").slice(0, 3).join(" ").slice(0, 260);
        falhas.push({ h: hhmm(), quem, n: x.n, nome: x.nome, msg }); log(`  FALHOU ${quem} · OS ${x.n ?? "-"} · ${x.nome}: ${msg}`);
        if (cel[quem]?.ligado) { await cel[quem].print(`falha-${x.n}-${quem}`); await cel[quem].page.reload().catch(() => {}); await cel[quem].esperar(1500); }
      }
      if (x.n) tempos[`${x.n}`] = (tempos[`${x.n}`] ?? 0) + (Date.now() - t);
      if (cel[quem]) cel[quem].os = null;
    }
  }));
  gravar();
}
gravar();
for (const c of Object.values(cel)) await c.desligar();
await admin.dispose();
console.log(`fim: ${falhas.length} falha(s)`);
