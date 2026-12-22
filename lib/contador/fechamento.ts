/**
 * O FECHAMENTO DO MÊS para o contador, a parte pura: a conferência do que falta antes de mandar o pacote (o aviso que a
 * tela mostra e o LEIA-ME repete) e os nomes dos arquivos das pastas novas (extrato por conta e comprovantes).
 *
 * O pacote do mês (lib/contador/pacote) leva as notas, a DRE e as contas; o fechamento completa com as contas pagas e
 * recebidas no mês (pela data da baixa), o extrato de cada conta financeira e os comprovantes dos pagamentos e os
 * anexos das contas baixadas no mês. A conferência não impede nada: diz o que vai faltar, e onde arrumar.
 */

export interface ContagensFechamento {
  /** O mês ainda não terminou (o de hoje) */
  mesAberto: boolean;
  /** Despesas pagas no mês sem comprovante no pagamento e sem anexo na conta */
  pagasSemComprovante: number;
  /** Contas pagas ou recebidas no mês sem categoria (a DRE não as põe no lugar) */
  semCategoria: number;
  /** NFS-e do mês que não terminaram: rejeitadas, interrompidas ou ainda na prefeitura */
  nfseComProblema: number;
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

const plural = (n: number, um: string, varios: string) => (n === 1 ? um : `${n} ${varios}`);

/** O que falta, na ordem de importância. Vazio = nada a conferir */
export function avisosDoFechamento(c: ContagensFechamento, mes: string): AvisoFechamento[] {
  const a: AvisoFechamento[] = [];
  if (c.mesAberto) a.push({ id: "mesAberto", texto: "O mês ainda não terminou: o que for lançado até o fim só entra se baixar de novo.", href: `/financeiro/extrato?de=${mes}-01` });
  if (c.nfseComProblema) a.push({ id: "nfseComProblema", texto: `${plural(c.nfseComProblema, "Uma NFS-e", "NFS-e")} do mês sem autorização (rejeitada, interrompida ou na prefeitura): não ${c.nfseComProblema === 1 ? "entra" : "entram"} no pacote.`, href: "/financeiro/notas-fiscais" });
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
