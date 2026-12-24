/**
 * LER POR PARTES — uma ficha com muitas relações, com as leituras saindo JUNTAS.
 *
 * O Prisma lê as relações de um `include`/`select` uma depois da outra: a OS com 28 relações eram 28 idas ao banco em
 * fila. Com o banco a alguns milissegundos, isso é o que mais pesa para a ficha aparecer. Aqui a mesma leitura é
 * repartida em leituras menores (o mesmo filtro, a mesma ordem, os mesmos campos), que saem ao mesmo tempo, e o
 * resultado volta montado num objeto só, igual ao da leitura inteira.
 *
 *   const args = { where: { id, empresaId }, include: { … } } satisfies Prisma.OrdemServicoFindFirstArgs;
 *   const os = await lerPorPartes(args, (a) => prisma.ordemServico.findFirst(a));
 *
 * As partes são costuradas pelo `id` de cada registro. Se elas não baterem (alguém gravou bem no meio das leituras), vale
 * a leitura inteira, feita de novo: nunca sai uma ficha com metade de antes e metade de depois.
 *
 * Só FORA de transação (dentro dela as consultas usam a mesma conexão e entram na fila de qualquer jeito).
 */
type Obj = Record<string, unknown>;

/**
 * Quantas idas em fila uma parte leva antes de ser repartida (a do próprio registro não conta). Partes demais também
 * custam: cada uma ocupa uma conexão e lê o registro de novo. Com 6, a OS sai em 8 partes, menos que as conexões do banco.
 */
const IDAS_POR_PARTE = 6;

const ehObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v) && !(v instanceof Date);

/** `include` ou `select` do nó, e as relações dele (no `select`, só o que é objeto: `campo: true` fica com o registro). */
function relacoesDe(args: Obj): { modo: "include" | "select" | null; mapa: Obj; relacoes: string[] } {
  const modo = ehObj(args.include) ? "include" : ehObj(args.select) ? "select" : null;
  const mapa = modo ? (args[modo] as Obj) : {};
  const relacoes = Object.keys(mapa).filter((k) => k !== "_count" && (modo === "include" ? !!mapa[k] : ehObj(mapa[k])));
  return { modo, mapa, relacoes };
}

/** As idas em fila que uma relação custa: a dela e as das relações de dentro. */
const idasDe = (rel: unknown): number => 1 + (ehObj(rel) ? relacoesDe(rel).relacoes.reduce((n, k) => n + idasDe((relacoesDe(rel).mapa)[k]), 0) : 0);

/** O mesmo nó só com as relações pedidas; `soId`: sem os campos do registro (só o `id`, para costurar). */
function no(args: Obj, relacoes: Record<string, unknown>, soId: boolean): Obj {
  const { modo, mapa, relacoes: todas } = relacoesDe(args);
  const { include: _i, select: _s, ...resto } = args;
  if (soId) return { ...resto, select: { id: true, ...relacoes } };
  if (modo === "select") {
    const campos = Object.fromEntries(Object.entries(mapa).filter(([k]) => !todas.includes(k)));
    return { ...resto, select: { ...campos, id: true, ...relacoes } };
  }
  const contagem = mapa._count === undefined ? {} : { _count: mapa._count };
  const inc = { ...contagem, ...relacoes };
  return Object.keys(inc).length ? { ...resto, include: inc } : resto;
}

/** Reparte o nó: a 1ª parte leva os campos do registro; as outras, só o `id` e um pedaço das relações. */
export function repartir(args: Obj, limite = IDAS_POR_PARTE): Obj[] {
  const { mapa, relacoes } = relacoesDe(args);
  if (relacoes.reduce((n, k) => n + idasDe(mapa[k]), 0) <= limite) return [args];
  const grupos: { rel: Record<string, unknown>; idas: number }[] = [];
  const pesadas: Record<string, unknown>[] = [];
  for (const k of relacoes) {
    const idas = idasDe(mapa[k]);
    // Relação que sozinha passa do limite: repartida por dentro, uma parte por pedaço
    if (idas > limite && ehObj(mapa[k])) { for (const p of repartir(mapa[k] as Obj, limite)) pesadas.push({ [k]: p }); continue; }
    const cabe = grupos.find((g) => g.idas + idas <= limite);
    if (cabe) { cabe.rel[k] = mapa[k]; cabe.idas += idas; } else grupos.push({ rel: { [k]: mapa[k] }, idas });
  }
  // Os campos do registro vão com o primeiro grupo leve; sem nenhum, numa parte própria
  const [primeiro, ...outros] = grupos;
  return [no(args, primeiro?.rel ?? {}, false), ...outros.map((g) => no(args, g.rel, true)), ...pesadas.map((r) => no(args, r, true))];
}

class NaoBate extends Error {}

/** Costura `b` em `a` (o mesmo registro, ou a mesma lista na mesma ordem). */
function costurar(a: unknown, b: unknown): unknown {
  if (a === null || b === null) { if (a === b) return a; throw new NaoBate(); }
  if (Array.isArray(a) || Array.isArray(b)) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) throw new NaoBate();
    return a.map((x, i) => costurar(x, b[i]));
  }
  if (!ehObj(a) || !ehObj(b) || a.id === undefined || a.id !== b.id) throw new NaoBate();
  const r: Obj = { ...a };
  for (const [k, v] of Object.entries(b)) if (k !== "id") r[k] = k in a ? costurar(a[k], v) : v;
  return r;
}

/** Devolve só o que foi pedido, na ordem do pedido (o `id` da costura sai onde ninguém o pediu). */
function comoPedido(valor: unknown, args: unknown): unknown {
  if (!ehObj(args) || valor === null || valor === undefined) return valor;
  if (Array.isArray(valor)) return valor.map((v) => comoPedido(v, args));
  if (!ehObj(valor)) return valor;
  const { modo, mapa, relacoes } = relacoesDe(args);
  const r: Obj = { ...valor };
  if (modo === "select" && !mapa.id) delete r.id;
  for (const k of relacoes) if (k in r) r[k] = comoPedido(r[k], mapa[k]);
  return r;
}

/** `idasPorParte`: menor (1 = cada relação numa leitura) para um registro com poucas relações, lido a cada gravação. */
export async function lerPorPartes<A extends object, R>(args: A, ler: (args: A) => Promise<R>, idasPorParte = IDAS_POR_PARTE): Promise<R> {
  const partes = repartir(args as Obj, idasPorParte);
  if (partes.length === 1) return ler(args);
  const lidas = await Promise.all(partes.map((p) => ler(p as A)));
  try {
    return comoPedido(lidas.reduce<unknown>((a, b, i) => (i ? costurar(a, b) : b), null), args) as R;
  } catch (e) {
    if (e instanceof NaoBate) return ler(args);
    throw e;
  }
}
