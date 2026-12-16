/**
 * D8 (App pronto pra janeiro 2) — o passo que falta neste aparelho para instalar o app e receber as notificações.
 *
 * P-02 (varredura g1-30): o cartão "Primeiros dias" saiu do Meu dia (repetia os passos do primeiro acesso). Instalar
 * e ativar as notificações ficam no primeiro acesso (lib/tecnico/primeiro-acesso) e esta regra serve hoje a Perfil ›
 * Avisos (components/tecnico/primeiros-dias › PorqueDosAvisos), que a chama sem a janela dos primeiros dias
 * (`exigido: true`, `guardado: null`). A janela e o "Agora não" abaixo ficam como estavam, sem uso na tela.
 * Regra pura (o aparelho decide; nada vai ao servidor):
 *  - só nos primeiros DIAS_PRIMEIROS dias de uso NESTE aparelho (contados do primeiro Meu dia aberto nele);
 *  - some quando está feito (instalado na tela de início E com as notificações ativas) ou quando o técnico dispensa;
 *  - o servidor sem notificações configuradas: não há o que pedir (o cartão não aparece);
 *  - o passo mostrado é o que falta AGORA, na ordem: instalar (no iPhone, o passo do Safari; só instalado o iPhone
 *    recebe notificação) → ativar as notificações. Bloqueadas no aparelho: diz onde liberar.
 */
import type { EstadoPush } from "@/lib/push";

export const DIAS_PRIMEIROS = 7;
export const CHAVE_PRIMEIROS_DIAS = "primeirosDias";

/** O que fica guardado no aparelho */
export interface GuardadoPrimeirosDias { desde: number; dispensado?: boolean }

export type PassoPrimeirosDias = "instalar-iphone" | "instalar" | "ativar" | "bloqueado";

export function passoPrimeirosDias(p: {
  guardado: GuardadoPrimeirosDias | null; agora: number; instalado: boolean; iphone: boolean;
  push: EstadoPush["situacao"];
  /** A empresa exige algum aviso (lib/push/regras-app): o cartão fica fixo — não some com o tempo nem com "Agora não" */
  exigido?: boolean;
}): PassoPrimeirosDias | null {
  if (!p.exigido) {
    if (!p.guardado || p.guardado.dispensado) return null;
    if (p.agora - p.guardado.desde > DIAS_PRIMEIROS * 86_400_000) return null;
  }
  if (p.push === "desligado") return null;
  if (!p.instalado) return p.iphone ? "instalar-iphone" : "instalar";
  if (p.push === "ativo" || p.push === "sem-suporte") return null;
  if (p.push === "bloqueado") return "bloqueado";
  return "ativar";
}

/**
 * Varredura g1-32: o passo em uma frase curta; o porquê fica no (i) (PORQUE_PASSO). O do iPhone é o caminho do Safari
 * (também o (i) "Como instalar" do primeiro acesso).
 */
export const TEXTO_PASSO: Record<PassoPrimeirosDias, string> = {
  "instalar-iphone": "No Safari, toque em Compartilhar (o quadrado com a seta) › Adicionar à Tela de Início. Depois abra o Frivo pelo ícone e ative as notificações aqui.",
  instalar: "Instale o app na tela de início.",
  ativar: "Ative as notificações.",
  bloqueado: "Notificações bloqueadas: libere em Ajustes › Notificações › Frivo.",
};

/** O porquê de cada passo, no (i) ao lado dele (o bloqueado já diz onde liberar: sem (i)) */
export const PORQUE_PASSO: Record<PassoPrimeirosDias, string | null> = {
  "instalar-iphone": "No iPhone, só o app instalado recebe notificações.",
  instalar: "Instalado, o app abre mais rápido e funciona melhor sem sinal.",
  ativar: "Você fica sabendo na hora de OS nova, reagendada ou de recado do escritório.",
  bloqueado: null,
};
