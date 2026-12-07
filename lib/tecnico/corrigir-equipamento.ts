/**
 * A24 (segunda rodada, item 11) — CORRIGIR os dados do equipamento pela FICHA do app. Módulo PURO (sem Prisma), o lado
 * do aparelho: a folha "Corrigir o cadastro" monta a operação `corrigirEquipamento` da fila e a tela aplica a correção
 * na hora, sem sinal também.
 *
 * O modelo é o do escritório (#461, lib/equipamento/alteracoes-campo): os nomes de campo (CAMPOS_CORRIGIVEIS), o schema
 * da operação (correcaoEquipamentoSchema), a regra do que mudou (mudancasDaCorrecao), os modos da empresa
 * (Configuracao.appCorrigirEquipamento: CONFERENCIA, padrão de fábrica; SUGERE; NAO) e o servidor
 * (lib/equipamento/alteracoes-campo-server › corrigirEquipamentoEmCampo), que decide pelo modo de AGORA e compara com o
 * cadastro de AGORA. O escritório confere em Equipamentos › Conferir cadastro.
 *
 * A folha corrige: Tipo (`tipoEquipamentoId`), Sala (`localizacao`), Setor, Marca, Modelo, Capacidade (texto, como o
 * cadastro grava: "12000 BTU/h") e Nº de série. Fotos não entram na correção: a foto do cadastro vazio é o "Adicionar
 * foto" da ficha (operação `fotoCadastroEquipamento`, item 7).
 */
import { mudancasDaCorrecao, type CampoCorrigivel, type CorrecaoEquipamento, type ModoCorrecao } from "@/lib/equipamento/alteracoes-campo";
import { ambienteEquipamento, descricaoEquipamento, fabricanteModelo } from "@/lib/equipamento-descricao";
import { chaveModelo, saberDoModelo, type CadastroLocal, type ConhecimentoTipos } from "@/lib/tecnico/tipo-sugestao";
import type { TipoCadastro } from "@/lib/tecnico/cadastro-equipamento";
import type { EquipamentoInfo, RetratoAtividade } from "@/lib/tecnico/offline/tipos";

/** Os modos em que a folha abre (NAO: o "Corrigir" não aparece) */
export type ModoNaFolha = Exclude<ModoCorrecao, "NAO">;

/* ───────────────────────── os campos da folha ───────────────────────── */

/** Os campos da folha, na ordem da tela, com os nomes do cadastro (CAMPOS_CORRIGIVEIS) e o rótulo do app */
export const CAMPOS_DA_FOLHA = [
  { campo: "tipoEquipamentoId", rotulo: "Tipo" },
  { campo: "localizacao", rotulo: "Sala" },
  { campo: "setor", rotulo: "Setor" },
  { campo: "marca", rotulo: "Marca" },
  { campo: "modelo", rotulo: "Modelo" },
  { campo: "capacidade", rotulo: "Capacidade" },
  { campo: "numeroSerie", rotulo: "Nº de série" },
] as const satisfies readonly { campo: CampoCorrigivel; rotulo: string }[];
export type CampoDaFolha = (typeof CAMPOS_DA_FOLHA)[number]["campo"];
const ROTULO_NA_FOLHA = Object.fromEntries(CAMPOS_DA_FOLHA.map((c) => [c.campo, c.rotulo])) as Record<CampoDaFolha, string>;

/** Os tipos e o que a empresa sabe deles, para a correção: os do cadastro em campo, senão os que vieram para ela */
export function dadosDaCorrecao(r: Pick<RetratoAtividade, "cadastro" | "correcao">): { tipos: TipoCadastro[]; conhecimento: ConhecimentoTipos | null } {
  return {
    tipos: r.cadastro?.tipos ?? r.correcao?.tipos ?? [],
    conhecimento: (r.cadastro ? r.cadastro.sugestaoTipo : r.correcao?.sugestaoTipo) ?? null,
  };
}

/** Os tipos que a folha oferece: os que têm cadastro na empresa (a operação leva o `tipoEquipamentoId`) */
export function tiposDaFolha(tipos: readonly TipoCadastro[]): (TipoCadastro & { tipoEquipamentoId: string })[] {
  return tipos.filter((t): t is TipoCadastro & { tipoEquipamentoId: string } => !!t.tipoEquipamentoId);
}

/** O valor do seletor do A16 (chave do tipo padrão ou "custom:<id>") de um `tipoEquipamentoId` — para o aviso */
export function valorDoTipo(tipoEquipamentoId: string | null, tipos: readonly TipoCadastro[]): string | null {
  if (!tipoEquipamentoId) return null;
  return tipos.find((t) => t.tipoEquipamentoId === tipoEquipamentoId)?.valor ?? `custom:${tipoEquipamentoId}`;
}

export type ValoresCorrecao = Record<CampoDaFolha, string | null>;

const aparado = (v: string | null | undefined): string | null => (v ?? "").replace(/\s+/g, " ").trim() || null;

/** O que o cadastro tem hoje, campo a campo, como o aparelho mostra (com os nomes do cadastro) */
export function valoresDoEquipamento(e: EquipamentoInfo): ValoresCorrecao {
  return {
    tipoEquipamentoId: e.tipo?.id ?? null,
    localizacao: aparado(e.ambiente), setor: aparado(e.setor), marca: aparado(e.marca), modelo: aparado(e.modelo),
    capacidade: aparado(e.capacidade), numeroSerie: aparado(e.numeroSerie),
  };
}

/** "12000 BTU/h" → { valor: "12000", unidade: "BTU/h" }; o que não dá para separar: o texto inteiro no valor */
export function separarCapacidade(cap: string | null | undefined): { valor: string; unidade: "BTU/h" | "TR" } {
  const txt = (cap ?? "").trim();
  const m = /^([\d.,]+)\s*(BTU\/h|BTU|TR)?$/i.exec(txt);
  if (!m) return { valor: txt, unidade: "BTU/h" };
  return { valor: m[1], unidade: (m[2] ?? "").toUpperCase() === "TR" ? "TR" : "BTU/h" };
}

/**
 * O que muda de fato, pela regra do servidor (mudancasDaCorrecao: maiúsculas, acentos e espaços não contam; marca,
 * modelo e tipo não ficam vazios). Vazio que continua vazio também não é mudança (mesmaChave não compara dois vazios).
 */
function mudancasDaFolha(atuais: ValoresCorrecao, campos: Partial<Record<CampoCorrigivel, string | null | undefined>>) {
  return mudancasDaCorrecao(atuais, campos)
    .filter((m): m is typeof m & { campo: CampoDaFolha } => m.campo in ROTULO_NA_FOLHA && !(m.antes === null && m.depois === null));
}

/** Os dados da operação `corrigirEquipamento`: só os campos que mudam de fato. Nada mudou: null (o botão fica apagado) */
export function montarCorrecao(atuais: ValoresCorrecao, editados: Partial<Record<CampoDaFolha, string | null>>): CorrecaoEquipamento | null {
  const mudancas = mudancasDaFolha(atuais, editados);
  if (!mudancas.length) return null;
  return { campos: Object.fromEntries(mudancas.map((m) => [m.campo, m.depois])) as CorrecaoEquipamento["campos"] };
}

/** A correção que o aparelho guardou para a tela ("Corrigido neste aparelho: Tipo, Sala") */
export interface CorrecaoLocal {
  modo: ModoNaFolha;
  em: string;
  /** Os rótulos do que foi corrigido ("Tipo", "Sala") */
  campos: string[];
}

/** A correção leva algum campo da folha? (a da unidade externa, item 12, leva só os dela: a ficha não ganha a marca) */
export const temCampoDaFolha = (d: CorrecaoEquipamento) => CAMPOS_DA_FOLHA.some((c) => c.campo in d.campos);

/**
 * Como o equipamento fica NA TELA do aparelho depois da correção (sem sinal também). Com conferência: os campos que
 * mudam (a regra do servidor), com o título, a descrição e o local refeitos pelas regras do servidor. Só sugere: o
 * cadastro fica como está (só a marca de que foi enviada).
 */
export function aplicarCorrecaoNaTela(e: EquipamentoInfo, d: CorrecaoEquipamento, modo: ModoNaFolha, tipos: readonly TipoCadastro[], em: string): EquipamentoInfo {
  const atuais = valoresDoEquipamento(e);
  const mudancas = mudancasDaFolha(atuais, d.campos);
  const rotulos = CAMPOS_DA_FOLHA.filter((c) => mudancas.some((m) => m.campo === c.campo)).map((c) => c.rotulo);
  const marca: CorrecaoLocal = { modo, em, campos: [...new Set([...(e.correcaoLocal?.campos ?? []), ...rotulos])] };
  if (modo !== "CONFERENCIA" || !mudancas.length) return { ...e, correcaoLocal: marca };

  const v: ValoresCorrecao = { ...atuais, ...Object.fromEntries(mudancas.map((m) => [m.campo, m.depois])) };
  const novoTipo = mudancas.some((m) => m.campo === "tipoEquipamentoId") ? tipos.find((t) => t.tipoEquipamentoId === v.tipoEquipamentoId) ?? null : null;
  const tipoChave = novoTipo ? (novoTipo.valor.startsWith("custom:") ? "OUTRO" : novoTipo.valor) : e.tipoChave ?? null;
  const tipoInfo = novoTipo ? { id: novoTipo.tipoEquipamentoId!, nome: novoTipo.nome } : e.tipo;
  const base = { tipo: tipoChave ?? "OUTRO", tipoLabel: tipoInfo?.nome ?? null, capacidade: v.capacidade, marca: v.marca, modelo: v.modelo };
  const descricao = descricaoEquipamento(base);
  const amb = ambienteEquipamento({ localizacao: v.localizacao, setor: v.setor }, null);
  return {
    ...e,
    // Sem nome próprio, o título é a descrição (a regra do servidor): refeita com o tipo e a capacidade novos
    titulo: e.titulo === e.descricao ? descricao : e.titulo,
    descricao,
    fabricante: fabricanteModelo(base),
    numeroSerie: v.numeroSerie,
    local: [amb.principal, amb.complemento].filter(Boolean).join(" · ") || null,
    tipo: tipoInfo,
    tipoChave,
    marca: v.marca, modelo: v.modelo, capacidade: v.capacidade, setor: v.setor, ambiente: v.localizacao,
    correcaoLocal: marca,
  };
}

/* ───────────────────────── "mesmo modelo cadastrado como outro tipo" ───────────────────────── */

/**
 * O aviso curto (sem trava) quando o técnico corrige o tipo ou o modelo para uma combinação em que o MESMO modelo já
 * está cadastrado na empresa com OUTRO tipo — o que a empresa sabe dos modelos (A16, o mesmo do cadastro em campo, que
 * vem no retrato e vale sem sinal). O próprio equipamento não conta (ele está contado com o tipo de antes). Os tipos
 * são os valores do seletor do A16 (valorDoTipo). Sem nada a dizer: null.
 */
export function avisoMesmoModelo(
  c: Pick<ConhecimentoTipos, "modelos"> | null | undefined, tipos: readonly TipoCadastro[],
  original: { marca: string | null; modelo: string | null; tipo: string | null },
  novo: { marca: string | null; modelo: string | null; tipo: string | null },
  locais: readonly CadastroLocal[] = [],
): string | null {
  if (!c || !novo.tipo) return null;
  const saber = saberDoModelo(c, novo.marca, novo.modelo, locais);
  if (!saber) return null;
  const contagem: Record<string, number> = { ...saber.tipos };
  const k = chaveModelo(novo.marca, novo.modelo)!;
  const ko = chaveModelo(original.marca, original.modelo);
  if (ko && ko.modelo === k.modelo && (!ko.marca || !k.marca || ko.marca === k.marca) && original.tipo && contagem[original.tipo]) contagem[original.tipo] -= 1;
  const conhecido = (t: string) => !tipos.length || tipos.some((x) => x.valor === t);
  const nome = (t: string) => tipos.find((x) => x.valor === t)?.nome ?? t;
  const outros = Object.entries(contagem).filter(([t, n]) => t !== novo.tipo && n > 0 && conhecido(t)).sort((a, b) => b[1] - a[1]).slice(0, 2);
  if (outros.length) return `Mesmo modelo já cadastrado como ${outros.map(([t, n]) => `${nome(t)} (${n})`).join(" e ")}.`;
  if (saber.corrigido && saber.corrigido !== novo.tipo && conhecido(saber.corrigido)) return `Mesmo modelo corrigido antes como ${nome(saber.corrigido)}.`;
  return null;
}
