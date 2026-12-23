/**
 * O que atende um grupo de rotas dinâmicas de app/api no build agrupado (scripts/agrupar-rotas.mjs, só na Vercel e na
 * CI): recebe o pedido no [...rota], escolhe a rota como o Next escolheria e entrega a mesma requisição, com os mesmos
 * params. Ver docs/limite-de-rotas-vercel.md.
 */
import { notFound } from "next/navigation";

export const METODOS = ["GET", "HEAD", "OPTIONS", "POST", "PUT", "DELETE", "PATCH"] as const;
export type Metodo = (typeof METODOS)[number];
type Params = Record<string, string | string[]>;
type Tratador = (req: Request, ctx: { params: Promise<any> }) => unknown;
type Modulo = Partial<Record<Metodo, Tratador>>;
/** [padrão a partir de /api ("ordens/[id]/faturar"), como carregar o arquivo] */
export type LinhaDaTabela = readonly [padrao: string, carregar: () => Promise<any>];

/** Fixo antes de [x], [x] antes de [...x] */
const peso = (s: string) => (s.startsWith("[...") ? 2 : s.startsWith("[") ? 1 : 0);

/** A ordem do Next (getSortedRoutes), segmento a segmento: a primeira que casa é a que atende */
export function ordenarPadroes<T>(itens: readonly T[], padraoDe: (t: T) => string): T[] {
  const partes = new Map(itens.map((t) => [t, padraoDe(t).split("/")]));
  return [...itens].sort((a, b) => {
    const x = partes.get(a)!, y = partes.get(b)!;
    for (let i = 0; i < Math.min(x.length, y.length); i++) {
      const d = peso(x[i]) - peso(y[i]);
      if (d) return d;
      if (x[i] !== y[i]) return x[i] < y[i] ? -1 : 1;
    }
    return x.length - y.length;
  });
}

/** Os params de um caminho (segmentos como vieram no endereço) num padrão; null = não casa. Decodifica como o Next */
export function casar(padrao: string, caminho: readonly string[]): Params | null {
  const partes = padrao.split("/");
  const brutos: [string, string | string[]][] = [];
  for (let i = 0; i < partes.length; i++) {
    const s = partes[i];
    if (s.startsWith("[...")) {
      if (caminho.length <= i) return null;
      brutos.push([s.slice(4, -1), caminho.slice(i)]);
      return decodificar(brutos);
    }
    if (caminho[i] === undefined || caminho[i] === "") return null;
    if (s.startsWith("[")) brutos.push([s.slice(1, -1), caminho[i]]);
    else if (s !== caminho[i]) return null;
  }
  return caminho.length === partes.length ? decodificar(brutos) : null;
}
const decodificar = (brutos: [string, string | string[]][]): Params =>
  Object.fromEntries(brutos.map(([k, v]) => [k, Array.isArray(v) ? v.map(decodeURIComponent) : decodeURIComponent(v)]));

/** Os segmentos do endereço depois de /api. Se o endereço não vier com o prefixo, valem os do [...rota] do Next */
export function segmentosDoPedido(pathname: string, prefixo: string, rota: readonly string[] | undefined): string[] {
  if (pathname.startsWith(`/api/${prefixo}/`)) return pathname.slice("/api/".length).replace(/\/$/, "").split("/");
  return [...prefixo.split("/"), ...(rota ?? []).map(encodeURIComponent)];
}

/** Como o Next entrega: uma Promise que também tem os valores nela (o acesso sem await continua valendo) */
function comoPromessa(params: Params): Promise<Params> {
  const p = Promise.resolve(params) as Promise<Params> & Record<string, unknown>;
  for (const k of Object.keys(params)) if (!(k in p)) p[k] = params[k];
  return p;
}

/** O tratador do método no arquivo da rota, com o que o Next completa sozinho: HEAD, OPTIONS e o 405 */
export function tratadorDoMetodo(modulo: Modulo, metodo: Metodo): Tratador {
  const proprio = modulo[metodo];
  if (proprio) return proprio;
  if (metodo === "HEAD" && modulo.GET) return modulo.GET;
  if (metodo === "OPTIONS") {
    const aceitos = new Set<string>([...METODOS.filter((m) => modulo[m]), "OPTIONS", ...(modulo.GET ? ["HEAD"] : [])]);
    return () => new Response(null, { status: 204, headers: { Allow: [...aceitos].sort().join(", ") } });
  }
  return () => new Response(null, { status: 405 });
}

/** redirect(), notFound() e os outros avisos do próprio Next levam um digest NEXT_…: não são erro */
const ehAvisoDoNext = (e: unknown) => /^(NEXT_|DYNAMIC_SERVER_USAGE|BAILOUT_)/.test(String((e as { digest?: unknown } | null)?.digest ?? ""));

export function despachante(prefixo: string, tabela: readonly LinhaDaTabela[]): Record<Metodo, (req: Request, ctx: { params: Promise<any> }) => Promise<Response>> {
  const ordenada = ordenarPadroes(tabela, ([padrao]) => padrao);
  const atender = (metodo: Metodo) => async (req: Request, ctx: { params: Promise<any> }): Promise<Response> => {
    const caminho = segmentosDoPedido(new URL(req.url).pathname, prefixo, (await ctx.params)?.rota);
    for (const [padrao, carregar] of ordenada) {
      const params = casar(padrao, caminho);
      if (!params) continue;
      try {
        return (await tratadorDoMetodo(await carregar(), metodo)(req, { params: comoPromessa(params) })) as Response;
      } catch (e) {
        // O Next registra o erro como /api/PREFIXO/[...rota]; a linha daqui diz a rota de verdade (o padrão, sem os
        // valores: nos links públicos o valor é o token do cliente). O erro sobe como subiria sem o grupo
        if (!ehAvisoDoNext(e)) console.error(`[rota] ${metodo} /api/${padrao}: ${e instanceof Error ? e.name : "erro"}`);
        throw e;
      }
    }
    notFound();
  };
  return Object.fromEntries(METODOS.map((m) => [m, atender(m)])) as ReturnType<typeof despachante>;
}
