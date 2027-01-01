#!/usr/bin/env node
/**
 * A checagem de tipos do projeto inteiro em partes (npm run typecheck), com o que `tsc --noEmit` confere: os mesmos
 * arquivos do tsconfig.json e as mesmas regras. De uma vez só, os tipos passaram de 12 GB em 01/01/2027 (docs/build-memoria.md).
 *
 * Cada parte é um processo, que devolve a memória ao terminar. Ele carrega só os seus arquivos, o que eles importam e os
 * arquivos que valem para o projeto inteiro (valeParaTudo), e confere os seus. Carregar o projeto todo em cada parte
 * custava 3 GB a mais. Todo arquivo do tsconfig.json cai em exatamente uma parte, conferido a cada rodada, e parte que
 * não termina reprova.
 *
 * Uma parte por vez cabe numa máquina de 8 GB. FRIVO_TIPOS_PROCESSOS=2 (o CI, com 16 GB) roda duas.
 * No fim, o peso: o pico, os tipos criados e os arquivos mais caros. O que cresceu sai como aviso e não reprova.
 */
import { spawn } from "node:child_process";
import { statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";

export const PARTES = 6;
/** Acima disso o log avisa. Medido em docs/build-memoria.md, com a folga de cada um */
export const AVISO = { picoMb: 6144, tipos: 7_200_000, tiposNumArquivo: 300_000 };

/** O arquivo que não está no disco conta como 1 */
const tamanho = (f) => { try { return statSync(f).size; } catch { return 1; } };

/**
 * Partes de tamanho parecido (em bytes), na ordem do caminho: arquivos da mesma pasta usam os mesmos tipos. As
 * declarações (.d.ts), que quase não custam, vão todas na primeira, para não desequilibrar a conta.
 * @param {string[]} arquivos
 * @returns {string[][]}
 */
export function dividir(arquivos, partes = PARTES) {
  const declaracao = (f) => /\.d\.[cm]?ts$/.test(f);
  const lista = arquivos.filter((f) => !declaracao(f)).sort().map((f) => [f, tamanho(f)]);
  const total = lista.reduce((n, [, t]) => n + t, 0), grupos = Array.from({ length: partes }, () => []);
  let antes = 0;
  for (const [f, t] of lista) { grupos[Math.min(partes - 1, Math.floor((antes / total) * partes))].push(f); antes += t; }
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

/**
 * O arquivo que muda os tipos dos outros sem ser importado: declaração, `declare global`, `declare module` e o que não é
 * módulo. Entra no programa de todas as partes, e só a dona dele o confere.
 */
export const valeParaTudo = (nome, texto) =>
  /\.d\.[cm]?ts$/.test(nome) || /^\s*declare\s+(global|module)\b/m.test(texto) || !/^\s*(import|export)\b/m.test(texto);

/** Os erros de uma parte (a primeira é a 1). Os da configuração saem só na primeira. `peso`: os tipos que cada arquivo criou */
export function conferirParte(config, parte, partes = PARTES, divisao = dividir) {
  const todos = config.rootNames, grupos = divisao(todos, partes), fora = foraDasPartes(todos, grupos);
  if (fora.length) throw new Error(`[tipos] ${fora.length} arquivo(s) fora da divisão: ${fora.slice(0, 5).join(", ")}`);
  const arquivos = grupos[parte - 1], conhecidos = new Set(todos);
  const globais = todos.filter((f) => valeParaTudo(f, ts.sys.readFile(f) ?? ""));
  const programa = ts.createProgram({ ...config, rootNames: [...new Set([...globais, ...arquivos])] });
  const erros = parte === 1 ? [...programa.getConfigFileParsingDiagnostics(), ...programa.getOptionsDiagnostics()] : [], peso = [];
  // O que só entra por import (.mjs, pacote) não está no tsconfig.json: confere em toda parte que o carregou
  const porImport = programa.getSourceFiles().filter((f) => !conhecidos.has(f.fileName));
  for (const fonte of [...arquivos.map((f) => programa.getSourceFile(f)), ...porImport]) {
    const antes = programa.getTypeCount();
    erros.push(...programa.getSyntacticDiagnostics(fonte), ...programa.getSemanticDiagnostics(fonte));
    peso.push([fonte.fileName, programa.getTypeCount() - antes]);
  }
  erros.push(...programa.getGlobalDiagnostics());
  return { erros: [...ts.sortAndDeduplicateDiagnostics(erros)], arquivos: arquivos.length, tipos: programa.getTypeCount(), peso };
}

/** O que cresceu além do medido. `partes`: { mb, tipos, peso } de cada uma */
export function avisosDePeso(partes, aviso = AVISO) {
  const pico = Math.max(...partes.map((p) => p.mb)), tipos = partes.reduce((n, p) => n + p.tipos, 0), avisos = [];
  const mil = (n) => n.toLocaleString("pt-BR");
  if (pico > aviso.picoMb) avisos.push(`A parte mais pesada da checagem de tipos usou ${mil(pico)} MB, acima de ${mil(aviso.picoMb)} MB`);
  if (tipos > aviso.tipos) avisos.push(`A checagem criou ${mil(tipos)} tipos, acima de ${mil(aviso.tipos)}`);
  for (const [arquivo, n] of partes.flatMap((p) => p.peso)) if (n > aviso.tiposNumArquivo) avisos.push(`${arquivo} sozinho criou ${mil(n)} tipos`);
  return avisos.map((a) => `${a}. Ver docs/build-memoria.md.`);
}

const ESTE = fileURLToPath(import.meta.url);
if (process.argv[1] && path.resolve(process.argv[1]) === ESTE) {
  const parte = Number(process.argv[2] ?? 0), raiz = process.cwd();
  if (parte) {
    const r = conferirParte(lerConfig(path.join(raiz, "tsconfig.json")), parte);
    const host = { getCanonicalFileName: (f) => f, getCurrentDirectory: () => raiz, getNewLine: () => "\n" };
    const mb = Math.round(process.resourceUsage().maxRSS / 1024);
    console.log(`[tipos] Parte ${parte} de ${PARTES}: ${r.arquivos} arquivos, ${r.erros.length} ${r.erros.length === 1 ? "erro" : "erros"}, pico de ${mb} MB, ${Math.round(process.uptime())} s`);
    const peso = r.peso.map(([f, n]) => [path.relative(raiz, f), n]).sort((a, b) => b[1] - a[1]).slice(0, 5);
    const reprova = r.erros.some((e) => e.category === ts.DiagnosticCategory.Error);
    process.send({ erros: r.erros.map((e) => ts.formatDiagnostic(e, host).trimEnd()), tipos: r.tipos, mb, peso }, () => process.exit(reprova ? 1 : 0));
  } else {
    // Todas as partes rodam, mesmo com erro numa delas: os erros saem juntos. Processo morto (sem memória) também reprova
    const fila = Array.from({ length: PARTES }, (_, i) => i + 1), falhas = [], prontas = [], ditos = new Set();
    const rodar = async () => {
      for (let n; (n = fila.shift());) {
        const filho = spawn(process.execPath, [...process.execArgv, ESTE, String(n)], { stdio: ["ignore", "inherit", "inherit", "ipc"] });
        let r = null;
        filho.on("message", (m) => { r = m; });
        const fim = await new Promise((ok) => { filho.on("error", (e) => ok(e.message)); filho.on("close", (codigo, sinal) => ok(sinal ?? codigo)); });
        if (r) prontas.push(r);
        else console.error(`[tipos] A parte ${n} não terminou (${fim}).`);
        // O mesmo erro pode vir de duas partes, no arquivo que só entra por import
        for (const e of r?.erros ?? []) if (!ditos.has(e)) { ditos.add(e); console.error(e); }
        if (!r || fim !== 0) falhas.push(n);
      }
    };
    await Promise.all(Array.from({ length: Math.max(1, Number(process.env.FRIVO_TIPOS_PROCESSOS) || 1) }, rodar));
    if (prontas.length === PARTES) {
      const caros = prontas.flatMap((p) => p.peso).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([f, n]) => `${f} (${n.toLocaleString("pt-BR")})`);
      console.log(`[tipos] Peso: ${Math.max(...prontas.map((p) => p.mb)).toLocaleString("pt-BR")} MB na maior parte, ${prontas.reduce((n, p) => n + p.tipos, 0).toLocaleString("pt-BR")} tipos. Mais caros: ${caros.join(", ")}`);
      // No GitHub Actions o aviso aparece no resumo do job
      for (const a of avisosDePeso(prontas)) console.log(process.env.GITHUB_ACTIONS === "true" ? `::warning title=Peso do projeto::${a}` : `[tipos] ${a}`);
    }
    console.log(falhas.length ? `[tipos] Reprovado: parte ${falhas.sort((a, b) => a - b).join(", ")}` : "[tipos] Sem erros");
    process.exit(falhas.length ? 1 : 0);
  }
}
