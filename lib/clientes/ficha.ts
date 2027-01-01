/**
 * A FICHA do cliente em modo consulta: o que a tela mostra de "Dados gerais", pronto para desenhar.
 *
 * Antes, clicar num cliente abria direto /editar: o formulário inteiro, com cada campo editável, para quem
 * só queria consultar o telefone ou o endereço. A ficha mostra o cadastro como texto, só com o que está
 * preenchido (campo vazio não vira linha de "—"), e "Editar" vira uma ação.
 *
 * Função pura: a página carrega o cliente (lib/clientes/ficha-server) e a tela só desenha o que sai daqui.
 */
import { etiquetasDe, perfisDoCliente } from "@/lib/clientes/perfis";
import { ROTULO_MODO_PEDIDO, modoDoCliente } from "@/lib/pedido-cliente/regra";
import { formatarCpfCnpj, formatarTelefone, LABELS_SEGMENTO } from "@/lib/utils";
import { enderecoPrincipalEmUmaLinha } from "@/lib/clientes/endereco-principal";

export interface LinhaFicha { rotulo: string; valor: string }
export interface SecaoFicha { id: string; titulo: string; linhas: LinhaFicha[] }

export interface ClienteDaFicha {
  tipoPessoa?: string | null;
  /** Frente F, item 5: país do cadastro estrangeiro e os perfis */
  pais?: string | null;
  perfilCliente?: boolean | null;
  fornecedor?: { id: string; perfilFornecedor?: boolean | null } | null;
  nome: string;
  nomeFantasia?: string | null;
  cpfCnpj?: string | null;
  codigo?: string | null;
  rg?: string | null;
  dataNascimento?: Date | string | null;
  inscricaoEstadual?: string | null;
  inscricaoMunicipal?: string | null;
  inscricaoSuframa?: string | null;
  indicadorInscricaoEstadual?: string | null;
  optanteSimples?: boolean | null;
  segmento?: string | null;
  relatorioModelo?: { nome: string } | null;
  tabelaPreco?: { nome: string; ativo?: boolean | null } | null;
  emailsFaturamento?: string[] | null;
  whatsappFaturamento?: string | null;
  exigePcAntesNf?: boolean | null;
  exigePedidoExecutar?: boolean | null;
  comprasNome?: string | null;
  comprasEmail?: string | null;
  comprasTelefone?: string | null;
  agrupaAdicionais?: boolean | null;
  observacoes?: string | null;
  /** Endereço principal (o de cobrança): campos do próprio cadastro */
  endereco?: string | null; numero?: string | null; complemento?: string | null; bairro?: string | null;
  cidade?: string | null; estado?: string | null; cep?: string | null;
}

export interface EnderecoDaFicha {
  id: string; nome: string; principal?: boolean | null;
  logradouro?: string | null; numero?: string | null; complemento?: string | null; bairro?: string | null;
  cidade?: string | null; estado?: string | null; cep?: string | null; telefone?: string | null;
}
export interface ContatoDaFicha {
  id: string; nome: string; principal?: boolean | null; cargo?: string | null;
  email?: string | null; telefone?: string | null; whatsapp?: string | null;
}

const INDICADOR_IE: Record<string, string> = { CONTRIBUINTE: "Contribuinte", ISENTO: "Isento", NAO_CONTRIBUINTE: "Não contribuinte" };
const texto = (v: string | null | undefined) => (typeof v === "string" ? v.trim() : "");

/** Coluna DATE (o dia, sem fuso) para dd/mm/aaaa */
const diaParaTela = (v: Date | string) => (v instanceof Date ? v.toISOString() : v).slice(0, 10).split("-").reverse().join("/");

/** Só as linhas com valor: a ficha não mostra campo vazio. */
function linhas(pares: [string, string | null | undefined][]): LinhaFicha[] {
  return pares.map(([rotulo, v]) => ({ rotulo, valor: texto(v) })).filter((l) => l.valor !== "");
}

/** As seções de "Dados" (Identificação, Endereço principal, Fiscal, Comercial, Cobrança) — uma seção vazia some. */
/** Na Geral igual ao Field (linha 113), o nome, o documento e o endereço já estão à vista: não se repetem nas seções */
export interface JaAVista { nomeEDocumento?: boolean; endereco?: boolean }

export function secoesDaFicha(c: ClienteDaFicha, jaAVista: JaAVista = {}): SecaoFicha[] {
  const pf = c.tipoPessoa === "FISICA";
  const estrangeira = c.tipoPessoa === "ESTRANGEIRA";
  // "Boleto único mensal" saiu da tela do cliente (decisão de 07/12): a coluna fica, a ficha não mostra
  const prefs = [
    // Pedido de compra do cliente (lib/pedido-cliente/regra): o modo, quando exige
    c.exigePcAntesNf ? `Exige pedido de compra ${ROTULO_MODO_PEDIDO[modoDoCliente(c)].toLowerCase()}` : "",
    c.agrupaAdicionais ? "Agrupa adicionais na fatura" : "",
  ].filter(Boolean).join(" · ");
  const secoes: SecaoFicha[] = [
    { id: "identificacao", titulo: "Identificação", linhas: linhas([
      ["Tipo", estrangeira ? "Estrangeira" : pf ? "Pessoa física" : "Pessoa jurídica"],
      // Tela única (22/12): as etiquetas Cliente e Fornecedor do cadastro
      // (só quando diz algo além do padrão "Cliente": com Fornecedor, ou sem a etiqueta Cliente)
      ["Etiquetas", etiquetasDe(perfisDoCliente(c)).join(", ") === "Cliente" ? "" : etiquetasDe(perfisDoCliente(c)).join(", ")],
      [estrangeira ? "Documento" : pf ? "CPF" : "CNPJ", c.cpfCnpj && !jaAVista.nomeEDocumento ? (estrangeira ? c.cpfCnpj : formatarCpfCnpj(c.cpfCnpj)) : ""],
      ["País", estrangeira ? c.pais : ""],
      [pf ? "Nome completo" : "Razão social", jaAVista.nomeEDocumento ? "" : c.nome],
      // na pessoa física, a Geral mostra o nome completo: o apelido continua aqui
      [pf ? "Apelido" : "Nome fantasia", jaAVista.nomeEDocumento && !pf ? "" : c.nomeFantasia],
      ["Código", c.codigo],
      ["RG", pf ? c.rg : ""],
      [pf ? "Data de nascimento" : "Data de abertura", c.dataNascimento ? diaParaTela(c.dataNascimento) : ""],
    ]) },
    { id: "endereco", titulo: "Endereço principal", linhas: linhas([["Endereço", jaAVista.endereco ? "" : enderecoPrincipalEmUmaLinha(c)]]) },
    { id: "fiscal", titulo: "Informações fiscais", linhas: linhas([
      ["Simples Nacional", c.optanteSimples == null ? "" : c.optanteSimples ? "Optante" : "Não optante"],
      ["Indicador de IE", c.indicadorInscricaoEstadual ? INDICADOR_IE[c.indicadorInscricaoEstadual] ?? c.indicadorInscricaoEstadual : ""],
      ["Inscrição estadual", c.inscricaoEstadual],
      ["Inscrição municipal", c.inscricaoMunicipal],
      ["Inscrição SUFRAMA", c.inscricaoSuframa],
    ]) },
    { id: "comercial", titulo: "Comercial", linhas: linhas([
      ["Segmento", c.segmento ? LABELS_SEGMENTO[c.segmento] ?? c.segmento : ""],
      // Anotação de 16/12: sem tabela vinculada a linha some (não mostra "Preços do catálogo"); sem segmento, a seção some junto
      ["Tabela de preços", c.tabelaPreco ? `${c.tabelaPreco.nome}${c.tabelaPreco.ativo === false ? " (inativa: valem os preços do catálogo)" : ""}` : ""],
      // Sem modelo escolhido, a linha some: vale o do tipo de OS ou o padrão da empresa
      ["Modelo de relatório", c.relatorioModelo?.nome],
    ]) },
    { id: "cobranca", titulo: "Cobrança e faturamento", linhas: linhas([
      ["E-mails de cobrança", (c.emailsFaturamento ?? []).map(texto).filter(Boolean).join(", ")],
      ["WhatsApp de cobrança", c.whatsappFaturamento ? formatarTelefone(c.whatsappFaturamento) : ""],
      ["Preferências", prefs],
      // o contato de compras só vale quando o cliente exige o pedido
      ["Contato de compras", c.exigePcAntesNf ? [texto(c.comprasNome), texto(c.comprasEmail), c.comprasTelefone ? formatarTelefone(c.comprasTelefone) : ""].filter(Boolean).join(" · ") : ""],
    ]) },
  ];
  return secoes.filter((s) => s.linhas.length > 0);
}

/** O título da ficha no papel e o nome do arquivo */
export function tituloDaFicha(c: Pick<ClienteDaFicha, "perfilCliente" | "fornecedor">): string {
  const p = perfisDoCliente(c);
  return p.fornecedor && !p.cliente ? "Ficha do fornecedor" : "Ficha do cliente";
}

/** "Rua das Flores, 120 — sala 3 · Centro · São Paulo/SP · CEP 01000-000" (só o que existe) */
export function enderecoEmUmaLinha(u: EnderecoDaFicha): string {
  const rua = [texto(u.logradouro), texto(u.numero)].filter(Boolean).join(", ");
  const comp = texto(u.complemento);
  const cidade = [texto(u.cidade), texto(u.estado)].filter(Boolean).join("/");
  const cep = texto(u.cep);
  return [rua + (comp ? ` — ${comp}` : ""), texto(u.bairro), cidade, cep ? `CEP ${cep}` : ""].filter(Boolean).join(" · ");
}

/** Principal primeiro, depois pelo nome ("Unidade 2" antes de "Unidade 10"). */
export function emOrdem<T extends { principal?: boolean | null; nome: string }>(xs: T[]): T[] {
  return [...xs].sort((a, b) => Number(!!b.principal) - Number(!!a.principal) || a.nome.localeCompare(b.nome, "pt-BR", { numeric: true }));
}

/** Os meios de contato de uma pessoa, na ordem em que se usa: telefone, WhatsApp, e-mail. */
export function meiosDoContato(c: ContatoDaFicha): string[] {
  const tel = texto(c.telefone), zap = texto(c.whatsapp), mail = texto(c.email);
  return [tel ? formatarTelefone(tel) : "", zap && zap !== tel ? `WhatsApp ${formatarTelefone(zap)}` : "", mail].filter(Boolean);
}
