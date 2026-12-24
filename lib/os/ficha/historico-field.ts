/**
 * A ABA HISTÓRICO DA OS no jeito do Field (OS igual ao Field, parte 5) — regra pura (sem React nem banco).
 *
 * Como no Field: o filtro "Ordem de serviço n" (a OS inteira ou uma atividade), os registros por dia (o mais novo
 * em cima), cada linha com quem, a ação e a hora; nas alterações, "Antes" → "Depois"; nos envios, os destinatários.
 * O que mudou vem de os_historico.alteracoes; os registros de antes não têm e mostram o texto gravado, como sempre.
 */
import { chaveDiaBR, chaveDiaCivil } from "@/lib/fuso";

// type (não interface): cabe no Json do Prisma
export type Mudanca = { campo: string; antes: string; depois: string };
export interface Alteracoes { mudancas: Mudanca[]; destinatarios: string[]; atividadeId: string | null }

const texto = (v: unknown) => (v === null || v === undefined || v === "" ? "vazio" : String(v));

/** Lê o JSON gravado (tolerante: o que não for do formato vira vazio) */
export function lerAlteracoes(v: unknown): Alteracoes {
  const o = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  const mudancas = Array.isArray(o.mudancas)
    ? o.mudancas.filter((m): m is Record<string, unknown> => !!m && typeof m === "object" && typeof (m as Record<string, unknown>).campo === "string")
      .map((m) => ({ campo: String(m.campo), antes: texto(m.antes), depois: texto(m.depois) }))
    : [];
  const destinatarios = Array.isArray(o.destinatarios) ? o.destinatarios.filter((d): d is string => typeof d === "string" && !!d.trim()) : [];
  return { mudancas, destinatarios, atividadeId: typeof o.atividadeId === "string" ? o.atividadeId : null };
}

/**
 * As mudanças entre dois retratos (só os campos que mudaram), para gravar em `alteracoes`. `rotulos` diz o nome de
 * cada campo na tela e `formatar`, como mostrar o valor (data, dinheiro, status…).
 */
export function mudancasEntre<T extends Record<string, unknown>>(
  antes: T, depois: Partial<T>, rotulos: Partial<Record<keyof T, string>>, formatar: (campo: keyof T, v: unknown) => string = (_c, v) => texto(v),
): Mudanca[] {
  const lista: Mudanca[] = [];
  for (const campo of Object.keys(rotulos) as (keyof T)[]) {
    if (!(campo in depois)) continue;
    const a = formatar(campo, antes[campo]);
    const d = formatar(campo, depois[campo]);
    if (a !== d) lista.push({ campo: rotulos[campo]!, antes: a, depois: d });
  }
  return lista;
}

/** Um dia para o histórico ("25/12/2026"; vazio = "vazio"), reconhecendo dia civil e instante como o resto do sistema */
export function diaNoHistorico(d: Date | string | null | undefined): string {
  if (!d) return "vazio";
  const [a, m, dia] = chaveDiaCivil(d).split("-");
  return `${dia}/${m}/${a}`;
}

type QuemExecuta = {
  tecnico: { id: string; nome: string } | null; tecnicosEquipe: { tecnico: { id: string; nome: string } }[];
  equipe: { id: string; nome: string } | null; equipes: { equipe: { id: string; nome: string } }[];
};
/** Quem saiu e quem entrou na visita: o responsável, os outros colaboradores (em ordem alfabética) e as equipes */
export function mudancasDeQuemExecuta(antes: QuemExecuta, depois: QuemExecuta): Mudanca[] {
  const nomes = (l: { id: string; nome: string }[], fora?: string) =>
    [...new Map(l.filter((x) => x.id !== fora).map((x) => [x.id, x.nome])).values()].sort((a, b) => a.localeCompare(b, "pt-BR")).join(", ");
  const retrato = (a: QuemExecuta) => ({
    responsavel: a.tecnico?.nome ?? "", outros: nomes(a.tecnicosEquipe.map((t) => t.tecnico), a.tecnico?.id),
    equipe: nomes([...(a.equipe ? [a.equipe] : []), ...a.equipes.map((e) => e.equipe)]),
  });
  return mudancasEntre<Record<string, unknown>>(retrato(antes), retrato(depois), { responsavel: "Responsável", outros: "Outros colaboradores", equipe: "Equipe" });
}

export interface RegistroHistorico {
  id: string;
  acao: string;
  detalhes?: string | null;
  criadoEm: Date | string;
  usuario?: { nome?: string | null } | null;
  alteracoes?: unknown;
}

export interface DiaDoHistorico<R extends RegistroHistorico = RegistroHistorico> { dia: string; titulo: string; registros: R[] }

const SEMANA = ["Domingo", "Segunda-feira", "Terça-feira", "Quarta-feira", "Quinta-feira", "Sexta-feira", "Sábado"];
/** "Quinta-feira, 10/12/2026" (o dia em Brasília) */
export function tituloDoDia(dia: string): string {
  const [a, m, d] = dia.split("-").map(Number);
  const semana = SEMANA[new Date(Date.UTC(a, m - 1, d)).getUTCDay()];
  return `${semana}, ${String(d).padStart(2, "0")}/${String(m).padStart(2, "0")}/${a}`;
}

/** Os registros por dia, o dia e o registro mais novos em cima */
export function porDia<R extends RegistroHistorico>(registros: readonly R[]): DiaDoHistorico<R>[] {
  const ordenados = [...registros].sort((x, y) => new Date(y.criadoEm).getTime() - new Date(x.criadoEm).getTime() || (x.id < y.id ? 1 : -1));
  const dias = new Map<string, R[]>();
  for (const r of ordenados) {
    const dia = chaveDiaBR(new Date(r.criadoEm));
    dias.set(dia, [...(dias.get(dia) ?? []), r]);
  }
  return [...dias].map(([dia, lista]) => ({ dia, titulo: tituloDoDia(dia), registros: lista }));
}

/**
 * O DADO TÉCNICO de um registro (o botão "<>" do Field): o registro como foi gravado, para o suporte e a auditoria.
 * Só o que já aparece na linha, com os identificadores: nada que a tela não mostre a quem vê o Histórico.
 */
export function dadoTecnico(r: RegistroHistorico & { usuarioId?: string | null }): string {
  return JSON.stringify({
    id: r.id, acao: r.acao, detalhes: r.detalhes ?? null, usuarioId: r.usuarioId ?? null, usuario: r.usuario?.nome ?? null,
    criadoEm: new Date(r.criadoEm).toISOString(), alteracoes: r.alteracoes ?? null,
  }, null, 2);
}

/** O tipo do registro, para o ícone da linha (components/os/ficha/historico-os) */
export type TipoDoRegistro = "criacao" | "anexo" | "envio" | "exclusao" | "conclusao" | "agenda" | "material" | "valor" | "vinculo" | "edicao";
const semAcentos = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
export function tipoDoRegistro(acao: string): TipoDoRegistro {
  const a = semAcentos(acao);
  if (/exclui|remov|cancel|desfeit|estorn/.test(a)) return "exclusao";
  if (/vincul/.test(a)) return "vinculo";
  if (/foto|video|anexo|documento|arquivo/.test(a)) return "anexo";
  if (/enviad|compartilh|e-mail|whatsapp|aviso|avisad/.test(a)) return "envio";
  if (/conclu|aceite|confirmad|assinatura/.test(a)) return "conclusao";
  if (/agend|remarc|prazo|data/.test(a)) return "agenda";
  if (/material|materiais|produto|separa|estoque|consumo|devolu/.test(a)) return "material";
  if (/fatur|medicao|orcamento|despesa|nota|valor|servico/.test(a)) return "valor";
  if (/criad|abert|adicionad/.test(a)) return "criacao";
  return "edicao";
}

/** O filtro "Ordem de serviço n": a OS inteira ("os") ou só os registros de uma atividade */
export const ALVO_OS = "os";
export function filtrarPorAlvo<R extends RegistroHistorico>(registros: readonly R[], alvo: string): R[] {
  if (alvo === ALVO_OS) return [...registros];
  return registros.filter((r) => lerAlteracoes(r.alteracoes).atividadeId === alvo);
}

/** As atividades que têm registro próprio (as opções do filtro além da OS), na ordem em que aparecem */
export function atividadesComRegistro(registros: readonly RegistroHistorico[], atividades: readonly { id: string; titulo: string }[]): { id: string; titulo: string }[] {
  const ids = new Set(registros.map((r) => lerAlteracoes(r.alteracoes).atividadeId).filter(Boolean));
  return atividades.filter((a) => ids.has(a.id));
}
