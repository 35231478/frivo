import { cache } from "react";

/** Quanto a lista de baixo espera a OS, no máximo (a OS que não carregou não prende a lista) */
export const ESPERA_MAXIMA_MS = 1500;

/** Um sinal por pedido (cache do React): a página da OS avisa que terminou, a lista por baixo dela espera o aviso */
const sinal = cache(() => {
  let avisar!: () => void;
  const pronta = new Promise<void>((ok) => { avisar = ok; });
  return { avisar, pronta };
});

export const osPronta = () => sinal().avisar();

/**
 * A OS aberta por um link leva a lista por baixo, que ninguém vê enquanto o painel está aberto. As duas saíam juntas
 * do servidor e as consultas da lista atrasavam a OS em ~0,2 s na empresa grande: agora a lista começa quando a OS acaba.
 */
export async function esperarOs() {
  let t: ReturnType<typeof setTimeout> | undefined;
  await Promise.race([sinal().pronta, new Promise<void>((ok) => { t = setTimeout(ok, ESPERA_MAXIMA_MS); })]);
  clearTimeout(t);
}
