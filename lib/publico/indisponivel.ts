const limpo = (t: string) => t.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/**
 * A resposta de um link público de ARQUIVO (PDF) que não abre mais: uma página simples, legível no celular, em vez do
 * texto cru no canto da tela. Sem dado nenhum do documento.
 */
export function paginaIndisponivel(tituloCru: string, orientacaoCrua: string, status = 404): Response {
  const titulo = limpo(tituloCru), orientacao = limpo(orientacaoCrua);
  const html = `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>${titulo}</title></head>`
    + `<body style="margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#f5f7fa;color:#17212f;font-family:Inter,Arial,Helvetica,sans-serif;text-align:center">`
    + `<main style="padding:24px;max-width:420px"><h1 style="font-size:20px;margin:0 0 8px">${titulo}</h1><p style="font-size:16px;line-height:1.5;margin:0;color:#56657a">${orientacao}</p></main></body></html>`;
  return new Response(html, {
    status, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store", "X-Robots-Tag": "noindex, nofollow", "X-Content-Type-Options": "nosniff" },
  });
}
