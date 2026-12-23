/**
 * A18 (pedido do Edione) — o EQUIPAMENTO na lista da OS e no botão "Próximo", um jeito só:
 *  - a SALA em letra grande (sem sala, o nome do equipamento no lugar dela: tituloDoEquipamento, o do relatório);
 *  - embaixo, numa linha: o bloco, o tipo com a capacidade e a marca ("Bloco A · Split Hi-Wall 12.000 BTU/h · LG"), e
 *    a TAG no fim (aparelhos iguais na mesma sala se distinguem por ela). O tipo nunca se repete: o nome do equipamento
 *    sem cadastro É o tipo com a capacidade, e então ele não volta na linha de baixo. Sem travessão e sem cortar com
 *    reticências (a tela quebra a linha).
 *  - a ORDEM: por bloco, sala e nome, a MESMA do relatório e do resumo do Concluir (lib/relatorio-os/resumo-equipamentos
 *    › ordemDosEquipamentos); a lista se AGRUPA por bloco quando há mais de um (sem bloco, no fim).
 * A ordem vale para a lista, para o "Próximo" e para a posição "2 de 7" (lib/tecnico/offline/estado › proximoEquipamento).
 * Aqui o bloco é o SETOR do cadastro e a sala o AMBIENTE, cada um no seu lugar (sem o setor "subir" para a sala, como o
 * relatório faz quando falta a sala): na lista, quem não tem sala mostra o nome, e o bloco continua sendo o grupo.
 * Puro (sem React): vale no aparelho, sem sinal.
 */
import { variosLocais } from "@/lib/listagem/em-lotes";
import { comparaNatural } from "@/lib/utils";
import { formatarCapacidade, marcaPadronizada } from "@/lib/equipamento-descricao";
import { ordemDosEquipamentos, tituloDoEquipamento } from "@/lib/relatorio-os/resumo-equipamentos";
import type { EquipamentoInfo, EquipamentoTela } from "@/lib/tecnico/offline/tipos";
import { semTravessao, textoQr } from "@/lib/tecnico/linha-os";

type Info = Pick<EquipamentoInfo, "titulo" | "descricao" | "tag" | "local" | "marca" | "setor" | "ambiente"> & Partial<Pick<EquipamentoInfo, "tipo" | "capacidade" | "unidade">>;

const limpo = (v: string | null | undefined) => (v ?? "").replace(/\s+/g, " ").trim() || null;
const chave = (t: string) => t.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^a-z0-9]+/g, "");

/**
 * A sala e o bloco do equipamento no aparelho: o ambiente e o setor do cadastro. Retrato antigo (sem os dois campos):
 * o `local` já montado no servidor ("sala · setor").
 */
export function salaEBloco(q: Info): { sala: string | null; bloco: string | null } {
  if (q.ambiente !== undefined || q.setor !== undefined) return { sala: limpo(q.ambiente), bloco: limpo(q.setor) };
  const [sala = null, bloco = null] = (q.local ?? "").split(" · ").map((s) => limpo(s));
  return { sala, bloco };
}

/** Como o comparador do relatório lê o equipamento (sala em `principal`, bloco em `complemento`) */
const comoNoRelatorio = (q: Info) => {
  const { sala, bloco } = salaEBloco(q);
  return { local: { principal: sala, complemento: bloco, unidade: null }, titulo: q.titulo };
};

export interface LinhaEquipamento {
  /** A sala; sem sala, o nome do equipamento (sem travessão) — em letra grande */
  sala: string;
  /** O bloco (o setor do cadastro); null = sem bloco */
  bloco: string | null;
  /**
   * O nome próprio do equipamento ("Evaporadora 2"), quando o cadastro tem um e ele não é a sala nem o tipo: nada se
   * perde — dois aparelhos iguais na mesma sala, sem TAG, se distinguem por ele
   */
  nome: string | null;
  /** O tipo com a capacidade, sem travessão ("Split Hi-Wall 12.000 BTU/h"); null quando já é o texto grande */
  tipo: string | null;
  /**
   * Item 17: o tipo CURTO com a capacidade, para o cartão da lista ("Split 9.000"): sem o que vem entre parênteses, sem
   * o "Hi-Wall" (o split de parede é o split comum do ofício) e sem a unidade BTU/h (TR fica). null quando já é o texto grande
   */
  tipoCurto: string | null;
  /** A marca, escrita de um jeito só (marcaPadronizada) */
  marca: string | null;
  tag: string | null;
  /** O local (unidade), só quando a OS tem equipamentos em mais de um: a "Sala 01" existe em todas as lojas */
  unidade?: string | null;
}

/** O tipo curto com a capacidade ("Split Hi-Wall (parede)" de 9000 BTU/h → "Split 9.000"); null = sem tipo */
/** O nome curto do tipo, sem a capacidade: "Split Hi-Wall (parede)" → "Split" */
const nomeDoTipoCurto = (q: Pick<Info, "descricao" | "tipo">) =>
  limpo((q.tipo?.nome || (q.descricao ?? "").split(/\s*[—–]\s*/)[0]).replace(/\([^)]*\)/g, " ").replace(/\bhi[\s-]?wall\b/gi, " "));

export function tipoCurto(q: Pick<Info, "descricao" | "tipo" | "capacidade">): string | null {
  const [, capDaDescricao = ""] = (q.descricao ?? "").split(/\s*[—–]\s*/);
  const nome = nomeDoTipoCurto(q);
  const cap = (formatarCapacidade(q.capacidade) ?? limpo(capDaDescricao))?.replace(/\s*BTU\/h$/i, "") || null;
  return [nome, cap].filter(Boolean).join(" ") || null;
}

/** As partes da linha do equipamento (a tela junta; `semBloco` quando o grupo da lista já diz o bloco) */
export function linhaDoEquipamento(q: Info, op: { /** A OS tem mais de um local: diz qual é */ comLocal?: boolean } = {}): LinhaEquipamento {
  const { sala: salaDoCadastro, bloco } = salaEBloco(q);
  // QA-16: sala igual ao bloco (o cadastro repetiu o local nos dois campos): o local fica uma vez, no bloco (o cabeçalho
  // do grupo), e o texto grande é o nome do equipamento, como no equipamento sem sala
  const sala = salaDoCadastro && bloco && chave(salaDoCadastro) === chave(bloco) ? null : salaDoCadastro;
  // O título do relatório: a sala; sem sala, o nome
  const grande = semTravessao(tituloDoEquipamento({ local: { principal: sala, complemento: bloco, unidade: null }, titulo: q.titulo })).trim() || "Equipamento";
  const descricao = limpo((q.descricao ?? "").replace(/\s*[—–]\s*/g, " "));
  // Sem nome no cadastro, o nome É o tipo com a capacidade: não se repete embaixo
  const tipo = descricao && chave(descricao) !== chave(grande) ? descricao : null;
  // O nome próprio: o título que diz algo além da sala (já no texto grande) e do tipo (já na linha) — "Split Recepção"
  // na Recepção não diz nada novo; "Evaporadora 2", sim
  const titulo = limpo(semTravessao(q.titulo ?? ""));
  // (tira primeiro o texto mais longo: "Split Sala 1" com o tipo "Split Sala 1" e a sala "Sala 1" não sobra nada; o tipo
  // sem a capacidade também sai: "Split Sala 110" na Sala 110, tipo "Split — 18.000 BTU/h", não diz nada novo)
  const tipoSemCapacidade = limpo((q.descricao ?? "").split(/\s*[—–]\s*/)[0]);
  // (e o tipo curto: "Split Sala B01" na Sala B01, do tipo "Split Hi-Wall (parede)", também não diz nada novo — varredura 22/12)
  const tirar = [grande, descricao, sala, tipoSemCapacidade, nomeDoTipoCurto(q)].filter((t): t is string => !!t).map(chave).sort((a, b) => b.length - a.length);
  const sobra = titulo ? tirar.reduce((k, t) => (t ? k.replace(t, "") : k), chave(titulo)) : "";
  const nome = titulo && sobra ? titulo : null;
  return { sala: grande, bloco, nome, tipo, tipoCurto: tipo ? tipoCurto(q) : null, marca: limpo(marcaPadronizada(q.marca)), tag: limpo(q.tag), ...(op.comLocal && limpo(q.unidade) && { unidade: limpo(q.unidade) }) };
}

/**
 * Item 17 — a linha de baixo do CARTÃO da lista, curta e sem repetir: "Split 9.000 · Consul · QR-1522". O bloco não
 * entra (é o cabeçalho do grupo); o identificador é o QR da etiqueta do Frivo e, sem QR, a TAG — é o que separa duas
 * salas de mesmo nome no mesmo bloco. Com nome próprio, ele vem primeiro ("Evaporadora 2 · Split 9.000 · LG · TAG 7").
 */
export function textoCurto(l: LinhaEquipamento, qr?: string | null): string {
  return partesCurtas(l, qr).map(([, v]) => v).join(" · ");
}

type ParteCurta = ["unidade" | "nome" | "tipo" | "marca" | "qr" | "tag", string];

/** As partes da linha curta, com a chave de cada uma (a tela marca cada parte: data-tipo-equip, data-qr-equip…) */
export function partesCurtas(l: LinhaEquipamento, qr?: string | null): ParteCurta[] {
  const partes: ParteCurta[] = [];
  if (l.unidade) partes.push(["unidade", l.unidade]);
  if (l.nome) partes.push(["nome", l.nome]);
  if (l.tipoCurto) partes.push(["tipo", l.tipoCurto]);
  if (l.marca) partes.push(["marca", l.marca]);
  if (limpo(qr)) partes.push(["qr", textoQr(qr!)]);
  else if (l.tag) partes.push(["tag", `TAG ${l.tag}`]);
  return partes;
}

/**
 * Varredura g2-14: o equipamento numa linha só, nos seletores e listas das abas (serviço extra, material, fotos da
 * OS): o nome, a sala quando o nome ainda não a tem e a TAG — "Split Sala 101 · VR-01". Sem "TAG", sem travessão.
 */
export function rotuloCurtoEquipamento(q: Pick<Info, "titulo" | "tag" | "local" | "setor" | "ambiente">): string {
  const nome = limpo(semTravessao(q.titulo ?? "")) ?? "Equipamento";
  const { sala } = salaEBloco(q as Info);
  const comSala = sala && !chave(nome).includes(chave(sala)) ? sala : null;
  return [nome, comSala, limpo(q.tag)].filter(Boolean).join(" · ");
}

/**
 * A linha de baixo em texto: "Bloco A · Split Hi-Wall 12.000 BTU/h · LG" (a TAG vai à parte, em negrito); com nome
 * próprio, ele vem depois do bloco ("Bloco A · Evaporadora 2 · Split Hi-Wall 12.000 BTU/h · LG")
 */
export function textoDaLinha(l: LinhaEquipamento, op: { semBloco?: boolean } = {}): string {
  return [l.unidade, op.semBloco ? null : l.bloco, l.nome, l.tipo, l.marca].filter(Boolean).join(" · ");
}

/**
 * A ordem do app: bloco, sala e nome (o comparador do relatório); empate: a ordem da OS. Os sem bloco vão para o fim
 * (como o grupo "Sem setor" da lista agrupada e da lista da unidade): a lista na tela e o "Próximo" andam juntos.
 * OS em mais de um local (12 lojas): o local vem antes de tudo, para terminar uma loja e passar à outra.
 */
export function ordemNoApp<T extends { equipamento: Info }>(lista: readonly T[]): T[] {
  const porLocal = temVariosLocais(lista);
  return lista.map((e, i) => ({ e, i, k: comoNoRelatorio(e.equipamento) }))
    .sort((a, b) => (porLocal ? comparaNatural(a.e.equipamento.unidade, b.e.equipamento.unidade) : 0)
      || (a.k.local.complemento ? 0 : 1) - (b.k.local.complemento ? 0 : 1) || ordemDosEquipamentos(a.k, b.k) || a.i - b.i)
    .map((x) => x.e);
}

/** A lista tem equipamento de mais de um local (unidade): o local entra na ordem, no grupo e no rótulo */
export const temVariosLocais = (lista: readonly { equipamento: Info }[]) => variosLocais(lista.map((e) => e.equipamento.unidade));

export interface GrupoDaLista<T> {
  bloco: string | null;
  itens: T[];
  /** O local (unidade), só quando a lista tem mais de um */
  local?: string | null;
}

/**
 * A lista agrupada por bloco, na ordem do app (bloco e sala em ordem natural: "Sala de aula 2" antes de "Sala de aula
 * 10"). Item 17: SEMPRE agrupada, cada grupo com o cabeçalho e o progresso dele; sem bloco cadastrado, o grupo
 * "Sem bloco" (no fim, ou o único quando a empresa não usa bloco). Vale para qualquer lista de equipamentos (só
 * precisa do `equipamento` de cada item). Lista com mais de um local: o grupo é o local com o bloco ("Loja 01 · Bloco A"),
 * porque a "Sala 01" existe em todas as lojas.
 */
export function gruposPorBloco<T extends { equipamento: Info }>(lista: readonly T[], op: { /** A lista está filtrada de uma com vários locais */ comLocal?: boolean } = {}): GrupoDaLista<T>[] {
  const porLocal = op.comLocal || temVariosLocais(lista);
  const mapa = new Map<string, GrupoDaLista<T>>();
  for (const e of ordemNoApp(lista)) {
    const bloco = salaEBloco(e.equipamento).bloco;
    const local = porLocal ? limpo(e.equipamento.unidade) ?? SEM_LOCAL : null;
    const k = `${local ? chave(local) : ""}|${bloco ? chave(bloco) : ""}`;
    if (!mapa.has(k)) mapa.set(k, { bloco, itens: [], ...(local && { local }) });
    mapa.get(k)!.itens.push(e);
  }
  // ordemNoApp já deixa os sem bloco no fim (de cada local)
  return [...mapa.values()];
}

/**
 * O rótulo do grupo sem bloco (o bloco é o setor do cadastro; a empresa que não usa bloco tem só este grupo). g2-12:
 * "Sem setor", o nome combinado no padrão visual e o da lista da unidade
 */
export const ROTULO_SEM_BLOCO = "Sem setor";
/** Lista com vários locais: o equipamento sem local no cadastro */
const SEM_LOCAL = "Sem local";

/** O nome do grupo: o bloco ("Sem setor" sem ele); com vários locais, "Loja 01 · Bloco A" ou só "Loja 01" */
export const rotuloDoGrupo = (g: Pick<GrupoDaLista<unknown>, "bloco" | "local">) =>
  g.local ? [g.local, g.bloco].filter(Boolean).join(" · ") : g.bloco ?? ROTULO_SEM_BLOCO;

/** O cabeçalho do grupo: "Bloco ADM · 2 de 6" (g2-12: sem maiúsculas gritadas; o progresso é o do contador da aba) */
export function cabecalhoDoBloco(bloco: string | null, feitos: number, total: number, local?: string | null): string {
  return `${rotuloDoGrupo({ bloco, local })} · ${textoPosicao(feitos, total)}`;
}

/** A posição do equipamento na ordem do app ("2 de 7"); 0 = fora da lista */
export function posicaoNoApp(lista: readonly EquipamentoTela[], id: string): { posicao: number; total: number } {
  const ordem = ordemNoApp(lista);
  return { posicao: ordem.findIndex((e) => e.equipamento.id === id) + 1, total: ordem.length };
}

/** "2 de 7": o contador numa linha só */
export const textoPosicao = (posicao: number, total: number) => `${posicao} de ${total}`;

/** O destino do botão "Próximo": o equipamento como na lista e a posição dele na ordem do app */
export interface DestinoProximo { linha: LinhaEquipamento; posicao: number; total: number; /** Item 17: o QR, no lugar da TAG (como no cartão) */ qr?: string | null }

/**
 * O destino do "Próximo" (OS e equipamento); null = não há próximo (no último, o botão é "Concluir atividade").
 * `qrDe`: o QR de cada equipamento (o aparelho tem o da unidade) — item 17, o QR no lugar da TAG, como no cartão.
 */
export function destinoDoProximo(x: { equipamentos: readonly EquipamentoTela[] }, id: string | null, qrDe?: (id: string) => string | null | undefined): DestinoProximo | null {
  const e = id ? x.equipamentos.find((q) => q.equipamento.id === id) : null;
  if (!e) return null;
  const { posicao, total } = posicaoNoApp(x.equipamentos, e.equipamento.id);
  return { linha: linhaDoEquipamento(e.equipamento, { comLocal: temVariosLocais(x.equipamentos) }), posicao, total, qr: qrDe?.(e.equipamento.id) ?? null };
}
