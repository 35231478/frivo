// ROBÔ — RECEITA, SIMPLES E CEP SIMULADOS no servidor local (tests/robo/README.md). Só para a jornada da empresa nova:
// a rede de fora fica bloqueada, então o CNPJ e o CEP respondem com empresas FICTÍCIAS (ROBO_RECEITA = caminho do JSON).
"use strict";
require("./bloquear-rede.cjs"); // o resto da rede continua barrado
const fs = require("node:fs");
const original = globalThis.fetch;
const base = () => JSON.parse(fs.readFileSync(process.env.ROBO_RECEITA, "utf8"));
const json = (corpo, status = 200) => new Response(JSON.stringify(corpo), { status, headers: { "content-type": "application/json" } });
globalThis.fetch = async function fetchDoRobo(alvo, op) {
  const url = String(alvo?.url ?? alvo);
  if (process.env.ROBO_RECEITA) {
    const cnpj = url.match(/brasilapi\.com\.br\/api\/cnpj\/v1\/(\d{14})/)?.[1];
    if (cnpj) { const e = base().cnpj[cnpj]; return e ? json(e) : json({ message: "não encontrado" }, 404); }
    const cep = url.match(/viacep\.com\.br\/ws\/(\d{8})/)?.[1];
    if (cep) { const e = base().cep[cep]; return json(e ?? { erro: true }); }
  }
  return original(alvo, op);
};
