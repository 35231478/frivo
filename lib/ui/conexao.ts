/**
 * Há internet de verdade? A tela aberta o dia todo se relê sozinha; sem isto, a releitura no meio de uma queda trocava a
 * lista por uma cópia antiga guardada no navegador (ou pela página "Sem conexão"), sem avisar.
 *
 * A pergunta é um HEAD de um arquivo estático: não passa pelo service worker (que só atende GET e responderia com a cópia
 * guardada), não gasta função do servidor nem renova a sessão.
 */
export const EVENTO_CONEXAO = "frivo:conexao";
export const ARQUIVO_DA_PERGUNTA = "/manifest.json";
export const ESPERA_CONEXAO_MS = 6_000;
/** Perguntas quase juntas (a lista, o mapa, a faixa) usam a mesma resposta */
const REAPROVEITA_MS = 3_000;

let caiuEm: number | null = null;
let emCurso: Promise<boolean> | null = null;
let respondidaEm = 0;

/** Desde quando está sem conexão; null = conectado */
export const semConexaoDesde = () => caiuEm;

export function anotarConexao(conectado: boolean, agora = Date.now()) {
  const antes = caiuEm;
  caiuEm = conectado ? null : caiuEm ?? agora;
  if (antes !== caiuEm && typeof window !== "undefined") window.dispatchEvent(new CustomEvent(EVENTO_CONEXAO, { detail: caiuEm }));
}

export function conferirConexao(): Promise<boolean> {
  if (emCurso) return emCurso;
  if (caiuEm === null && Date.now() - respondidaEm < REAPROVEITA_MS) return Promise.resolve(true);
  emCurso = (async () => {
    const corte = new AbortController();
    const prazo = setTimeout(() => corte.abort(), ESPERA_CONEXAO_MS);
    let ok = false;
    // Qualquer resposta serve: chegou ao servidor. Só a queda (ou a demora) conta como sem conexão
    try { await fetch(ARQUIVO_DA_PERGUNTA, { method: "HEAD", cache: "no-store", signal: corte.signal }); ok = true; } catch { ok = false; }
    clearTimeout(prazo);
    if (ok) respondidaEm = Date.now();
    anotarConexao(ok);
    emCurso = null;
    return ok;
  })();
  return emCurso;
}
