// ROBÔ DE PERMISSÕES — a matriz docs/varredura/robo/permissoes.md (permissão × verificação) e o JSON.
// Achado novo ganha código PERM-xx (na ordem do texto, estável entre rodadas enquanto a lista não muda).
// Achado que já é um SEG de docs/varredura/seguranca-18-12.md aponta o SEG e não ganha código próprio.

/** Achados que já estão na varredura de segurança: o robô aponta o SEG em vez de abrir outro. */
export const SEG_CONHECIDOS = [
  { seg: "SEG-18", re: /\/api\/pedidos-cliente\b/ },
  { seg: "SEG-10", re: /verCusto.*\/api\/(produtos|kits|materiais)\b/ },
];

const COLUNAS = [
  ["menu", "Menu"], ["url", "URL direta"], ["botao", "Botão"], ["apiSem", "API sem (403)"], ["apiCom", "API com"], ["valores", "Valores"],
];

export function montarRelatorioPermissoes(r) {
  const falhas = r.verificacoes.filter((v) => !v.ok);
  // códigos: um por detalhe distinto, em ordem estável
  const distintos = [...new Map(falhas.map((f) => [f.detalhe, f])).values()].sort((a, b) => (a.suite + a.detalhe).localeCompare(b.suite + b.detalhe, "pt-BR"));
  let n = 0;
  const achados = distintos.map((f) => {
    const seg = SEG_CONHECIDOS.find((s) => s.re.test(`${f.permissao ?? ""} ${f.detalhe}`))?.seg ?? null;
    return { codigo: seg ?? `PERM-${String(++n).padStart(2, "0")}`, seg, suite: f.suite, verificacao: f.verificacao, permissao: f.permissao ?? null, detalhe: f.detalhe, arquivo: f.arquivo ?? null, grave: !!f.grave, severidade: f.grave ? "Alta" : "Média" };
  });
  const codigoDe = (detalhe) => achados.find((a) => a.detalhe === detalhe)?.codigo;
  const celula = (chave, col) => {
    const v = r.linha[chave]?.[col];
    if (v == null) return "—";
    if (typeof v === "string") return v.startsWith("ok") ? v : v === "—" ? "—" : codigosDaPermissao(chave, col) || v;
    return codigosDaPermissao(chave, col) || `${v.length} falha(s)`;
  };
  const verifDaColuna = { menu: "menu", url: "URL direta", botao: "botão", apiSem: "API sem a permissão", apiCom: "API com a permissão", valores: "valores ocultos" };
  function codigosDaPermissao(chave, col) {
    const cods = [...new Set(falhas.filter((f) => f.permissao === chave && f.verificacao === verifDaColuna[col]).map((f) => codigoDe(f.detalhe)))];
    return cods.join(", ");
  }

  const graves = achados.filter((a) => a.grave);
  const L = [];
  L.push("# Robô de permissões: a matriz", "");
  L.push(`Rodada **${r.modo}** de ${r.quando.slice(0, 16).replace("T", " ")} (UTC), ${r.duracaoMin} min. Gerado por \`tests/robo/permissoes.mjs\`: não editar à mão (as decisões ficam em \`tests/robo/permissoes-relatorio.mjs\` › SEG_CONHECIDOS).`, "");
  L.push("## Resumo", "");
  L.push(`- ${r.permissoes.length} permissões conferidas, ${r.verificacoes.length} verificações.`);
  L.push(`- **${achados.length} achados**, ${graves.length} de severidade Alta (falha de permissão no servidor).`);
  L.push(`- ${achados.filter((a) => a.seg).length} já registrados na varredura de segurança (apontam o SEG).`);
  L.push("- Como ler a matriz: `ok` passou; `—` não se aplica (a permissão não tem menu, botão ou rota de API própria); `PERM-xx` é o achado.", "");

  L.push("## Achados", "");
  if (!achados.length) L.push("Nenhum.", "");
  else {
    L.push("| Código | Severidade | Suíte | Verificação | O que aconteceu | Arquivo |", "|---|---|---|---|---|---|");
    for (const a of achados) L.push(`| ${a.codigo} | ${a.severidade} | ${a.suite} | ${a.verificacao} | ${a.detalhe.replace(/\|/g, "\\|")} | ${a.arquivo ? `\`${a.arquivo}\`` : ""} |`);
    L.push("");
  }

  L.push("## Matriz: permissão × verificação", "");
  L.push(`| Permissão | ${COLUNAS.map(([, t]) => t).join(" | ")} |`, `|---|${COLUNAS.map(() => "---").join("|")}|`);
  for (const p of r.permissoes) {
    const k = `${p.modulo}.${p.acao}`;
    L.push(`| ${p.rotulo} (\`${k}\`) | ${COLUNAS.map(([c]) => celula(k, c)).join(" | ")} |`);
  }
  L.push("");

  const outras = r.verificacoes.filter((v) => !v.permissao && v.ok);
  L.push("## Multiempresa, portal, app do técnico e sem login", "");
  for (const v of outras) L.push(`- ok · ${v.suite} › ${v.verificacao}: ${v.detalhe}`);
  for (const a of achados.filter((x) => !x.permissao)) L.push(`- **${a.codigo}** · ${a.suite} › ${a.verificacao}: ${a.detalhe}`);
  L.push("");

  L.push("## Para revisar: GET que devolve dados só com o login", "");
  L.push("Quem não tem permissão nenhuma recebe dados nestas rotas. Não é achado sozinho: muitas são de todos (perfil, preferências, avisos). As sessões caçadoras conferem se o dado deveria pedir permissão.", "");
  for (const s of r.soLogin ?? []) L.push(`- \`${s}\``);
  L.push("");

  L.push("## Para revisar: 200 para registro de outra empresa", "");
  L.push("A rota não mostra nada da outra empresa (por isso não é achado de permissão), mas responde 200 em vez de 404.", "");
  for (const s of r.robustez ?? []) L.push(`- \`${s}\``);
  L.push("");

  const json = { modo: r.modo, quando: r.quando, duracaoMin: r.duracaoMin, resumo: { permissoes: r.permissoes.length, verificacoes: r.verificacoes.length, achados: achados.length, graves: graves.length }, achados, matriz: r.linha, soLogin: r.soLogin, robustez: r.robustez };
  return { md: L.join("\n") + "\n", json };
}
