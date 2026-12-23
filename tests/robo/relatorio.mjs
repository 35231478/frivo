// ROBÔ DE VARREDURA — o relatório: docs/varredura/robo/relatorio.md (por módulo e tela) e relatorio.json.
// Os prints ficam na pasta de saída (artefato do CI), nunca no repositório: o relatório só cita o nome do arquivo.
import { TIPOS } from "./checagens.mjs";
import { excecaoDe } from "./excecoes.mjs";

const ORDEM_GRAVIDADE = { grave: 0, media: 1, leve: 2 };
const ORDEM_TIPO = Object.fromEntries(Object.keys(TIPOS).map((t, i) => [t, i]));

/** Tira o que muda de uma rodada para outra (ids, números longos, horários) para juntar achados iguais. */
export function normalizarDetalhe(d) {
  return String(d ?? "")
    .replace(/\b[a-z0-9]{20,}\b/gi, ":id")
    .replace(/\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi, ":id")
    .replace(/\d{2}:\d{2}(:\d{2})?/g, ":hora")
    .replace(/Robô varredura \w+/g, "Robô varredura :id")
    .trim();
}

/** Separa os achados aceitos (exceções) dos que valem, e completa título e gravidade. */
export function classificar(achados, excecoes) {
  const validos = [];
  const aceitos = [];
  for (const a of achados) {
    const tipo = TIPOS[a.tipo] ?? { titulo: a.tipo, gravidade: "media" };
    const completo = { ...a, titulo: tipo.titulo, gravidade: tipo.gravidade, chave: `${a.tipo}|${a.padrao}|${normalizarDetalhe(a.detalhe)}` };
    const ex = excecaoDe(completo, excecoes);
    if (ex) aceitos.push({ ...completo, motivoAceito: ex.motivo, aceitoPor: ex.aceitoPor ?? "" });
    else validos.push(completo);
  }
  const ordem = (x, y) =>
    ORDEM_GRAVIDADE[x.gravidade] - ORDEM_GRAVIDADE[y.gravidade] || (ORDEM_TIPO[x.tipo] ?? 99) - (ORDEM_TIPO[y.tipo] ?? 99) ||
    x.modulo.localeCompare(y.modulo) || x.padrao.localeCompare(y.padrao) || x.perfil.localeCompare(y.perfil) || x.tela.localeCompare(y.tela);
  return { validos: validos.sort(ordem), aceitos: aceitos.sort(ordem) };
}

/** Junta o mesmo achado visto em vários perfis/telas numa linha só. */
export function agrupar(achados) {
  const grupos = new Map();
  for (const a of achados) {
    const g = grupos.get(a.chave) ?? { ...a, ondes: [], prints: [] };
    g.ondes.push(`${a.perfil} ${a.tela}`);
    if (a.print) g.prints.push(a.print);
    grupos.set(a.chave, g);
  }
  return [...grupos.values()];
}

const celula = (t) => String(t ?? "").replace(/\|/g, "\\|").replace(/\s+/g, " ").trim();

/** Monta o Markdown e o JSON do relatório a partir do resultado da varredura. */
export function montarRelatorio(r, { excecoes } = {}) {
  const { validos, aceitos } = classificar(r.achados, excecoes);
  const grupos = agrupar(validos);
  const porTipo = {};
  for (const g of grupos) porTipo[g.tipo] = (porTipo[g.tipo] ?? 0) + 1;
  const porModulo = new Map();
  for (const g of grupos) {
    if (!porModulo.has(g.modulo)) porModulo.set(g.modulo, []);
    porModulo.get(g.modulo).push(g);
  }
  const L = [];
  L.push("# Robô de varredura — relatório");
  L.push("");
  L.push(`Gerado pelo robô (\`tests/robo\`, modo **${r.modo}**${r.cenario && r.cenario !== "normal" ? `, cenário **${r.cenario}**` : ""}) em ${r.geradoEm}, no commit \`${r.commit}\`, em ${r.duracaoMin} min. Não edite à mão: rode o robô de novo (README em \`tests/robo/README.md\`).`);
  L.push("Os prints de cada achado ficam no artefato `robo-varredura` do GitHub Actions (pasta `prints/`), não no repositório.");
  L.push("");
  L.push("## Resumo");
  L.push("");
  L.push(`- Rotas descobertas: ${r.rotas.total} (${r.rotas.estaticas} fixas, ${r.rotas.dinamicas} com registro); visitadas: ${r.rotas.visitadas}; sem cobertura: ${r.rotas.naoCobertas.length}.`);
  L.push(`- Telas abertas: ${r.telasAbertas}; cliques: ${r.cliques}; escritas bloqueadas na exploração: ${r.escritasBloqueadas}${r.foraPorRegra != null ? `; fora por regra (envio para fora, boleto e nota): ${r.foraPorRegra}` : ""}.`);
  if (r.prazoEsgotado) L.push("- **O prazo da rodada esgotou**: as últimas telas só passaram pelas checagens (sem cliques e sem links).");
  L.push(`- Achados: ${grupos.length} (${validos.length} ocorrências), mais ${aceitos.length} aceitos na lista de exceções.`);
  L.push("");
  L.push("| Tipo | Gravidade | Achados |");
  L.push("|---|---|---|");
  for (const [t, def] of Object.entries(TIPOS)) if (porTipo[t]) L.push(`| ${def.titulo} | ${def.gravidade} | ${porTipo[t]} |`);
  L.push("");
  L.push("| Perfil | Telas em 1440 | Telas em 390 | Cliques | Observação |");
  L.push("|---|---|---|---|---|");
  for (const p of r.perfis) L.push(`| ${p.nome} | ${p.telas["1440"] ?? 0} | ${p.telas["390"] ?? 0} | ${p.cliques ?? 0} | ${celula(p.obs ?? "")} |`);
  L.push("");
  L.push("Outras suítes do robô, no mesmo relatório (cada achado com código fixo PERM-xx ou ROBO-xx): [permissões](permissoes.md), [fluxos de ponta a ponta](fluxos.md), [empresa nova do zero](empresa-nova.md), [PDFs, exportações e importações](pdfs.md), [rotinas](rotinas.md), [e-mails](emails.md), [dados extremos](extremos.md), [desempenho](desempenho.md), [acessibilidade](acessibilidade.md) e [celular de verdade (Safari)](webkit.md).", "");
  L.push("## Achados por módulo e tela");
  L.push("");
  L.push("Cada linha é um achado; \"Onde\" diz em quais perfis e larguras ele apareceu. Gravidade: grave (a tela não funciona), média (algo falha por trás), leve (acabamento).");
  L.push("");
  for (const modulo of [...porModulo.keys()].sort()) {
    L.push(`### ${modulo}`);
    L.push("");
    L.push("| Tela | Achado | Detalhe | Onde | Print |");
    L.push("|---|---|---|---|---|");
    const lista = porModulo.get(modulo).sort((a, b) => a.padrao.localeCompare(b.padrao) || ORDEM_GRAVIDADE[a.gravidade] - ORDEM_GRAVIDADE[b.gravidade]);
    for (const g of lista) {
      const tela = g.caminho && g.caminho !== g.padrao ? `\`${g.padrao}\` (${celula(g.caminho)})` : `\`${g.padrao}\``;
      L.push(`| ${tela} | ${g.titulo} (${g.gravidade}) | ${celula(g.detalhe).slice(0, 300)} | ${[...new Set(g.ondes)].join(", ")} | ${g.prints[0] ?? ""} |`);
    }
    L.push("");
  }
  if (!grupos.length) { L.push("Nenhum achado."); L.push(""); }
  L.push("## Cadastros (novo, vazio, salvar, lista, editar, excluir)");
  L.push("");
  if (r.cadastros.length) {
    L.push("| Rota | Abriu | Validou vazio | Salvou | Na lista | Editou | Excluiu | Parou em |");
    L.push("|---|---|---|---|---|---|---|---|");
    const s = (v) => (v === true ? "sim" : v === false ? "**não**" : "—");
    for (const c of r.cadastros) {
      const e = c.etapas;
      L.push(`| \`${c.rota}\` | ${s(e.abriu)} | ${s(e.validouVazio)} | ${s(e.salvou)} | ${s(e.naLista)} | ${s(e.editou)} | ${s(e.excluiu)} | ${celula(c.parou ?? "")} |`);
    }
    L.push("");
    L.push("\"Parou em\" sem achado é limite do preenchimento genérico do robô (campo que ele não sabe preencher), não erro do sistema: confira à mão antes de abrir correção.");
  } else L.push("Não exercitados neste modo.");
  L.push("");
  L.push("## Rotas sem cobertura");
  L.push("");
  L.push("Rotas que a varredura não abriu: com registro (`[id]`, `[token]`) que nenhum link das telas levou, ou fora do alcance dos perfis.");
  L.push("");
  for (const n of r.rotas.naoCobertas) L.push(`- \`${n.padrao}\` — ${n.motivo}`);
  if (!r.rotas.naoCobertas.length) L.push("Nenhuma.");
  L.push("");
  L.push("## Rede de fora bloqueada");
  L.push("");
  L.push("O robô bloqueia toda chamada para fora (servidor e navegador). Estes são os destinos que o sistema TENTOU durante a varredura (nenhum saiu):");
  L.push("");
  L.push(`- Servidor: ${r.rede.servidor.length ? r.rede.servidor.map((h) => `${h.host} (${h.vezes})`).join(", ") : "nenhum"}`);
  L.push(`- Navegador: ${r.rede.navegador.length ? r.rede.navegador.join(", ") : "nenhum"}`);
  L.push("");
  L.push("## Aceitos (lista de exceções)");
  L.push("");
  if (aceitos.length) {
    L.push("| Tela | Achado | Detalhe | Motivo |");
    L.push("|---|---|---|---|");
    for (const g of agrupar(aceitos)) L.push(`| \`${g.padrao}\` | ${g.titulo} | ${celula(g.detalhe).slice(0, 160)} | ${celula(g.motivoAceito)} |`);
  } else L.push("Nenhum (a lista fica em `tests/robo/excecoes.mjs`).");
  L.push("");
  const json = {
    geradoEm: r.geradoEm, modo: r.modo, ...(r.cenario && r.cenario !== "normal" ? { cenario: r.cenario } : {}), commit: r.commit, duracaoMin: r.duracaoMin,
    resumo: { rotas: { ...r.rotas, naoCobertas: r.rotas.naoCobertas.length }, telasAbertas: r.telasAbertas, cliques: r.cliques, escritasBloqueadas: r.escritasBloqueadas, ...(r.foraPorRegra != null ? { foraPorRegra: r.foraPorRegra } : {}), prazoEsgotado: !!r.prazoEsgotado, achados: grupos.length, ocorrencias: validos.length, aceitos: aceitos.length, porTipo },
    perfis: r.perfis,
    achados: grupos.map(({ chave, ondes, prints, print, ...g }) => ({ ...g, onde: [...new Set(ondes)], prints })),
    aceitos: aceitos.map(({ chave, ...a }) => a),
    cadastros: r.cadastros,
    naoCobertas: r.rotas.naoCobertas,
    rede: r.rede,
  };
  return { md: L.join("\n"), json, grupos };
}
