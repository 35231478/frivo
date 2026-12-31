/**
 * Inativar o local com os equipamentos e o plano em rascunho, de uma vez. Regra PURA: o que impede e os textos.
 * Nada é apagado: tudo fica inativo, com Histórico em cada um, e o Desfazer reativa o mesmo conjunto.
 */
export interface ItemDoConjunto { id: string; nome: string }
export interface UsoDoConjunto {
  /** Número das OS em aberto do local ou de um dos equipamentos */
  osAbertas: string[];
  /** Número das ART vigentes do local, do contrato dele ou do plano em rascunho */
  artsVigentes: string[];
  /** Planos publicados do local ou com um dos equipamentos */
  planosPublicados: string[];
  /** Planos em rascunho deste local que têm equipamento de outro local */
  planosDeOutrosLocais: string[];
}
export interface PreviaDoConjunto { equipamentos: ItemDoConjunto[]; planos: ItemDoConjunto[]; motivos: string[] }

const contar = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;
const ate3 = (l: string[]) => l.slice(0, 3).join(", ") + (l.length > 3 ? ` e mais ${l.length - 3}` : "");

/** Os motivos que impedem, um por linha; vazio = pode */
export function motivosDoConjunto(u: UsoDoConjunto): string[] {
  const m: string[] = [];
  if (u.osAbertas.length) m.push(`Tem ${u.osAbertas.length} OS em aberto (${ate3(u.osAbertas)}): conclua ou cancele antes.`);
  if (u.artsVigentes.length) m.push(`Tem ${contar(u.artsVigentes.length, "ART vigente", "ART vigentes")} (${ate3(u.artsVigentes)}): encerre a ART antes.`);
  if (u.planosPublicados.length) m.push(`Tem ${contar(u.planosPublicados.length, "plano publicado", "planos publicados")} (${ate3(u.planosPublicados)}): inative o plano antes.`);
  if (u.planosDeOutrosLocais.length) m.push(`O plano em rascunho ${ate3(u.planosDeOutrosLocais)} tem equipamentos de outros locais: retire o local do plano antes.`);
  return m;
}

/** "3 equipamentos e 1 plano em rascunho" */
export const textoDoConjunto = (equipamentos: number, planos: number) =>
  [equipamentos ? contar(equipamentos, "equipamento", "equipamentos") : null, planos ? contar(planos, "plano em rascunho", "planos em rascunho") : null].filter(Boolean).join(" e ");

/** A linha do Histórico do local que guarda o que saiu junto: os ids servem ao Desfazer */
export const CAMPO_CONJUNTO = "conjunto";
interface Linha { campo: string; rotulo: string; de: string; para: string; equipamentos?: string[]; planos?: string[] }
/** Uma linha para os equipamentos e outra para os planos. Só a inativação guarda os ids */
export function linhasDoConjunto(c: { equipamentos: string[]; planos: string[] }, ativo: boolean): Linha[] {
  const linha = (campo: string, rotulo: string, n: number): Linha => {
    const ativos = contar(n, "ativo", "ativos"), inativos = contar(n, "inativo", "inativos");
    return { campo, rotulo, de: ativo ? inativos : ativos, para: ativo ? ativos : inativos };
  };
  return [
    ...(c.equipamentos.length || !ativo ? [{ ...linha(ativo ? "conjuntoReativado" : CAMPO_CONJUNTO, "Equipamentos", c.equipamentos.length), ...(!ativo && { equipamentos: c.equipamentos, planos: c.planos }) }] : []),
    ...(c.planos.length ? [linha("conjuntoPlanos", "Planos em rascunho", c.planos.length)] : []),
  ];
}
const ids = (v: unknown): v is string[] => Array.isArray(v) && v.every((x) => typeof x === "string");
export function conjuntoGravado(alteracoes: unknown): { equipamentos: string[]; planos: string[] } | null {
  const a = Array.isArray(alteracoes) ? alteracoes.find((x) => x?.campo === CAMPO_CONJUNTO) : null;
  return a && ids(a.equipamentos) && ids(a.planos) ? { equipamentos: a.equipamentos, planos: a.planos } : null;
}
