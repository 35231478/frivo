/**
 * PMOC C4 — o RELATÓRIO MENSAL do plano para o cliente, como DADO (regra pura: sem banco e sem PDF).
 *
 * O que foi feito no mês, equipamento por equipamento (quando foi atendido, por quem e a observação do técnico), as
 * ocorrências do mês e as que seguem abertas, e o que ficou pendente de meses anteriores. A situação de cada manutenção
 * é a MESMA do documento e da lista (lib/pmoc-cumprimento) — o relatório é gerado na hora, então reflete o que está
 * registrado no momento em que o cliente abre o link.
 */
import { dataBR } from "@/lib/pmoc";
import type { AlteracaoDoMes } from "@/lib/pmoc-aprovacao-conteudo";
import { chaveDiaBR } from "@/lib/fuso";
import { formatarCpfCnpj } from "@/lib/utils";
import { registroRt } from "@/lib/pmoc-rt-relatorio";
import { anterioresNoDocumento, rtDoMes } from "@/lib/pmoc-troca-rt";
import { LABELS_GRAVIDADE, ROTULO_GERAL, textoDaSituacao, type GravidadeOcorrencia } from "@/lib/pmoc-ocorrencias";
import {
  cumprimentoDoPlano, textoDaExecucao, textoPercentual,
} from "@/lib/pmoc-cumprimento";
import { camposDoLocal, descricaoEquipamento, equipamentosDoRegistro, hrefDaOs, mesesDoPlano, rtDoPmoc, type CampoDoc, type DadosDocumento, empresaNoPapel, type EmpresaNoPapel, campoDoRecorte, nomeComLocal, responsavelDoRecorte } from "@/lib/pmoc-documento";

const MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
const txt = (v: string | null | undefined) => (v ?? "").trim();

/** "2026-11" → "novembro de 2026" */
export function rotuloCompetencia(mes: string): string {
  const [a, m] = mes.split("-");
  return `${MESES[Number(m) - 1] ?? m} de ${a}`;
}
/** "2026-11" → "Novembro de 2026" (título) */
export const tituloCompetencia = (mes: string) => { const r = rotuloCompetencia(mes); return r.charAt(0).toUpperCase() + r.slice(1); };

/** O último dia do mês ("2026-11" → "2026-11-30") */
export function fimDoMes(mes: string): string {
  const [a, m] = mes.split("-").map(Number);
  return `${mes}-${String(new Date(Date.UTC(a, m, 0)).getUTCDate()).padStart(2, "0")}`;
}

/**
 * Os meses que têm relatório: do mês de início do plano até o mês atual (ou o da expiração, se já passou), do mais novo
 * para o mais antigo. O mês que ainda não começou não tem relatório.
 */
export function mesesDoRelatorio(p: { dataInicio: string; dataExpiracao: string }, hoje: string): string[] {
  const atual = hoje.slice(0, 7);
  return mesesDoPlano(p.dataInicio, p.dataExpiracao).filter((m) => m <= atual).reverse();
}

/** O mês pedido é "AAAA-MM" e tem relatório neste plano hoje? */
export function competenciaValida(mes: unknown, p: { dataInicio: string; dataExpiracao: string }, hoje: string): mes is string {
  return typeof mes === "string" && mesesDoRelatorio(p, hoje).includes(mes); // a lista só tem "AAAA-MM" válidos
}

/* ───────── o que entra além do documento ───────── */

/** O atendimento de um equipamento numa OS: quando o técnico marcou como feito, quem e o que observou */
export interface AtendimentoDoMes { osId: string; equipamentoId: string; feitoEm: string | null; tecnico: string | null; observacao: string | null }

/* ───────── o que sai ───────── */

/** `osHref`: o relatório da OS para o cliente (só a concluída; null = sem link) */
export interface LinhaManutencaoMes { data: string; equipamento: string; /** Só no plano de vários locais */ local?: string; servico: string; os: string; osHref: string | null; situacao: string; atendimento: string }
export interface LinhaOcorrenciaMes { data: string; equipamento: string; descricao: string; gravidade: string; situacao: string; /** A OS de origem ("—" = registrada à mão) */ os: string; osHref: string | null }
export interface LinhaPendenciaAnterior { data: string; equipamento: string; servico: string; os: string; osHref: string | null; situacao: string }

export interface RelatorioMensal {
  nome: string; mes: string; mesTitulo: string;
  empresa: EmpresaNoPapel;
  identificacao: CampoDoc[];
  /** "Vigência encerrada em 20/11/2026" quando o plano já expirou (null = vigente) */
  vigenciaEncerrada: string | null;
  /** Os números do mês (o que o cronograma previu PARA ESTE MÊS) */
  numeros: { previstas: number; realizadas: number; atrasadas: number; naoRealizadas: number; aVencer: number; percentual: string };
  resumoMes: string;
  /** O acumulado do plano até o fim do mês (ou até hoje, no mês corrente) */
  resumoAcumulado: string;
  manutencoes: LinhaManutencaoMes[];
  ocorrencias: LinhaOcorrenciaMes[];
  /** Ocorrências de meses anteriores que ainda não foram resolvidas */
  ocorrenciasAbertas: LinhaOcorrenciaMes[];
  /** Manutenções de meses anteriores atrasadas ou não realizadas */
  pendenciasAnteriores: LinhaPendenciaAnterior[];
  /** Fiscalização (22/12): o registro do mês sai pronto para assinar — o RT (nome, registro, ART) e o estabelecimento */
  assinaturas: { rt: string[]; estabelecimento: string; /** D-28: "Aprovado no sistema por … em …" (null = sem aprovação) */ aprovacao: string | null; /** D-29: o que mudou depois dessa aprovação (null = nada) */ alteracao: AlteracaoDoMes | null };
  geradoEm: string;
  nomeArquivo: string;
}

/** A observação do técnico e, depois dela, a justificativa do escritório */
const comJustificativa = (texto: string, justificativa: string) => (texto && justificativa ? `${texto.replace(/\.$/, "")}. ${justificativa}` : texto || justificativa);
const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;

/** "Em novembro de 2026, 4 manutenções no cronograma: 2 realizadas, 1 atrasada e 1 não realizada (50% das que já venceram)." */
export function fraseDoMes(mes: string, n: RelatorioMensal["numeros"]): string {
  const quando = `Em ${rotuloCompetencia(mes)}`;
  if (!n.previstas) return `${quando}, nenhuma manutenção prevista no cronograma.`;
  const partes = [
    n.realizadas ? plural(n.realizadas, "realizada", "realizadas") : "",
    n.atrasadas ? plural(n.atrasadas, "atrasada", "atrasadas") : "",
    n.naoRealizadas ? plural(n.naoRealizadas, "não realizada", "não realizadas") : "",
    n.aVencer ? plural(n.aVencer, "ainda por vencer", "ainda por vencer") : "",
  ].filter(Boolean);
  const lista = partes.length > 1 ? `${partes.slice(0, -1).join(", ")} e ${partes.at(-1)}` : partes[0] ?? "";
  const pct = n.percentual === "—" ? "" : ` (${n.percentual} das que já venceram)`;
  return `${quando}, ${plural(n.previstas, "manutenção", "manutenções")} no cronograma: ${lista}${pct}.`;
}

/**
 * DOC-84: o acumulado numa frase só, "Acumulado do plano até 30/11/2026: 16 de 16 (100%)", com o que falta quando
 * falta ("; 1 atrasada"). Antes: "Desde o início do plano. Até 30/11/2026: 16 de 16 manutenções devidas realizadas…"
 */
export function fraseAcumulado(c: { devidas: number; realizadas: number; percentual: number | null; atrasadas: number; naoRealizadas: number }, ateDataBR: string): string {
  if (!c.devidas) return `Acumulado do plano até ${ateDataBR}: nenhuma manutenção venceu ainda.`;
  const falta = [
    c.atrasadas ? plural(c.atrasadas, "atrasada", "atrasadas") : "",
    c.naoRealizadas ? plural(c.naoRealizadas, "não realizada", "não realizadas") : "",
  ].filter(Boolean);
  return `Acumulado do plano até ${ateDataBR}: ${c.realizadas} de ${c.devidas} (${c.percentual}%)${falta.length ? `; ${falta.join(" e ")}` : ""}.`;
}

export function nomeArquivoRelatorio(nomePlano: string, mes: string): string {
  const limpo = nomePlano.replace(/[\\/:*?"<>|\u0000-\u001f]/g, " ").replace(/\s+/g, " ").trim().slice(0, 100) || "plano";
  return `${/^pmoc\b/i.test(limpo) ? limpo : `PMOC ${limpo}`} - relatorio ${mes}.pdf`;
}

export function montarRelatorioMensal(d: DadosDocumento, mes: string, atendimentos: AtendimentoDoMes[] = [], aprovacao: string | null = null, alteracao: AlteracaoDoMes | null = null): RelatorioMensal {
  const hoje = chaveDiaBR(d.geradoEm);
  const fim = fimDoMes(mes);
  const vigencia = { dataInicio: d.pmoc.dataInicio, dataExpiracao: d.pmoc.dataExpiracao };
  // O RT e a ART que valiam neste mês: a troca de RT não muda o documento dos meses de antes
  const trocas = d.pmoc.trocasRt ?? [], atual = rtDoPmoc(d.pmoc), rt = rtDoMes(trocas, atual, mes);
  const anteriores = anterioresNoDocumento(trocas, atual, `${mes}-01`, fim);
  const equipamento = new Map(equipamentosDoRegistro(d).map((e) => [e.id, e]));
  const rotulo = (id: string) => { const e = equipamento.get(id); return e ? [txt(e.patrimonio), descricaoEquipamento(e)].filter(Boolean).join(" · ") : "Equipamento retirado do plano"; };
  const servico = new Map(d.itens.map((i) => [i.id, i.tipoOsNome]));
  const situacao = textoDaExecucao;

  // O mês: o que o cronograma previu para ele
  const doMes = cumprimentoDoPlano(d.estado.execucoes.filter((x) => x.periodo === mes), vigencia, hoje);
  const t = doMes.total;
  const canceladas = doMes.execucoes.filter((x) => x.situacao === "CANCELADA").length;
  const numeros = { previstas: doMes.execucoes.length - canceladas, realizadas: t.realizadas, atrasadas: t.atrasadas, naoRealizadas: t.naoRealizadas, aVencer: t.previstas, percentual: textoPercentual(t.percentual) };

  const atendimento = new Map(atendimentos.map((a) => [`${a.osId}|${a.equipamentoId}`, a]));
  // Pelo dia, pelo local e pela TAG (AC-002 antes de AC-010), como na relação dos equipamentos
  const variosLocais = (d.locais?.length ?? 0) > 1;
  const lugar = (id: string) => { const e = equipamento.get(id); return `${variosLocais ? txt(e?.unidadeNome) : ""}|${e ? rotulo(id) : "~"}`; };
  const emOrdem = [...doMes.execucoes].sort((a, b) => a.dia.localeCompare(b.dia) || lugar(a.equipamentoId).localeCompare(lugar(b.equipamentoId), "pt-BR", { numeric: true, sensitivity: "base" }));
  const manutencoes: LinhaManutencaoMes[] = emOrdem.map((x) => {
    const a = x.osId ? atendimento.get(`${x.osId}|${x.equipamentoId}`) : undefined;
    // DOC-84: quem atendeu e a observação, sem a data (a coluna Data já tem o dia)
    const feito = x.situacao === "REALIZADA" ? txt(a?.tecnico) : "";
    // A data de execução, quando não é a da coluna (Portaria 3.523, Anexo I, item 5)
    const dia = x.situacao === "REALIZADA" && a?.feitoEm ? chaveDiaBR(new Date(a.feitoEm)) : x.dia;
    return {
      data: dataBR(x.dia), equipamento: rotulo(x.equipamentoId), ...(variosLocais ? { local: txt(equipamento.get(x.equipamentoId)?.unidadeNome) || "—" } : {}),
      servico: servico.get(x.cronogramaId) ?? "Serviço", os: x.osNumero ?? "—", osHref: hrefDaOs(d, x.osId), situacao: situacao(x),
      atendimento: comJustificativa([feito, dia !== x.dia ? `Feita em ${dataBR(dia)}` : "", txt(a?.observacao)].filter(Boolean).join(". "), txt(x.justificativa?.observacao)),
    };
  });

  // O acumulado: do início do plano até o fim deste mês (no mês corrente, até hoje)
  const ate = fim < hoje ? fim : hoje;
  const acumulado = cumprimentoDoPlano(d.estado.execucoes.filter((x) => x.periodo <= mes), vigencia, hoje);
  const pendenciasAnteriores = acumulado.pendencias.filter((x) => x.periodo < mes).map((x) => ({
    data: dataBR(x.dia), equipamento: rotulo(x.equipamentoId), servico: servico.get(x.cronogramaId) ?? "Serviço", os: x.osNumero ?? "—", osHref: hrefDaOs(d, x.osId), situacao: situacao(x),
  }));

  // Ocorrências: as registradas no mês e as de antes que seguem abertas
  const linhaOcorrencia = (o: NonNullable<DadosDocumento["ocorrencias"]>[number]): LinhaOcorrenciaMes => ({
    data: dataBR(o.data),
    equipamento: o.equipamento ? [txt(o.equipamento.patrimonio), descricaoEquipamento(o.equipamento)].filter(Boolean).join(" · ") : ROTULO_GERAL,
    descricao: o.situacao === "RESOLVIDA" && txt(o.resolucao) ? `${txt(o.descricao)}\nResolução: ${txt(o.resolucao)}` : txt(o.descricao),
    gravidade: LABELS_GRAVIDADE[o.gravidade as GravidadeOcorrencia] ?? o.gravidade, situacao: textoDaSituacao(o), os: txt(o.os) || "—", osHref: hrefDaOs(d, o.osId),
  });
  const ocorrencias = [...(d.ocorrencias ?? [])].sort((a, b) => a.data.localeCompare(b.data) || (a.criadoEm ?? "").localeCompare(b.criadoEm ?? ""));
  const inicioMes = `${mes}-01`;

  const vigenciaTexto = `${dataBR(d.pmoc.dataInicio)} a ${dataBR(d.pmoc.dataExpiracao)}`;
  const cliente = txt(d.cliente.nomeFantasia) && txt(d.cliente.nomeFantasia) !== txt(d.cliente.nome) ? `${txt(d.cliente.nomeFantasia)} (${txt(d.cliente.nome)})` : txt(d.cliente.nome);
  const expirou = d.pmoc.status === "PUBLICADO" && d.pmoc.dataExpiracao < hoje;

  return {
    nome: d.pmoc.nome, mes, mesTitulo: tituloCompetencia(mes),
    empresa: empresaNoPapel(d.empresa),
    identificacao: [
      { rotulo: "Cliente", valor: cliente || "—" },
      { rotulo: "CNPJ/CPF", valor: txt(d.cliente.cpfCnpj) ? formatarCpfCnpj(txt(d.cliente.cpfCnpj)) : "—" },
      ...camposDoLocal(d),
      { rotulo: "Plano", valor: d.pmoc.nome },
      ...campoDoRecorte(d),
      { rotulo: "Vigência", valor: expirou ? `${vigenciaTexto} (encerrada)` : vigenciaTexto },
      // DOC-82: o registro com o conselho na frente ("Paula Rezende · CREA GO-…"), como nos outros documentos
      { rotulo: "Responsável Técnico", valor: [txt(rt.nome) || "Não informado", registroRt(rt.crea)].filter(Boolean).join(" · ") },
      { rotulo: "ART nº", valor: txt(rt.artNumero) || "Não informada" },
      ...anteriores,
    ],
    vigenciaEncerrada: expirou ? `Vigência encerrada em ${dataBR(d.pmoc.dataExpiracao)}: este plano não está mais em vigor.` : null,
    numeros, resumoMes: fraseDoMes(mes, numeros),
    resumoAcumulado: fraseAcumulado(acumulado.total, dataBR(ate)),
    manutencoes,
    ocorrencias: ocorrencias.filter((o) => o.data >= inicioMes && o.data <= fim).map(linhaOcorrencia),
    ocorrenciasAbertas: ocorrencias.filter((o) => o.data < inicioMes && o.situacao !== "RESOLVIDA").map(linhaOcorrencia),
    pendenciasAnteriores,
    assinaturas: {
      rt: [
        txt(rt.nome) || "Responsável Técnico",
        ["Responsável Técnico", registroRt(rt.crea)].filter(Boolean).join(" · "),
        // Como no documento do plano (rotuloArt): o número que já começa com "ART" não ganha o prefixo de novo
        ...(txt(rt.artNumero) ? [/^art\b/i.test(txt(rt.artNumero)) ? txt(rt.artNumero) : `ART nº ${txt(rt.artNumero)}`] : []),
      ],
      estabelecimento: [responsavelDoRecorte(d), cliente].filter(Boolean).join("\n"),
      aprovacao, alteracao: aprovacao ? alteracao : null,
    },
    geradoEm: dataBR(hoje),
    nomeArquivo: nomeArquivoRelatorio(nomeComLocal(d), mes),
  };
}
