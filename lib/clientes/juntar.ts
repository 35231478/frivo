/**
 * JUNTAR DOIS CADASTROS: o que passa para o que fica. Regras puras (a gravação está em juntar-server.ts).
 * Nada é apagado: o outro cadastro continua, inativo e vazio, com o rastro nos dois; quem quiser exclui depois.
 * O dado que falta em quem fica vem do outro; o que é diferente nos dois fica como está em quem fica, e o do outro vai
 * escrito no histórico.
 */
import { digitos, formatarDocumento } from "@/lib/documento";

/** Um movimento da prévia: "ordens de serviço: 12" */
export interface Movimento { id: string; rotulo: string; n: number }
export interface CampoJuntado { campo: string; rotulo: string; valor: string }
export interface CampoDiferente { campo: string; rotulo: string; fica: string; sai: string }
export interface PreviaJuncao {
  fica: { chave: string; nome: string }; sai: { chave: string; nome: string };
  movimentos: Movimento[]; completados: CampoJuntado[]; diferentes: CampoDiferente[]; avisos: string[];
}

export const MSG_DOCUMENTOS_DIFERENTES = "CPF/CNPJ diferentes: são cadastros de pessoas ou empresas distintas. Matriz e filial ficam separadas.";
export const MSG_MESMO_CADASTRO = "Escolha dois cadastros diferentes.";
export const MSG_CLIENTE_FICA = "Entre um cliente e um cadastro só de fornecedor, fica o de cliente.";

/** Dois CPF/CNPJ preenchidos e diferentes: não se juntam */
export const documentosDiferentes = (a: string | null | undefined, b: string | null | undefined) => {
  const x = digitos(a) || (a ?? "").trim(), y = digitos(b) || (b ?? "").trim();
  return !!x && !!y && x !== y;
};

/** Os campos que passam de um para o outro, com o rótulo da tela. O endereço vai inteiro ou não vai. */
export const CAMPOS_A_COMPLETAR: Record<string, string> = {
  nomeFantasia: "Nome fantasia", razaoSocial: "Razão social", cpfCnpj: "CPF/CNPJ", codigo: "Código", rg: "RG", dataNascimento: "Data de nascimento ou de abertura",
  inscricaoEstadual: "Inscrição estadual", indicadorInscricaoEstadual: "Contribuinte de ICMS", inscricaoMunicipal: "Inscrição municipal", inscricaoSuframa: "Inscrição Suframa",
  email: "E-mail", telefone: "Telefone", celular: "Celular", contato: "Contato", logo: "Foto", segmento: "Segmento", origem: "Origem", pais: "País",
  condicaoPagamento: "Condição de pagamento", whatsappFaturamento: "WhatsApp de cobrança", comprasNome: "Compras: nome", comprasEmail: "Compras: e-mail", comprasTelefone: "Compras: telefone",
  tabelaPrecoId: "Tabela de preço", responsavelTecnicoId: "Responsável técnico", relatorioModeloId: "Modelo de relatório",
};
export const CAMPOS_DO_ENDERECO = ["cep", "endereco", "numero", "complemento", "bairro", "cidade", "estado", "codigoIbge"] as const;
/** Campos que guardam um id: a tela diz só que mudou, sem o código */
const SEM_VALOR_NA_TELA: Record<string, string> = { logo: "Imagem", tabelaPrecoId: "A do outro cadastro", responsavelTecnicoId: "O do outro cadastro", relatorioModeloId: "O do outro cadastro" };

type Registro = Record<string, unknown>;
const vazio = (v: unknown) => v === null || v === undefined || (typeof v === "string" && !v.trim()) || (Array.isArray(v) && !v.length);
const texto = (campo: string, v: unknown) => SEM_VALOR_NA_TELA[campo] ?? (v instanceof Date ? v.toISOString().slice(0, 10).split("-").reverse().join("/") : String(v).trim());
const comparavel = (campo: string, v: unknown) => {
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  const s = String(v).trim().toLowerCase();
  return /telefone|celular|whatsapp|cpfCnpj|cep/i.test(campo) ? digitos(s) || s : s;
};
const enderecoEmTexto = (r: Registro) => [r.endereco, r.numero, r.bairro, r.cidade, r.estado, r.cep].filter((v) => !vazio(v)).join(", ");

/** O que gravar em quem fica, o que foi completado e o que é diferente nos dois */
export function camposDaJuncao(fica: Registro, sai: Registro): { dados: Registro; completados: CampoJuntado[]; diferentes: CampoDiferente[] } {
  const dados: Registro = {}, completados: CampoJuntado[] = [], diferentes: CampoDiferente[] = [];
  for (const [campo, rotulo] of Object.entries(CAMPOS_A_COMPLETAR)) {
    if (!(campo in fica) || vazio(sai[campo])) continue;
    if (vazio(fica[campo])) { dados[campo] = sai[campo]; completados.push({ campo, rotulo, valor: campo === "cpfCnpj" ? formatarDocumento(String(sai[campo])) : texto(campo, sai[campo]) }); }
    else if (campo !== "logo" && comparavel(campo, fica[campo]) !== comparavel(campo, sai[campo])) diferentes.push({ campo, rotulo, fica: texto(campo, fica[campo]), sai: texto(campo, sai[campo]) });
  }
  if (!vazio(sai.nome) && comparavel("nome", fica.nome) !== comparavel("nome", sai.nome)) diferentes.unshift({ campo: "nome", rotulo: "Nome", fica: texto("nome", fica.nome), sai: texto("nome", sai.nome) });
  const temEndereco = (r: Registro) => [r.cep, r.endereco, r.cidade].some((v) => !vazio(v));
  if ("cep" in fica && temEndereco(sai)) {
    if (!temEndereco(fica)) { for (const c of CAMPOS_DO_ENDERECO) dados[c] = sai[c] ?? null; completados.push({ campo: "endereco", rotulo: "Endereço", valor: enderecoEmTexto(sai) }); }
    else if (enderecoEmTexto(fica).toLowerCase() !== enderecoEmTexto(sai).toLowerCase()) diferentes.push({ campo: "endereco", rotulo: "Endereço", fica: enderecoEmTexto(fica), sai: enderecoEmTexto(sai) });
  }
  // Quem não tinha documento passa a ser do tipo do documento que recebeu
  if (dados.cpfCnpj) {
    const n = digitos(String(dados.cpfCnpj)).length;
    dados.tipoPessoa = sai.tipoPessoa ?? (n === 11 ? "FISICA" : n === 14 ? "JURIDICA" : "ESTRANGEIRA");
  }
  // Observações: as duas ficam
  if (!vazio(sai.observacoes) && comparavel("observacoes", sai.observacoes) !== comparavel("observacoes", fica.observacoes ?? "")) {
    dados.observacoes = [fica.observacoes, sai.observacoes].filter((v) => !vazio(v)).join("\n");
    completados.push({ campo: "observacoes", rotulo: "Observações", valor: String(sai.observacoes).trim() });
  }
  for (const [campo, rotulo] of [["emailsFaturamento", "E-mails de cobrança"], ["emailsCopia", "E-mails em cópia"]] as const) {
    const tem = (fica[campo] ?? []) as string[], outros = (sai[campo] ?? []) as string[];
    const novos = outros.filter((e) => !tem.some((x) => x.trim().toLowerCase() === e.trim().toLowerCase()));
    if (novos.length) { dados[campo] = [...tem, ...novos]; completados.push({ campo, rotulo, valor: novos.join(", ") }); }
  }
  return { dados, completados, diferentes };
}

/** O local que chega com o nome de um que já existe leva o cadastro de origem no nome: dois "Matriz" não se distinguem */
export function nomeDoLocalJuntado(nome: string, existentes: readonly string[], origem: string): string {
  const igual = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
  if (!existentes.some((x) => igual(x, nome))) return nome;
  let novo = `${nome.trim()} (${origem.trim()})`;
  for (let i = 2; existentes.some((x) => igual(x, novo)); i++) novo = `${nome.trim()} (${origem.trim()} ${i})`;
  return novo;
}
