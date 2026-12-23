/** A planilha .xlsx como download, sem guardar no navegador */
export const respostaXlsx = (arquivo: Uint8Array, nome: string) => new Response(new Uint8Array(arquivo), {
  headers: {
    "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    "Content-Disposition": `attachment; filename="${nome}"`, "Cache-Control": "private, no-store",
  },
});
