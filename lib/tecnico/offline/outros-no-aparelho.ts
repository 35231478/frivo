/**
 * Troca de técnico no mesmo celular (3ª rodada de QA, celular ruim): cada pessoa tem o seu banco no aparelho
 * (`frivo-tecnico-<usuarioId>`), e a fila de uma só sobe com a sessão DELA (o servidor grava em nome de quem enviou).
 * Antes, quem entrava depois não sabia que o aparelho ainda guardava gravações do anterior: refazia o serviço ou
 * concluía a OS por cima. Aqui, só a leitura: quantas gravações de outras pessoas este aparelho ainda tem, e de quem.
 */
import type { OperacaoFila } from "@/lib/tecnico/offline/tipos";

export interface GravacoesDeOutro {
  usuarioId: string;
  /** O nome que o Meu dia guardado traz (null se o aparelho não sabe) */
  nome: string | null;
  pendentes: number;
}

const PREFIXO = "frivo-tecnico-";

const pedir = <T>(r: IDBRequest<T>) => new Promise<T>((ok, falha) => { r.onsuccess = () => ok(r.result); r.onerror = () => falha(r.error); });

/** Abre um banco que JÁ existe, sem versão (nunca cria nem atualiza o banco de outra pessoa) */
function abrirExistente(fabrica: IDBFactory, nome: string): Promise<IDBDatabase | null> {
  return new Promise((ok) => {
    let criado = false;
    const r = fabrica.open(nome);
    r.onupgradeneeded = () => { criado = true; r.transaction?.abort(); };
    r.onsuccess = () => { if (criado) { r.result.close(); ok(null); } else ok(r.result); };
    r.onerror = () => ok(null);
    r.onblocked = () => ok(null);
  });
}

async function lerBanco(db: IDBDatabase, usuarioId: string): Promise<GravacoesDeOutro | null> {
  if (!db.objectStoreNames.contains("fila")) return null;
  const temDados = db.objectStoreNames.contains("dados");
  const t = db.transaction(temDados ? ["fila", "dados"] : ["fila"]);
  const [fila, meuDia] = await Promise.all([
    pedir<OperacaoFila[]>(t.objectStore("fila").getAll()),
    temDados ? pedir<{ dados?: { tecnico?: { nome?: unknown } | null } } | undefined>(t.objectStore("dados").get("meuDia")) : Promise.resolve(undefined),
  ]);
  const pendentes = fila.filter((o) => o.estado !== "enviada").length;
  if (!pendentes) return null;
  const nome = meuDia?.dados?.tecnico?.nome;
  return { usuarioId, nome: typeof nome === "string" && nome.trim() ? nome.trim() : null, pendentes };
}

/**
 * As gravações ainda não enviadas de OUTRAS pessoas neste aparelho. Navegador sem a lista de bancos
 * (`indexedDB.databases`) ou qualquer falha: lista vazia — o aviso nunca atrapalha o app.
 */
export async function gravacoesDeOutros(usuarioId: string, fabrica: IDBFactory | undefined = typeof indexedDB === "undefined" ? undefined : indexedDB): Promise<GravacoesDeOutro[]> {
  if (!fabrica || typeof fabrica.databases !== "function") return [];
  try {
    const bancos = await fabrica.databases();
    const outros = bancos.map((b) => b.name ?? "").filter((n) => n.startsWith(PREFIXO) && n !== `${PREFIXO}${usuarioId}`);
    const lidos = await Promise.all(outros.map(async (nome) => {
      const db = await abrirExistente(fabrica, nome);
      if (!db) return null;
      try { return await lerBanco(db, nome.slice(PREFIXO.length)); } catch { return null; } finally { db.close(); }
    }));
    return lidos.filter((x): x is GravacoesDeOutro => !!x);
  } catch { return []; }
}

/** O aviso no Meu dia: curto, com o nome de quem gravou */
export function textoGravacoesDeOutro(o: GravacoesDeOutro): string {
  const qtd = o.pendentes === 1 ? "1 gravação" : `${o.pendentes} gravações`;
  return `${qtd} de ${o.nome ?? "outra pessoa"} neste aparelho, ainda não ${o.pendentes === 1 ? "enviada" : "enviadas"}.`;
}

/** O (i): por que não sobem com esta sessão e o que fazer */
export const DICA_GRAVACOES_DE_OUTRO = "Sobem só quando essa pessoa entrar de novo neste aparelho, com sinal. Antes de refazer o serviço, avise o escritório.";
