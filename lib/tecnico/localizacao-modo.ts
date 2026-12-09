/**
 * P-01 (varredura do app, g1-28, g1-29, g4-46): LOCALIZAÇÃO DO TÉCNICO, uma escolha só. Regras PURAS (página, app,
 * servidor e testes).
 *
 * Antes eram quatro chaves soltas (`exigirLocalizacao`, `rastrearLocalizacao`, `raioChegadaM` com 0 = desligado e o
 * módulo Mapa), e combinações delas travavam o técnico por uma localização que ninguém usava. Agora o app inteiro
 * decide pela escolha, montada das chaves que já existem (sem SQL, sem mudar dado):
 *  - "Acompanhar no mapa": rastrear ligado e o módulo Mapa ligado;
 *  - "Só na chegada" (a pergunta "Chegou?"): senão, raio de chegada maior que zero;
 *  - "Não usar": senão.
 *
 * "Exigir localização" deixa de valer sozinho: só trava o app no "Acompanhar". O primeiro acesso só pede a
 * localização quando ela é usada (lib/tecnico/primeiro-acesso › modoItemLocalizacao).
 *
 * A página (app/tecnico/page.tsx) entrega ao aparelho a configuração já do jeito da escolha (`configDaLocalizacao`):
 * no aparelho, "rastrear" ligado quer dizer que o Mapa está ligado. Por isso as funções `...NoAparelho`.
 */
import { RAIO_CHEGADA_PADRAO, limiteRaioChegada } from "@/lib/tecnico/chegada-gps";

export const MODOS_LOCALIZACAO = ["NAO_USAR", "SO_CHEGADA", "ACOMPANHAR"] as const;
export type ModoLocalizacao = (typeof MODOS_LOCALIZACAO)[number];

/** O padrão de fábrica (empresa nova: rastrear desligado e o raio de 150 m) */
export const MODO_LOCALIZACAO_PADRAO: ModoLocalizacao = "SO_CHEGADA";

export const TITULO_MODO_LOCALIZACAO = "Localização do técnico";
export const ROTULO_MODO_LOCALIZACAO: Record<ModoLocalizacao, string> = {
  NAO_USAR: "Não usar",
  SO_CHEGADA: "Só na chegada",
  ACOMPANHAR: "Acompanhar no mapa",
};

/** As chaves de hoje (configuracoes.app_*) que a escolha junta */
export interface ChavesLocalizacao {
  rastrearLocalizacao: boolean;
  exigirLocalizacao: boolean;
  raioChegadaM: number;
}

/** A escolha, montada das chaves de hoje e do módulo Mapa da equipe */
export function modoLocalizacao(c: Pick<ChavesLocalizacao, "rastrearLocalizacao" | "raioChegadaM">, moduloMapa: boolean): ModoLocalizacao {
  if (c.rastrearLocalizacao && moduloMapa) return "ACOMPANHAR";
  if (c.raioChegadaM > 0) return "SO_CHEGADA";
  return "NAO_USAR";
}

/** O app usa a localização (pede no primeiro acesso)? */
export const usaLocalizacao = (modo: ModoLocalizacao): boolean => modo !== "NAO_USAR";

/** A trava "sem GPS o app não abre": só no Acompanhar com o "exigir" ligado */
export function exigeLocalizacao(c: ChavesLocalizacao, moduloMapa: boolean): boolean {
  return c.exigirLocalizacao && modoLocalizacao(c, moduloMapa) === "ACOMPANHAR";
}

/** O raio da pergunta "Chegou?" (0 = sem a pergunta): Só na chegada e Acompanhar, com o raio da empresa */
export function raioDaChegada(c: Pick<ChavesLocalizacao, "rastrearLocalizacao" | "raioChegadaM">, moduloMapa: boolean): number {
  return usaLocalizacao(modoLocalizacao(c, moduloMapa)) ? Math.max(0, c.raioChegadaM) : 0;
}

/** O rastreio para o mapa da equipe (posição enviada ao servidor): só no Acompanhar */
export function rastreiaLocalizacao(c: Pick<ChavesLocalizacao, "rastrearLocalizacao" | "raioChegadaM">, moduloMapa: boolean): boolean {
  return modoLocalizacao(c, moduloMapa) === "ACOMPANHAR";
}

/**
 * A configuração que a página entrega ao app: as chaves do jeito da escolha. Rastrear só no Acompanhar (sem o Mapa,
 * desliga, como antes) e o "exigir" só no Acompanhar (antes ficava ligado sem uso e travava o técnico). O raio fica.
 */
export function configDaLocalizacao<T extends ChavesLocalizacao>(config: T, moduloMapa: boolean): T {
  return { ...config, rastrearLocalizacao: rastreiaLocalizacao(config, moduloMapa), exigirLocalizacao: exigeLocalizacao(config, moduloMapa) };
}

/* ───────── no aparelho: a configuração já veio ajustada pela página ───────── */

export const modoNoAparelho = (c: Pick<ChavesLocalizacao, "rastrearLocalizacao" | "raioChegadaM">): ModoLocalizacao => modoLocalizacao(c, true);
export const exigeNoAparelho = (c: ChavesLocalizacao): boolean => exigeLocalizacao(c, true);
export const raioNoAparelho = (c: Pick<ChavesLocalizacao, "rastrearLocalizacao" | "raioChegadaM">): number => raioDaChegada(c, true);

/* ───────── a tela de Configurações (pedido R5): o que gravar para cada escolha ───────── */

/**
 * As chaves de hoje para cada escolha (a tela mostra a escolha única e grava assim). Acompanhar também precisa do
 * módulo Mapa ligado (Loja de Módulos); sem ele, a mesma gravação vale como "Só na chegada".
 */
export function chavesDoModo(modo: ModoLocalizacao, raio: number = RAIO_CHEGADA_PADRAO): ChavesLocalizacao {
  const r = raio > 0 ? limiteRaioChegada(raio) : RAIO_CHEGADA_PADRAO;
  if (modo === "ACOMPANHAR") return { rastrearLocalizacao: true, exigirLocalizacao: true, raioChegadaM: r };
  if (modo === "SO_CHEGADA") return { rastrearLocalizacao: false, exigirLocalizacao: false, raioChegadaM: r };
  return { rastrearLocalizacao: false, exigirLocalizacao: false, raioChegadaM: 0 };
}
