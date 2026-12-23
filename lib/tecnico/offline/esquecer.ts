import { BancoTecnico } from "@/lib/tecnico/offline/banco";

const PREFIXO = "frivo-tecnico-";

/**
 * Na tela de entrar, as cópias do servidor saem dos bancos do app neste aparelho (clientes, endereços e fotos de quem
 * estava conectado). As páginas guardadas já saem aqui (SEG-05), então sem entrar de novo elas não serviriam. O que não
 * subiu fica. Navegador sem a lista de bancos: não faz nada.
 */
export async function esquecerCopiasDoAparelho(fabrica: IDBFactory | undefined = typeof indexedDB === "undefined" ? undefined : indexedDB): Promise<number> {
  if (!fabrica || typeof fabrica.databases !== "function") return 0;
  const nomes = (await fabrica.databases()).map((d) => d.name ?? "").filter((n) => n.startsWith(PREFIXO) && n.length > PREFIXO.length);
  for (const n of nomes) {
    const banco = await BancoTecnico.abrir(n.slice(PREFIXO.length), fabrica);
    try { await banco.esquecerCopias(); } finally { banco.fechar(); }
  }
  return nomes.length;
}
