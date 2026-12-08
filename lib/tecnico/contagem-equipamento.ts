/**
 * T1 (defeito da contagem) — UMA conta do que falta num equipamento, para a tela inteira dizer o mesmo número.
 * Antes, o topo contava itens respondidos ("4 de 4"), o botão dizia "Tudo respondido" e o rodapé contava cada falta
 * solta ("Faltam 2": a foto e a observação do mesmo item) — três números para a mesma pergunta.
 *
 * A unidade é o ITEM do checklist (o que o técnico enxerga): um item está pronto quando tem resposta e, se pedidas
 * (ou se ficou em Atenção), a foto e a observação. O formulário obrigatório conta como um item a mais.
 * As faltas vêm de lib/execucao/pendencias (faltasEquipamento): esta conta só as agrupa por item.
 */
import { ehCalculada, grandezaDoItem } from "@/lib/checklist/faixas";
import { listaCurta, type FaltasEquipamento, type ItemExecucao } from "@/lib/execucao/pendencias";
import { rotuloFaltaSituacao } from "@/lib/tecnico/situacao-equipamento";
import { faltaFotos, type FotosMinimas } from "@/lib/tecnico/fotos-minimas";

export interface PendenciaDoItem {
  chave: string;
  rotulo: string;
  /** O texto do item (o banner pula até ele); null = o formulário (ou a situação, com `alvo`) */
  item: string | null;
  /** Item 9: a pendência é da Situação (o banner pula até a seção) */
  alvo?: "situacao";
}

export interface ContagemEquipamento {
  /** Itens que contam (os ativos que o técnico responde, + o formulário obrigatório) */
  total: number;
  prontos: number;
  faltam: number;
  /** Uma linha por item que falta, na ordem do checklist (e o formulário por último) */
  pendencias: PendenciaDoItem[];
}

type EquipamentoParaContar = {
  itens: readonly (Pick<ItemExecucao, "texto" | "ativo" | "tipoResposta" | "grandeza"> & Partial<Pick<ItemExecucao, "id" | "pedirFoto">>)[];
  faltas: FaltasEquipamento;
  /** g3-19: as fotos do equipamento (o item sem resposta que pede foto e ainda não tem: a foto aparece já junto) */
  fotos?: readonly { itemId: string | null }[];
  formulario?: { obrigatorioConcluir: boolean } | null;
};

/** "Faltam 2" / "Falta 1" — o mesmo texto na lista da OS e no rodapé do equipamento */
export const textoFaltam = (n: number) => (n === 1 ? "Falta 1" : `Faltam ${n}`);

/**
 * Varredura do app (g3-18, g3-19): a linha do "Ver o que falta" — só o nome do item quando falta a resposta; o que mais
 * o item pede vem junto já na primeira vez ("Responder e foto: Dreno"), para a foto pedida não aparecer só no fim.
 */
export function rotuloDoItem(t: string, m: { resposta: boolean; foto: boolean; observacao: boolean }): string {
  const extras = [m.foto && "foto", m.observacao && "observação"].filter((x): x is string => !!x);
  if (m.resposta) return extras.length ? `Responder${extras.length === 2 ? ", foto e observação" : ` e ${extras[0]}`}: ${t}` : t;
  return `${extras.length === 2 ? "Foto e observação" : extras[0] === "foto" ? "Foto" : "Observação"}: ${t}`;
}

export function contagemDoEquipamento(e: EquipamentoParaContar): ContagemEquipamento {
  const conta = e.itens.filter((it) => it.ativo && !ehCalculada(grandezaDoItem(it)));
  const ordem = new Map<string, number>();
  conta.forEach((it, i) => { if (!ordem.has(it.texto)) ordem.set(it.texto, i); });

  // O que falta em cada item (pelo texto, como as faltas guardam)
  const porItem = new Map<string, { resposta: boolean; foto: boolean; observacao: boolean }>();
  const marcar = (t: string, k: "resposta" | "foto" | "observacao") => {
    const m = porItem.get(t) ?? { resposta: false, foto: false, observacao: false };
    m[k] = true;
    porItem.set(t, m);
  };
  e.faltas.semResposta.forEach((t) => {
    marcar(t, "resposta");
    // g3-19: as faltas só cobram a foto depois da resposta; a linha já avisa que o item pede foto
    const it = conta.find((i) => i.texto === t);
    if (it?.pedirFoto && e.fotos && !e.fotos.some((f) => f.itemId === it.id)) marcar(t, "foto");
  });
  e.faltas.semFoto.forEach((t) => marcar(t, "foto"));
  e.faltas.semObservacao.forEach((t) => marcar(t, "observacao"));

  const fim = Number.MAX_SAFE_INTEGER;
  const pendencias: PendenciaDoItem[] = [...porItem.entries()]
    .sort(([a], [b]) => (ordem.get(a) ?? fim) - (ordem.get(b) ?? fim))
    .map(([t, m]) => ({
      chave: `i:${t}`,
      item: t,
      rotulo: rotuloDoItem(t, m),
    }));
  if (e.faltas.formulario) {
    pendencias.push({ chave: "form", item: null, rotulo: `Formulário “${e.faltas.formulario.nome}”: ${listaCurta(e.faltas.formulario.campos)}` });
  }
  // Item 9 (A22+A33): a Situação conta como um item a mais (escolher; em Atenção/Parado, o que está acontecendo)
  if (e.faltas.situacao?.length) pendencias.push({ chave: "situacao", item: null, alvo: "situacao", rotulo: rotuloFaltaSituacao(e.faltas.situacao) });

  const total = conta.length + (e.formulario?.obrigatorioConcluir || e.faltas.formulario ? 1 : 0) + (e.faltas.situacao ? 1 : 0);
  const faltam = pendencias.length;
  return { total: Math.max(total, faltam), prontos: Math.max(0, total - faltam), faltam, pendencias };
}

/**
 * QA-01: o progresso do topo do equipamento com as fotos mínimas do tipo de OS (lib/tecnico/fotos-minimas): cada lado
 * pedido (antes, depois) é um passo a mais. `pronto` = nada faltando, nem foto — a barra só fica cheia e verde aí, como
 * o contador da OS (que já não conta o equipamento sem as fotos). Sem regra, igual à contagem dos itens.
 */
export function progressoComFotos(
  c: Pick<ContagemEquipamento, "total" | "prontos">, e: { completo: boolean; fotos: readonly { itemId?: string | null; momento?: string | null }[] }, regra: FotosMinimas | null,
): { total: number; prontos: number; pronto: boolean } {
  const falta = faltaFotos(e.fotos, regra);
  const lados = regra ? (["antes", "depois"] as const).filter((l) => regra[l] > 0) : [];
  const ladosOk = lados.filter((l) => !falta || falta[l].tem >= falta[l].minimo).length;
  return { total: c.total + lados.length, prontos: c.prontos + ladosOk, pronto: e.completo && !falta };
}
