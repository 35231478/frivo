import type { Tabela } from "@/lib/folha/planilha";
import { ErroNfe, lerNfe, mesmaRaizCnpj, TAMANHO_MAX_XML, type NotaNfe } from "@/lib/compras/nfe";

/**
 * Importar clientes pelo XML das notas (paridade com o Conta Azul): o DESTINATÁRIO de cada NF-e de venda vira uma linha
 * da importação de clientes (as mesmas colunas da planilha). A partir daí é o motor de sempre (lib/importacao/motor):
 * prévia sem gravar, CNPJ/CPF como chave (cliente que já existe é atualizado só nas células preenchidas, nunca
 * apagado), lote com desfazer em Implantação › Importações. Regras puras; a rota só junta os arquivos.
 *
 *  - A nota precisa ser da empresa (o emitente com a mesma raiz de CNPJ): a NF de compra traz a própria empresa como
 *    destinatária, e o emitente dela é fornecedor, não cliente.
 *  - Sem destinatário com CNPJ/CPF (consumidor não identificado, exterior), ou com a própria empresa de destinatária
 *    (transferência entre matriz e filial): fica de fora, com o motivo.
 *  - O mesmo cliente em várias notas vira UMA linha, com os dados da nota mais recente.
 */
export const MAX_ARQUIVOS_XML = 500;

/** As colunas da planilha de clientes que o XML preenche (lib/importacao/entidades › clientes) */
export const COLUNAS_XML = ["nome", "cnpj_cpf", "inscricao_estadual", "email", "telefone", "cep", "endereco", "numero", "complemento", "bairro", "cidade", "estado"] as const;

export interface XmlRecusado { arquivo: string; motivo: string }
export interface ArquivoXml { nome: string; texto: string }

export const ehArquivoXml = (nome: string, tipo?: string) => /\.xml$/i.test(nome) || /(^|\/)xml$/i.test(tipo ?? "") || /\+xml$/i.test(tipo ?? "");

const cepOuNada = (cep: string | null | undefined) => (cep && /^\d{8}$/.test(cep) ? cep.replace(/(\d{5})(\d{3})/, "$1-$2") : "");
/** IE "ISENTO" (e vazia) não é inscrição: fica em branco */
const ie = (v: string | null | undefined) => (v && /\d/.test(v) ? v : "");

function linhaDoDestinatario(n: NotaNfe): string[] {
  const d = n.destinatario;
  const e = d.endereco;
  const v: Record<(typeof COLUNAS_XML)[number], string> = {
    nome: d.nome ?? "", cnpj_cpf: d.documento ?? "", inscricao_estadual: ie(d.ie), email: (d.email ?? "").split(/[;,\s]+/)[0] ?? "",
    telefone: d.telefone ?? "", cep: cepOuNada(e?.cep), endereco: e?.logradouro ?? "", numero: e?.numero ?? "", complemento: e?.complemento ?? "",
    bairro: e?.bairro ?? "", cidade: e?.cidade ?? "", estado: e?.uf ?? "",
  };
  return COLUNAS_XML.map((c) => v[c]);
}

/**
 * Os XML viram a tabela da importação de clientes (cabeçalho + uma linha por cliente) e a lista do que ficou de fora.
 * `cnpjEmpresa`: o CNPJ da empresa da sessão (a nota tem de ser emitida por ela); sem ele, não confere.
 */
export function tabelaDosXml(arquivos: ArquivoXml[], cnpjEmpresa: string | null | undefined): { tabela: Tabela; recusados: XmlRecusado[]; notas: number } {
  const recusados: XmlRecusado[] = [];
  const porDocumento = new Map<string, NotaNfe>();
  const chaves = new Set<string>();
  let notas = 0;
  // Só confere com um CNPJ de verdade (14 dígitos): sem ele, não há como dizer de quem é a nota
  const conferir = (cnpjEmpresa ?? "").replace(/\D/g, "").length === 14;
  for (const a of arquivos) {
    if (Buffer.byteLength(a.texto, "utf8") > TAMANHO_MAX_XML) { recusados.push({ arquivo: a.nome, motivo: "Arquivo grande demais para uma NF-e (máx. 2 MB)." }); continue; }
    let n: NotaNfe;
    try { n = lerNfe(a.texto); } catch (e) {
      recusados.push({ arquivo: a.nome, motivo: e instanceof ErroNfe ? e.message : "Não foi possível ler este XML. Tente de novo." });
      continue;
    }
    if (chaves.has(n.chave)) { recusados.push({ arquivo: a.nome, motivo: "A mesma nota já está em outro arquivo." }); continue; }
    chaves.add(n.chave);
    if (conferir && !mesmaRaizCnpj(n.emitente.cnpj, cnpjEmpresa)) {
      const compra = !!n.destinatario.documento && mesmaRaizCnpj(n.destinatario.documento, cnpjEmpresa);
      recusados.push({ arquivo: a.nome, motivo: compra ? "Nota de compra (a empresa é a destinatária): o emitente é fornecedor, não cliente." : "A nota não foi emitida pela empresa (o CNPJ do emitente é de outra)." });
      continue;
    }
    const doc = n.destinatario.documento;
    if (!doc || !(doc.length === 11 || doc.length === 14)) { recusados.push({ arquivo: a.nome, motivo: "Nota sem destinatário com CNPJ ou CPF (consumidor não identificado ou exterior)." }); continue; }
    if (conferir && mesmaRaizCnpj(doc, cnpjEmpresa)) { recusados.push({ arquivo: a.nome, motivo: "Nota para a própria empresa (transferência entre matriz e filial): não é cliente." }); continue; }
    notas++;
    const atual = porDocumento.get(doc);
    if (!atual || n.dataEmissao > atual.dataEmissao) porDocumento.set(doc, n);
  }
  const linhas = [...porDocumento.values()].sort((x, y) => (x.destinatario.nome ?? "").localeCompare(y.destinatario.nome ?? "", "pt-BR")).map(linhaDoDestinatario);
  return { tabela: [[...COLUNAS_XML], ...linhas], recusados, notas };
}
