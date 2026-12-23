import { headers } from "next/headers";

/** Quanto a página inteira tem para ficar pronta antes de o esqueleto sair na frente */
export const ESPERA_ESQUELETO_MS = 500;

/**
 * Para os `loading.tsx`: ao ABRIR uma página (não ao navegar por dentro), o esqueleto só sai se os dados demorarem mais
 * que isto. Saindo sempre, o aparelho começava pelo JavaScript da moldura e os dados, prontos 0,2 s depois, esperavam
 * ele terminar: no celular simples a lista aparecia em 1,1 a 1,5 s, contra 0,4 a 0,6 s nas telas sem esqueleto. Quando a
 * página fica pronta antes, o React desiste desta espera e manda tudo de uma vez.
 */
export async function segurarEsqueleto(): Promise<void> {
  // Navegar por dentro (clique no menu) pede com sec-fetch-dest "empty": o esqueleto é o retorno do toque, sai na hora
  if ((await headers()).get("sec-fetch-dest") !== "document") return;
  await new Promise((r) => setTimeout(r, ESPERA_ESQUELETO_MS));
}
