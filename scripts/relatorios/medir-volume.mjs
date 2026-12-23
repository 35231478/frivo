/**
 * MEDIR OS RELATÓRIOS com a massa grande (scripts/relatorios/semear-volume.ts), contra um servidor LOCAL de produção
 * (`next build` e `next start`) apontado para o banco da massa.
 *
 * Para cada relatório do catálogo (lib/financeiro/relatorios.ts), em cada situação:
 *   padrão, 3 anos, 1 ano, 1 dia, mês sem dado, filtro que zera e sem permissão
 * mede o tempo da tela (o documento inteiro, mediana de 3) e o tamanho, e confere que não deu erro (nem o erro dentro
 * da página, o "digest"). Onde há Exportar no servidor, mede cada formato e confere que os 5 maiores valores da tela
 * (os totais e os cartões) estão no CSV, na planilha e no PDF (o texto sai pelo pdftotext; a planilha, do XML).
 * Sem permissão: a tela recusa (o redirect, no cabeçalho ou dentro da página) e o Exportar responde 403.
 *
 *   BASE=http://localhost:3500 node scripts/relatorios/medir-volume.mjs saida.json
 *   SO=baixas,margem REPETICOES=1 …   (só esses, uma vez)
 *
 * O celular (390), a impressão e o CSV que a tela gera no navegador ficam no roteiro do Playwright da QA.
 *
 * Só aceita um servidor local (localhost): os logins são os da empresa fictícia da massa.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";

const BASE = process.env.BASE ?? "http://localhost:3500";
if (!/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(BASE)) throw new Error(`Recusado: BASE precisa ser local, não ${BASE}`);
const SAIDA = process.argv[2] ?? "medicao-relatorios.json";
const REPETICOES = Number(process.env.REPETICOES ?? 3);
/** SO=dre,baixas mede só esses (para medir de novo o que foi corrigido) */
const SO = process.env.SO ? new Set(process.env.SO.split(",")) : null;

const GESTAO = { email: "gestao@volume.exemplo", senha: "volume-2026" };
const SEM_PERMISSAO = { email: "campo@volume.exemplo", senha: "volume-2026" };

/**
 * O período de cada tela: "lp" = lib/periodo (mes, de/ate, periodo=ano&ref); "ano" = ano=AAAA; "mes" = mes=AAAA-MM;
 * "nenhum" = a tela não tem período. `zera`: um filtro que não acha nada. `api`: o Exportar do servidor, com `formatos`
 * (o padrão é PDF, planilha e CSV). `imprimir`: a página de impressão (o PDF do navigador), conferida como os arquivos.
 */
export const RELATORIOS = [
  { id: "dre", tela: "/financeiro/relatorios/dre?ano=2026", periodo: "ano", zera: "centro=nao-existe" },
  { id: "dre-centro-custo", tela: "/financeiro/relatorios/dre-centro-custo", periodo: "lp", api: "/api/financeiro/relatorios/dre-centro-custo" },
  { id: "fluxo-diario", tela: "/financeiro/fluxo-caixa", periodo: "mes", api: "/api/financeiro/fluxo-caixa/exportar", formatos: ["csv"], imprimir: "/financeiro/fluxo-caixa/imprimir" },
  { id: "fluxo-mensal", tela: "/financeiro/fluxo-caixa?visao=mensal&ano=2026", periodo: "ano", api: "/api/financeiro/fluxo-caixa/exportar?visao=mensal", formatos: ["csv"] },
  { id: "visao-de-caixa", tela: "/financeiro/relatorios/visao-de-caixa?ano=2026", periodo: "ano", zera: "centro=nao-existe" },
  { id: "inadimplentes", tela: "/financeiro/relatorios/inadimplentes", periodo: "nenhum", zera: "busca=zzzzzz" },
  { id: "baixas", tela: "/financeiro/relatorios/baixas", periodo: "lp", api: "/api/financeiro/relatorios/baixas", zera: "conta=nao-existe" },
  { id: "analise-categorias", tela: "/financeiro/fluxo-caixa/categorias", periodo: "lp", api: "/api/financeiro/fluxo-caixa/exportar?visao=categorias", formatos: ["csv"] },
  { id: "categorias-mensal", tela: "/financeiro/relatorios/categorias-mensal", periodo: "lp", api: "/api/financeiro/relatorios/categorias-mensal" },
  { id: "analise-centros", tela: "/financeiro/relatorios/analise-centros", periodo: "lp", api: "/api/financeiro/relatorios/analise-centros", zera: "centro=nao-existe" },
  { id: "relacao-contas", tela: "/financeiro/relatorios/relacao-contas", periodo: "mes", api: "/api/financeiro/relatorios/relacao-contas" },
  { id: "posicao-contas", tela: "/financeiro/relatorios/posicao-contas", periodo: "lp", api: "/api/financeiro/relatorios/posicao-contas", zera: "busca=zzzzzz" },
  { id: "retencoes", tela: "/financeiro/relatorios/retencoes", periodo: "ano", api: "/api/financeiro/relatorios/retencoes", formatos: ["xlsx"] },
  { id: "margem", tela: "/financeiro/relatorios/margem", periodo: "lp", api: "/api/financeiro/relatorios/margem", zera: "item=nao-existe" },
  { id: "vendas-clientes", tela: "/financeiro/relatorios/vendas-clientes", periodo: "lp", api: "/api/financeiro/relatorios/vendas-clientes" },
  { id: "vendas-vendedores", tela: "/financeiro/relatorios/vendas-vendedores", periodo: "lp", api: "/api/financeiro/relatorios/vendas-vendedores" },
  { id: "faturamento-contratos", tela: "/financeiro/faturamento-contratos", periodo: "mes" },
  { id: "situacao-contratos", tela: "/financeiro/relatorios/situacao-contratos", periodo: "lp", api: "/api/financeiro/relatorios/situacao-contratos" },
  { id: "situacao-orcamentos", tela: "/financeiro/relatorios/situacao-orcamentos", periodo: "lp", api: "/api/financeiro/relatorios/situacao-orcamentos" },
  { id: "custo-pessoal", tela: "/financeiro/custo-pessoal", periodo: "mes" },
  { id: "posicao-estoque", tela: "/estoque", periodo: "nenhum", zera: "busca=zzzzzz" },
  { id: "manutencoes", tela: "/contratos/relatorio?voltar=relatorios", periodo: "mes" },
  { id: "cumprimento-prazos", tela: "/ordens/cumprimento?voltar=relatorios", periodo: "lp", api: "/api/relatorios/cumprimento-prazos", formatos: ["pdf"] },
];

/** As situações de cada tipo de período (null = não se aplica à tela) */
function situacoes(r) {
  const p = r.periodo;
  return {
    padrao: "",
    tres_anos: p === "lp" ? "de=2024-01-01&ate=2026-12-31" : null,
    um_ano: p === "lp" ? "periodo=ano&ref=2025-01-01" : p === "ano" ? "ano=2025" : null,
    um_dia: p === "lp" ? "de=2025-03-14&ate=2025-03-14" : null,
    mes_sem_dado: p === "lp" || p === "mes" ? "mes=2023-06" : p === "ano" ? "ano=2023" : null,
    filtro_zera: r.zera ?? null,
  };
}

const juntar = (url, extra) => {
  if (!extra) return url;
  const [c, q = ""] = url.split("?");
  const sp = new URLSearchParams(q);
  for (const [k, v] of new URLSearchParams(extra)) sp.set(k, v);
  return `${c}?${sp.toString()}`;
};

/* ───────────── login (NextAuth, credenciais) ───────────── */
async function entrar({ email, senha }) {
  const jar = new Map();
  const guardar = (res) => {
    for (const c of res.headers.getSetCookie?.() ?? []) { const [kv] = c.split(";"); const i = kv.indexOf("="); jar.set(kv.slice(0, i), kv.slice(i + 1)); }
  };
  const cookie = () => [...jar].map(([k, v]) => `${k}=${v}`).join("; ");
  const r1 = await fetch(`${BASE}/api/auth/csrf`); guardar(r1);
  const { csrfToken } = await r1.json();
  const r2 = await fetch(`${BASE}/api/auth/callback/credentials`, {
    method: "POST", redirect: "manual", headers: { "Content-Type": "application/x-www-form-urlencoded", cookie: cookie() },
    body: new URLSearchParams({ csrfToken, email, senha, password: senha, json: "true", callbackUrl: `${BASE}/dashboard` }),
  });
  guardar(r2);
  if (![...jar.keys()].some((k) => k.includes("session-token"))) throw new Error(`Login falhou para ${email} (${r2.status})`);
  return cookie();
}

async function pedir(url, cookie) {
  const t = performance.now();
  const res = await fetch(BASE + url, { headers: { cookie }, redirect: "manual" });
  const corpo = Buffer.from(await res.arrayBuffer());
  return { ms: Math.round(performance.now() - t), status: res.status, local: res.headers.get("location"), tipo: res.headers.get("content-type") ?? "", corpo };
}

async function medir(url, cookie) {
  const vezes = [];
  let ult;
  for (let i = 0; i < REPETICOES; i++) { ult = await pedir(url, cookie); vezes.push(ult.ms); }
  vezes.sort((a, b) => a - b);
  return { ...ult, ms: vezes[Math.floor(vezes.length / 2)], vezes };
}

// O erro do servidor dentro da página (o error boundary): o "digest" com número no payload do React
const ERROS = [/Application error/i, /Algo deu errado/i, /Internal Server Error/i, /NEXT_HTTP_ERROR/, /digest\\?":\\?"\d+/];
const temErro = (r) => r.status >= 500 || (r.tipo.includes("html") && ERROS.some((e) => e.test(r.corpo.toString("utf8"))));

/* ───────────── os mesmos números na tela e nos arquivos ───────────── */
const NUM = /-?\d{1,3}(?:\.\d{3})*,\d{2}/g;
// "-R$ 1.234,56" (o menos antes da moeda) vira "-1.234,56"
const texto = (html) => html.replace(/<script[\s\S]*?<\/script>/g, " ").replace(/<[^>]+>/g, " ").replace(/&nbsp;|&#160;/g, " ").replace(/\s+/g, " ").replace(/-\s*R\$\s*/g, "-");
/** Os 5 maiores valores (em módulo) que a tela mostra: os totais e os cartões. Têm de estar no arquivo exportado */
function maioresDaTela(html) {
  const todos = [...new Set(texto(html).match(NUM) ?? [])];
  return todos.sort((x, y) => Math.abs(centavos(y)) - Math.abs(centavos(x))).slice(0, 5);
}
/** Os valores de um arquivo, em centavos: CSV (texto), PDF (pdftotext) ou XLSX (o XML das planilhas) */
function valoresDoArquivo(formato, buf) {
  let t;
  if (formato === "csv") t = buf.toString("utf8");
  else {
    const arq = path.join(os.tmpdir(), `medir-${process.pid}.${formato}`);
    fs.writeFileSync(arq, buf);
    try {
      t = formato === "pdf" ? execFileSync("pdftotext", ["-layout", arq, "-"], { encoding: "utf8", maxBuffer: 1 << 28 })
        : execFileSync("unzip", ["-p", arq], { encoding: "utf8", maxBuffer: 1 << 28 });
    } catch { return null; } finally { fs.rmSync(arq, { force: true }); }
  }
  const nums = t.match(/-?\d{1,3}(?:\.\d{3})+,\d{2}|-?\d+(?:[.,]\d{1,2})?(?!\d)/g) ?? [];
  return new Set(nums.map(centavos));
}
/** "1.234,56" e "1234.56"/"1234,56" para centavos */
const centavos = (s) => Math.round(Number(s.includes(",") ? s.replace(/\./g, "").replace(",", ".") : s) * 100);

async function main() {
  const gestao = await entrar(GESTAO);
  const semPermissao = await entrar(SEM_PERMISSAO);
  const resultado = { base: BASE, quando: new Date().toISOString(), relatorios: [] };
  for (const r of RELATORIOS.filter((x) => !SO || SO.has(x.id))) {
    const linha = { id: r.id, tela: {}, exportar: {}, conferencia: [] };
    await pedir(r.tela, gestao); // aquece (compila e abre as conexões)
    for (const [nome, extra] of Object.entries(situacoes(r))) {
      if (extra === null) { linha.tela[nome] = null; continue; }
      const url = juntar(r.tela, extra);
      const m = await medir(url, gestao);
      linha.tela[nome] = { url, ms: m.ms, status: m.status, kb: Math.round(m.corpo.length / 1024), erro: temErro(m) };
      if (r.api && (nome === "padrao" || nome === "tres_anos" || nome === "um_ano" || nome === "mes_sem_dado")) {
        const html = m.corpo.toString("utf8");
        const tela = maioresDaTela(html);
        // O mesmo valor com o outro sinal também na tela (o cartão "Despesas" positivo, a coluna com menos) vale o do arquivo
        const naTela = new Set((texto(html).match(NUM) ?? []).map(centavos));
        // Zero não conta: o mês sem dado mostra 0,00 e o arquivo diz "Nenhum valor no período"
        const falta = (vals, n) => centavos(n) !== 0 && !vals.has(centavos(n)) && !(naTela.has(-centavos(n)) && vals.has(-centavos(n)));
        const c = { situacao: nome, tela };
        for (const formato of r.formatos ?? ["csv", "xlsx", "pdf"]) {
          const arq = await pedir(juntar(r.api, `${extra}&formato=${formato}`.replace(/^&/, "")), gestao);
          const vals = arq.status === 200 ? valoresDoArquivo(formato, arq.corpo) : null;
          c[formato] = arq.status !== 200 ? `status ${arq.status}` : vals === null ? "ilegível" : tela.filter((n) => falta(vals, n));
        }
        if (r.imprimir) {
          const imp = await pedir(juntar(r.imprimir, extra), gestao);
          const vals = new Set((texto(imp.corpo.toString("utf8")).match(NUM) ?? []).map(centavos));
          c.imprimir = imp.status !== 200 ? `status ${imp.status}` : tela.filter((n) => falta(vals, n));
        }
        linha.conferencia.push(c);
      }
    }
    // Sem permissão: a tela manda para /sem-permissao (ou para o login) e o Exportar responde 403
    const sp = await pedir(r.tela, semPermissao);
    // O redirect pode vir no cabeçalho (307) ou dentro da página já em streaming (NEXT_REDIRECT), que o navegador segue
    const noCorpo = sp.corpo.toString("utf8").match(/NEXT_REDIRECT;\w+;([^;"\\]+);/)?.[1] ?? null;
    linha.tela.sem_permissao = {
      status: sp.status, local: sp.local ?? noCorpo,
      recusou: ((sp.status === 307 || sp.status === 302) && /sem-permissao|login|dashboard/.test(sp.local ?? "")) || sp.status === 403
        || (!!noCorpo && !noCorpo.includes(r.tela.split("?")[0])) || sp.corpo.includes("Sem permissão para esta área"),
    };
    if (r.api) {
      for (const formato of r.formatos ?? ["pdf", "xlsx", "csv"]) {
        const extra = situacoes(r).tres_anos ?? situacoes(r).um_ano ?? "";
        const m = await medir(juntar(r.api, `${extra}&formato=${formato}`.replace(/^&/, "")), gestao);
        linha.exportar[formato] = { ms: m.ms, status: m.status, kb: Math.round(m.corpo.length / 1024), tipo: m.tipo.split(";")[0] };
      }
      const negado = await pedir(juntar(r.api, "formato=csv"), semPermissao);
      linha.exportar.sem_permissao = negado.status;
    }
    resultado.relatorios.push(linha);
    // Grava a cada relatório: uma rodada cortada no meio não perde o que já mediu
    fs.writeFileSync(SAIDA, JSON.stringify(resultado, null, 2));
    const t = linha.tela;
    console.log(`${r.id.padEnd(22)} padrão ${String(t.padrao?.ms).padStart(5)} ms | 3 anos ${String(t.tres_anos?.ms ?? "-").padStart(5)} | 1 ano ${String(t.um_ano?.ms ?? "-").padStart(5)} | sem perm. ${t.sem_permissao.recusou ? "recusa" : `NÃO (${t.sem_permissao.status})`}${Object.values(t).some((x) => x?.erro) ? " | ERRO" : ""}`);
  }
  fs.writeFileSync(SAIDA, JSON.stringify(resultado, null, 2));
  console.log(`Gravado em ${SAIDA}`);
}

main().catch((e) => { console.error(e); process.exit(1); });
