/**
 * Gera lib/financeiro/bancos-bcb.json: a lista de bancos (código COMPE de 3 dígitos e nome) que o cadastro de conta
 * bancária oferece. Dado fixo de referência, vive no código (como a lista de municípios).
 *
 * Fonte: guibranco/BancosBrasileiros (data/bancos.json), que junta as listas do Banco Central (participantes do STR
 * e do Pix). Baixada em 08/12/2026: 523 instituições com código COMPE.
 *   curl -sL https://raw.githubusercontent.com/guibranco/BancosBrasileiros/main/data/bancos.json -o bancos.json
 *   node scripts/financeiro/gerar-bancos.cjs bancos.json > lib/financeiro/bancos-bcb.json
 *
 * Os dez mais usados levam o nome pelo qual são conhecidos (o resto, o nome oficial). Valida: 3 dígitos, código
 * repetido, nome vazio, instituição removida.
 */
const fs = require("node:fs");

const PRINCIPAIS = {
  "077": "Banco Inter",
  "341": "Itaú Unibanco",
  "237": "Bradesco",
  "033": "Santander",
  "001": "Banco do Brasil",
  "104": "Caixa Econômica Federal",
  "756": "Sicoob",
  "748": "Sicredi",
  "260": "Nubank",
  "336": "C6 Bank",
};

const arq = process.argv[2];
if (!arq) { console.error("uso: node gerar-bancos.cjs <bancos.json>"); process.exit(1); }
const dados = JSON.parse(fs.readFileSync(arq, "utf8").replace(/^﻿/, ""));
const vistos = new Set();
const lista = [];
for (const b of dados) {
  const codigo = String(b.COMPE ?? "").trim();
  if (!codigo) continue;
  if (!/^\d{3}$/.test(codigo)) throw new Error(`código inválido: ${codigo}`);
  if (b.DateRemoved) continue;
  if (vistos.has(codigo)) throw new Error(`código repetido: ${codigo}`);
  vistos.add(codigo);
  const nome = (PRINCIPAIS[codigo] ?? String(b.LongName ?? b.ShortName ?? "")).replace(/\s+/g, " ").trim();
  if (!nome) throw new Error(`sem nome: ${codigo}`);
  lista.push([codigo, nome]);
}
for (const c of Object.keys(PRINCIPAIS)) if (!vistos.has(c)) throw new Error(`falta o principal ${c}`);
lista.sort((a, b) => a[0].localeCompare(b[0]));
process.stdout.write(`[\n${lista.map((x) => JSON.stringify(x)).join(",\n")}\n]\n`);
