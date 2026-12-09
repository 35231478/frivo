/**
 * Gera lib/municipios/lista-ibge.json: a lista nacional de municípios (código IBGE, nome, UF), dado fixo de referência
 * que vive no código. A busca do campo de cidade lê dali; a tabela "municipios" o próprio sistema preenche a partir dela
 * (lib/municipios/municipios-server.ts › garantirTabelaMunicipios). Nada de carga manual.
 *
 *   node scripts/municipios/gerar-lista.cjs <pasta-com-os-csv> > lib/municipios/lista-ibge.json
 *
 * Fontes (baixadas em 08/12/2026; os dois repositórios montam a lista a partir do IBGE):
 *  - kelvins/municipios-brasileiros (csv/municipios.csv e csv/estados.csv): a base, com os 5.571 códigos;
 *  - datasets-br/city-codes (data/br-city-codes.csv): a conferência. Os códigos batem um a um (o datasets-br ainda não
 *    tem Boa Esperança do Norte/MT, 5101837, instalado em 2025). Onde o NOME difere (acento ou grafia), vale o do
 *    datasets-br, que segue a grafia oficial do IBGE (ex.: "Lauro Müller", "São Cristóvão do Sul", "Olhos-d'Água").
 * A API oficial do IBGE (servicodados.ibge.gov.br) não estava ao alcance de onde a lista foi gerada. Conferência onde
 * houver acesso (a contagem deve bater com a do arquivo, menos Boa Esperança do Norte/MT se a API ainda não tiver):
 *   curl -s "https://servicodados.ibge.gov.br/api/v1/localidades/municipios?view=nivelado" | jq length
 *
 * Formato: [["1100015", "Alta Floresta D'Oeste", "RO"], ...], em ordem de código. O nome sem acento (a busca) é
 * calculado no servidor por `normalizarNome` (lib/nfse/municipio.ts), o mesmo das regras de ISS.
 */
const fs = require("fs");
const path = require("path");

const dir = process.argv[2];
if (!dir) { console.error("uso: node gerar-lista.cjs <pasta-com-os-csv>"); process.exit(1); }

/** Igual a normalizarNome (lib/nfse/municipio.ts) */
const normalizarNome = (s) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

function csv(arq) {
  const linhas = fs.readFileSync(path.join(dir, arq), "utf8").replace(/^﻿/, "").split(/\r?\n/).filter(Boolean);
  const cab = linhas.shift().split(",");
  return linhas.map((l) => {
    const c = []; let atual = "", aspas = false;
    for (const ch of l) { if (ch === '"') aspas = !aspas; else if (ch === "," && !aspas) { c.push(atual); atual = ""; } else atual += ch; }
    c.push(atual);
    return Object.fromEntries(cab.map((k, i) => [k, c[i]]));
  });
}

const ufs = Object.fromEntries(csv("kelvins-estados.csv").map((e) => [e.codigo_uf, e.uf]));
const conferencia = new Map(csv("citycodes.csv").filter((m) => !m.extinction).map((m) => [m.idIBGE, m]));
const lista = csv("kelvins.csv").map((m) => {
  const uf = ufs[m.codigo_uf];
  const outro = conferencia.get(m.codigo_ibge);
  if (outro && outro.state !== uf) throw new Error(`UF diferente para ${m.codigo_ibge}`);
  return { codigo: m.codigo_ibge, nome: (outro ? outro.name : m.nome).trim(), uf };
}).sort((a, b) => a.codigo.localeCompare(b.codigo));

// Conferências: 7 dígitos, sem repetir, UF = os 2 primeiros dígitos, nome único na UF
const vistos = new Set(), chaves = new Set();
for (const m of lista) {
  if (!/^\d{7}$/.test(m.codigo)) throw new Error(`código inválido: ${m.codigo}`);
  if (vistos.has(m.codigo)) throw new Error(`código repetido: ${m.codigo}`);
  if (ufs[m.codigo.slice(0, 2)] !== m.uf) throw new Error(`UF não bate com o código: ${m.codigo}`);
  const k = `${m.uf}|${normalizarNome(m.nome)}`;
  if (chaves.has(k)) throw new Error(`nome repetido na UF: ${k}`);
  vistos.add(m.codigo); chaves.add(k);
}

// Uma linha por município (diff legível quando a lista mudar)
process.stdout.write(`[\n${lista.map((m) => JSON.stringify([m.codigo, m.nome, m.uf])).join(",\n")}\n]\n`);
