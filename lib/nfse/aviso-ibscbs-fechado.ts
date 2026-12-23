/** O aviso do IBS/CBS fechado: volta em 7 dias (o cookie vence sozinho) */
export const COOKIE_AVISO_IBSCBS = "frivo_aviso_ibscbs_fechado";
export const DIAS_AVISO_IBSCBS_FECHADO = 7;

export function cookieAvisoIbsCbsFechado(seguro: boolean): string {
  const maxAge = DIAS_AVISO_IBSCBS_FECHADO * 24 * 60 * 60;
  return `${COOKIE_AVISO_IBSCBS}=1; Max-Age=${maxAge}; Path=/; SameSite=Lax${seguro ? "; Secure" : ""}`;
}
