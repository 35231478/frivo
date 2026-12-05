"use client";
/**
 * D15 — o voltar do Android NUNCA sai do app sem querer. Na raiz (o Meu dia), o primeiro voltar só avisa
 * "Toque em voltar de novo para sair do app"; um segundo voltar em até 2,5 s sai. Fora da raiz, o voltar volta de vista
 * (e, com uma camada aberta — modal, câmera, gaveta, seletor —, fecha só a camada: components/ui/camadas).
 *
 * Como: o app guarda embaixo de tudo uma BASE (/tecnico) e, por cima dela, a RAIZ (/tecnico, a "sentinela"). Abrir o
 * app direto numa OS (atalho, notificação) também ganha as duas por baixo: voltar dessa OS cai no Meu dia, não fora
 * do app. Chegar na BASE = o técnico apertou voltar no Meu dia.
 */
import { useEffect } from "react";
import { ligarVoltar } from "@/components/ui/camadas";
import { toast } from "@/components/ui/avisos";
import { CHAVE_DE } from "@/lib/tecnico/historico-app";

export const JANELA_SAIR_MS = 2500;
export const TEXTO_SAIR = "Toque em voltar de novo para sair do app";
export const RAIZ_APP = "/tecnico";
const CHAVE_PRONTA = "frivo:voltar-raiz";
/** A2: no estado de cada entrada de vista, o endereço da vista logo abaixo dela no histórico (o "voltar" da tela usa) */
export const CHAVE_VISTA_DE_BAIXO = CHAVE_DE;

type Estado = Record<string, unknown> | null;

/** Monta base + raiz por baixo da vista atual (uma vez por carga do app; recarregar não empilha de novo) */
export function prepararRaiz(h: Pick<History, "state" | "replaceState" | "pushState">, endereco: string) {
  const st = (h.state as Estado) ?? {};
  if (st.frivoRaiz || st.frivoBase || st.frivoDentro) return false;
  h.replaceState({ ...st, frivoBase: true }, "", RAIZ_APP);
  h.pushState({ ...st, frivoRaiz: true }, "", RAIZ_APP);
  // Abriu direto numa vista: embaixo dela está o Meu dia (o "Meu dia" da tela volta para ele, sem empilhar)
  if (endereco !== RAIZ_APP) h.pushState({ ...st, frivoDentro: true, [CHAVE_VISTA_DE_BAIXO]: RAIZ_APP }, "", endereco);
  return true;
}

/**
 * O voltar chegou na BASE (saiu da raiz). Dentro da janela do aviso anterior: sai de vez (volta mais um). Fora dela:
 * avisa e põe a raiz de volta (o app continua no Meu dia).
 */
export function aoChegarNaBase(h: Pick<History, "state" | "pushState" | "back">, agora: number, ultimoAviso: number | null): { sair: boolean; aviso: number | null } {
  if (ultimoAviso !== null && agora - ultimoAviso <= JANELA_SAIR_MS) { h.back(); return { sair: true, aviso: null }; }
  const st = (h.state as Estado) ?? {};
  const { frivoBase: _b, ...resto } = st;
  h.pushState({ ...resto, frivoRaiz: true }, "", RAIZ_APP);
  return { sair: false, aviso: agora };
}

/** No app do técnico: liga o voltar das camadas e o "toque de novo para sair" na raiz */
export function useVoltarDoApp() {
  useEffect(() => {
    ligarVoltar(true);
    // T1 (19): a posição de cada lista é o app que põe de volta (components/tecnico/contexto: useRestaurarRolagem)
    try { window.history.scrollRestoration = "manual"; } catch { /* navegador sem a opção */ }
    // Uma vez por aba (recarregar no meio do histórico não empilha outra base)
    let pronta = false;
    try { pronta = sessionStorage.getItem(CHAVE_PRONTA) === "1"; } catch { /* sem armazenamento: prepara de novo */ }
    if (!pronta && prepararRaiz(window.history, window.location.pathname + window.location.search + window.location.hash)) {
      try { sessionStorage.setItem(CHAVE_PRONTA, "1"); } catch { /* idem */ }
    }
    let aviso: number | null = null;
    const voltou = () => {
      if (!(window.history.state as Estado)?.frivoBase) return;
      const r = aoChegarNaBase(window.history, Date.now(), aviso);
      aviso = r.aviso;
      if (!r.sair) toast(TEXTO_SAIR, "info");
    };
    window.addEventListener("popstate", voltou);
    return () => { window.removeEventListener("popstate", voltou); ligarVoltar(false); };
  }, []);
}
