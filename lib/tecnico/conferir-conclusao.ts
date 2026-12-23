/**
 * REABRIR OS, item 4 (pedido do Edione, 19/12; caso da OS-4479: o técnico concluiu no app com 1 de vários aparelhos
 * feito). O Concluir do app mostra quantos equipamentos foram registrados nesta visita e, quando a OS pede mais do que
 * isso, pede uma SEGUNDA confirmação antes de concluir:
 *  - a OS tem "Equipamentos previstos" (quantidadePrevista) maior que os registrados; ou
 *  - o texto da OS ou da visita diz "todos os aparelhos" (ou equipamentos, splits, máquinas...) e os registrados são
 *    menos que os equipamentos da unidade (sem a lista da unidade no aparelho, pergunta sempre).
 * Regra PURA, no aparelho (sem sinal também). Não trava: o técnico confirma e conclui como antes.
 *
 * App de campo, item 1 (teste de campo do Edione, 19/12, OS-4479; versão final): dentro do equipamento o botão é
 * "Próximo equipamento" e, no último, "Voltar para a atividade". O Concluir atividade só existe na tela da atividade,
 * com o resumo dos equipamentos (feitos, com pendência, não atendidos) e a segunda confirmação também quando há
 * equipamentos do local sem registro nesta visita.
 */

export const ROTULO_PROXIMO_EQUIPAMENTO = "Próximo equipamento";
export const ROTULO_VOLTAR_PARA_ATIVIDADE = "Voltar para a atividade";

/** "todos os aparelhos", "todas as evaporadoras", "todos os splits da sala"... */
const TODOS = /\btod[oa]s\s+(?:os|as)\s+(?:\d+\s+)?(?:aparelhos?|equipamentos?|m[aá]quinas?|splits?|evaporadoras?|condensadoras?|ares?(?:[-\s]condicionados?)?|unidades?|cassetes?|fan[-\s]?coils?)\b/i;

/** O texto da OS ou da visita pede todos os aparelhos? */
export function pedeTodosOsAparelhos(...textos: (string | null | undefined)[]): boolean {
  return textos.some((t) => !!t && TODOS.test(t));
}

/** Os equipamentos registrados nesta visita: os marcados como atendidos */
export function registradosNaVisita(equipamentos: readonly { feito: boolean }[] | undefined): number {
  return (equipamentos ?? []).filter((e) => e.feito).length;
}

const equip = (n: number) => (n === 1 ? "1 equipamento" : `${n} equipamentos`);

/** "3 feitos · 1 com pendência · 2 não atendidos" (só o que tem; nenhum equipamento = vazio) */
export function textoResumoDaVisita(r: ResumoDaVisita): string {
  const partes: string[] = [];
  if (r.feitos) partes.push(r.feitos === 1 ? "1 feito" : `${r.feitos} feitos`);
  if (r.comPendencia) partes.push(`${r.comPendencia} com pendência`);
  if (r.naoAtendidos) partes.push(r.naoAtendidos === 1 ? "1 não atendido" : `${r.naoAtendidos} não atendidos`);
  return partes.join(" · ");
}

/** "Equipamentos registrados nesta visita: 1 de 6 previstos" (o previsto só quando a OS tem) */
export function textoRegistrados(registrados: number, previsto?: number | null): string {
  return previsto != null && previsto > 0
    ? `Equipamentos registrados nesta visita: ${registrados} de ${previsto} ${previsto === 1 ? "previsto" : "previstos"}`
    : `Equipamentos registrados nesta visita: ${registrados}`;
}

export interface ResumoDaVisita {
  /** Atendidos e completos */
  feitos: number;
  /** Atendidos com item do checklist, foto ou observação ainda faltando */
  comPendencia: number;
  /** Não atendidos: marcados pelo técnico ou nunca tocados (entram no relatório como não atendidos) */
  naoAtendidos: number;
}

/** O resumo do Concluir: feitos, com pendência e não atendidos (os equipamentos da OS nesta visita) */
export function resumoDaVisita(equipamentos: readonly { feito: boolean; completo: boolean }[] | undefined): ResumoDaVisita {
  const r = { feitos: 0, comPendencia: 0, naoAtendidos: 0 };
  for (const e of equipamentos ?? []) {
    if (!e.feito) r.naoAtendidos++;
    else if (e.completo) r.feitos++;
    else r.comPendencia++;
  }
  return r;
}

/**
 * Equipamentos do local (a unidade da OS) SEM REGISTRO nesta visita: os da unidade que nem entraram na OS (nem
 * atendidos, nem marcados como não atendidos). Os da OS ainda a fazer já são confirmados na folha "Antes de concluir"
 * ("Ficam como não atendidos" › Continuar) e aparecem no resumo como não atendidos. Sem a lista do local (a OS não tem
 * unidade), zero.
 */
export function semRegistroNoLocal(idsDoLocal: readonly string[] | null | undefined, equipamentos: readonly { equipamento: { id: string } }[] | undefined): number {
  if (!idsDoLocal?.length) return 0;
  const naVisita = new Set((equipamentos ?? []).map((e) => e.equipamento.id));
  return new Set(idsDoLocal.filter((id) => !naVisita.has(id))).size;
}

/**
 * Menos toques (decisão do Edione, 22/12 e 23/12): a pergunta "Concluir com menos equipamentos?" aparece só em
 * preventiva, PMOC e higienização. Quem diz é o cadastro do tipo ("Avisar equipamentos não atendidos"). Sem escolha
 * gravada, vale a natureza que o cadastro já tem: avisa o tipo que exige equipamento E usa o checklist geral (o serviço
 * de rotina no conjunto de equipamentos); o conserto, a instalação e a vistoria não usam o checklist geral. Nunca pelo
 * nome do tipo: cada empresa tem os seus. Sem tipo: avisa, como antes.
 * Os tipos antigos recebem a escolha uma vez: prisma/sql/2027-07-03_tipo_os_avisar_nao_atendidos_preencher.sql.
 */
export function avisaNaoAtendidosDoTipo(
  tipo: { avisarNaoAtendidos?: boolean | null; exigeEquipamento?: boolean | null; checklistGeral?: boolean | null } | null | undefined,
): boolean {
  if (typeof tipo?.avisarNaoAtendidos === "boolean") return tipo.avisarNaoAtendidos;
  return tipo?.exigeEquipamento !== false && tipo?.checklistGeral !== false;
}

export interface EntradaConferencia {
  /** O tipo de OS pede a pergunta (avisaNaoAtendidosDoTipo); false = conclui direto. Ausente = avisa, como antes */
  avisar?: boolean;
  registrados: number;
  /** "Equipamentos previstos" da OS (null/ausente = não informado) */
  previsto?: number | null;
  /** Descrição da OS, orientação do escritório e título da visita */
  textos?: (string | null | undefined)[];
  /** Equipamentos da unidade que o aparelho conhece (null/ausente = não sabe) */
  naUnidade?: number | null;
  /** App de campo, item 1: equipamentos do local sem registro nesta visita (semRegistroNoLocal) */
  semRegistro?: number | null;
}

/** Por que pedir a segunda confirmação (null = conclui direto, como antes) */
export function motivoSegundaConfirmacao(e: EntradaConferencia): string | null {
  // Conserto e os demais tipos sem o aviso: conclui direto. Os equipamentos DA OS ainda a fazer continuam na folha
  // "Antes de concluir" (pendentesAoConcluir), em qualquer tipo
  if (e.avisar === false) return null;
  const { registrados, previsto } = e;
  if (previsto != null && previsto > registrados) {
    return `A OS prevê ${equip(previsto)} e ${registrados === 1 ? "só 1 foi registrado" : registrados === 0 ? "nenhum foi registrado" : `só ${registrados} foram registrados`} nesta visita.`;
  }
  if (pedeTodosOsAparelhos(...(e.textos ?? []))) {
    const naUnidade = e.naUnidade != null && e.naUnidade > 0 ? e.naUnidade : null;
    if (naUnidade === null || registrados < naUnidade) {
      const unidade = naUnidade !== null ? ` (o local tem ${equip(naUnidade)})` : "";
      return `A OS pede todos os aparelhos${unidade} e ${registrados === 1 ? "1 foi registrado" : registrados === 0 ? "nenhum foi registrado" : `${registrados} foram registrados`} nesta visita.`;
    }
  }
  // 23/12 (um dia inteiro): o escritório informou quantos equipamentos a OS atende e todos foram registrados: os outros
  // do local não são desta OS, e a pergunta seria um toque à toa
  if (previsto != null && previsto > 0) return null;
  if (e.semRegistro != null && e.semRegistro > 0) {
    return e.semRegistro === 1
      ? "1 equipamento deste local está sem registro nesta visita."
      : `${e.semRegistro} equipamentos deste local estão sem registro nesta visita.`;
  }
  return null;
}

export const TITULO_SEGUNDA_CONFIRMACAO = "Concluir com menos equipamentos?";
export const TEXTO_SEGUNDA_CONFIRMACAO = "Se ainda falta atender algum, volte e registre. Concluir mesmo assim fecha a visita.";
