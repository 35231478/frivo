/**
 * UNIDADES DE MEDIDA (cadastro do Estoque, padrão Conta Azul): as que toda empresa já tem. O produto grava a sigla; a
 * empresa cadastra as outras em Configurações, Unidades de medida. Puro: a tela, a importação e o servidor usam o mesmo.
 */
export interface UnidadePadrao { sigla: string; nome: string }

export const UNIDADES_PADRAO: readonly UnidadePadrao[] = [
  { sigla: "un", nome: "Unidade" }, { sigla: "kg", nome: "Quilograma" }, { sigla: "m", nome: "Metro linear" }, { sigla: "m2", nome: "Metro quadrado" },
  { sigla: "br", nome: "Barra" }, { sigla: "cx", nome: "Caixa" }, { sigla: "cil", nome: "Cilindro" }, { sigla: "cj", nome: "Conjunto" },
  { sigla: "gl", nome: "Galão" }, { sigla: "g", nome: "Grama" }, { sigla: "kit", nome: "Kit" }, { sigla: "lt", nome: "Lata" },
  { sigla: "l", nome: "Litro" }, { sigla: "m3", nome: "Metro cúbico" }, { sigla: "ml", nome: "Mililitro" }, { sigla: "pct", nome: "Pacote" },
  { sigla: "par", nome: "Par" }, { sigla: "pc", nome: "Peça" }, { sigla: "rl", nome: "Rolo" }, { sigla: "sc", nome: "Saco" }, { sigla: "tb", nome: "Tubo" },
];

/** "m2" aparece como "m²" para quem lê; o que se grava continua a sigla sem o sinal */
export const siglaNaTela = (sigla: string) => sigla.replace(/^(m|cm|km|mm)([23])$/i, (_, u: string, n: string) => u + (n === "2" ? "²" : "³"));
export const rotuloUnidade = (u: UnidadePadrao) => `${u.nome} (${siglaNaTela(u.sigla)})`;

/** A comparação das siglas: sem maiúsculas, acento nem espaço ("PÇ" e "pc" são a mesma) */
export const chaveSigla = (v: string) => v.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/²/g, "2").replace(/³/g, "3").trim().toLowerCase();

export const OPCOES_UNIDADE_PADRAO = UNIDADES_PADRAO.map((u) => ({ value: u.sigla, label: rotuloUnidade(u) }));

/** As opções do campo Unidade: as ativas da empresa; a que o produto já usa continua na lista mesmo inativa */
export function opcoesDeUnidade(unidades: readonly { sigla: string; nome: string; ativo?: boolean | null }[], atual?: string | null) {
  const ops = unidades.filter((u) => u.ativo !== false || u.sigla === atual).map((u) => ({ value: u.sigla, label: rotuloUnidade(u) }));
  if (atual && !ops.some((o) => o.value === atual)) ops.push({ value: atual, label: atual });
  return ops;
}
