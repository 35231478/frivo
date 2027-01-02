/**
 * Quanta memória o `npm run build` usa: a soma do RSS do next build e de todos os processos filhos, lida do /proc a cada
 * meio segundo. A soma conta em dobro o que os processos dividem, então é um teto pessimista. Ver docs/build-memoria.md.
 *
 * A máquina de build da Vercel tem 8 GB. Com menos de 0,5 GB livre o build do CI reprova (scripts/build.mjs). Bem antes
 * disso o log avisa que o build cresceu, por dois números: o pico e o tamanho do código compilado. O pico varia de uma
 * rodada para outra e para de subir perto do teto do heap; o código compilado é o mesmo em toda rodada. Fora do Linux o
 * pico não é medido.
 */
import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";

export const MAQUINA_VERCEL_MB = 8192;
export const LIVRE_MINIMO_MB = 512;
export const PICO_MAXIMO_MB = MAQUINA_VERCEL_MB - LIVRE_MINIMO_MB;
/** Acima da faixa medida com o teto de hoje (docs/build-memoria.md) */
export const PICO_AVISO_MB = 5888;
/** O código do servidor e do navegador medido em 01/01/2027, e quanto ele pode crescer antes do aviso */
export const CODIGO_MEDIDO_MB = 298;
export const CODIGO_AVISO_MB = Math.round(CODIGO_MEDIDO_MB * 1.05);

/** Os processos vivos: { pid, pai, mb }. O nome do processo pode ter espaço e parêntese: os campos contam do último ")" */
export function lerProcessos(proc = "/proc") {
  const lista = [];
  let pids;
  try { pids = readdirSync(proc).filter((d) => /^\d+$/.test(d)); } catch { return lista; }
  for (const pid of pids) {
    try {
      const pai = Number(readFileSync(`${proc}/${pid}/stat`, "utf8").replace(/^.*\) /s, "").split(" ")[1]);
      const kb = Number(readFileSync(`${proc}/${pid}/status`, "utf8").match(/^VmRSS:\s+(\d+)/m)?.[1] ?? 0);
      lista.push({ pid: Number(pid), pai, mb: kb / 1024 });
    } catch { /* o processo terminou no meio da leitura */ }
  }
  return lista;
}

/** A soma e o maior processo da árvore que começa em `raiz` */
export function memoriaDaArvore(raiz, processos) {
  const daArvore = new Set([raiz]);
  for (let antes = 0; antes !== daArvore.size;) {
    antes = daArvore.size;
    for (const p of processos) if (daArvore.has(p.pai)) daArvore.add(p.pid);
  }
  const mb = processos.filter((p) => daArvore.has(p.pid)).map((p) => p.mb);
  return { soma: mb.reduce((a, b) => a + b, 0), maior: Math.max(0, ...mb) };
}

/** Acompanha a árvore até `parar()`, que devolve os picos em MB (null onde não há /proc) */
export function acompanhar(raiz, { ler = lerProcessos, intervalo = 500 } = {}) {
  let pico = null;
  const medir = () => {
    const processos = ler();
    if (!processos.some((p) => p.pid === raiz)) return;
    const m = memoriaDaArvore(raiz, processos);
    pico = { soma: Math.max(pico?.soma ?? 0, m.soma), maior: Math.max(pico?.maior ?? 0, m.maior) };
  };
  const relogio = setInterval(medir, intervalo);
  return { medir, parar: () => { clearInterval(relogio); return pico && { soma: Math.round(pico.soma), maior: Math.round(pico.maior) }; } };
}

/**
 * MB de JavaScript que o build gerou (servidor e navegador), ou null sem build
 * @param {string} raiz
 * @returns {number | null}
 */
export function codigoCompilado(raiz) {
  let bytes = 0;
  const somar = (pasta) => {
    for (const e of readdirSync(pasta, { withFileTypes: true })) {
      const filho = path.join(pasta, e.name);
      if (e.isDirectory()) somar(filho);
      else if (e.name.endsWith(".js")) bytes += statSync(filho).size;
    }
  };
  try { somar(path.join(raiz, ".next/server")); somar(path.join(raiz, ".next/static")); } catch { return null; }
  return Math.round(bytes / 1024 / 1024);
}

/**
 * O que dizer do pico e do código, e se o build cabe na máquina da Vercel. `avisos`: o que cresceu
 * @param {{ soma: number; maior: number } | null} pico
 * @param {number | null} [codigo]
 */
export function avaliarPico(pico, codigo = null) {
  const linhas = [], avisos = [];
  const cabe = !pico || pico.soma <= PICO_MAXIMO_MB;
  linhas.push(pico
    ? `[build] Pico de memória: ${pico.soma} MB em todos os processos (${pico.maior} MB no maior). Aviso: ${PICO_AVISO_MB} MB. Limite: ${PICO_MAXIMO_MB} MB.`
    : "[build] Memória não medida neste sistema.");
  if (codigo != null) linhas.push(`[build] Código compilado: ${codigo} MB. Aviso: ${CODIGO_AVISO_MB} MB.`);
  if (!cabe) avisos.push("O pico de memória do build não cabe com folga na máquina de 8 GB da Vercel");
  else if (pico && pico.soma > PICO_AVISO_MB) avisos.push(`O pico de memória do build cresceu: ${pico.soma} MB, acima de ${PICO_AVISO_MB} MB`);
  if (codigo != null && codigo > CODIGO_AVISO_MB) avisos.push(`O código compilado cresceu: ${codigo} MB, acima de ${CODIGO_AVISO_MB} MB`);
  return { cabe, linhas, avisos: avisos.map((a) => `${a}. Ver docs/build-memoria.md.`) };
}

/** No GitHub Actions o aviso aparece no resumo do job; fora dele, só no log */
export const formatarAviso = (aviso, env) => (env.GITHUB_ACTIONS === "true" ? `::warning title=Peso do projeto::${aviso}` : `[build] ${aviso}`);
