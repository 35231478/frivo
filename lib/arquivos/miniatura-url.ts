/**
 * A miniatura (~320 px) de uma foto para as grades pequenas: a foto de atendimento tem `?tam=mini` na própria rota
 * (app/api/fotos-atendimento/[id]); as outras rotas de foto vão como estão. O link de ampliar continua com a foto inteira.
 */
export const miniaturaDaFoto = (url: string) => (/^\/api\/fotos-atendimento\/[^/?#]+$/.test(url) ? `${url}?tam=mini` : url);
