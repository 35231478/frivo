/**
 * O RESUMO POR EQUIPAMENTO — UM jeito só para os dois lugares que mostram "o que foi feito em cada equipamento":
 *  - o relatório da atividade (R4: a página do link e o PDF), pelo lib/relatorio-os/conteudo-atividade ›
 *    montarConteudoAtividade (a tabela do resumo do topo e a ordem dos blocos);
 *  - o "Resumo para o escritório" do Concluir atividade no app do técnico (lib/tecnico/conclusao-os ›
 *    resumoAutomatico), montado NO APARELHO, sem sinal, com o que está gravado nele: a mesma estrutura, escrita em
 *    linhas por `textoDoResumo`.
 * Puro (sem Prisma, sem React).
 *
 * A estrutura (revisão do Edione, vistoria OS-4474):
 *  - a linha de totais, por situação ("3 equipamentos vistoriados · 2 em atenção · 1 parado · 1 não atendido"; cada
 *    equipamento numa situação só; o que é zero não entra: lib/relatorio-os/situacao › textoContagem);
 *  - uma linha por equipamento atendido: a sala (sem sala, null: o nome do equipamento no lugar dela), o setor, o
 *    equipamento (tipo, capacidade, marca, modelo, TAG ou número de série), a situação (Normal / Atenção / Parado: a
 *    informada; sem ela, pelo checklist), o que foi encontrado (o texto do técnico, sem prefixo e sem o nome do item
 *    repetido) e o que precisa;
 *  - com defeito primeiro (parados, atenção, normais); com mais de um setor, agrupado por setor (o setor com o pior
 *    caso primeiro; sem setor no fim);
 *  - os não atendidos com o motivo (o app; o relatório da atividade não lista).
 *
 * O texto do app (`textoDoResumo`), por BLOCO (o setor) e SALA:
 *   4 equipamentos atendidos · 2 com defeito · 1 parado · 1 não atendido
 *
 *   Bloco A
 *   Sala 103: Split Hi-Wall 12.000 BTU/h · LG S4. Parado. Precisa: troca do compressor.
 *   Sala 102: Split Hi-Wall 12.000 BTU/h · LG S4. Atenção: filtro muito sujo; Dreno.
 *
 *   Bloco B
 *   Sala 201: Cassete 36.000 BTU/h · Daikin FCQ36 · TAG 0042. Normal.
 *
 *   Não atendido
 *   Sala 202, Bloco B: Split Hi-Wall 9.000 BTU/h · Elgin. Motivo: sala trancada.
 * Passando do `limite`, os normais viram uma linha por bloco ("12 equipamentos normais."); ainda longo, as últimas
 * linhas saem e fica "… e mais N." (N equipamentos).
 */
import { comparaNatural } from "@/lib/utils";
import { textoFaixa } from "@/lib/checklist/faixas";
import { PARTICIPIO_PADRAO, PESO_SITUACAO, ROTULO_SITUACAO, comDefeito, situacaoEfetiva, soRepeteSituacao, textoContagem, type Participio, type SituacaoEquipamento } from "@/lib/relatorio-os/situacao";
import type { BlocoEquipamento, ItemChecklistTipo } from "@/lib/relatorio-os/dados";

/** O que identifica o equipamento (o bloco do relatório tem; o app monta o mesmo com o retrato) */
export type IdentificacaoDoResumo = Pick<BlocoEquipamento, "id" | "local" | "titulo" | "descricao" | "fabricante" | "tag" | "numeroSerie" | "qr">;

/** Um equipamento atendido como o resumo lê: o bloco do relatório (lib/relatorio-os/dados › BlocoEquipamento) */
export type EquipamentoDoResumo = IdentificacaoDoResumo & Pick<BlocoEquipamento, "situacao" | "necessidade" | "observacoes"> & {
  checklistTipo: readonly { itens: readonly Pick<ItemChecklistTipo, "texto" | "status" | "observacao" | "medicao">[] }[];
};

/** Um equipamento da atividade que não foi atendido, com o motivo (a observação do técnico) */
export type NaoAtendidoDoResumo = IdentificacaoDoResumo & { motivo?: string | null };

/** Uma linha da tabela do resumo: um equipamento atendido */
export interface LinhaResumo {
  id: string;
  /** A sala/ambiente (em destaque); null = não informada */
  sala: string | null;
  /** O setor (menor, embaixo da sala; some quando a tabela já está agrupada por setor) */
  setor: string | null;
  /** "Split Hi-Wall 12.000 BTU/h · Philco PAC12000TFM9 · TAG 0042" (identificacaoEquipamento) */
  equipamento: string;
  /** R16 (REL-4453): o código da etiqueta QR ativa ("QR-1525"), embaixo da sala: separa dois "Auditório" do mesmo bloco */
  qr: string | null;
  /** Normal, Atenção ou Parado: a informada; sem ela, pelo checklist. null = seção "Situação por equipamento" desligada */
  situacao: SituacaoEquipamento | null;
  /** O que foi encontrado: o texto do técnico, sem prefixo e sem o nome do item repetido */
  encontrado: string[];
  /** O que o equipamento precisa (seção da situação ligada) */
  precisa: string | null;
  /** Atenção ou parado (pela situação efetiva) */
  defeito: boolean;
  /** Alguma medição fora do esperado: mesmo marcado Normal, nenhum texto diz que ficou funcionando normalmente */
  medicaoFora?: boolean;
}
/** A tabela agrupada por setor (só quando há mais de um setor; senão, um grupo só, com `setor` null) */
export interface GrupoResumo { setor: string | null; linhas: LinhaResumo[] }

/** Um não atendido no resumo: onde, o equipamento e o motivo */
export interface LinhaNaoAtendido { id: string; sala: string | null; setor: string | null; titulo: string; equipamento: string; motivo: string | null }

export interface ResumoDosEquipamentos {
  /** "3 equipamentos vistoriados · 2 em atenção · 1 parado · 1 não atendido" (sem zeros); vazio sem nenhum */
  contagem: string;
  /** As linhas na ordem do resumo (com defeito primeiro; por setor quando agrupado) */
  linhas: LinhaResumo[];
  /** Vazio sem nenhum atendido */
  grupos: GrupoResumo[];
  naoAtendidos: LinhaNaoAtendido[];
  /** O nome de cada equipamento atendido (id → título): a linha sem sala começa por ele (tituloDoEquipamento) */
  nomes: Record<string, string>;
}

/** O teto do resumo da conclusão no servidor (lib/execucao/acoes › concluir) */
export const LIMITE_RESUMO = 4000;

/**
 * A IDENTIFICAÇÃO do equipamento no relatório, um jeito só no resumo e no cabeçalho do bloco (revisão do Edione):
 * "Split Hi-Wall 12.000 BTU/h · Philco PAC12000TFM9 · TAG 0042" (sem TAG, o número de série; com `qr`, o código da
 * etiqueta no fim). Aparelhos iguais na mesma sala se distinguem pela TAG ou pelo número de série.
 */
export function identificacaoEquipamento(b: Pick<BlocoEquipamento, "descricao" | "fabricante" | "tag" | "numeroSerie" | "qr">, op: { qr?: boolean } = {}): string {
  return [
    b.descricao.replace(/\s+—\s+/g, " "), b.fabricante,
    b.tag ? `TAG ${b.tag}` : b.numeroSerie ? `S/N ${b.numeroSerie}` : null,
    op.qr && b.qr ? textoQr(b.qr) : null,
  ].filter(Boolean).join(" · ");
}

/** O código da etiqueta como sai no documento: "QR-1525" já diz que é QR (nada de "QR QR-1525"); só o número ganha o "QR" */
export const textoQr = (codigo: string) => (/^qr\b/i.test(codigo.trim()) ? codigo.trim() : `QR ${codigo.trim()}`);

/** Dá para dizer ao cliente que o equipamento ficou funcionando: Normal e com as medições dentro do esperado */
export const ficouFuncionando = (l: Pick<LinhaResumo, "situacao" | "medicaoFora">) => l.situacao === "FUNCIONANDO" && !l.medicaoFora;

/** O título do bloco e da linha: a sala; sem sala, o nome do equipamento */
export const tituloDoEquipamento = (b: Pick<BlocoEquipamento, "local" | "titulo">) => b.local.principal ?? b.titulo;

/** A ordem em que os equipamentos chegam ao resumo: setor, sala e nome, em ordem natural (lib/relatorio-os/dados) */
export const ordemDosEquipamentos = (a: Pick<BlocoEquipamento, "local" | "titulo">, b: Pick<BlocoEquipamento, "local" | "titulo">) =>
  comparaNatural(`${a.local.complemento ?? ""}|${a.local.principal ?? ""}|${a.titulo}`, `${b.local.complemento ?? ""}|${b.local.principal ?? ""}|${b.titulo}`);

const limpo = (v: string | null | undefined) => (v ?? "").trim() || null;
const chave = (t: string) => t.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;

/** Os itens do checklist que pedem atenção: status Atenção ou medição fora do esperado */
const itensEmAtencao = (b: Pick<EquipamentoDoResumo, "checklistTipo">) => b.checklistTipo.flatMap((g) => g.itens).filter((it) => it.status === "ATENCAO" || it.medicao?.fora);

/** A observação sem o nome do item na frente, quando o técnico o repetiu ("Dreno e bandeja: bandeja com lodo") */
function semNomeDoItem(obs: string, item: string): string {
  const nome = item.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return (nome ? obs.replace(new RegExp(`^${nome}\\s*[:\\-–—]\\s*`, "i"), "").trim() : obs) || item;
}

/** "Pressão de sucção: 62 psi (esperado 110–135 psi)": a medição fora da faixa com o valor lido e o que era esperado */
function medicaoFora(it: Pick<ItemChecklistTipo, "texto" | "medicao">, valores: boolean): string {
  if (!valores || !it.medicao) return `${it.texto} fora do esperado`;
  const { valor, unidade, faixa } = it.medicao;
  const lido = `${valor.toLocaleString("pt-BR", { maximumFractionDigits: 3 })}${unidade ? ` ${unidade}` : ""}`;
  const esperado = faixa ? textoFaixa(faixa, unidade) : null;
  return `${it.texto}: ${lido} (${esperado ? `esperado ${esperado}` : "fora do esperado"})`;
}

/**
 * O que foi encontrado no equipamento, como o técnico escreveu: a observação de cada item em atenção (sem o nome do
 * item na frente, nem quando o técnico o repetiu); item sem observação, o nome dele; e a observação do técnico sobre o
 * equipamento. Sem repetição. As medições fora da faixa vêm por último, com o valor e o esperado (24/12: "1 parado:
 * Secretaria, pressão de sucção fora do esperado" não dizia quanto, e escondia o "compressor não parte").
 * `valores: false`: só "Pressão de sucção fora do esperado" (o texto curto da mensagem ao cliente).
 */
export function encontradoNoEquipamento(b: Pick<EquipamentoDoResumo, "checklistTipo" | "observacoes">, situacao: SituacaoEquipamento | null = null, valores = true): string[] {
  // `situacao` (a efetiva): a observação que só repete a situação ("Em funcionamento" num Normal) não diz nada além da
  // etiqueta e sai
  const itens = itensEmAtencao(b), foraSemNota = (it: (typeof itens)[number]) => !!it.medicao?.fora && !limpo(it.observacao);
  const doItem = (it: (typeof itens)[number]) => {
    const obs = limpo(it.observacao);
    return foraSemNota(it) ? medicaoFora(it, valores) : obs ? semNomeDoItem(obs, it.texto) : it.texto;
  };
  const textos = [
    ...itens.filter((it) => !valores || !foraSemNota(it)).map(doItem),
    ...b.observacoes.map((o) => o.trim()).filter((o) => !soRepeteSituacao(o, situacao)),
    ...(valores ? itens.filter(foraSemNota).map(doItem) : []),
  ].filter(Boolean);
  const vistos = new Set<string>();
  return textos.filter((t) => {
    const k = chave(t);
    if (!k || vistos.has(k)) return false;
    vistos.add(k);
    return true;
  });
}

/** A situação que vale para o equipamento: a informada; sem ela, pelo checklist */
export const situacaoDoBloco = (b: Pick<EquipamentoDoResumo, "situacao" | "checklistTipo">) => situacaoEfetiva(b.situacao ?? null, itensEmAtencao(b).length > 0);

/**
 * A ordem do resumo e dos blocos: com defeito primeiro (parados, depois em atenção, depois os normais), mantendo a
 * ordem de atendimento dentro de cada situação. Com mais de um setor, por setor: primeiro o setor com o pior caso;
 * sem setor, no fim.
 */
export function agruparResumo(linhas: LinhaResumo[], pesoDe: (l: LinhaResumo) => number): GrupoResumo[] {
  const ordenar = (ls: LinhaResumo[]) => [...ls].sort((a, b) => pesoDe(a) - pesoDe(b));
  const setores = [...new Set(linhas.map((l) => l.setor).filter((s): s is string => !!s))];
  if (setores.length <= 1) return [{ setor: null, linhas: ordenar(linhas) }];
  const grupos: GrupoResumo[] = [...setores, null].map((s) => ({ setor: s, linhas: ordenar(linhas.filter((l) => l.setor === s)) })).filter((g) => g.linhas.length);
  const pior = (g: GrupoResumo) => (g.setor === null ? Infinity : Math.min(...g.linhas.map(pesoDe)));
  return grupos.sort((a, b) => pior(a) - pior(b));
}

/**
 * O RESUMO dos equipamentos (ver o topo do arquivo). `atendidos` na ordem de atendimento (o relatório já manda na
 * ordem de `ordemDosEquipamentos`). `verSituacao` (padrão: sim): a seção "Situação por equipamento" do relatório;
 * desligada, a linha fica sem a situação, sem o que precisa e a contagem sem as situações (a situação efetiva
 * ainda vale para a ordem). `participio`: a palavra da linha de totais pelo modelo do relatório.
 */
export function resumoDosEquipamentos(
  atendidos: readonly EquipamentoDoResumo[],
  op: { verSituacao?: boolean; participio?: Participio; naoAtendidos?: readonly NaoAtendidoDoResumo[]; /** O valor e a faixa das medições fora do esperado (padrão: sim) */ valores?: boolean } = {},
): ResumoDosEquipamentos {
  const verSituacao = op.verSituacao ?? true;
  const efetiva = new Map(atendidos.map((b) => [b.id, situacaoDoBloco(b)]));
  const todas: LinhaResumo[] = atendidos.map((b) => {
    const s = efetiva.get(b.id)!;
    return {
      id: b.id, sala: b.local.principal, setor: b.local.complemento,
      equipamento: identificacaoEquipamento(b),
      qr: b.qr ? textoQr(b.qr) : null,
      situacao: verSituacao ? s : null,
      encontrado: encontradoNoEquipamento(b, s, op.valores),
      precisa: verSituacao ? limpo(b.necessidade) : null,
      defeito: comDefeito(s),
      ...(b.checklistTipo.some((g) => g.itens.some((it) => it.medicao?.fora)) && { medicaoFora: true }),
    };
  });
  const grupos = agruparResumo(todas, (l) => PESO_SITUACAO[efetiva.get(l.id)!]);
  const linhas = grupos.flatMap((g) => g.linhas);
  const naoAtendidos: LinhaNaoAtendido[] = (op.naoAtendidos ?? []).map((n) => ({
    id: n.id, sala: n.local.principal, setor: n.local.complemento, titulo: n.titulo, equipamento: identificacaoEquipamento(n), motivo: limpo(n.motivo),
  }));
  return {
    contagem: textoContagem({
      atendidos: linhas.length,
      // Por situação, sem soma dupla: o parado conta só como parado
      emAtencao: linhas.filter((l) => l.situacao === "COM_RESTRICAO").length,
      parados: linhas.filter((l) => l.situacao === "PARADO").length,
      naoAtendidos: naoAtendidos.length,
    }, op.participio ?? PARTICIPIO_PADRAO),
    linhas,
    grupos: linhas.length ? grupos : [],
    naoAtendidos,
    nomes: Object.fromEntries(atendidos.map((b) => [b.id, b.titulo])),
  };
}

/* ───────── O texto do app: a mesma estrutura, escrita em linhas ───────── */

const semPonto = (t: string) => t.trim().replace(/[.;:\s]+$/, "");
/** "Sala 102" (sem sala, o nome do equipamento) e, quando o bloco não está no título, ", Bloco A" */
const onde = (sala: string | null, nome: string, setor: string | null) => [sala ?? nome, setor].filter(Boolean).join(", ");
const cabeca = (lugar: string, equipamento: string) => (equipamento ? `${lugar}: ${semPonto(equipamento)}.` : `${semPonto(lugar)}.`);

/** "Sala 102: Split Hi-Wall 12.000 BTU/h · LG S4. Atenção: filtro muito sujo; Dreno. Precisa: troca do filtro." */
function textoDaLinha(l: LinhaResumo, nome: string, comSetor: boolean): string {
  const situacao = l.situacao ? ROTULO_SITUACAO[l.situacao] : null;
  const achado = l.encontrado.map(semPonto).filter(Boolean).join("; ");
  return [
    cabeca(onde(l.sala, nome, comSetor ? l.setor : null), l.equipamento),
    (situacao || achado) && `${[situacao, achado].filter(Boolean).join(": ")}.`,
    l.precisa && `Precisa: ${semPonto(l.precisa)}.`,
  ].filter(Boolean).join(" ");
}

/** Uma linha do texto: `conta` = quantos equipamentos ela representa (0 = título ou linha em branco) */
interface Linha { texto: string; conta: number; normal?: boolean; setor?: string | null }
interface Secao { titulo: string | null; linhas: Linha[] }

function secoesDoResumo(r: ResumoDosEquipamentos): Secao[] {
  const agrupado = r.grupos.some((g) => g.setor);
  const secoes: Secao[] = r.grupos.map((g) => {
    // Um bloco só (o relatório não agrupa): o bloco vai no título quando todos estão nele; senão, em cada linha
    const setores = [...new Set(g.linhas.map((l) => l.setor))];
    const titulo = agrupado ? g.setor ?? "Sem setor informado" : setores.length === 1 ? setores[0] : null;
    const comSetor = !agrupado && titulo === null;
    return {
      titulo,
      linhas: g.linhas.map((l) => ({ texto: textoDaLinha(l, r.nomes[l.id] ?? "Equipamento", comSetor), conta: 1, normal: !l.defeito, setor: comSetor ? l.setor : null })),
    };
  });
  if (r.naoAtendidos.length) {
    secoes.push({
      titulo: r.naoAtendidos.length === 1 ? "Não atendido" : "Não atendidos",
      linhas: r.naoAtendidos.map((n) => ({
        texto: [cabeca(onde(n.sala, n.titulo, n.setor), n.equipamento), n.motivo && `Motivo: ${semPonto(n.motivo)}.`].filter(Boolean).join(" "),
        conta: 1,
      })),
    });
  }
  return secoes;
}

/** Os normais de cada bloco numa linha só ("12 equipamentos normais."; sem o bloco no título, um por setor) */
function normaisResumidos(s: Secao): Secao {
  const normais = s.linhas.filter((l) => l.normal);
  if (!normais.length) return s;
  const setores = [...new Set(normais.map((l) => l.setor ?? null))];
  return {
    titulo: s.titulo,
    linhas: [
      ...s.linhas.filter((l) => !l.normal),
      ...setores.map((setor) => {
        const n = normais.filter((l) => (l.setor ?? null) === setor).length;
        return { texto: `${setor ? `${setor}: ` : ""}${plural(n, "equipamento normal", "equipamentos normais")}.`, conta: n };
      }),
    ],
  };
}

function linhasDoTexto(contagem: string, secoes: Secao[]): Linha[] {
  const out: Linha[] = contagem ? [{ texto: contagem, conta: 0 }] : [];
  for (const s of secoes) {
    if (!s.linhas.length) continue;
    if (out.length) out.push({ texto: "", conta: 0 });
    if (s.titulo) out.push({ texto: s.titulo, conta: 0 });
    out.push(...s.linhas);
  }
  return out;
}
const juntar = (ls: Linha[]) => ls.map((l) => l.texto).join("\n");

/**
 * O resumo em texto, por bloco e sala (ver o topo do arquivo). `limite`: o teto em caracteres (padrão: o do resumo da
 * conclusão). Passou: os normais viram uma linha por bloco; ainda passou: as últimas linhas saem e fica "… e mais N."
 */
export function textoDoResumo(r: ResumoDosEquipamentos, op: { limite?: number } = {}): string {
  const limite = op.limite ?? LIMITE_RESUMO;
  const secoes = secoesDoResumo(r);
  const inteiro = juntar(linhasDoTexto(r.contagem, secoes));
  if (inteiro.length <= limite) return inteiro;
  const curtas = linhasDoTexto(r.contagem, secoes.map(normaisResumidos));
  if (juntar(curtas).length <= limite) return juntar(curtas);
  // Ainda longo: corta no fim (título e linha em branco que sobram também saem) e diz quantos ficaram de fora
  const ficam = [...curtas];
  let fora = 0;
  const texto = () => juntar([...ficam, { texto: `… e mais ${fora}.`, conta: 0 }]);
  while (ficam.some((l) => l.conta) && (fora === 0 || texto().length > limite)) {
    fora += ficam.pop()!.conta;
    while (ficam.length > 1 && !ficam[ficam.length - 1].conta) ficam.pop();
  }
  return texto();
}
