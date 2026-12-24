/**
 * O orçamento que ainda não foi salvo fica guardado no aparelho: o celular recarrega a página quando a pessoa troca de
 * aplicativo (atende uma ligação, abre a câmera, responde no WhatsApp), e tudo que estava digitado se perdia.
 *
 * Um rascunho por pessoa, empresa e endereço da tela (novo, clone, edição de cada orçamento). Sai ao salvar, ao descartar
 * e ao sair da tela; sobra só quando a página morreu sem a pessoa pedir. Vale por 7 dias e, na edição, só enquanto o
 * orçamento é a mesma versão (outra pessoa salvou no meio: vale o que está gravado).
 */
export interface Rascunho<T> { em: number; versao: string | null; dados: T }
type Armazem = Pick<Storage, "getItem" | "setItem" | "removeItem">;

const VALIDADE_MS = 7 * 24 * 60 * 60 * 1000;
/** Muda quando os campos guardados mudam de formato: o rascunho do formato antigo é esquecido */
const PREFIXO = "frivo:orcamento-nao-salvo:1";

const doNavegador = (): Armazem | null => { try { return typeof window === "undefined" ? null : window.localStorage; } catch { return null; } };

/** null = sem saber de quem é (ou fora do navegador), não guarda */
export function chaveDoRascunho(empresaId: string | undefined, usuarioId: string | undefined, endereco: string): string | null {
  return empresaId && usuarioId ? `${PREFIXO}:${empresaId}:${usuarioId}:${endereco}` : null;
}

export function lerRascunho<T>(chave: string | null, versao: string | null, agora = Date.now(), armazem = doNavegador()): Rascunho<T> | null {
  if (!chave || !armazem) return null;
  try {
    const texto = armazem.getItem(chave);
    if (!texto) return null;
    const r = JSON.parse(texto) as Rascunho<T>;
    if (r?.dados && typeof r.em === "number" && agora - r.em < VALIDADE_MS && (r.versao ?? null) === versao) return r;
    armazem.removeItem(chave);
  } catch { /* ilegível ou sem acesso ao armazenamento: a tela abre em branco, como sempre */ }
  return null;
}

export function guardarRascunho<T>(chave: string | null, versao: string | null, dados: T, agora = Date.now(), armazem = doNavegador()): void {
  if (!chave || !armazem) return;
  try { armazem.setItem(chave, JSON.stringify({ em: agora, versao, dados } satisfies Rascunho<T>)); } catch { /* sem espaço: segue sem guardar */ }
}

export function apagarRascunho(chave: string | null, armazem = doNavegador()): void {
  if (!chave || !armazem) return;
  try { armazem.removeItem(chave); } catch { /* sem acesso */ }
}

/** Há orçamento não salvo guardado neste aparelho? (a página "Sem conexão" diz que nada se perdeu) */
export function temRascunhoGuardado(armazem: (Armazem & Pick<Storage, "length" | "key">) | null = doNavegador() as Storage | null): boolean {
  if (!armazem) return false;
  try { return Array.from({ length: armazem.length }, (_, i) => armazem.key(i)).some((k) => !!k?.startsWith(`${PREFIXO}:`)); } catch { return false; }
}
