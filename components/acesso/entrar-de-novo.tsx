"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { usePathname } from "next/navigation";
import { LoginForm } from "@/components/auth/login-form";
import { Modal } from "@/components/ui/modal";
import { toast } from "@/components/ui/avisos";
import { CAMADA } from "@/lib/ui/camadas";
import { algoDigitado, apiDoEscritorio, esquecerDigitado, EVENTO_SESSAO_VENCIDA, vigiarDigitacao } from "@/lib/ui/algo-digitado";

export const MSG_SESSAO_NO_FORMULARIO = "A sessão expirou. O que foi digitado continua nesta tela.";
export const MSG_SESSAO_RETOMADA = "Sessão retomada. Salve de novo.";

/** A sessão de agora: o id de quem está logado, null = sem sessão, undefined = não deu para saber (sem conexão) */
async function quemEstaLogado(ler: typeof fetch): Promise<string | null | undefined> {
  try {
    const r = await ler("/api/auth/session", { cache: "no-store", credentials: "same-origin" });
    if (!r.ok) return undefined;
    return ((await r.json()) as { user?: { id?: string } } | null)?.user?.id ?? null;
  } catch { return undefined; }
}

/**
 * SESSÃO QUE VENCE NO MEIO DE UM FORMULÁRIO. O salvar recebia "Entre de novo", e entrar de novo era sair da tela: tudo o
 * que a pessoa preencheu se perdia. Aqui a entrada abre por cima da tela, com o e-mail de quem estava usando, e o
 * formulário fica como estava. Outra pessoa logada no mesmo navegador (outra aba) não assume o que foi digitado: a
 * página recarrega com o acesso dela.
 *
 * Só com algo digitado. Sem isso, a tela segue para o login, como sempre.
 */
export function EntrarDeNovo({ email, usuarioId }: { email: string; usuarioId: string }) {
  const [aberto, setAberto] = useState(false);
  const abertoRef = useRef(false);
  const leitura = useRef<typeof fetch | null>(null);
  const pathname = usePathname();
  const abrir = useCallback((v: boolean) => { abertoRef.current = v; setAberto(v); }, []);

  useEffect(() => vigiarDigitacao(), []);
  useEffect(() => { esquecerDigitado(); }, [pathname]);

  useEffect(() => {
    const original = window.fetch;
    leitura.current = original;
    const comAviso: typeof fetch = async (entrada, opcoes) => {
      const r = await original.call(window, entrada, opcoes);
      const endereco = entrada instanceof Request ? entrada.url : String(entrada);
      // Só o 401 com a sessão mesmo encerrada: há rota que responde 401 por outro motivo
      if (r.status === 401 && !abertoRef.current && algoDigitado() && apiDoEscritorio(endereco, window.location.origin)) {
        void quemEstaLogado(original).then((id) => { if (id === null && algoDigitado()) abrir(true); });
      }
      return r;
    };
    window.fetch = comAviso;
    const venceu = () => { if (algoDigitado()) abrir(true); };
    window.addEventListener(EVENTO_SESSAO_VENCIDA, venceu);
    return () => {
      if (window.fetch === comAviso) window.fetch = original;
      window.removeEventListener(EVENTO_SESSAO_VENCIDA, venceu);
    };
  }, [abrir]);

  const entrou = useCallback(async () => {
    const id = await quemEstaLogado(leitura.current ?? window.fetch);
    if (id && id !== usuarioId) { window.location.reload(); return; }
    abrir(false);
    toast(MSG_SESSAO_RETOMADA);
  }, [abrir, usuarioId]);

  if (!aberto) return null;
  return createPortal(
    // Por cima de qualquer gaveta ou janela com o formulário aberto
    <div className={`relative ${CAMADA.confirmacao}`} data-entrar-de-novo data-sem-aviso>
      <Modal aberto onFechar={() => abrir(false)} titulo="Entrar de novo">
        <p className="mb-4 text-sm text-ink-muted">{MSG_SESSAO_NO_FORMULARIO}</p>
        <LoginForm emailFixo={email} aoEntrar={entrou} />
      </Modal>
    </div>,
    document.body,
  );
}
