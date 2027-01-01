/**
 * O FECHAMENTO DO MÊS para o contador, a parte pura: a conferência do que falta antes de mandar o pacote (o aviso que a
 * tela mostra e o LEIA-ME repete) e os nomes dos arquivos das pastas novas (extrato por conta e comprovantes).
 *
 * O pacote do mês (lib/contador/pacote) leva as notas, a DRE e as contas; o fechamento completa com as contas pagas e
 * recebidas no mês (pela data da baixa), o extrato de cada conta financeira e os comprovantes dos pagamentos e os
 * anexos das contas baixadas no mês. A conferência não impede nada: diz o que vai faltar, e onde arrumar.
 */

import { URL_RECEITAS_SEM_NFSE } from "@/lib/financeiro/receitas-sem-nfse";

export interface ContagensFechamento {
  /** O mês ainda não terminou (o de hoje) */
  mesAberto: boolean;
  /** Despesas pagas no mês sem comprovante no pagamento e sem anexo na conta */
  pagasSemComprovante: number;
  /** Contas pagas ou recebidas no mês sem categoria (a DRE não as põe no lugar) */
  semCategoria: number;
  /** NFS-e do mês que não terminaram: rejeitadas, interrompidas ou ainda na prefeitura */
  nfseComProblema: number;
  /** NF-e de produto do mês que não terminaram: rejeitadas, denegadas ou ainda na SEFAZ */
  nfeComProblema: number;
  /** Notas emitidas em homologação no mês (teste, sem valor fiscal): não vão no pacote */
  emHomologacao: number;
  /** Notas de mês anterior canceladas neste: o contador já tem a nota, e agora recebe o cancelamento */
  canceladasDepois: number;
  /** Faturas do mês liberadas e ainda sem NFS-e: a receita entra na DRE sem nota no pacote */
  faturasSemNota: number;
  /** Mensalidades do mês recebidas antes do faturamento, de contrato com NFS-e automática: a rotina não emite a nota */
  mensalidadesSemNota: number;
  /** Mensalidades do mês previstas e ainda sem fatura, de contrato que se fatura à mão */
  mensalidadesAFaturar: number;
  /** O pacote do mês foi enviado e, depois, o mês foi reaberto: o contador tem os arquivos de antes */
  enviadoAntesDeReabrir: boolean;
  /** Faturas do mês com a nota emitida fora do Frivo (só o número registrado): o arquivo dela não vai no pacote */
  notaForaDoFrivo: number;
  /** Notas recebidas no mês sem o XML guardado */
  recebidasSemXml: number;
  /** Movimentos do mês ainda não conciliados, nas contas que já usam a conciliação com o banco */
  naoConciliados: number;
  /** Contas financeiras ativas sem a data do saldo inicial (o extrato delas não tem de onde partir) */
  contasSemSaldoInicial: number;
}

export interface AvisoFechamento {
  id: keyof ContagensFechamento;
  texto: string;
  /** Onde arrumar (as telas do financeiro, que o contador também abre, só para ver) */
  href: string;
}

/** A lista das NF-e de produto */
const LINK_NFE = "/financeiro/notas-fiscais?tipo=nfe";

const plural = (n: number, um: string, varios: string) => (n === 1 ? um : `${n} ${varios}`);

/** O que falta, na ordem de importância. Vazio = nada a conferir */
export function avisosDoFechamento(c: ContagensFechamento, mes: string): AvisoFechamento[] {
  const a: AvisoFechamento[] = [];
  if (c.mesAberto) a.push({ id: "mesAberto", texto: "O mês ainda não terminou: o que for lançado até o fim só entra se baixar de novo.", href: `/financeiro/extrato?de=${mes}-01` });
  if (c.enviadoAntesDeReabrir) a.push({ id: "enviadoAntesDeReabrir", texto: "O mês foi reaberto depois do último envio ao contador: envie o pacote de novo.", href: `/financeiro/fechamento?mes=${mes}` });
  if (c.faturasSemNota) a.push({ id: "faturasSemNota", texto: `${plural(c.faturasSemNota, "Uma fatura", "faturas")} do mês sem NFS-e: a receita entra na DRE sem nota no pacote.`, href: URL_RECEITAS_SEM_NFSE });
  if (c.mensalidadesSemNota) a.push({ id: "mensalidadesSemNota", texto: `${plural(c.mensalidadesSemNota, "Uma mensalidade recebida", "mensalidades recebidas")} antes do faturamento, sem NFS-e: a nota automática do contrato não saiu.`, href: `/financeiro/faturamento-contratos?mes=${mes}` });
  if (c.mensalidadesAFaturar) a.push({ id: "mensalidadesAFaturar", texto: `${plural(c.mensalidadesAFaturar, "Uma mensalidade de contrato", "mensalidades de contrato")} do mês sem fatura.`, href: `/financeiro/faturar?competencia=${mes}` });
  if (c.nfseComProblema) a.push({ id: "nfseComProblema", texto: `${plural(c.nfseComProblema, "Uma NFS-e", "NFS-e")} do mês sem autorização (rejeitada, interrompida ou na prefeitura): não ${c.nfseComProblema === 1 ? "entra" : "entram"} no pacote.`, href: "/financeiro/notas-fiscais" });
  if (c.nfeComProblema) a.push({ id: "nfeComProblema", texto: `${plural(c.nfeComProblema, "Uma NF-e", "NF-e")} do mês sem autorização (rejeitada, denegada ou na SEFAZ): não ${c.nfeComProblema === 1 ? "entra" : "entram"} no pacote.`, href: LINK_NFE });
  if (c.emHomologacao) a.push({ id: "emHomologacao", texto: `${plural(c.emHomologacao, "Uma nota emitida", "notas emitidas")} em homologação, sem valor fiscal: não ${c.emHomologacao === 1 ? "entra" : "entram"} no pacote.`, href: "/financeiro/notas-fiscais" });
  if (c.canceladasDepois) a.push({ id: "canceladasDepois", texto: `${plural(c.canceladasDepois, "Uma nota de mês anterior foi cancelada", "notas de meses anteriores foram canceladas")} neste mês: ${c.canceladasDepois === 1 ? "vai" : "vão"} na pasta canceladas-no-mes.`, href: "/financeiro/notas-fiscais" });
  if (c.notaForaDoFrivo) a.push({ id: "notaForaDoFrivo", texto: `${plural(c.notaForaDoFrivo, "Uma fatura", "faturas")} com nota emitida fora do Frivo: envie o arquivo à parte.`, href: "/financeiro/faturas" });
  if (c.pagasSemComprovante) a.push({ id: "pagasSemComprovante", texto: `${plural(c.pagasSemComprovante, "Uma despesa paga", "despesas pagas")} sem comprovante nem anexo.`, href: "/financeiro/contas-pagar" });
  if (c.semCategoria) a.push({ id: "semCategoria", texto: `${plural(c.semCategoria, "Uma conta baixada", "contas baixadas")} sem categoria: ${c.semCategoria === 1 ? "fica" : "ficam"} fora do lugar na DRE.`, href: "/financeiro/extrato" });
  if (c.recebidasSemXml) a.push({ id: "recebidasSemXml", texto: `${plural(c.recebidasSemXml, "Uma nota recebida", "notas recebidas")} sem o XML.`, href: "/financeiro/notas-recebidas" });
  if (c.naoConciliados) a.push({ id: "naoConciliados", texto: `${plural(c.naoConciliados, "Um movimento", "movimentos")} do mês sem conciliar com o extrato do banco.`, href: "/financeiro/extrato" });
  if (c.contasSemSaldoInicial) a.push({ id: "contasSemSaldoInicial", texto: `${plural(c.contasSemSaldoInicial, "Uma conta financeira", "contas financeiras")} sem a data do saldo inicial: o extrato ${c.contasSemSaldoInicial === 1 ? "dela" : "delas"} não fecha com o banco.`, href: "/financeiro/contas-financeiras" });
  return a;
}

/** "Itaú PJ" → "itau-pj" (o nome do arquivo do extrato de cada conta) */
export function nomeDeArquivo(s: string | null | undefined, padrao = "sem-nome"): string {
  const t = (s ?? "")
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "")
    .slice(0, 60).replace(/-+$/, "");
  return t || padrao;
}

/** A extensão do arquivo pelo tipo (o comprovante e o anexo guardam o MIME lido dos bytes) */
export function extensaoDoTipo(tipo: string | null | undefined): string {
  const t = (tipo ?? "").toLowerCase();
  if (t === "application/pdf") return "pdf";
  if (t === "image/jpeg" || t === "image/jpg") return "jpg";
  if (t === "image/png") return "png";
  if (t === "image/webp") return "webp";
  if (t === "image/gif") return "gif";
  if (t === "text/xml" || t === "application/xml") return "xml";
  return "bin";
}

/** O nome do comprovante: "2026-11-05-refrigeracao-sul-compra-de-gas.pdf" (dia da baixa, pessoa, descrição) */
export function nomeDoComprovante(o: { dia: string; pessoa?: string | null; descricao?: string | null; tipo: string | null; sufixo?: string }): string {
  const partes = [o.dia, nomeDeArquivo(o.pessoa, "sem-pessoa"), nomeDeArquivo(o.descricao, "sem-descricao")];
  if (o.sufixo) partes.push(nomeDeArquivo(o.sufixo));
  return `${partes.join("-")}.${extensaoDoTipo(o.tipo)}`;
}
