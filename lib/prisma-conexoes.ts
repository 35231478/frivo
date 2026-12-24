/**
 * Quantas conexões cada instância da Vercel abre com o banco. Sem limite no endereço, o Prisma usa 2 por processador + 1:
 * três na Vercel, divididas entre todos os pedidos da instância, e as leituras que saem juntas esperam na fila.
 * O limite entra aqui, em código, para ninguém editar o segredo.
 *
 * Só com o endereço do -pooler do Neon (até 10 mil clientes); no direto, cada conexão ocupa uma das do banco.
 */
const CONEXOES = 10;
/** Quantos segundos uma consulta espera por conexão livre antes de falhar (o padrão do Prisma é 10) */
const ESPERA_S = 20;

/**
 * O endereço com o limite, ou undefined quando ele fica como está: fora da Vercel, sem -pooler, com limite já definido ou
 * ilegível. O endereço tem a senha do banco: nada daqui vai para log nem para erro (o erro do `new URL` traz o texto
 * inteiro, por isso é descartado).
 */
export function enderecoComLimite(env: Record<string, string | undefined> = process.env): string | undefined {
  const endereco = env.DATABASE_URL;
  if (!endereco || !(env.VERCEL || env.VERCEL_ENV || env.VERCEL_REGION)) return undefined;
  let lido: URL;
  try { lido = new URL(endereco); } catch { return undefined; }
  if (!lido.hostname.split(".")[0].endsWith("-pooler") || lido.hash || lido.searchParams.has("connection_limit")) return undefined;
  // Acrescenta no fim do texto, sem reescrever o resto: a senha segue como foi escrita
  const espera = lido.searchParams.has("pool_timeout") ? "" : `&pool_timeout=${ESPERA_S}`;
  return `${endereco}${endereco.includes("?") ? "&" : "?"}connection_limit=${CONEXOES}${espera}`;
}
