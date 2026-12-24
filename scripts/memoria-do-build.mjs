/**
 * Quanta memória o `npm run build` usa: a soma do RSS do next build e de todos os processos filhos, lida do /proc a cada
 * meio segundo. A soma conta em dobro o que os processos dividem, então é um teto pessimista. Ver docs/build-memoria.md.
 *
 * A máquina de build da Vercel tem 8 GB. Com menos de 1 GB livre o log avisa; com menos de 0,5 GB o build do CI reprova
 * (scripts/build.mjs). Entre os dois só avisa, porque o build de hoje fica a 49 MB do aviso. Fora do Linux não mede.
 */
import { readFileSync, readdirSync } from "node:fs";

export const MAQUINA_VERCEL_MB = 8192;
export const LIVRE_MINIMO_MB = 1024;
export const PICO_AVISO_MB = MAQUINA_VERCEL_MB - LIVRE_MINIMO_MB;
export const PICO_MAXIMO_MB = MAQUINA_VERCEL_MB - LIVRE_MINIMO_MB / 2;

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

/** O que dizer do pico e se ele cabe na máquina da Vercel */
export function avaliarPico(pico) {
  if (!pico) return { cabe: true, texto: "[build] Memória não medida neste sistema." };
  const cabe = pico.soma <= PICO_MAXIMO_MB;
  const base = `[build] Pico de memória: ${pico.soma} MB em todos os processos (${pico.maior} MB no maior). Aviso: ${PICO_AVISO_MB} MB. Limite: ${PICO_MAXIMO_MB} MB.`;
  if (pico.soma <= PICO_AVISO_MB) return { cabe, texto: base };
  return { cabe, texto: `${base} ${cabe ? "Sobra menos de 1 GB" : "Não cabe com folga"} na máquina de 8 GB da Vercel: ver docs/build-memoria.md.` };
}
