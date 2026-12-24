/**
 * Versão nova publicada com a OS em andamento (24/12, docs/app-tecnico/uma-semana.md). Os arquivos da versão antiga saem do
 * ar e do pacote guardado; a tela ainda não aberta nesta vez pedia um arquivo que não existe mais e ficava em "Esta tela
 * ainda não está no celular", mesmo com sinal (celular cheio: o navegador já apagou os arquivos temporários). Aqui o app
 * reconhece o caso e abre de novo, já na versão nova, no mesmo endereço. A fila e os rascunhos ficam no aparelho.
 */
const CHAVE = "frivo:tecnico:reaberto-em";
/** Uma reabertura por minuto: um arquivo que falte de verdade não deixa o app abrindo sem parar */
const INTERVALO_MS = 60_000;

let paginaNova = false;
/** A página da versão nova já está guardada no aparelho (pagina-guardada.ts): abre com ou sem sinal */
export const marcarPaginaNova = () => { paginaNova = true; };
/** Só nos testes */
export const esquecerPaginaNova = () => { paginaNova = false; };

/** O endereço do arquivo que faltou (erro do carregador de telas); null = foi outro erro */
const arquivoQueFaltou = (erro: unknown): string | null => {
  const e = erro as { request?: unknown } | null | undefined;
  return typeof e?.request === "string" && e.request.includes("/_next/static/") ? e.request : null;
};

/** O arquivo não existe mais no servidor (404)? Sem resposta é falta de sinal, não versão nova. */
async function saiuDoAr(arquivo: string): Promise<boolean> {
  try { return (await fetch(arquivo, { method: "HEAD", cache: "no-store" })).status === 404; } catch { return false; }
}

/** A tela não abriu porque a versão mudou: abre o app de novo. Devolve se vai reabrir. */
export async function reabrirNaVersaoNova(erro: unknown, reabrir: () => void = () => location.reload()): Promise<boolean> {
  const arquivo = arquivoQueFaltou(erro);
  if (!arquivo || !(paginaNova || (await saiuDoAr(arquivo)))) return false;
  try {
    const antes = Number(sessionStorage.getItem(CHAVE)) || 0;
    if (Math.abs(Date.now() - antes) < INTERVALO_MS) return false;
    sessionStorage.setItem(CHAVE, String(Date.now()));
  } catch { return false; } // sem onde anotar, não arrisca abrir em repetição
  reabrir();
  return true;
}
