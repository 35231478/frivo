/** A trilha dos cadastros padronizados (lib/cadastros): o grupo de cada um e o que mudou, campo a campo. */
import type { DefCadastro, EntidadeCadastro } from "@/lib/cadastros/registro";
import {
  diferencaDePermissoes, mudou, precosDaTabela, type FormatoTrilha, type GrupoTrilha,
} from "@/lib/auditoria/trilha";

const GRUPO: Partial<Record<EntidadeCadastro, GrupoTrilha>> = {
  "perfis-acesso": "ACESSO", usuarios: "ACESSO", "modelos-encargos": "FOLHA",
  "categorias-financeiras": "CADASTRO_FINANCEIRO", "centros-custo": "CADASTRO_FINANCEIRO",
};
export const grupoDoCadastro = (entidade: EntidadeCadastro): GrupoTrilha => GRUPO[entidade] ?? "CADASTRO";

/** O preço do produto e do serviço vai para a ficha dele; o resto, para o histórico do cadastro */
export function separarPreco(entidade: EntidadeCadastro, mudancas: readonly string[]): { preco: string[]; resto: string[] } {
  const ehPreco = (m: string) => (entidade === "produtos" || entidade === "servicos") && (m.startsWith("Valor de venda:") || m.startsWith("Valor padrão:"));
  return { preco: mudancas.filter(ehPreco), resto: mudancas.filter((m) => !ehPreco(m)) };
}

/** Campos que gravam mas não estão nos `campos` do registro (o editor é próprio) */
const EXTRAS: { key: string; label: string; formato?: FormatoTrilha; relacao?: string }[] = [
  { key: "perfilAcessoId", label: "Perfil de acesso", relacao: "perfilAcesso" },
  { key: "exigirDoisFatores", label: "Exigir verificação em duas etapas", formato: "simnao" },
  { key: "limiteDesconto", label: "Limite de desconto", formato: "percentual" },
  { key: "regraPercentual", label: "Ajuste da tabela", formato: "percentual" },
  { key: "regraAplicaEm", label: "O ajuste vale para" },
  { key: "vigenciaInicio", label: "Data de início", formato: "data" },
  { key: "vigenciaFim", label: "Data de término", formato: "data" },
  { key: "rascunho", label: "Rascunho", formato: "simnao" },
  { key: "precosBloqueados", label: "Preços bloqueados", formato: "simnao" },
];

/** Sem os ids e as datas do banco, que mudam ao regravar as linhas iguais */
const semIds = (v: unknown): unknown => {
  if (Array.isArray(v)) return v.map(semIds);
  if (v && typeof v === "object" && Object.getPrototypeOf(v) === Object.prototype)
    return Object.fromEntries(Object.entries(v).filter(([k]) => !["id", "criadoEm", "atualizadoEm"].includes(k)).map(([k, x]) => [k, semIds(x)]));
  return v;
};
const igual = (a: unknown, b: unknown) => JSON.stringify(semIds(a) ?? null) === JSON.stringify(semIds(b) ?? null);

/**
 * O que mudou no registro (os dois lidos do banco, com as relações). `enviados`: os campos que a pessoa mandou; o que
 * não tem rótulo aparece como "Outros dados alterados". Custo e margem nunca entram com o valor.
 */
export function mudancasDoCadastro(def: DefCadastro, antes: Record<string, unknown>, depois: Record<string, unknown>, enviados: readonly string[] = []): string[] {
  const fora = new Set([...(def.ocultos ?? []), ...(def.soComCusto ?? [])]);
  const vistos = new Set<string>();
  const saida: string[] = [];
  const por = (m: string | null) => { if (m) saida.push(m); };
  for (const c of def.campos) {
    if (fora.has(c.key)) continue;
    vistos.add(c.key);
    if (c.tipo === "estruturado") { if (enviados.includes(c.key) && !igual(antes[c.key], depois[c.key])) por(`${c.label}: lista alterada`); continue; }
    if (c.tipo === "cadastro" && c.relacao) {
      const nome = (r: Record<string, unknown>) => (r[c.relacao!] as { nome?: string } | null)?.nome ?? c.vazio ?? null;
      if ((antes[c.key] ?? null) !== (depois[c.key] ?? null)) por(mudou(c.label, nome(antes), nome(depois)) ?? `${c.label} alterado`);
      continue;
    }
    if (c.tipo === "select") {
      const rot = (v: unknown) => c.opcoes?.find((o) => o.value === String(v))?.label ?? v;
      por(mudou(c.label, rot(antes[c.key]), rot(depois[c.key])));
      continue;
    }
    // "Valor de venda (R$)" já sai com o R$ no valor
    por(mudou(c.label.replace(" (R$)", ""), antes[c.key], depois[c.key], c.tipo === "moeda" ? "moeda" : c.tipo === "booleano" ? "simnao" : c.tipo === "data" ? "data" : "texto"));
  }
  for (const c of EXTRAS) {
    if (vistos.has(c.key) || fora.has(c.key) || !(c.key in depois)) continue;
    vistos.add(c.key);
    const v = (r: Record<string, unknown>) => (c.relacao ? (r[c.relacao] as { nome?: string } | null)?.nome ?? null : r[c.key]);
    por(mudou(c.label, v(antes), v(depois), c.formato));
  }
  if (def.entidade === "perfis-acesso") { vistos.add("permissoes"); saida.push(...diferencaDePermissoes(antes.permissoes, depois.permissoes)); }
  if (def.entidade === "tabelas-preco") { vistos.add("itens"); vistos.add("itensAntes");
    // O preço de cada item vai para a ficha dele (registrarPrecos); aqui, só quantos
    const n = precosDaTabela(antes.itens, depois.itens).length;
    if (n) saida.push(`Preços: ${n} ${n === 1 ? "item alterado" : "itens alterados"}`);
  }
  if (enviados.some((k) => !vistos.has(k) && !igual(antes[k], depois[k]))) saida.push("Outros dados alterados");
  return saida;
}

/** "a tabela de preços" / "o produto" */
export const oCadastro = (def: Pick<DefCadastro, "feminino" | "singular">) => `${def.feminino ? "a" : "o"} ${def.singular}`;
/** A ação gravada ao excluir ("Excluiu o tipo de problema"): a lista vazia de propósito é reconhecida por ela */
export const acaoDeExcluir = (def: Pick<DefCadastro, "feminino" | "singular">) => `Excluiu ${oCadastro(def)}`;
