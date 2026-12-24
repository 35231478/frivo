import { acento, corDado, status } from "@/lib/ui/tokens";

/** As cores dos números dos relatórios, na função que o Field dá a cada um, com os tons do Frivo (lib/ui/tokens) */
export const COR_CARTAO = { bom: status.ok.texto, atencao: status.atencao.texto, ruim: status.atrasado.texto, neutro: acento.DEFAULT, outro: corDado.rosa } as const;
