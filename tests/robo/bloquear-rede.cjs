// ROBÔ DE VARREDURA — bloqueio de rede do SERVIDOR (tests/robo/README.md).
// Carregado com `node --require` no servidor que o robô sobe (servidor.mjs). Toda conexão TCP/TLS para fora deste
// computador é recusada antes de sair: e-mail (Resend), WhatsApp (Meta), PlugNotas, Inter, Itaú, mapas, CEP, CNPJ, IA.
// O sistema vê um erro de rede, como se o serviço estivesse fora do ar; cada tentativa fica registrada em
// ROBO_REDE_LOG (uma linha JSON por conexão), e o relatório lista os destinos que o sistema tentou.
// fetch (undici), http, https, tls e os SDKs passam todos por net.Socket.prototype.connect: basta trocar esse.
"use strict";
const net = require("node:net");
const fs = require("node:fs");

const LOCAIS = new Set(["localhost", "127.0.0.1", "::1", "[::1]", "::ffff:127.0.0.1"]);
const LOG = process.env.ROBO_REDE_LOG || "";

function destino(args) {
  let o = args[0];
  if (Array.isArray(o)) o = o[0]; // net.connect já normalizou: [opções, callback]
  if (o && typeof o === "object") return o.path ? { local: true } : { host: o.host || "localhost", porta: o.port };
  if (typeof o === "number" || (typeof o === "string" && /^\d+$/.test(o))) return { host: typeof args[1] === "string" ? args[1] : "localhost", porta: Number(o) };
  if (typeof o === "string") return { local: true }; // caminho de socket Unix
  return { host: "?", porta: undefined };
}

const original = net.Socket.prototype.connect;
net.Socket.prototype.connect = function connectDoRobo(...args) {
  const d = destino(args);
  if (d.local || LOCAIS.has(String(d.host).toLowerCase())) return original.apply(this, args);
  if (LOG) {
    try { fs.appendFileSync(LOG, JSON.stringify({ host: d.host, porta: d.porta, em: new Date().toISOString() }) + "\n"); } catch { /* sem log, segue bloqueado */ }
  }
  const erro = Object.assign(new Error(`ROBÔ: rede externa bloqueada (${d.host}:${d.porta ?? "?"})`), { code: "ECONNREFUSED" });
  process.nextTick(() => this.destroy(erro));
  return this;
};

process.env.NEXT_TELEMETRY_DISABLED = "1";
