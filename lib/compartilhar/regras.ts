/**
 * Compartilhar do celular para o Frivo (Android, app instalado): a pessoa toca em Compartilhar num PDF, numa foto ou num
 * XML, escolhe o Frivo e a tela "Arquivo recebido" abre com ele.
 *
 * O sistema manda os arquivos por POST (public/manifest.json › share_target). Quem recebe é o service worker
 * (worker/index.ts), no próprio aparelho: guarda os arquivos e abre a tela. Nada sobe para o servidor antes de a pessoa
 * escolher o destino. Regras puras: o service worker, a tela e os testes usam as mesmas.
 */
export const ROTA_ENVIO = "/api/compartilhar";
export const ROTA_RECEBIDO = "/compartilhar";
export const CAMPO_ARQUIVOS = "arquivos";
export const CACHE_COMPARTILHADO = "frivo-compartilhado";
/** Os mesmos limites do Ler documento e das Importações */
export const MAX_ARQUIVOS = 10;
export const TAMANHO_MAX = 10 * 1024 * 1024;
/** O arquivo esquecido no aparelho não fica guardado para sempre */
export const VALIDADE_MS = 24 * 60 * 60 * 1000;

export const enderecoGuardado = (i: number) => `/arquivo-compartilhado/${i}`;

export const ehEnvio = (req: { method: string; url: string }, origem: string): boolean => {
  if (req.method !== "POST") return false;
  const u = new URL(req.url);
  return u.origin === origem && u.pathname === ROTA_ENVIO;
};

/** PDF, foto ou XML; o navegador às vezes não diz o tipo, e aí vale o nome */
export function tipoAceito(a: { name: string; type: string }): boolean {
  if (/^image\//.test(a.type) || a.type === "application/pdf" || /^(text|application)\/xml$/.test(a.type)) return true;
  return (!a.type || a.type === "application/octet-stream") && /\.(pdf|xml|jpe?g|png|webp|heic|heif)$/i.test(a.name);
}

export function motivoRecusa(a: { name: string; type: string; size: number }): string | null {
  if (!tipoAceito(a)) return "Só PDF, foto ou XML.";
  if (!a.size) return "O arquivo está vazio.";
  return a.size > TAMANHO_MAX ? "O arquivo tem mais de 10 MB." : null;
}

export const tamanhoLegivel = (bytes: number) =>
  (bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`);
