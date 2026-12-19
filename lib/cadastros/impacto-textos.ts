/**
 * Os textos do impacto antes de inativar, que o servidor manda e a tela lê (sem Prisma: a tela importa daqui).
 *
 * Cobertura do operacional (VO-11): quando o registro não está em uso, o único aviso é "Não está em uso em nenhum
 * registro.". Ele chegava no bloco amarelo de "Antes de confirmar, saiba que:", com cara de alerta, embora seja a
 * notícia boa. A tela mostra essa frase sozinha numa linha neutra.
 */
export const AVISO_SEM_USO = "Não está em uso em nenhum registro.";

/** Os avisos dizem só que o registro não está em uso (nada a alertar) */
export const soAvisoSemUso = (avisos: readonly string[] | null | undefined) => avisos?.length === 1 && avisos[0] === AVISO_SEM_USO;
