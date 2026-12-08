/**
 * Gera prisma/sql/2027-05-06_municipios_ibge_carga.sql: a lista nacional de municípios (código IBGE, nome, UF).
 *
 *   node scripts/municipios/gerar-carga.cjs <pasta-com-os-csv> > prisma/sql/2027-05-06_municipios_ibge_carga.sql
 *
 * Fontes (baixadas em 08/12/2026; os dois repositórios montam a lista a partir do IBGE):
 *  - kelvins/municipios-brasileiros (csv/municipios.csv e csv/estados.csv): a base, com os 5.571 códigos;
 *  - datasets-br/city-codes (data/br-city-codes.csv): a conferência. Os códigos batem um a um (o datasets-br ainda não
 *    tem Boa Esperança do Norte/MT, 5101837, instalado em 2025). Onde o NOME difere (acento ou grafia), vale o do
 *    datasets-br, que segue a grafia oficial do IBGE (ex.: "Lauro Müller", "São Cristóvão do Sul", "Olhos-d'Água").
 * A API oficial do IBGE (servicodados.ibge.gov.br) não estava ao alcance de onde a lista foi gerada; a conferência com ela
 * está no fim do arquivo gerado, para rodar onde houver acesso.
 *
 * `nome_busca` é o nome sem acento e em minúsculas, igual a `normalizarNome` (lib/nfse/municipio.ts): é por ele que o
 * servidor acha o código de uma cidade digitada ou vinda do CEP.
 */
const fs = require("fs");
const path = require("path");

const dir = process.argv[2];
if (!dir) { console.error("uso: node gerar-carga.cjs <pasta-com-os-csv>"); process.exit(1); }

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

const q = (s) => `'${s.replace(/'/g, "''")}'`;
const porUf = {};
for (const m of lista) porUf[m.uf] = (porUf[m.uf] ?? 0) + 1;

const out = [];
out.push(`-- Lista nacional de municípios (IBGE): a CARGA da tabela "municipios" (criada em 2027-05-06_municipios_ibge.sql).
-- Dado de referência, global (não é de empresa). Gerado por scripts/municipios/gerar-carga.cjs — não editar à mão.
--
-- Fonte: kelvins/municipios-brasileiros (GitHub), conferida com datasets-br/city-codes; as duas montadas a partir do IBGE.
-- Baixadas em 08/12/2026. ${lista.length} municípios: os 5.570 do IBGE mais Boa Esperança do Norte/MT (5101837), instalado em 2025.
-- Onde as duas fontes divergem no nome (11 casos, acento ou grafia), vale a grafia do datasets-br, que segue o IBGE.
--
-- Só INSERT, com ON CONFLICT DO NOTHING: rodar duas vezes não duplica nem muda nada. Não mexe em nenhuma outra tabela.
-- Rodar DEPOIS de 2027-05-06_municipios_ibge.sql. O preenchimento do código nos cadastros é outro arquivo
-- (2027-05-06_municipios_ibge_preencher.sql), para rodar depois desta carga.
--
-- Por UF: ${Object.entries(porUf).sort().map(([u, n]) => `${u} ${n}`).join(", ")}.

BEGIN;
`);
for (let i = 0; i < lista.length; i += 500) {
  const bloco = lista.slice(i, i + 500);
  out.push(`INSERT INTO "municipios" ("codigo_ibge", "nome", "uf", "nome_busca") VALUES`);
  out.push(bloco.map((m) => `  (${q(m.codigo)}, ${q(m.nome)}, ${q(m.uf)}, ${q(normalizarNome(m.nome))})`).join(",\n"));
  out.push(`ON CONFLICT ("codigo_ibge") DO NOTHING;\n`);
}
out.push(`COMMIT;

-- Conferência (só leitura), depois de rodar:
--   SELECT count(*) FROM "municipios";                        -- ${lista.length}
--   SELECT uf, count(*) FROM "municipios" GROUP BY uf ORDER BY uf;
--   SELECT * FROM "municipios" WHERE "codigo_ibge" IN ('3550308', '5300108', '2605459', '5101837');
--                                                             -- São Paulo/SP, Brasília/DF, Fernando de Noronha/PE, Boa Esperança do Norte/MT
-- Conferência com a API oficial do IBGE, onde houver acesso a servicodados.ibge.gov.br (a contagem deve bater):
--   curl -s "https://servicodados.ibge.gov.br/api/v1/localidades/municipios?view=nivelado" | jq length
`);
process.stdout.write(out.join("\n"));
