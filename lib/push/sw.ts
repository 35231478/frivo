/**
 * A parte PURA do service worker de push (worker/index.ts usa; os testes também): ler o que chegou e
 * decidir o que mostrar e para onde o toque leva. Sem nada do navegador aqui.
 */
export interface NotificacaoParaMostrar {
  titulo: string;
  opcoes: { body: string; tag: string; icon: string; badge: string; data: { url: string }; actions?: { action: string; title: string }[]; renotify?: boolean };
}

const ICONE = "/icons/icon-192.png";
/** O da barra de status do Android: só o desenho, sem fundo (scripts/gen-pwa-icons.mjs) */
const ICONE_BARRA = "/icons/aviso-96.png";
const PADRAO: NotificacaoParaMostrar = { titulo: "Frivo", opcoes: { body: "Há uma novidade no Frivo.", tag: "frivo", icon: ICONE, badge: ICONE_BARRA, data: { url: "/" } } };

/** CHAT-1.3: o ícone que o push pode trocar — só a imagem da conversa ou de um setor (CHAT-2; caminho interno conhecido); o resto, o do Frivo */
export function iconeSeguro(icone: unknown): string {
  return typeof icone === "string" && /^\/api\/publico\/(conversa|setor)-imagem\/[A-Za-z0-9_-]+\?v=\d+$/.test(icone) ? icone : ICONE;
}

/** Só caminho INTERNO ("/…", nunca "//host"): o toque nunca leva para fora do Frivo. */
export function urlSegura(url: unknown): string {
  return typeof url === "string" && url.startsWith("/") && !url.startsWith("//") && !url.includes("\\") ? url : "/";
}

/** O texto que veio no push (JSON de lib/push/tipos › MensagemPush) → o que o aparelho mostra. Torto: um aviso genérico. */
export function lerPush(texto: string | null | undefined): NotificacaoParaMostrar {
  if (!texto) return PADRAO;
  let m: Record<string, unknown>;
  try { m = JSON.parse(texto); } catch { return PADRAO; }
  if (!m || typeof m !== "object" || typeof m.titulo !== "string") return PADRAO;
  const url = urlSegura(m.url);
  const acao = typeof m.acao === "string" && m.acao.trim() ? m.acao.trim().slice(0, 30) : null;
  return {
    titulo: m.titulo.slice(0, 120),
    opcoes: {
      body: typeof m.corpo === "string" ? m.corpo.slice(0, 300) : "",
      tag: typeof m.tag === "string" && m.tag ? m.tag.slice(0, 120) : "frivo",
      icon: iconeSeguro(m.icone), badge: ICONE_BARRA, data: { url }, renotify: m.silencioso !== true,
      ...(acao ? { actions: [{ action: "abrir", title: acao }] } : {}),
    },
  };
}

/** Qual janela aberta do Frivo reaproveitar ao tocar: a que já está na mesma tela, senão qualquer uma do Frivo. */
export function janelaParaFocar<T extends { url: string }>(janelas: T[], destino: string, origem: string): T | null {
  const alvo = new URL(destino, origem).href;
  return janelas.find((j) => j.url === alvo) ?? janelas.find((j) => j.url.startsWith(origem)) ?? null;
}

/**
 * Aparelho fraco (22/12): o push chegou com o app aberto. O service worker avisa as janelas com esta mensagem, e o app
 * pergunta as novidades do chat na hora (o contador da barra espera a pausa de fundo entre as perguntas).
 */
export const MENSAGEM_PUSH_ABA = "frivo:push";
export const ehAvisoDePush = (dados: unknown): boolean => !!dados && typeof dados === "object" && (dados as { tipo?: unknown }).tipo === MENSAGEM_PUSH_ABA;
