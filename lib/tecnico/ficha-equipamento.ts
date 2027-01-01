/**
 * T3 (7, campo 05/12): a FICHA do equipamento em leitura, dentro da OS — o que o aparelho já tem do equipamento,
 * sem depender de sinal. Módulo PURO (aparelho e testes).
 *
 * Item 7 da 2ª rodada (A14+A32): a ficha completa — a foto do cadastro, os selos (garantia, PMOC, idade), as
 * pendências abertas, os últimos atendimentos, a última medição de cada item, as peças trocadas, a unidade externa
 * inteira e os dados técnicos com o campo vazio como "falta". O que não está no EquipamentoInfo vem do retrato da OS
 * (`FichaRetrato`, lib/execucao/ficha-equipamento no servidor), guardado no aparelho: a ficha abre sem sinal.
 */
import { formatarCapacidade } from "@/lib/equipamento-descricao";
import { internasLigadas, textoExterna } from "@/lib/equipamento-externa";
import { seloGarantia } from "@/lib/tecnico/garantia";
import { chaveComparacao } from "@/lib/texto/comparar";
import type { AtendimentoFicha } from "@/lib/tecnico/qr-campo";
import type { EquipamentoInfo } from "@/lib/tecnico/offline/tipos";

export interface LinhaFicha { chave: string; rotulo: string; valor: string; /** Item 7: campo do cadastro vazio ("falta") */ falta?: boolean }

const txt = (v: string | null | undefined) => (v ?? "").trim();

/** A marca que vai na linha da lista e no topo (retrato antigo, sem o campo: nada) */
export const marcaDoEquipamento = (e: Pick<EquipamentoInfo, "marca">): string | null => txt(e.marca) || null;

/**
 * As linhas da ficha, na ordem do ofício (o que é, como se identifica, onde está). Campo vazio não aparece.
 * T3 (17): por último a unidade externa — a do mesmo cadastro (split 1 para 1), a condensadora a que ele está ligado
 * e, se ele É a condensadora, as internas ligadas a ele. `conhecidos` = o que o aparelho tem da unidade e da OS.
 */
export function linhasDaFicha(e: EquipamentoInfo, qr?: string | null, conhecidos: readonly EquipamentoInfo[] = []): LinhaFicha[] {
  const linhas: [string, string, string | null | undefined][] = [
    ["tipo", "Tipo", e.tipo?.nome],
    ["marca", "Marca", e.marca],
    ["modelo", "Modelo", e.modelo],
    ["capacidade", "Capacidade", formatarCapacidade(e.capacidade)],
    ["serie", "Nº de série", e.numeroSerie],
    ["tag", "TAG", e.tag],
    ["qr", "QR", qr],
    // Retrato antigo (sem ambiente e setor separados): o local como veio
    ...(e.ambiente !== undefined || e.setor !== undefined
      ? ([["ambiente", "Ambiente", e.ambiente], ["setor", "Setor", e.setor]] as [string, string, string | null | undefined][])
      : ([["local", "Local", e.local]] as [string, string, string | null | undefined][])),
    ["unidade", "Unidade", e.unidade],
    ["garantia", "Garantia", seloGarantia(e.garantiaAte, undefined, e.garantiaAvisoDias)?.texto],
    ...linhasExternaResumo(e, conhecidos),
  ];
  return linhas.filter(([, , v]) => !!txt(v)).map(([chave, rotulo, v]) => ({ chave, rotulo, valor: txt(v) }));
}

/** As três linhas da unidade externa que a ficha sempre mostrou (o resumo de uma linha) */
function linhasExternaResumo(e: EquipamentoInfo, conhecidos: readonly EquipamentoInfo[]): [string, string, string | null | undefined][] {
  const ligadaA = e.ligadaAId ? conhecidos.find((c) => c.id === e.ligadaAId) : null;
  const vistos = new Set<string>();
  const internas = internasLigadas(e.id, conhecidos.filter((c) => !vistos.has(c.id) && vistos.add(c.id)));
  return [
    ["externa", "Unidade externa", textoExterna(e.externa)],
    ["ligadaA", "Ligada a", e.ligadaAId ? (ligadaA ? [ligadaA.titulo, ligadaA.local].filter(Boolean).join(", ") : "Unidade externa cadastrada") : null],
    ["internas", "Unidades internas", internas.map((i) => [i.titulo, i.local].filter(Boolean).join(", ")).join("; ")],
  ];
}

/* ═════════════════════ Item 7 (2ª rodada): a ficha completa ═════════════════════ */

/** O texto do campo vazio do cadastro (a ficha mostra o que falta, não esconde) */
export const TEXTO_FALTA = "falta";

/** Os dados técnicos do cadastro que não vêm no EquipamentoInfo (os mesmos da aba "Dados técnicos" do escritório) */
export interface DadosTecnicosFicha {
  fluido: string | null; tensao: string | null; potencia: string | null; fase: string | null; corrente: string | null;
  /** Ano de fabricação como foi digitado ("2017") e a data de fabricação (ISO), quando há */
  anoFabricacao: string | null; dataFabricacao: string | null;
  /** Data de instalação (ISO) */
  dataInstalacao: string | null;
}

/** Uma pendência aberta do equipamento: a ocorrência (A34) ou a não conformidade do PMOC, ainda sem solução */
export interface PendenciaFicha { id: string; tipo: string | null; descricao: string; data: string; gravidade: string }

/** A última medição de um item do checklist, de outra visita (o técnico compara ao medir de novo) */
export interface MedicaoAnterior { itemId: string; texto: string; valor: number; unidade: string | null; data: string }

/** Peça ou material lançado no equipamento numa visita anterior. `valor` só sai do servidor sem "Esconder valores" */
export interface PecaFicha { chave: string; descricao: string; quantidade: number; unidade: string; data: string; osNumero: string; valor?: number | null }

/**
 * O que o retrato da OS traz para a ficha de CADA equipamento dela (lib/execucao/ficha-equipamento). Ausente =
 * retrato antigo, ou o equipamento entrou na OS pelo aparelho: a ficha mostra só o cadastro.
 */
export interface FichaRetrato {
  /** A foto do cadastro (a capa): o endereço da rota do app; null = sem foto */
  foto: string | null;
  /**
   * A24 (item 11): quantos dados deste cadastro o técnico sugeriu e o escritório ainda não conferiu
   * (equipamento_alteracoes_campo com aplicada = false e situacao = PENDENTE); ausente = retrato antigo
   */
  sugestoesPendentes?: number;
  /** A etiqueta já foi dada como ilegível numa visita (lib/equipamento/etiqueta-ilegivel); ausente = não, ou retrato antigo */
  etiquetaIlegivel?: boolean;
  tecnicos: DadosTecnicosFicha;
  /** false = sem "Equipamentos › Visualizar" (ou o módulo desligado): a ficha mostra só o cadastro, sem o histórico */
  historico: boolean;
  /** O plano de PMOC publicado e vigente que inclui o equipamento (módulo PMOC); null = nenhum */
  pmoc: { nome: string; ate: string } | null;
  pendencias: PendenciaFicha[];
  /** Os últimos atendimentos concluídos (o mais recente primeiro), sem valores */
  atendimentos: AtendimentoFicha[];
  medicoes: MedicaoAnterior[];
  pecas: PecaFicha[];
}

/** Quantos atendimentos a ficha mostra (o histórico inteiro continua no escritório) */
export const LIMITE_ATENDIMENTOS_FICHA = 3;
/** Quantas peças trocadas (as mais recentes) */
export const LIMITE_PECAS_FICHA = 10;

const dataValida = (v: string | null | undefined) => (v && !Number.isNaN(new Date(v).getTime()) ? new Date(v) : null);
const doisDigitos = (n: number) => String(n).padStart(2, "0");
/** Data no fuso de Brasília (o servidor grava em UTC; a data do cadastro é meia-noite UTC) */
const partesBR = (d: Date) => {
  const br = new Date(d.getTime() - 3 * 3600_000);
  return { dia: br.getUTCDate(), mes: br.getUTCMonth() + 1, ano: br.getUTCFullYear() };
};
const partesCadastro = (d: Date) => ({ dia: d.getUTCDate(), mes: d.getUTCMonth() + 1, ano: d.getUTCFullYear() });
/** "03/11" (data curta, do mesmo ano) ou "03/11/2025" */
export function dataCurtaFicha(iso: string, hoje: Date = new Date()): string {
  const d = dataValida(iso);
  if (!d) return "";
  const p = partesBR(d);
  return `${doisDigitos(p.dia)}/${doisDigitos(p.mes)}${p.ano === partesBR(hoje).ano ? "" : `/${p.ano}`}`;
}
/** Data do cadastro (só o dia, sem fuso): "12/03/2019" */
const dataDoCadastro = (iso: string | null) => {
  const d = dataValida(iso);
  if (!d) return null;
  const p = partesCadastro(d);
  return `${doisDigitos(p.dia)}/${doisDigitos(p.mes)}/${p.ano}`;
};

/** O ano de fabricação: a data, senão o ano digitado ("2017", "fab. 2017"); nada que pareça ano = null */
export function anoDeFabricacao(t: Pick<DadosTecnicosFicha, "anoFabricacao" | "dataFabricacao">): number | null {
  const d = dataValida(t.dataFabricacao);
  if (d) return partesCadastro(d).ano;
  const m = /(19|20)\d{2}/.exec(t.anoFabricacao ?? "");
  return m ? Number(m[0]) : null;
}

/**
 * O selo da IDADE: pela fabricação (o que o aparelho tem de uso, mesmo antes de instalado); sem ela, pela instalação.
 * Sem nenhuma das duas, nenhum selo (nunca inventa). "Menos de 1 ano", "1 ano", "8 anos"; `base` diz de onde veio.
 */
export function idadeDoEquipamento(t: Pick<DadosTecnicosFicha, "anoFabricacao" | "dataFabricacao" | "dataInstalacao">, hoje: Date = new Date()): { anos: number; texto: string; base: string } | null {
  const agora = partesBR(hoje);
  const fab = dataValida(t.dataFabricacao);
  let anos: number | null = null;
  let base = "";
  if (fab) {
    const p = partesCadastro(fab);
    anos = agora.ano - p.ano - (agora.mes < p.mes || (agora.mes === p.mes && agora.dia < p.dia) ? 1 : 0);
    base = `Fabricado em ${dataDoCadastro(t.dataFabricacao)}`;
  } else if (anoDeFabricacao(t) !== null) {
    const ano = anoDeFabricacao(t)!;
    anos = agora.ano - ano;
    base = `Fabricado em ${ano}`;
  } else {
    const inst = dataValida(t.dataInstalacao);
    if (!inst) return null;
    const p = partesCadastro(inst);
    anos = agora.ano - p.ano - (agora.mes < p.mes || (agora.mes === p.mes && agora.dia < p.dia) ? 1 : 0);
    base = `Instalado em ${dataDoCadastro(t.dataInstalacao)}`;
  }
  if (anos < 0) return null;
  return { anos, texto: anos < 1 ? "Menos de 1 ano" : anos === 1 ? "1 ano" : `${anos} anos`, base };
}

/** O selo do PMOC: "PMOC até 31/12/2027" (o plano vigente); sem plano, nada */
export function seloPmoc(p: FichaRetrato["pmoc"] | null | undefined): string | null {
  if (!p) return null;
  const ate = dataDoCadastro(p.ate);
  return ate ? `PMOC até ${ate}` : "PMOC";
}

/** "132,5" — o número como o técnico digita (vírgula) */
export const numeroBR = (v: number) => String(v).replace(".", ",");

/**
 * A última medição DESTE item em outra visita: pelo item do checklist; se o modelo mudou (outro id), pelo texto do
 * item (a mesma regra de comparação do resto do app). Sem nenhuma, null.
 */
export function medicaoAnteriorDoItem(medicoes: readonly MedicaoAnterior[] | null | undefined, item: { id: string; texto: string }): MedicaoAnterior | null {
  const lista = medicoes ?? [];
  const porId = lista.find((m) => m.itemId === item.id);
  if (porId) return porId;
  const chave = chaveComparacao(item.texto);
  return (chave && lista.filter((m) => chaveComparacao(m.texto) === chave).sort((a, b) => b.data.localeCompare(a.data))[0]) || null;
}

/** "Última 132,5 psi em 03/11" — ao lado do campo, ao medir de novo */
export function textoMedicaoAnterior(m: MedicaoAnterior, hoje: Date = new Date()): string {
  const data = dataCurtaFicha(m.data, hoje);
  return `Última ${numeroBR(m.valor)}${m.unidade ? ` ${m.unidade}` : ""}${data ? ` em ${data}` : ""}`;
}

/** "2 un", "0,5 kg" — a quantidade da peça */
export const textoQuantidade = (p: Pick<PecaFicha, "quantidade" | "unidade">) => `${numeroBR(p.quantidade)} ${p.unidade}`.trim();

/** O rótulo da pendência: o tipo da ocorrência (A34) ou "Não conformidade do PMOC" */
const ROTULO_PENDENCIA: Record<string, string> = {
  PARADO: "Parado", ATENCAO: "Atenção", RECLAMACAO: "Reclamação do cliente", IMPEDIMENTO: "Impedimento em campo",
};
export const rotuloPendencia = (p: Pick<PendenciaFicha, "tipo">) => (p.tipo ? ROTULO_PENDENCIA[p.tipo] ?? "Pendência" : "Não conformidade do PMOC");

/**
 * Os DADOS TÉCNICOS da ficha, na ordem da ficha de sempre (linhasDaFicha): o que é (tipo, marca, modelo, capacidade,
 * série e, com o retrato da ficha, fluido, tensão, potência, fase, corrente, fabricação e instalação), depois como se
 * identifica (TAG, QR) e onde está. O campo técnico VAZIO aparece como "falta" (o técnico vê o que completar); campo
 * que o aparelho não conhece (retrato antigo: o campo nem veio) não aparece. A identificação e o local continuam só
 * quando preenchidos. A garantia vira selo no topo e a unidade externa tem o bloco dela: ficam fora daqui.
 */
export function linhasDadosTecnicos(e: EquipamentoInfo, ficha?: Pick<FichaRetrato, "tecnicos"> | null, qr?: string | null): LinhaFicha[] {
  const base = linhasDaFicha(e, qr).filter((l) => !["garantia", "externa", "ligadaA", "internas"].includes(l.chave));
  const tem = (chave: string) => base.some((l) => l.chave === chave);
  // Conhecido e vazio = "falta" (null ou texto vazio); ausente (undefined) = o aparelho não sabe: não aparece
  const vazio = (v: unknown) => v !== undefined && !txt(v as string | null);
  const falta = (chave: string, rotulo: string): LinhaFicha => ({ chave, rotulo, valor: TEXTO_FALTA, falta: true });
  const tecnicos: LinhaFicha[] = [];
  const identidade: [string, string, unknown][] = [["tipo", "Tipo", e.tipo === undefined ? undefined : e.tipo?.nome ?? null], ["marca", "Marca", e.marca], ["modelo", "Modelo", e.modelo], ["capacidade", "Capacidade", e.capacidade], ["serie", "Nº de série", e.numeroSerie]];
  for (const [chave, rotulo, v] of identidade) {
    if (tem(chave)) tecnicos.push(base.find((l) => l.chave === chave)!);
    else if (vazio(v)) tecnicos.push(falta(chave, rotulo));
  }
  if (ficha?.tecnicos) {
    const t = ficha.tecnicos;
    const ano = anoDeFabricacao(t);
    const extras: [string, string, string | null][] = [
      ["fluido", "Fluido", txt(t.fluido) || null],
      ["tensao", "Tensão", txt(t.tensao) || null],
      ["potencia", "Potência", txt(t.potencia) ? `${txt(t.potencia)}${/[a-z]/i.test(t.potencia!) ? "" : " kW"}` : null],
      ["fase", "Fase", txt(t.fase) || null],
      ["corrente", "Corrente nominal", txt(t.corrente) ? `${txt(t.corrente)}${/[a-z]/i.test(t.corrente!) ? "" : " A"}` : null],
      ["fabricacao", "Fabricação", ano ? String(ano) : txt(t.anoFabricacao) || null],
      ["instalacao", "Instalação", dataDoCadastro(t.dataInstalacao)],
    ];
    for (const [chave, rotulo, v] of extras) tecnicos.push(v ? { chave, rotulo, valor: v } : falta(chave, rotulo));
  }
  const resto = base.filter((l) => !identidade.some(([c]) => c === l.chave));
  return [...tecnicos, ...resto];
}

/**
 * "Corrigir" na ficha: o começo da mensagem ao escritório, já com o equipamento (a sala e o QR, senão a TAG) — o
 * técnico escreve o que está errado e envia pela conversa da OS (o cadastro é o escritório quem corrige).
 */
export function textoCorrigir(sala: string, qr?: string | null, tag?: string | null): string {
  const qrTxt = txt(qr);
  const ident = qrTxt ? (/^qr\b/i.test(qrTxt) ? qrTxt : `QR ${qrTxt}`) : txt(tag) ? `TAG ${txt(tag)}` : "";
  return `Corrigir o cadastro de ${txt(sala) || "equipamento"}${ident ? ` (${ident})` : ""}: `;
}

/** O que a ficha mostra no QR grande: a etiqueta do sistema (o link dela) ou, sem QR, a TAG em letra grande */
export function alvoDoQrGrande(qr: { tokenPublico?: string | null; codigo?: string | null } | null | undefined, tag: string | null | undefined, origem: string): { tipo: "qr"; url: string; codigo: string } | { tipo: "tag"; tag: string } | null {
  const token = txt(qr?.tokenPublico);
  const codigo = txt(qr?.codigo);
  if (token) return { tipo: "qr", url: `${origem.replace(/\/+$/, "")}/qr/${encodeURIComponent(token)}`, codigo: codigo || token };
  // Só o código (QR gerado no cadastro em campo, ainda sem o link): o próprio código, que o leitor do app reconhece
  if (codigo) return { tipo: "qr", url: codigo, codigo };
  return txt(tag) ? { tipo: "tag", tag: txt(tag) } : null;
}

/** Os campos técnicos que faltam (o "Ler etiqueta" aparece com a série entre eles) */
export const faltando = (linhas: readonly LinhaFicha[]) => linhas.filter((l) => l.falta).map((l) => l.chave);

/**
 * O bloco UNIDADE EXTERNA, inteiro:
 *  - split 1 para 1 (a externa no mesmo cadastro): o resumo de sempre ("LG ABUW12, Fachada") e, embaixo, cada campo
 *    que falta (marca, modelo, série, local) como "falta";
 *  - ligado a uma condensadora (multi-split/VRF): "Ligada a" e, se o aparelho a conhece, a marca/modelo, a série e o
 *    local DELA (o que falta, "falta");
 *  - a própria condensadora: as internas ligadas a ela.
 * `vazio`: o equipamento não tem nada de unidade externa cadastrado (a tela diz "Sem unidade externa cadastrada").
 * `condensadora`: o id da condensadora conhecida no aparelho (o rodapé "Unidade externa" abre a ficha dela).
 */
export function blocoUnidadeExterna(e: EquipamentoInfo, conhecidos: readonly EquipamentoInfo[] = []): { linhas: LinhaFicha[]; vazio: boolean; condensadora: string | null } {
  const resumo = linhasExternaResumo(e, conhecidos).filter(([, , v]) => !!txt(v)).map(([chave, rotulo, v]) => ({ chave, rotulo, valor: txt(v) }));
  const linhas: LinhaFicha[] = [];
  const falta = (chave: string, rotulo: string): LinhaFicha => ({ chave, rotulo, valor: TEXTO_FALTA, falta: true });
  const campos = (prefixo: string, x: { marca?: string | null; modelo?: string | null; numeroSerie?: string | null; local?: string | null }, comValor: boolean) => {
    const lista: [string, string, string | null | undefined][] = [["marca", "Marca", x.marca], ["modelo", "Modelo", x.modelo], ["serie", "Nº de série", x.numeroSerie], ["local", "Local", x.local]];
    for (const [c, r, v] of lista.filter(([c]) => c !== "local" || "local" in x)) {
      if (txt(v)) { if (comValor) linhas.push({ chave: `${prefixo}-${c}`, rotulo: r, valor: txt(v) }); }
      else linhas.push(falta(`${prefixo}-${c}`, r));
    }
  };
  const externa = resumo.find((l) => l.chave === "externa");
  // Item 12 (A31): capacidade, fluido e tensão só quando preenchidos (não entram como "falta": nem todo cadastro os tem)
  const extras = (prefixo: string, x: { capacidade?: string | null; fluido?: string | null; tensao?: string | null }) => {
    // A capacidade no mesmo formato da dos dados técnicos ("12.000 BTU/h")
    const cap = formatarCapacidade(x.capacidade) || x.capacidade;
    const lista: [string, string, string | null | undefined][] = [["capacidade", "Capacidade", cap], ["fluido", "Fluido", x.fluido], ["tensao", "Tensão", x.tensao]];
    for (const [c, r, v] of lista) if (txt(v)) linhas.push({ chave: `${prefixo}-${c}`, rotulo: r, valor: txt(v) });
  };
  const soExtras = !externa && !!e.externa && [e.externa.capacidade, e.externa.fluido, e.externa.tensao].some((v) => !!txt(v));
  if (externa || soExtras) {
    if (externa) linhas.push(externa);
    campos("externa", { local: null, ...e.externa }, false);
    if (e.externa) extras("externa", e.externa);
  }
  const ligada = resumo.find((l) => l.chave === "ligadaA");
  const cond = e.ligadaAId ? conhecidos.find((c) => c.id === e.ligadaAId) ?? null : null;
  if (ligada) {
    linhas.push(ligada);
    // A condensadora é um equipamento: a marca e o modelo, a série e o local dela (o local já está no "Ligada a")
    if (cond) { campos("ligada", { marca: cond.marca, modelo: cond.modelo, numeroSerie: cond.numeroSerie }, true); extras("ligada", { capacidade: cond.capacidade }); }
  }
  const internas = resumo.find((l) => l.chave === "internas");
  if (internas) linhas.push(internas);
  return { linhas, vazio: !linhas.length, condensadora: cond?.id ?? null };
}
