/**
 * O Histórico do cadastro do cliente, como no Field: quem mudou o quê, de e para. Cada gravação do cadastro (criar,
 * editar, trocar a imagem, inativar, reativar) vira um registro em `cliente_alteracoes`, com a lista do que mudou.
 * Só leitura na tela: vem do que foi gravado.
 */
import { formatarDocumento } from "@/lib/documento";

// IN-20: na tela o cliente se inativa e se reativa; os códigos gravados em cliente_alteracoes ficam como estão
export type AcaoCliente = "CRIADO" | "ATUALIZADO" | "ARQUIVADO" | "DESARQUIVADO" | "JUNTADO" | "JUNTADO_A_OUTRO";

export interface AlteracaoCampo {
  campo: string;
  rotulo: string;
  de: string | null;
  para: string | null;
}

/** Os campos do cadastro que entram no histórico, com o rótulo da tela */
export const CAMPOS_DO_HISTORICO: Record<string, string> = {
  tipoPessoa: "Tipo de pessoa",
  nome: "Nome",
  nomeFantasia: "Nome fantasia",
  cpfCnpj: "CPF/CNPJ",
  codigo: "Código",
  rg: "RG",
  dataNascimento: "Data de nascimento ou de abertura",
  inscricaoEstadual: "Inscrição estadual",
  inscricaoMunicipal: "Inscrição municipal",
  segmento: "Segmento",
  /** O nome do modelo (a gravação troca o código pelo nome) */
  relatorioModelo: "Modelo de relatório",
  email: "E-mail",
  telefone: "Telefone",
  celular: "Celular",
  contato: "Contato",
  cep: "CEP",
  endereco: "Endereço",
  numero: "Número",
  complemento: "Complemento",
  bairro: "Bairro",
  cidade: "Cidade",
  estado: "Estado",
  observacoes: "Observações",
  etiquetas: "Etiquetas",
  marcadores: "Marcadores",
  emailsFaturamento: "E-mails de cobrança",
  whatsappFaturamento: "WhatsApp de cobrança",
  condicaoPagamento: "Condição de pagamento",
  comprasNome: "Compras: nome",
  comprasEmail: "Compras: e-mail",
  comprasTelefone: "Compras: telefone",
  logo: "Foto",
  ativo: "Situação",
  // Tela única (22/12): as etiquetas do cadastro
  perfilCliente: "Etiqueta Cliente",
  perfilFornecedor: "Etiqueta Fornecedor",
};

const TIPO_PESSOA: Record<string, string> = { FISICA: "Pessoa física", JURIDICA: "Pessoa jurídica" };

/** O valor como texto da tela: vazio vira null; a foto mostra só que mudou; a situação, Ativo ou Inativo */
export function textoDoValor(campo: string, v: unknown): string | null {
  if (v === null || v === undefined) return null;
  if (campo === "ativo") return v ? "Ativo" : "Inativo";
  if (campo === "perfilCliente" || campo === "perfilFornecedor") return v ? "Marcada" : "Desmarcada";
  if (campo === "logo") return typeof v === "string" && v.trim() ? "Imagem do cliente" : null;
  if (campo === "tipoPessoa") return TIPO_PESSOA[String(v)] ?? String(v);
  // Coluna DATE: o dia, sem fuso
  if (campo === "dataNascimento") return (v instanceof Date ? v.toISOString() : String(v)).slice(0, 10).split("-").reverse().join("/");
  if (Array.isArray(v)) return v.length ? v.map(String).join(", ") : null;
  if (typeof v === "boolean") return v ? "Sim" : "Não";
  // CPF e CNPJ com a pontuação: gravar o mesmo número com a máscara não é uma mudança
  if (campo === "cpfCnpj") return formatarDocumento(String(v).trim()) || null;
  const s = String(v).trim();
  return s ? s : null;
}

/** O que mudou entre o antes e o depois, só nos campos do histórico, na ordem da tela */
export function diferencasDoCliente(antes: Record<string, unknown> | null, depois: Record<string, unknown>): AlteracaoCampo[] {
  const lista: AlteracaoCampo[] = [];
  for (const [campo, rotulo] of Object.entries(CAMPOS_DO_HISTORICO)) {
    if (!(campo in depois)) continue;
    const de = antes ? textoDoValor(campo, antes[campo]) : null;
    const para = textoDoValor(campo, depois[campo]);
    // A foto: trocar uma imagem por outra também é mudança (o texto é o mesmo, o conteúdo não)
    const mudou = campo === "logo" ? (antes?.[campo] ?? null) !== (depois[campo] ?? null) : de !== para;
    if (mudou) lista.push({ campo, rotulo, de, para });
  }
  return lista;
}

/** A frase do cartão, como no Field: "Elano Lau atualizou o cliente", "Cliente criado por Elano Lau" */
export function fraseDaAlteracao(acao: AcaoCliente, quem: string | null, alvo = "cliente"): string {
  const Alvo = alvo[0].toUpperCase() + alvo.slice(1);
  const q = quem?.trim() || null;
  switch (acao) {
    case "CRIADO": return q ? `${Alvo} criado por ${q}` : `${Alvo} criado`;
    case "ARQUIVADO": return q ? `${q} inativou o ${alvo}` : `${Alvo} inativado`;
    case "DESARQUIVADO": return q ? `${q} reativou o ${alvo}` : `${Alvo} reativado`;
    // Juntar dois cadastros (lib/clientes/juntar-server): o que fica e o que saiu
    case "JUNTADO": return q ? `${q} juntou outro cadastro a este` : "Outro cadastro juntado a este";
    case "JUNTADO_A_OUTRO": return q ? `${q} juntou este cadastro a outro` : "Cadastro juntado a outro";
    default: return q ? `${q} atualizou o ${alvo}` : `${Alvo} atualizado`;
  }
}
