/**
 * VALOR EXATO NO BANCO (23/12, caçada F8-2). Um valor em reais que chega ao Prisma como `number` vira o decimal errado em
 * parte dos casos: 91.35 é enviado como 91.34999999999999 e 8192.03 como 8192.030000000001. Gravar não sofre (a coluna
 * arredonda no centavo), mas comparar sim: `valorTotal = 91.35` não acha a conta de R$ 91,35, e "a partir de R$ 64,01" deixa
 * de fora a de R$ 64,01. Aqui os números dos campos Decimal viram `Prisma.Decimal`, que vai com os mesmos dígitos da tela.
 *
 * Anda pelos argumentos com o modelo do Prisma na mão: só troca número com fração em campo Decimal (e dentro dos filtros
 * dele: in, gte, increment…), segue as relações e nunca entra em campo Json. Sem nada a trocar, devolve o mesmo objeto.
 */
import { Prisma } from "@prisma/client";

type Campo = "decimal" | "json" | "outro" | { modelo: string };
const MODELOS: ReadonlyMap<string, ReadonlyMap<string, Campo>> = new Map(Prisma.dmmf.datamodel.models.map((m) => [
  m.name,
  new Map(m.fields.map((f): [string, Campo] => [f.name, f.kind === "object" ? { modelo: f.type } : f.type === "Decimal" ? "decimal" : f.type === "Json" ? "json" : "outro"])),
]));

const simples = (v: unknown): v is Record<string, unknown> => {
  if (!v || typeof v !== "object") return false;
  const p = Object.getPrototypeOf(v);
  return p === Object.prototype || p === null;
};

/** `campos` null = já dentro de um campo Decimal: todo número é um valor */
function trocar(v: unknown, campos: ReadonlyMap<string, Campo> | null): unknown {
  if (typeof v === "number") return campos || !Number.isFinite(v) || Number.isInteger(v) ? v : new Prisma.Decimal(v);
  if (Array.isArray(v)) {
    let novo: unknown[] | null = null;
    for (let i = 0; i < v.length; i++) { const t = trocar(v[i], campos); if (t !== v[i]) (novo ??= [...v])[i] = t; }
    return novo ?? v;
  }
  if (!simples(v)) return v;
  let novo: Record<string, unknown> | null = null;
  for (const [k, x] of Object.entries(v)) {
    const campo = campos?.get(k);
    if (campo === "json") continue;
    const t = trocar(x, campo === "decimal" ? null : typeof campo === "object" ? MODELOS.get(campo.modelo) ?? campos : campos);
    if (t !== x) (novo ??= { ...v })[k] = t;
  }
  return novo ?? v;
}

/** Os argumentos de uma consulta do modelo com os valores em reais exatos */
export function comValoresExatos<T>(modelo: string | undefined, args: T): T {
  const campos = modelo ? MODELOS.get(modelo) : undefined;
  return campos ? (trocar(args, campos) as T) : args;
}
