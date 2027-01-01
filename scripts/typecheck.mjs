#!/usr/bin/env node
/**
 * A checagem de tipos do projeto inteiro em partes (npm run typecheck), com o que `tsc --noEmit` confere: os mesmos
 * arquivos do tsconfig.json e as mesmas regras. De uma vez só, os tipos passaram de 12 GB em 01/01/2027 (docs/build-memoria.md).
 *
 * Um processo por parte, um depois do outro: cada um carrega o programa inteiro, confere só os seus arquivos e devolve
 * a memória ao terminar. Num processo só, os tipos da parte anterior continuam na memória e ela estoura do mesmo jeito.
 * Todo arquivo do programa cai em exatamente uma parte, conferido a cada rodada, e parte que não termina reprova.
 */
import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";

export const PARTES = 3;

/**
 * Partes de tamanho parecido, na ordem do caminho: arquivos da mesma pasta usam os mesmos tipos. As declarações (.d.ts),
 * que quase não custam, vão todas na primeira, para não desequilibrar a conta.
 * @param {string[]} arquivos
 * @returns {string[][]}
 */
export function dividir(arquivos, partes = PARTES) {
  const declaracao = (f) => /\.d\.[cm]?ts$/.test(f);
  const lista = arquivos.filter((f) => !declaracao(f)).sort();
  const grupos = Array.from({ length: partes }, (_, i) => lista.slice(Math.floor((i * lista.length) / partes), Math.floor(((i + 1) * lista.length) / partes)));
  grupos[0].push(...arquivos.filter(declaracao));
  return grupos;
}

/** Arquivo fora de todas as partes, ou em mais de uma: ficaria sem conferir, ou conferido à toa */
export function foraDasPartes(arquivos, grupos) {
  const vezes = new Map(arquivos.map((f) => [f, 0]));
  for (const f of grupos.flat()) vezes.set(f, (vezes.get(f) ?? 0) + 1);
  return [...vezes].filter(([, n]) => n !== 1).map(([f]) => f);
}

export function lerConfig(arquivo) {
  const lido = ts.getParsedCommandLineOfConfigFile(arquivo, { noEmit: true, incremental: false }, { ...ts.sys, onUnRecoverableConfigFileDiagnostic: (d) => { throw new Error(ts.flattenDiagnosticMessageText(d.messageText, "\n")); } });
  return { rootNames: lido.fileNames, options: lido.options, projectReferences: lido.projectReferences, configFileParsingDiagnostics: lido.errors };
}

/** Os erros de uma parte (a primeira é a 1). Configuração e sintaxe saem só na primeira */
export function conferirParte(config, parte, partes = PARTES, divisao = dividir) {
  const programa = ts.createProgram(config);
  const todos = programa.getSourceFiles().map((f) => f.fileName), grupos = divisao(todos, partes), fora = foraDasPartes(todos, grupos);
  if (fora.length) throw new Error(`[tipos] ${fora.length} arquivo(s) fora da divisão: ${fora.slice(0, 5).join(", ")}`);
  const arquivos = grupos[parte - 1];
  const erros = parte === 1 ? [...programa.getConfigFileParsingDiagnostics(), ...programa.getOptionsDiagnostics(), ...programa.getSyntacticDiagnostics()] : [];
  for (const nome of arquivos) erros.push(...programa.getSemanticDiagnostics(programa.getSourceFile(nome)));
  erros.push(...programa.getGlobalDiagnostics());
  return { erros: [...ts.sortAndDeduplicateDiagnostics(erros)], arquivos: arquivos.length };
}

const ESTE = fileURLToPath(import.meta.url);
if (process.argv[1] && path.resolve(process.argv[1]) === ESTE) {
  const parte = Number(process.argv[2] ?? 0), raiz = process.cwd();
  if (parte) {
    const { erros, arquivos } = conferirParte(lerConfig(path.join(raiz, "tsconfig.json")), parte);
    if (erros.length) console.error(ts.formatDiagnostics(erros, { getCanonicalFileName: (f) => f, getCurrentDirectory: () => raiz, getNewLine: () => "\n" }));
    console.log(`[tipos] Parte ${parte} de ${PARTES}: ${arquivos} arquivos, ${erros.length} ${erros.length === 1 ? "erro" : "erros"}, pico de ${Math.round(process.resourceUsage().maxRSS / 1024)} MB, ${Math.round(process.uptime())} s`);
    process.exit(erros.some((e) => e.category === ts.DiagnosticCategory.Error) ? 1 : 0);
  }
  // Todas as partes rodam, mesmo com erro numa delas: os erros saem juntos. Processo morto (sem memória) também reprova
  const falhas = Array.from({ length: PARTES }, (_, i) => i + 1).filter((n) => {
    const { status, signal } = spawnSync(process.execPath, [...process.execArgv, ESTE, String(n)], { stdio: "inherit" });
    if (signal || (status !== 0 && status !== 1)) console.error(`[tipos] A parte ${n} não terminou (${signal ?? `saída ${status}`}).`);
    return status !== 0;
  });
  console.log(falhas.length ? `[tipos] Reprovado: parte ${falhas.join(", ")}` : "[tipos] Sem erros");
  process.exit(falhas.length ? 1 : 0);
}
