// ROBÔ — as suítes além da varredura de telas (fluxos, empresa nova, PDFs, rotinas…): cada uma grava o seu pedaço do
// relatório em docs/varredura/robo/<suite>.md e .json, e o achado ganha um código ROBO-xx que não muda entre rodadas:
// a chave do achado (suíte + verificação + detalhe sem números variáveis) fica em docs/varredura/robo/codigos.json.
import fs from "node:fs";
import path from "node:path";

/** Tira do detalhe o que muda a cada rodada (ids, números de documento, datas, horários). */
export function chaveDoAchado(suite, a) {
  const limpo = String(a.detalhe)
    .replace(/\bc[a-z0-9]{20,}\b/g, ":id")
    .replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, ":token")
    .replace(/\b(OS|ORC|MED|CR|CP|CT|NF|PMOC)-[\w-]+/g, "$1-:n")
    .replace(/\d{4}-\d{2}-\d{2}(T[\d:.]+Z?)?/g, ":data")
    .replace(/\d+(\.\d+)?\s*(ms|s)\b/g, ":tempo")
    .replace(/\d{2}\/\d{2}\/\d{4}/g, ":data")
    // contagens ("15 linha(s)", "a tela mostra 13"): mudam com os dados, o achado é o mesmo. O HTTP fica.
    .replace(/(?<!HTTP |#|\w)\d+(?:[.,]\d+)*(?![\w/])/g, ":n");
  return `${suite}|${a.etapa ?? ""}|${limpo}`;
}

/** Lê e atualiza o registro de códigos; devolve o código de cada achado (novo recebe o próximo número). */
export function codigosDosAchados(pastaRelatorio, suite, achados) {
  const arq = path.join(pastaRelatorio, "codigos.json");
  const reg = fs.existsSync(arq) ? JSON.parse(fs.readFileSync(arq, "utf8")) : { proximo: 1, codigos: {} };
  const saida = achados.map((a) => {
    const k = chaveDoAchado(suite, a);
    if (!reg.codigos[k]) reg.codigos[k] = `ROBO-${String(reg.proximo++).padStart(2, "0")}`;
    return { ...a, codigo: reg.codigos[k] };
  });
  fs.mkdirSync(pastaRelatorio, { recursive: true });
  fs.writeFileSync(arq, JSON.stringify(reg, null, 2) + "\n");
  return saida;
}

/**
 * Grava o relatório de uma suíte. `r` = { titulo, descricao, modo, inicio, verificacoes: [{ grupo, etapa, ok, detalhe,
 * severidade?, valores? }] }. Devolve { md, json }.
 */
export function gravarSuite(pastas, suite, r) {
  const falhas = r.verificacoes.filter((v) => !v.ok);
  const [principal] = pastas;
  const achados = codigosDosAchados(principal, suite, falhas.map((f) => ({ grupo: f.grupo, etapa: f.etapa, detalhe: f.detalhe, severidade: f.severidade ?? "Média" })));
  const L = [];
  L.push(`# Robô: ${r.titulo}`, "");
  L.push(`Rodada **${r.modo}** de ${new Date(r.inicio).toISOString().slice(0, 16).replace("T", " ")} (UTC), ${Math.max(1, Math.round((Date.now() - r.inicio) / 60000))} min. Gerado por \`tests/robo/${suite}.mjs\`: não editar à mão.`, "");
  if (r.descricao) L.push(r.descricao, "");
  L.push("## Resumo", "");
  const grupos = [...new Set(r.verificacoes.map((v) => v.grupo))];
  L.push("| Grupo | Verificações | ok | Achados |", "|---|---|---|---|");
  for (const g of grupos) {
    const vs = r.verificacoes.filter((v) => v.grupo === g);
    const cods = achados.filter((a) => a.grupo === g).map((a) => a.codigo);
    L.push(`| ${g} | ${vs.length} | ${vs.filter((v) => v.ok).length} | ${cods.join(", ") || "—"} |`);
  }
  L.push("");
  L.push("## Achados", "");
  if (!achados.length) L.push("Nenhum.", "");
  else {
    L.push("| Código | Severidade | Grupo | Etapa | O que aconteceu |", "|---|---|---|---|---|");
    for (const a of achados) L.push(`| ${a.codigo} | ${a.severidade} | ${a.grupo} | ${a.etapa ?? ""} | ${String(a.detalhe).replace(/\|/g, "\\|").replace(/\n/g, " ")} |`);
    L.push("");
  }
  L.push("## Todas as verificações", "");
  for (const g of grupos) {
    L.push(`### ${g}`, "");
    for (const v of r.verificacoes.filter((x) => x.grupo === g)) {
      const cod = v.ok ? "" : ` **${achados.find((a) => a.detalhe === v.detalhe && a.etapa === v.etapa)?.codigo ?? ""}**`;
      L.push(`- ${v.ok ? "ok" : "falhou"}${cod} · ${v.etapa}: ${String(v.detalhe).replace(/\n/g, " ")}`);
    }
    L.push("");
  }
  const md = L.join("\n") + "\n";
  const json = { suite, titulo: r.titulo, modo: r.modo, quando: new Date(r.inicio).toISOString(), resumo: { verificacoes: r.verificacoes.length, achados: achados.length }, achados, verificacoes: r.verificacoes };
  for (const p of pastas) {
    fs.mkdirSync(p, { recursive: true });
    fs.writeFileSync(path.join(p, `${suite}.md`), md);
    fs.writeFileSync(path.join(p, `${suite}.json`), JSON.stringify(json, null, 2) + "\n");
  }
  if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, `\n## Robô: ${r.titulo}\n\n${json.resumo.verificacoes} verificações, ${achados.length} achados.\n`);
  return { md, json };
}
