/**
 * A PROVA DA ASSINATURA REFORÇADA: as regras puras (localização, assinatura à distância, textos). A mesma prova vale na
 * admissão digital e nos documentos do colaborador, pelo link, pelo app e no aparelho do RH.
 */

/** O que a tela mostra de cada parte: o texto, o código dela e a hora do visto */
export interface ParteParaAssinar { ordem: number; titulo: string; texto: string; hash: string; vistoEm: string | null }

/** A leitura da assinatura: o texto por partes e o código do texto inteiro */
export interface LeituraDaAssinatura { partes: ParteParaAssinar[]; hash: string }

export type CanalDaAssinatura = "LINK" | "APP" | "PRESENCIAL";
export const ROTULO_CANAL: Record<CanalDaAssinatura, string> = { LINK: "Link próprio", APP: "App do colaborador", PRESENCIAL: "Aparelho da empresa" };

export interface Localizacao { latitude: number; longitude: number; precisao: number | null }

const numero = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);

/** A posição que a tela mandou. Fora do globo, incompleta ou recusada: null (a assinatura segue sem ela) */
export function lerLocalizacao(v: unknown): Localizacao | null {
  if (!v || typeof v !== "object") return null;
  const o = v as Record<string, unknown>, latitude = numero(o.latitude), longitude = numero(o.longitude), precisao = numero(o.precisao);
  if (latitude === null || longitude === null || Math.abs(latitude) > 90 || Math.abs(longitude) > 180) return null;
  return { latitude, longitude, precisao: precisao !== null && precisao >= 0 ? precisao : null };
}

export const SEM_LOCALIZACAO = "Localização não informada";
const grau = (v: number) => v.toFixed(6).replace(".", ",");
/** "-16,686900; -49,264800 (precisão de 12 m)" */
export function textoDaLocalizacao(l: { latitude: number | null; longitude: number | null; precisao: number | null }): string {
  if (l.latitude === null || l.longitude === null) return SEM_LOCALIZACAO;
  return `${grau(l.latitude)}; ${grau(l.longitude)}${l.precisao === null ? "" : ` (precisão de ${Math.round(l.precisao).toLocaleString("pt-BR")} m)`}`;
}

/* ───────── o representante da empresa ───────── */

export const REPRESENTANTE_MAX = 120;
export const MSG_REPRESENTANTE_NOME = "Informe o nome de quem assina pela empresa.";
export const MSG_REPRESENTANTE_CARGO = "Informe o cargo de quem assina pela empresa.";
/** O que falta para ligar a assinatura reforçada, no campo de cada um */
export function errosDoRepresentante(c: { assinaturaReforcada: boolean; representanteNome: string; representanteCargo: string }): { representanteNome?: string; representanteCargo?: string } {
  if (!c.assinaturaReforcada) return {};
  return {
    ...(c.representanteNome.trim().length < 3 && { representanteNome: MSG_REPRESENTANTE_NOME }),
    ...(c.representanteCargo.trim().length < 2 && { representanteCargo: MSG_REPRESENTANTE_CARGO }),
  };
}

/* ───────── a assinatura à distância ───────── */

/** Quantos dias o link de um documento vale */
export const LINK_DOCUMENTO_DIAS = 7;
export const caminhoDoDocumento = (token: string) => `/assinar-documento/${token}`;
export const linkVale = (expiraEm: Date | null | undefined, agora: Date) => !!expiraEm && expiraEm.getTime() > agora.getTime();
export const vencimentoDoLink = (agora: Date) => new Date(agora.getTime() + LINK_DOCUMENTO_DIAS * 24 * 60 * 60 * 1000);

/* ───────── as mensagens ───────── */

export const MSG_TEXTO_MUDOU = "O texto mudou depois da abertura. Leia de novo as partes sem visto.";
export const MSG_FALTA_VISTO = "Falta o visto em uma ou mais partes do texto.";
export const MSG_FALTA_DESENHO = "Falta a assinatura desenhada.";
export const MSG_CPF_NAO_CONFERE = "CPF diferente do cadastro. Confira o número.";
