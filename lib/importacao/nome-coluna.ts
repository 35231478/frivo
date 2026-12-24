/**
 * O nome da coluna do modelo como a pessoa lê na janela ("cnpj_cpf" → "CNPJ/CPF", "numero_serie" → "Número de série").
 * Só o texto da tela: o cabeçalho do arquivo não muda, e o motor aceita os dois jeitos de escrever.
 */
const INTEIROS: Record<string, string> = {
  cnpj_cpf: "CNPJ/CPF", numero_serie: "Número de série", codigo_lc116: "Código da LC 116", art_numero: "Número da ART",
  tipos_os: "Tipos de OS", tabela_preco: "Tabela de preços", tipo_pessoa: "Tipo de pessoa", id_sistema: "Identificador do Frivo (id_sistema)",
};
const PALAVRAS: Record<string, string> = {
  endereco: "endereço", observacoes: "observações", observacao: "observação", numero: "número", inscricao: "inscrição", situacao: "situação",
  codigo: "código", descricao: "descrição", patrimonio: "patrimônio", tensao: "tensão", minimo: "mínimo", maximo: "máximo", padrao: "padrão",
  unitario: "unitário", tributavel: "tributável", unitaria: "unitária", servico: "serviço", servicos: "serviços", funcao: "função", combustivel: "combustível",
  responsavel: "responsável", inicio: "início", geracao: "geração", competencia: "competência", referencia: "referência", ultimo: "último",
  expiracao: "expiração", agencia: "agência", aliquota: "alíquota", email: "e-mail", cpf: "CPF", cnpj: "CNPJ", cep: "CEP", crea: "CREA", rt: "RT",
  iss: "ISS", ncm: "NCM", cest: "CEST", ean: "EAN", sku: "SKU", nsu: "NSU", os: "OS", whatsapp: "WhatsApp",
};

export function nomeDaColuna(titulo: string): string {
  if (INTEIROS[titulo]) return INTEIROS[titulo];
  const t = titulo.split("_").map((p) => PALAVRAS[p] ?? p).join(" ");
  return t[0].toUpperCase() + t.slice(1);
}

/** "cnpj_cpf: obrigatório." → "CNPJ/CPF: obrigatório." (só o começo da mensagem, quando é uma coluna do modelo) */
export function mensagemDaLinha(msg: string, titulos: readonly string[]): string {
  const m = /^([a-z0-9_]+):/.exec(msg);
  return m && titulos.includes(m[1]) ? nomeDaColuna(m[1]) + msg.slice(m[1].length) : msg;
}
