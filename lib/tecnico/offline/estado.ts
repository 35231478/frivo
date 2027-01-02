/**
 * O que a tela do técnico mostra = o último RETRATO do servidor + as operações da fila ainda não
 * refletidas nele, aplicadas em ordem com as MESMAS regras do servidor (lib/execucao/acoes). Puro e
 * testável: sem sinal, o técnico vê exatamente o que vai ficar gravado quando sincronizar — e o que
 * falta para concluir é calculado com as regras da trava (lib/execucao/pendencias).
 */
import { variosLocais } from "@/lib/listagem/em-lotes";
import { comRespostas, faltamParaIniciar } from "@/lib/tecnico/formularios-atividade";
import { completo, faltasEquipamento, paraPendencia, verificarConclusao, type StatusItem } from "@/lib/execucao/pendencias";
import { apresentarCadastro } from "@/lib/tecnico/cadastro-equipamento";
import { podeGravarSerie } from "@/lib/tecnico/leitor-etiqueta";
import { camposDoPreenchimento, capacidadeGravada, preenchimentoDaEtiqueta } from "@/lib/tecnico/etiqueta-sem-sinal";
import { ehUnidadeExterna } from "@/lib/equipamento-externa";
import { aplicarToque, avisosDepoisDe } from "@/lib/tecnico/aviso-cliente";
import { aplicarMaterial, removerMaterialDaLista } from "@/lib/tecnico/materiais";
import { aplicarComentario } from "@/lib/tecnico/comentarios";
import { aplicarDesvincular } from "@/lib/tecnico/desvincular";
import { OPS_EXTERNA, aplicarNoEquipamento } from "@/lib/tecnico/unidade-externa";
import { orcamentoNaTela } from "@/lib/tecnico/precisa-orcamento";
import { acompanhanteNaTela } from "@/lib/tecnico/acompanhante";
import { decidirSituacao, faltasDaSituacao } from "@/lib/tecnico/situacao-equipamento";
import { aplicarCorrecaoNaTela, dadosDaCorrecao, temCampoDaFolha } from "@/lib/tecnico/corrigir-equipamento";
import { osEncerrada } from "@/lib/os/prazo-execucao";
import { ordemNoApp } from "@/lib/tecnico/equipamento-na-lista";
import { comFaltaDeFotos } from "@/lib/tecnico/fotos-minimas";
import { itensDoLado } from "@/lib/checklist/lado-unidade";
import { calcularGrandeza, ehCalculada, grandezaDoItem, type Grandeza, type LeituraGrandeza } from "@/lib/checklist/faixas";
import { horaDoToque } from "@/lib/tecnico/relogio";
import { lerValorQr } from "@/lib/tecnico/qr-campo";
import { ativoDaPassagem } from "@/lib/tecnico/etiqueta-inativo";
import type { ItemTela,
  AdicionalTela, EquipamentoTela, ExecucaoTela, FotoTela, OperacaoFila, RespostaTela, RetratoAtividade,
} from "@/lib/tecnico/offline/tipos";

const VAZIA: RespostaTela = { status: null, observacao: null, valor: null, unidade: null, audio: false, audioId: null };

/**
 * B7 (auditoria 05/12): o que, RECUSADO pelo servidor, não vale na tela (encerraria a atividade só no aparelho). N6: o
 * "desfazer cadastro" recusado também — o equipamento continua na OS, e a tela o mostra. T5: o desvincular recusado idem.
 * A situação do equipamento recusada (ex.: a atividade foi concluída) também: a tela mostra a que está no servidor.
 * A17: o "Não usei material" recusado também — sem ele, o passo Materiais volta a pedir a confirmação.
 */
// A1: a foto movida de grupo e o "Iniciar limpeza" recusados também (a tela mostra o grupo e o passo do servidor)
// Item 9 (A33): o áudio do "O que está acontecendo" recusado também (a tela volta a pedir a descrição)
// A24: a correção do cadastro recusada também (a ficha volta a mostrar o cadastro do servidor)
// Item 12 (A30+A31): a unidade externa recusada também (a tela mostra a ligação, os dados e as fotos do servidor) — os
// dados vão pela correção do cadastro (A24/A30, `corrigirEquipamento`), que entra aqui junto
// 24/12: a etiqueta QR recusada também (a ficha volta a dizer "Sem QR")
export const NAO_VALEM_RECUSADAS: ReadonlySet<string> = new Set(["concluir", "naoConcluida", "desfazerCadastroEquipamento", "desvincularEquipamento", "situacaoEquipamento", "semMaterial", "fotoMomento", "iniciarLimpeza", "audioSituacao", "colarEtiquetaQr", "passarEtiquetaQr", ...OPS_EXTERNA]);

/** ΔT e afins: refaz no aparelho, a partir das leituras do equipamento (a mesma regra do servidor). */
export function comCalculadas(itens: ItemTela[], respostas: Record<string, RespostaTela>): Record<string, RespostaTela> {
  const calculadas = itens.filter((i) => ehCalculada(grandezaDoItem(i)));
  if (!calculadas.length) return respostas;
  const leituras: Partial<Record<Grandeza, LeituraGrandeza>> = {};
  for (const it of itens) {
    const g = grandezaDoItem(it);
    const r = respostas[it.id];
    if (g && r && !ehCalculada(g)) leituras[g] = { valor: r.valor, unidade: r.unidade ?? it.unidade, naoSeAplica: r.status === "NAO_SE_APLICA" };
  }
  const saida = { ...respostas };
  for (const it of calculadas) {
    const c = calcularGrandeza(grandezaDoItem(it)!, leituras, it.unidade);
    const atual = respostas[it.id] ?? VAZIA;
    saida[it.id] = c === null ? { ...atual, status: null, valor: null }
      : "naoSeAplica" in c ? { ...atual, status: "NAO_SE_APLICA", valor: null }
        : { ...atual, status: null, valor: c.valor, unidade: c.unidade };
    if (c === null && !respostas[it.id]) delete saida[it.id];
  }
  return saida;
}

/**
 * Recalcula o que falta (por equipamento e para concluir). Item 9 (A22+A33): no app, a Situação também entra (as regras
 * da empresa vêm no retrato; o servidor não a exige — vale para o que o técnico grava daqui em diante). Retrato guardado
 * antes desta versão (sem as regras): a situação não conta, exatamente como antes, até o próximo retrato.
 */
export function recalcular(x: ExecucaoTela): ExecucaoTela {
  const regras = x.regrasSituacao;
  const comLocal = variosLocais(x.equipamentos.map((e) => e.equipamento.unidade));
  const entradas = x.equipamentos.map((e) => {
    const situacao = regras ? faltasDaSituacao(e, regras, x.bloqueada) : undefined;
    return { ...paraPendencia(e, comLocal), ...(situacao && { situacao }) };
  });
  // Item 16 (2ª rodada): as fotos mínimas do tipo de OS (retrato + fila), à parte da trava do checklist (não mexe no
  // `completo`): o contador, o chip e o Próximo leem `fotosFaltam`
  const equipamentos = comFaltaDeFotos(x.equipamentos.map((e, i) => {
    const faltas = faltasEquipamento(entradas[i]);
    return { ...e, faltas, completo: completo(faltas) };
  }), x.atividade.tipoOs, x.atividade.status);
  return { ...x, equipamentos, conclusao: verificarConclusao(entradas, x.dispensaEquipamento ?? null, x.formulariosAtividade) };
}

/**
 * "Tudo normal" num equipamento: marca OK os itens ATIVOS de OK/Atenção/N.A. ainda sem resposta (a mesma regra do
 * servidor, lib/execucao/acoes › tudoOk). Devolve o equipamento como fica e os itens marcados (o "Desfazer" os volta).
 * `vistos`: os que o toque já marcou; o item que entrou no checklist depois fica sem resposta.
 */
export function tudoNormalNoEquipamento(e: EquipamentoTela, vistos?: readonly string[]): { e: EquipamentoTela; marcados: string[] } {
  const respostas = { ...e.respostas };
  const marcados: string[] = [];
  for (const i of e.itens) {
    if (vistos && !vistos.includes(i.id)) continue;
    if (!i.ativo || i.tipoResposta !== "OK_ATENCAO_NA" || respostas[i.id]?.status) continue;
    respostas[i.id] = { ...(respostas[i.id] ?? VAZIA), status: "OK" as StatusItem };
    marcados.push(i.id);
  }
  return { e: { ...e, feito: e.feito || marcados.length > 0, respostas }, marcados };
}

const limpar = (v: string | null | undefined) => (v ?? "").trim() || null;

/**
 * Resolve um QR lido para um equipamento da unidade (mesma regra do servidor: link da etiqueta, token ou código).
 * 31/12: `x` conta com a etiqueta que passou do cadastro inativo para o ativo neste aparelho, ainda sem o retrato novo.
 */
export function equipamentoDoQr(r: RetratoAtividade, valorLido: string, x?: Pick<ExecucaoTela, "etiquetasPassadas">) {
  const { token, codigo } = lerValorQr(valorLido);
  return ativoDaPassagem(r, x?.etiquetasPassadas, valorLido) ?? r.equipamentosUnidade.find((e) => e.qr && (e.qr.tokenPublico === token || e.qr.codigo === codigo)) ?? null;
}

function novoEquipamento(r: RetratoAtividade, id: string, feito: boolean): EquipamentoTela | null {
  const u = r.equipamentosUnidade.find((e) => e.id === id);
  if (!u) return null;
  const { tipoEquipamentoId, qr: _qr, ...equipamento } = u;
  return {
    vinculoId: null, feito, observacao: null, equipamento, itens: tipoEquipamentoId ? itensDoLado(r.checklistsPorTipo[tipoEquipamentoId] ?? [], equipamento.lado) : [],
    respostas: {}, fotos: [], formulario: null, faltas: { semResposta: [], semFoto: [], semObservacao: [], formulario: null }, completo: false, pendente: true,
  };
}

/** Aplica UMA operação (cópia nova; o retrato guardado não muda). */
export function aplicar(r: RetratoAtividade, x: ExecucaoTela, op: OperacaoFila): ExecucaoTela {
  const mudarEquip = (id: string, f: (e: EquipamentoTela) => EquipamentoTela) =>
    ({ ...x, equipamentos: x.equipamentos.map((e) => (e.equipamento.id === id ? f(e) : e)) });
  const mudarAdicional = (ref: { id?: string | null; clientId?: string | null }, f: (a: AdicionalTela) => AdicionalTela | null) => ({
    ...x,
    adicionais: x.adicionais.map((a) => ((ref.clientId && a.clientId === ref.clientId) || (ref.id && a.id === ref.id) ? f(a) : a)).filter((a): a is AdicionalTela => !!a),
  });

  switch (op.tipo) {
    case "iniciar":
      return x.atividade.status === "AGENDADA" ? { ...x, atividade: { ...x.atividade, status: "EM_ANDAMENTO" } } : x;

    // A 1ª abertura no app (o "Visualizado em" da OS): não muda nada na tela do técnico
    case "visualizada":
      return x;

    case "concluir": {
      // Item 4 (2ª rodada): o "Acompanhado por" que foi junto vale já (a assinatura do cliente abre com o mesmo nome)
      const acompanhante = acompanhanteNaTela(x.acompanhante, op.dados.acompanhante);
      // G12: a hora do término (o confirmado no Concluir ou a do toque) e o resumo, no topo da OS (sem sinal também)
      const concluidaEm = op.dados.terminoEm ?? horaDoToque(op);
      return { ...x, atividade: { ...x.atividade, status: "CONCLUIDA", concluidaEm, resumo: op.dados.resumo ?? null }, bloqueada: true, pausa: null, ...(acompanhante && { acompanhante }) };
    }

    // D1: a pausa vale já na tela (sem sinal também); o servidor confere o motivo ao sincronizar
    case "pausar":
      return x.atividade.status !== "EM_ANDAMENTO" || x.pausa ? x
        : { ...x, pausa: { clientId: op.dados.clientId, motivo: op.dados.motivo, impedimento: op.dados.impedimento, inicio: horaDoToque(op), observacao: op.dados.observacao ?? null, pendente: true } };
    case "retomar":
      return x.pausa?.clientId === op.dados.pausaClientId ? { ...x, pausa: null } : x;
    case "naoConcluida":
      return x.pausa?.clientId === op.dados.pausaClientId
        ? { ...x, pausa: null, avisos: avisosDepoisDe(x.avisos, horaDoToque(op)), atividade: { ...x.atividade, status: "AGENDADA" }, bloqueada: true, naoConcluida: { motivo: x.pausa.motivo, em: horaDoToque(op) } }
        : x;

    // Leva campo (item 23): "Precisa de orçamento" vale já na tela (sem sinal também); recusada no servidor, não vale
    case "precisaOrcamento":
      return op.estado === "erro" ? x : { ...x, orcamento: orcamentoNaTela(x.orcamento, [op]) };

    case "aceite":
      // O cliente assinou no aparelho: vale já na tela (sem sinal também); a assinatura sobe pela fila
      return { ...x, aceiteLocal: { nome: op.dados.nome, em: horaDoToque(op) } };

    case "aceiteRecusado":
      // O cliente não assinou: o motivo aparece já (sem sinal também)
      return { ...x, recusaLocal: { motivo: op.dados.motivo, em: horaDoToque(op), por: null } };

    case "avisoCliente": {
      // O horário do toque vale já (sem sinal também). Um por evento, por dia: o que o servidor já
      // registrou hoje fica; o toque repetido não muda nada
      const avisos = aplicarToque(x.avisos, op.dados.evento, horaDoToque(op));
      // Primeira vez no app (23/12): chegar já começa a atividade, como no servidor. Sem sinal ela seguia "A fazer", e o
      // menu não tinha o Pausar: com o cliente ausente, não havia o que fazer
      const comeca = op.dados.evento === "CHEGOU" && op.estado !== "erro" && x.atividade.status === "AGENDADA" && !x.naoConcluida && !x.bloqueada && !r.cartao?.aguardandoPedido
        // O formulário do tipo de OS obrigatório ao iniciar: a chegada vale, e a atividade começa quando ele é respondido
        && !faltamParaIniciar(x).length;
      const atividade = comeca ? { ...x.atividade, status: "EM_ANDAMENTO" } : x.atividade;
      return avisos === x.avisos && !comeca ? x : { ...x, avisos, atividade };
    }

    case "resposta":
      return mudarEquip(op.equipamentoId, (e) => {
        const item = e.itens.find((i) => i.id === op.itemId);
        if (!item) return e;
        const atual = e.respostas[op.itemId] ?? VAZIA;
        const d = op.dados;
        const nova: RespostaTela = { ...atual };
        // O desmarcar de uma resposta que outro técnico já trocou não vale (o servidor faz o mesmo: lib/execucao/acoes)
        if (d.status === null && d.de && atual.status !== d.de && d.observacao === undefined && d.valor === undefined && d.unidade === undefined) return e;
        if (d.observacao !== undefined) nova.observacao = limpar(d.observacao);
        if (ehCalculada(grandezaDoItem(item)) && (d.valor !== undefined || d.status !== undefined || d.unidade !== undefined)) return e; // o servidor recusa
        if (item.tipoResposta === "MEDICAO") {
          if (d.status === "OK" || d.status === "ATENCAO") return e; // o servidor recusa
          if (d.unidade !== undefined) nova.unidade = limpar(d.unidade);
          if (d.valor !== undefined) {
            nova.valor = d.valor;
            if (d.valor !== null) { nova.status = null; if (d.unidade === undefined) nova.unidade = atual.unidade ?? item.unidade ?? null; }
          }
          if (d.status !== undefined) { nova.status = d.status; if (d.status === "NAO_SE_APLICA") nova.valor = null; }
        } else {
          if ((d.valor !== undefined && d.valor !== null) || (d.unidade !== undefined && d.unidade !== null)) return e;
          if (d.status !== undefined) nova.status = d.status;
        }
        const feito = e.feito || !!(nova.status || nova.observacao || nova.valor !== null);
        return { ...e, feito, respostas: comCalculadas(e.itens, { ...e.respostas, [op.itemId]: nova }) };
      });

    case "audio":
      return mudarEquip(op.equipamentoId, (e) => {
        if (!e.itens.some((i) => i.id === op.itemId)) return e;
        const atual = e.respostas[op.itemId] ?? VAZIA;
        const com = !!op.dataUrl;
        return { ...e, feito: e.feito || com, respostas: { ...e.respostas, [op.itemId]: { ...atual, audio: com, audioLocal: op.dataUrl, audioId: com ? atual.audioId : null } } };
      });

    case "tudoOk":
      return mudarEquip(op.equipamentoId, (e) => tudoNormalNoEquipamento(e, op.itens).e);

    // Item 9 (A33): o áudio do "O que está acontecendo" (null tira); vale já na tela, sem sinal também
    case "audioSituacao":
      return mudarEquip(op.equipamentoId, (e) => ({ ...e, situacaoAudioLocal: op.dataUrl }));

    case "foto":
      return mudarEquip(op.equipamentoId, (e) => {
        if (op.dados.clientId && e.fotos.some((f) => f.clientId === op.dados.clientId)) return e;
        const foto: FotoTela = {
          id: null, clientId: op.dados.clientId ?? null, itemId: op.dados.itemId ?? null, momento: op.dados.momento ?? null, local: op.dados.dataUrl, pendente: true,
          ...(op.dados.problema && { problema: true }),
        };
        // Item 9: a foto do problema não marca o equipamento como atendido (a situação também não marca)
        return { ...e, feito: e.feito || !op.dados.problema, fotos: [...e.fotos, foto] };
      });

    // D4: a legenda da foto antes/depois vale já na tela (vazia = a do sistema)
    case "fotoLegenda":
      return {
        ...x,
        equipamentos: x.equipamentos.map((e) => ({
          ...e,
          fotos: e.fotos.map((f) => ((op.dados.clientId && f.clientId === op.dados.clientId) || (op.dados.id && f.id === op.dados.id) ? { ...f, legenda: op.dados.legenda.trim() || null } : f)),
        })),
      };

    // A1: a foto do equipamento mudou de grupo (Antes ↔ Depois) — vale já na tela; a de item não tem grupo
    case "fotoMomento":
      return {
        ...x,
        equipamentos: x.equipamentos.map((e) => ({
          ...e,
          fotos: e.fotos.map((f) => (!f.itemId && ((op.dados.clientId && f.clientId === op.dados.clientId) || (op.dados.id && f.id === op.dados.id)) ? { ...f, momento: op.dados.momento } : f)),
        })),
      };

    // A1: "Iniciar limpeza" — o primeiro toque vale (o do servidor, se já veio no retrato)
    case "iniciarLimpeza":
      if (op.dados?.desfazer) return mudarEquip(op.equipamentoId, (e) => ({ ...e, limpezaIniciadaEm: null }));
      return mudarEquip(op.equipamentoId, (e) => (e.limpezaIniciadaEm ? e : { ...e, limpezaIniciadaEm: horaDoToque(op) }));

    case "fotoRemover":
      return {
        ...x,
        equipamentos: x.equipamentos.map((e) => ({
          ...e, fotos: e.fotos.filter((f) => !((op.dados.clientId && f.clientId === op.dados.clientId) || (op.dados.id && f.id === op.dados.id))),
        })),
      };

    case "equipamento":
      return mudarEquip(op.equipamentoId, (e) => {
        const obs = op.dados.observacao === undefined ? undefined : limpar(op.dados.observacao);
        let feito = e.feito;
        if (op.dados.feito !== undefined) feito = op.dados.feito;
        else if (obs) feito = true;
        return { ...e, feito, ...(obs !== undefined && { observacao: obs }) };
      });

    // A situação e o que precisa valem já na tela (sem sinal também), pela mesma regra do servidor: o campo que o
    // escritório corrigiu depois do que o técnico via fica como o escritório deixou. Não marcam o equipamento atendido
    case "situacaoEquipamento":
      return mudarEquip(op.equipamentoId, (e) => {
        const { grava } = decidirSituacao(e, op.dados);
        return Object.keys(grava).length ? { ...e, ...grava } : e;
      });

    case "formulario":
      return mudarEquip(op.equipamentoId, (e) => {
        if (!e.formulario || e.formulario.id !== op.dados.formularioId) return e;
        const atual = e.formulario.respostas[op.dados.campoId] ?? { resposta: null, arquivoUrl: null };
        const nova = {
          resposta: op.dados.resposta !== undefined ? op.dados.resposta : atual.resposta,
          arquivoUrl: op.dados.arquivoUrl !== undefined ? op.dados.arquivoUrl : atual.arquivoUrl,
        };
        const feito = e.feito || !!((nova.resposta ?? "").trim() || nova.arquivoUrl);
        return { ...e, feito, formulario: { ...e.formulario, respostas: { ...e.formulario.respostas, [op.dados.campoId]: nova } } };
      });

    case "formularioAtividade":
      return comRespostas(x, [op]);

    case "vincular": {
      const novos = op.equipamentoIds
        .filter((id) => !x.equipamentos.some((e) => e.equipamento.id === id))
        .map((id) => novoEquipamento(r, id, false))
        .filter((e): e is EquipamentoTela => !!e);
      return novos.length ? { ...x, equipamentos: [...x.equipamentos, ...novos] } : x;
    }

    case "cadastrarEquipamento": {
      // Equipamento novo, cadastrado em campo: já entra na OS (vinculado, ainda não atendido) com o
      // checklist do tipo escolhido — sem sinal, o técnico segue a execução nele normalmente
      if (x.equipamentos.some((e) => e.equipamento.id === op.dados.id)) return x;
      const { tipoEquipamentoId, ...semLoja } = apresentarCadastro(op.dados, r.cadastro?.tipos ?? []);
      // O cadastro em campo é sempre na loja da OS: sem o nome dela, a lista diria "Sem local" até sincronizar
      const equipamento = { ...semLoja, unidade: r.cartao.unidade ?? null, ...(op.dados.qrLido && { etiquetaColada: op.dados.qrLido }) };
      const novo: EquipamentoTela = {
        vinculoId: null, feito: false, observacao: null, equipamento, itens: tipoEquipamentoId ? (r.checklistsPorTipo[tipoEquipamentoId] ?? []) : [],
        respostas: {}, fotos: [], formulario: null, faltas: { semResposta: [], semFoto: [], semObservacao: [], formulario: null }, completo: false, pendente: true,
      };
      return { ...x, equipamentos: [...x.equipamentos, novo] };
    }

    // N6: o técnico desfez o próprio cadastro (já no servidor): o equipamento sai da OS na hora (sem sinal também)
    case "desfazerCadastroEquipamento":
      return { ...x, equipamentos: x.equipamentos.filter((e) => e.equipamento.id !== op.dados.equipamentoId) };

    // Correção T3: a série da etiqueta no cadastro SEM série (só preenche o vazio; o servidor confere de novo)
    case "gravarSerie":
      return mudarEquip(op.equipamentoId, (e) => (podeGravarSerie(e.equipamento, op.dados.numeroSerie)
        ? { ...e, equipamento: { ...e.equipamento, numeroSerie: op.dados.numeroSerie.trim() } } : e));

    case "etiquetaIlegivel":
      return mudarEquip(op.equipamentoId, (e) => ({ ...e, equipamento: { ...e.equipamento, etiquetaIlegivel: true } }));

    // 24/12: a etiqueta QR colada sem sinal (a ficha diz que ela está a enviar; o QR vem no próximo retrato)
    case "colarEtiquetaQr":
      return mudarEquip(op.equipamentoId, (e) => ({ ...e, equipamento: { ...e.equipamento, etiquetaColada: op.dados.valor } }));

    // 31/12: a etiqueta do cadastro inativo passou para o ativo (vale já para as próximas leituras, sem sinal também)
    case "passarEtiquetaQr": {
      const { deEquipamentoId: de, paraEquipamentoId: para } = op.dados;
      const codigo = r.etiquetasInativas?.find((i) => i.id === de)?.qr.codigo;
      if (!codigo) return x;
      return { ...mudarEquip(para, (e) => ({ ...e, equipamento: { ...e.equipamento, etiquetaColada: op.dados.valor } })), etiquetasPassadas: [...(x.etiquetasPassadas ?? []).filter((p) => p.de !== de), { de, para, codigo }] };
    }

    // Item 7: a foto do cadastro tirada na ficha aparece na hora (sem sinal também); a primeira vale (o servidor só
    // grava no cadastro sem foto)
    case "fotoCadastroEquipamento":
      return mudarEquip(op.equipamentoId, (e) => (e.equipamento.fotoCadastroLocal ? e : { ...e, equipamento: { ...e.equipamento, fotoCadastroLocal: op.dados.dataUrl } }));

    // Item 12 (A30+A31): a unidade externa (a ligação e as fotos) vale já na tela, sem sinal também; a mesma aplicação
    // vale para os equipamentos da unidade fora da OS (lib/tecnico/unidade-externa › unidadeNaTela).
    // A24/A30: a correção do cadastro não muda a execução da visita (o retrato seguinte já vem com o cadastro corrigido);
    // a ficha e a unidade externa, sim. Um jeito só para as duas telas: vale o modo de quando o técnico salvou (a
    // gravação leva `correcaoNaTela`): com conferência, os dados novos valem na tela na hora (sem sinal também; a regra
    // do servidor, mudancasDaCorrecao); só sugere, o cadastro fica como está — a ficha mostra a marca de que foi
    // enviada (item 11) e a unidade externa, a sugestão a conferir (item 12)
    case "ligarExterna":
    case "fotoExterna":
    case "corrigirEquipamento":
      return { ...x, equipamentos: x.equipamentos.map((e) => {
        let equipamento = aplicarNoEquipamento(e.equipamento, op);
        if (op.tipo === "corrigirEquipamento" && equipamento.id === op.equipamentoId && temCampoDaFolha(op.dados))
          equipamento = aplicarCorrecaoNaTela(equipamento, op.dados, op.correcaoNaTela ? "CONFERENCIA" : "SUGERE", dadosDaCorrecao(r).tipos, horaDoToque(op));
        return equipamento === e.equipamento ? e : { ...e, equipamento };
      }) };
    // A23: a etiqueta lida depois do cadastro preenche SÓ o vazio (a mesma regra do servidor: lib/tecnico/etiqueta-sem-sinal)
    case "etiquetaLida":
      return mudarEquip(op.equipamentoId, (e) => {
        const q = e.equipamento;
        const ehExterno = ehUnidadeExterna({ chave: q.tipoChave, nome: q.tipo?.nome });
        const p = preenchimentoDaEtiqueta(op.dados.campos, op.dados.unidade ?? null, op.dados.onde, ehExterno, {
          numeroSerie: q.numeroSerie, marca: q.marca, modelo: q.modelo, capacidade: q.capacidade,
          externa: ehExterno || q.ligadaAId ? null : { numeroSerie: q.externa?.numeroSerie, marca: q.externa?.marca, modelo: q.externa?.modelo },
        });
        if (!camposDoPreenchimento(p).length) return e;
        if (p.destino === "externa") {
          const x = q.externa ?? { marca: null, modelo: null, numeroSerie: null, local: null };
          return { ...e, equipamento: { ...q, externa: { ...x, ...(p.marca && { marca: p.marca }), ...(p.modelo && { modelo: p.modelo }), ...(p.numeroSerie && { numeroSerie: p.numeroSerie }) } } };
        }
        return {
          ...e, equipamento: {
            ...q, ...(p.marca && { marca: p.marca }), ...(p.modelo && { modelo: p.modelo }), ...(p.numeroSerie && { numeroSerie: p.numeroSerie }),
            ...(p.capacidade && { capacidade: capacidadeGravada(p.capacidade) }),
          },
        };
      });

    // T5: desvinculado da OS (sem sinal também): sai na hora; no "mover", o que tinha vai para o outro equipamento
    case "desvincularEquipamento":
      return aplicarDesvincular(x, op.dados);

    // A9: os presentes não mudam a execução na tela (components/tecnico/presentes lê a fila)
    // Item 15: o recado para a próxima equipe também não (a tela o lê da fila: lib/tecnico/continuidade)
    // Assumir visita: muda de quem ela é, não a execução (components/tecnico/visitas-da-equipe lê a fila)
    case "assumirVisita":
    case "devolverVisita":
    case "presentes":
    case "recado":
    case "avisarEtiquetaInativa": // 31/12: aviso ao escritório, nada muda na OS
      return x;

    case "scan": {
      const u = equipamentoDoQr(r, op.valor, x);
      if (!u) return x;
      if (x.equipamentos.some((e) => e.equipamento.id === u.id)) return mudarEquip(u.id, (e) => ({ ...e, feito: true }));
      const novo = novoEquipamento(r, u.id, true);
      return novo ? { ...x, equipamentos: [...x.equipamentos, novo] } : x;
    }

    case "adicional": {
      const d = op.dados;
      const existe = x.adicionais.find((a) => (d.clientId && a.clientId === d.clientId) || (d.id && a.id === d.id));
      if (existe) return mudarAdicional(d, (a) => ({ ...a, descricao: d.descricao, ...(d.equipamentoId !== undefined && { equipamentoId: d.equipamentoId }), pendente: true }));
      const novo: AdicionalTela = {
        id: null, clientId: d.clientId ?? null, descricao: d.descricao, equipamentoId: d.equipamentoId ?? null, cobrancaDecidida: false, fotos: [], criadoPor: null, pendente: true,
      };
      return { ...x, adicionais: [...x.adicionais, novo] };
    }

    case "adicionalRemover":
      return mudarAdicional(op.dados, () => null);

    case "adicionalFoto":
      return mudarAdicional({ id: op.dados.servicoId, clientId: op.dados.servicoClientId }, (a) =>
        (op.dados.clientId && a.fotos.some((f) => f.clientId === op.dados.clientId) ? a : { ...a, fotos: [...a.fotos, { id: null, clientId: op.dados.clientId ?? null, local: op.dados.dataUrl }] }));

    case "fotoOs": {
      const lista = x.fotosServico ?? [];
      if (op.dados.clientId && lista.some((f) => f.clientId === op.dados.clientId)) return x;
      return {
        ...x,
        fotosServico: [...lista, {
          id: null, clientId: op.dados.clientId ?? null, equipamentoId: op.dados.equipamentoId, legenda: limpar(op.dados.legenda), local: op.dados.dataUrl, pendente: true,
          ...(op.dados.origem && { origem: op.dados.origem, tiradaEm: op.dados.tiradaEm ?? null }),
        }],
      };
    }

    case "material": {
      // A17: lançar material (linha nova) desfaz o "Não usei material" — a mesma regra do servidor
      const nova = !(x.materiais ?? []).some((m) => m.clientId === op.dados.clientId);
      return { ...x, materiais: aplicarMaterial(x.materiais ?? [], op.dados), ...(nova && x.semMaterial && { semMaterial: null }) };
    }

    // A17: "Não usei material" vale já na tela (sem sinal também); com material lançado, o material prevalece (servidor)
    case "semMaterial":
      if (!op.dados.marcar) return x.semMaterial ? { ...x, semMaterial: null } : x;
      if (x.semMaterial || (x.materiais ?? []).length) return x;
      return { ...x, semMaterial: { por: null, em: horaDoToque(op), pendente: true } };

    case "materialRemover":
      return { ...x, materiais: removerMaterialDaLista(x.materiais ?? [], op.dados) };

    case "comentario":
      return { ...x, comentarios: aplicarComentario(x.comentarios ?? [], op.dados, horaDoToque(op)) };

    case "despesa":
    case "despesaEditar":
    case "despesaExcluir":
    case "despesaReenviar":
      // A despesa não muda a execução: aparece em "Minhas despesas" (lida da fila e do servidor)
      return x;

    case "fotoChatEquipamento":
      // O equipamento de uma foto do chat: a tela Chat mostra a correção pela fila; a execução da OS não muda
      return x;

    case "primeiroAcesso":
      // A13: o primeiro acesso é da pessoa (sempre sem OS): nenhuma execução muda
      return x;

    case "fotosVeiculo":
      // Fotos do veículo pelo app: do cadastro do veículo (sempre sem OS): nenhuma execução muda
      return x;

    case "minhaAssinatura":
      // P-25: a assinatura do colaborador (Perfil, sempre sem OS): nenhuma execução muda; a tela lê da fila
      return x;

    case "fotoOsRemover":
      return { ...x, fotosServico: (x.fotosServico ?? []).filter((f) => !((op.dados.clientId && f.clientId === op.dados.clientId) || (op.dados.id && f.id === op.dados.id))) };

    case "fotoOsClassificar": {
      const doLote = (f: { id: string | null; clientId: string | null }) =>
        op.dados.fotos.some((r) => (r.clientId && f.clientId === r.clientId) || (r.id && f.id === r.id));
      return {
        ...x,
        fotosServico: (x.fotosServico ?? []).map((f) => (doLote(f) ? { ...f, equipamentoId: op.dados.equipamentoId, legenda: limpar(op.dados.legenda) } : f)),
      };
    }

    case "fotoOsLegenda":
      return {
        ...x,
        fotosServico: (x.fotosServico ?? []).map((f) => ((op.dados.clientId && f.clientId === op.dados.clientId) || (op.dados.id && f.id === op.dados.id) ? { ...f, legenda: limpar(op.dados.legenda) } : f)),
      };

    case "adicionalFotoRemover":
      return {
        ...x,
        adicionais: x.adicionais.map((a) => ({
          ...a, fotos: a.fotos.filter((f) => !((op.dados.clientId && f.clientId === op.dados.clientId) || (op.dados.id && f.id === op.dados.id))),
        })),
      };
  }
}

/**
 * 23/12, dois técnicos na mesma OS: o colega que está nesta atividade e já lançou foto ou resposta no equipamento. Quem
 * passou por ele e não está mais na equipe (OS trocada de técnico) não conta: o que ficou pela metade é de quem atende.
 */
function colegaNoEquipamento(r: RetratoAtividade, e: Pick<EquipamentoTela, "desvinculo">): string | null {
  const primeiro = (nome: string) => nome.trim().split(/\s+/)[0];
  const equipe = new Set((r.presentes?.pessoas ?? []).filter((p) => p.id !== r.presentes!.eu).map((p) => primeiro(p.nome)));
  return e.desvinculo?.colegas.find((n) => equipe.has(n)) ?? null;
}

/**
 * O estado da tela: retrato + operações da fila DESTA atividade (pendentes, com erro ou já enviadas
 * mas ainda não refletidas num retrato novo), em ordem.
 */
export function estadoDaAtividade(r: RetratoAtividade, fila: OperacaoFila[]): ExecucaoTela {
  const ops = fila.filter((o) => o.atividadeId === r.execucao.atividade.id).sort((a, b) => (a.seq ?? 0) - (b.seq ?? 0));
  const base: ExecucaoTela = {
    ...r.execucao,
    // B2 (auditoria 05/12): cancelada é só leitura também no retrato guardado antes da rota mandar a trava
    bloqueada: r.execucao.bloqueada || r.execucao.atividade.status === "CANCELADA",
    adicionais: r.execucao.adicionais ?? [],
    fotosServico: r.execucao.fotosServico ?? [],
    materiais: r.execucao.materiais ?? [],
    comentarios: r.execucao.comentarios ?? [],
    equipamentos: r.execucao.equipamentos.map((e) => ({ ...e, respostas: { ...e.respostas }, comColega: colegaNoEquipamento(r, e) })),
  };
  // B7 (auditoria 05/12): a conclusão (e o "não concluída") que o servidor RECUSOU não vale na tela — antes a OS ficava
  // "concluída no aparelho", só leitura, e o técnico não conseguia corrigir o que faltou (ex.: o resumo)
  const valem = ops.filter((o) => !(o.estado === "erro" && NAO_VALEM_RECUSADAS.has(o.tipo)));
  return recalcular(valem.reduce((x, op) => aplicar(r, x, op), base));
}

/**
 * Marcado como NÃO ATENDIDO: fora do "atendido" e com o motivo (a observação do vínculo). O motivo é obrigatório no
 * "Marcar como não atendido" e vai junto na mesma gravação (A15/A16), então ele É a marca. O que nunca foi tocado é
 * "a fazer". (A lista da OS, o "próximo" e a barra do dia usam a mesma regra.)
 *
 * T1 (prints 05/12): antes, resposta ou foto sem o "atendido" também contava como não atendido — o equipamento com
 * uma "Atenção" ainda sem foto/observação aparecia "Não atendido" e descia para o fim. Isso é falta (`mexido`), não
 * decisão do técnico: fica entre os pendentes, com "Faltam N".
 */
export function naoAtendido(e: EquipamentoTela): boolean {
  return !e.feito && !!(e.observacao ?? "").trim();
}

/** Já mexido: alguma resposta ou foto (com ou sem o "atendido" — o que vem de outro aparelho ou do escritório) */
export function mexido(e: Pick<EquipamentoTela, "fotos" | "respostas">): boolean {
  return e.fotos.length > 0 || Object.values(e.respostas).some((r) => r.status || r.valor !== null);
}

/**
 * O equipamento A FAZER: nem atendido e completo, nem marcado como não atendido (o técnico já decidiu). A regra única
 * do "Próximo equipamento", do "sobra a fazer" e do "Faltam N" do Concluir pelo menu (item 14, D3). As fotos mínimas
 * (item 16) ficam à parte: o equipamento atendido sem elas tem o aviso dele (`fotosFaltam`), não volta a ser "a fazer".
 */
export function aFazer(e: EquipamentoTela): boolean {
  return !(e.feito && e.completo) && !naoAtendido(e);
}

/** Item 14 (D3): os equipamentos a fazer, na ordem da lista (bloco e sala) */
export function equipamentosAFazer(x: Pick<ExecucaoTela, "equipamentos">): EquipamentoTela[] {
  return ordemNoApp(x.equipamentos).filter(aFazer);
}

/**
 * O próximo equipamento a fazer depois de `atual`: o seguinte na lista que ainda não está atendido e
 * completo; não havendo, um anterior que foi atendido mas ficou incompleto; senão nenhum (volta à OS).
 * A15: o marcado como não atendido não é "a fazer" (o técnico já decidiu): fica fora do "próximo".
 * A18: a lista é a da tela — por bloco e sala (lib/tecnico/equipamento-na-lista › ordemNoApp).
 *
 * Varredura g2-03: o Próximo aponta primeiro para o que ainda NÃO foi atendido. O atendido com pendência (falta item)
 * continua "a fazer" (a regra de aFazer e do "Faltam N" não muda), mas não passa à frente de um intocado. Na OS (sem
 * `atualId`), ele fica para a trava do Concluir, que lista o que falta em cada um; no equipamento, como antes, o
 * Próximo ainda leva a ele quando não sobra outro.
 */
export function proximoEquipamento(x: ExecucaoTela, atualId: string | null): string | null {
  const lista = ordemNoApp(x.equipamentos);
  const i = atualId ? lista.findIndex((e) => e.equipamento.id === atualId) : -1;
  const seguintes = lista.slice(i + 1);
  // 23/12, em dupla: o que o colega já começou fica por último (os dois iam para a mesma sala)
  const naoAtendidos = seguintes.filter((e) => aFazer(e) && !e.feito);
  const naoAtendidoAinda = naoAtendidos.find((e) => !e.comColega) ?? naoAtendidos[0];
  if (naoAtendidoAinda) return naoAtendidoAinda.equipamento.id;
  if (!atualId) return null;
  const depois = seguintes.find(aFazer);
  if (depois) return depois.equipamento.id;
  return lista.slice(0, Math.max(i, 0)).find((e) => e.feito && !e.completo)?.equipamento.id ?? null;
}

/**
 * 24/12, o retorno com a peça: ao chegar, o que ficou pela metade na visita anterior abre primeiro (o técnico voltou por
 * causa dele). O começado pelo colega, em dupla, não conta. Sem nenhum pela metade, vale o próximo de sempre.
 */
export function primeiroAoChegar(x: ExecucaoTela): string | null {
  const pelaMetade = ordemNoApp(x.equipamentos).find((e) => aFazer(e) && e.feito && !e.completo && !e.comColega);
  return pelaMetade?.equipamento.id ?? proximoEquipamento(x, null);
}

/**
 * A18: sobra outro equipamento a fazer além de `atualId` (nem atendido e completo, nem marcado como não atendido)?
 * No último da lista, o botão só diz "Concluir atividade" quando não sobra; sobrando (um pulado, sem tocar), diz
 * "Concluir equipamento" e volta à lista da OS — concluir a atividade com ele por fazer é decisão do técnico, lá.
 */
export function sobraAFazer(x: ExecucaoTela, atualId: string | null): boolean {
  return x.equipamentos.some((e) => e.equipamento.id !== atualId && aFazer(e));
}

/**
 * A23: a atividade foi concluída NESTE aparelho e a conclusão ainda não voltou do servidor. Se ela fecha a OS, o que
 * subir depois dela é recusado (OS encerrada) — e seguraria a assinatura do cliente na fila: a legenda fica só leitura
 * até o retrato novo dizer como a OS ficou.
 */
export const concluidaSoNoAparelho = (r: RetratoAtividade, x: ExecucaoTela) =>
  x.atividade.status === "CONCLUIDA" && r.execucao.atividade.status !== "CONCLUIDA";

/** A legenda das fotos (antes/depois e do serviço) se corrige? Enquanto a OS não estiver encerrada (D4) e não na espera do A23 */
export const podeEditarLegenda = (r: RetratoAtividade, x: ExecucaoTela) =>
  !osEncerrada(x.os.status) && !concluidaSoNoAparelho(r, x);

/**
 * A17: equipamentos que SAÍRAM da OS (o escritório tirou) mas ainda têm gravações deste aparelho por subir — a tela
 * não os mostra mais (o retrato novo não os traz), e cada gravação voltaria recusada. O nome vem da unidade.
 */
export function equipamentosForaDaOs(r: RetratoAtividade, x: ExecucaoTela, fila: OperacaoFila[]): { equipamentoId: string; titulo: string | null; gravacoes: number }[] {
  const naOs = new Set(x.equipamentos.map((e) => e.equipamento.id));
  const conta = new Map<string, number>();
  for (const o of fila) {
    if (o.atividadeId !== x.atividade.id || o.estado === "enviada" || !("equipamentoId" in o) || !o.equipamentoId || naOs.has(o.equipamentoId)) continue;
    conta.set(o.equipamentoId, (conta.get(o.equipamentoId) ?? 0) + 1);
  }
  return [...conta].map(([equipamentoId, gravacoes]) => ({ equipamentoId, gravacoes, titulo: r.equipamentosUnidade.find((u) => u.id === equipamentoId)?.titulo ?? null }));
}

/**
 * B8 (auditoria 05/12): o serviço extra como está AGORA na tela (pelo id do aparelho ou do servidor); null = saiu. O
 * modal trabalhava com a cópia de quando abriu: a foto apagada continuava lá e um 2º toque no X mandava outra exclusão
 * (404 no servidor, recusa definitiva que travava a OS inteira, até a conclusão).
 */
export function adicionalAtual(lista: readonly AdicionalTela[], a: Pick<AdicionalTela, "id" | "clientId">): AdicionalTela | null {
  return lista.find((b) => (a.clientId && b.clientId === a.clientId) || (a.id && b.id === a.id)) ?? null;
}

/** O escritório já avaliou a cobrança deste adicional? (retrato novo: o sinal; retrato antigo: a situação guardada) */
export const adicionalAvaliado = (a: { cobrancaDecidida?: boolean; statusCobranca?: string }): boolean =>
  a.cobrancaDecidida ?? (!!a.statusCobranca && a.statusCobranca !== "A_AVALIAR");
