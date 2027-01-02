"use client";

import { useFaixaDeAbas } from "@/components/ui/aba-ativa-visivel";
import { useState, useEffect, useRef } from "react";
import { confirmar, toast } from "@/components/ui/avisos";
import { gravarConferindoMudanca } from "@/lib/ao-mesmo-tempo/gravar";
import { useForm, type Resolver } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { clienteSchema, CODIGO_CADASTRO_MAX, NOME_CLIENTE_MAX, type ClienteInput } from "@/lib/validations";
import { ehPessoaFisica, nomesAoTrocarTipo, nomesNoFormulario, nomesParaGravar } from "@/lib/clientes/nomes-formulario";
import { SecaoCadastro } from "@/components/clientes/secao-cadastro";
import { InputData } from "@/components/ui/input-data";
import { Button } from "@/components/ui/button";
import { AvisosImpacto } from "@/components/ui/inativar-registro";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { enderecoDoCep } from "@/lib/cep";
import { CampoNumero } from "@/components/ui/campo-numero";
import { AvisosDaConsulta } from "@/components/clientes/avisos-consulta";
import { avisoDaSituacao, mudancasDaConsulta, type MudancasDaConsulta } from "@/lib/clientes/consulta-cnpj";
import { cnpjValido, formatarDocumento } from "@/lib/documento";
import { tipoDoDocumento } from "@/lib/clientes/fornecedor-valores";
import { CampoCep } from "@/components/ui/campo-cep";
import { CampoMunicipio } from "@/components/municipios/campo-municipio";
import { enderecoDaConsulta, temEndereco, CAMPOS_ENDERECO, PERGUNTA_LOCAL_PRINCIPAL, perguntarAtualizarLocal } from "@/lib/clientes/endereco-principal";
import { etiquetasDoTopo, itensDoNovo, sinaisDoCliente, type LadoAPagar, veFinanceiroDoCliente } from "@/lib/clientes/cabecalho";
import type { VisitaDoCliente } from "@/lib/clientes/visitas-cabecalho";
import { CabecalhoCliente, subtituloDoCliente } from "@/components/clientes/cabecalho-cliente";
import { ConversasWhatsappCliente, type ConversaDoCliente } from "@/components/clientes/conversas-whatsapp";
import { PhoneInput } from "@/components/ui/phone-input";
import { WhatsAppInput } from "@/components/ui/whatsapp-input";
import { EmailsInput } from "@/components/ui/emails-input";
import { FormField, FormGrid, FormSection } from "@/components/ui/form-field";
import { ErrosDoFormulario, ResumoDeErros, useErrosDoFormulario } from "@/components/ui/formulario-erros";
import { formatoDoDocumento, MSG_FORMATO, type ErrosDeCampo } from "@/lib/forms/erros";
import { camposExigidos, faltandoNoCliente, MSG_EXIGIR_ENDERECO } from "@/lib/clientes/campos-obrigatorios";
import { UnidadesManager } from "@/components/forms/unidades-manager";
import { DadosDoClienteField } from "@/components/clientes/dados-cliente-field";
import { MarcadoresOs, type Marcador } from "@/components/os/ficha/marcadores-os";
import { HistoricoCadastroCliente } from "@/components/clientes/historico-cadastro";
import { abrirFichaCriada, usePainelSobreLista } from "@/components/listagem/painel-sobre-lista";
import { RodapeTelaCheia, SairDaTela, useTelaCheia } from "@/components/ui/tela-cheia";
import { UnidadesLocal, type UnidadeLocal } from "@/components/forms/unidades-local";
import { mesclarContato, type ContatoConsulta } from "@/lib/cadastros/autofill-cnpj";
import { AnexosManager } from "@/components/forms/anexos-manager";
import { AnexosLocal, type AnexoLocal } from "@/components/forms/anexos-local";
import { LogoUpload } from "@/components/forms/logo-upload";
import { ContatosManager } from "@/components/forms/contatos-manager";
import { ContatosLocal, novoContatoLocal, type ContatoLocal } from "@/components/forms/contatos-local";
import { PADRAO_DA_EMPRESA } from "@/lib/relatorio-os/modelo-empresa";
import { ComunicacaoPreferencias } from "@/components/forms/comunicacao-preferencias";
import { PortalContatos } from "@/components/forms/portal-contatos";
import { PortalOrcamentoLocal } from "@/components/forms/portal-orcamento-local";
import { ToggleSwitch, ToggleGroup } from "@/components/ui/toggle-switch";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import { MSG_UM_PERFIL, PERFIS, podePerfilFornecedor, type IdPerfil, type Perfis } from "@/lib/clientes/perfis";
import { AnexosFornecedor } from "@/components/cadastros/anexos-fornecedor";
import { useModulos } from "@/components/providers/modulos-provider";
import { ProximaManutencao } from "@/components/clientes/proxima-manutencao";
import { permissaoDeModuloDesligado } from "@/lib/modulos/catalogo";
import type { Acao } from "@/lib/permissoes";
import { MaisAcoesCliente } from "@/components/clientes/mais-acoes-cliente";
import { cn, formatarCpfCnpj, formatarTelefone, LABELS_SEGMENTO } from "@/lib/utils";
import { Dica } from "@/components/ui/dica";
import { AvisoParecidos } from "@/components/clientes/aviso-parecidos";
import { DICA_MODO_PEDIDO, MODOS_PEDIDO, ROTULO_MODO_PEDIDO, camposDoModo, modoDoCliente, type ModoPedido } from "@/lib/pedido-cliente/regra";
import type { Cliente, Tecnico, Unidade, Configuracao, ContatoCliente } from "@prisma/client";
import type { ContatoSeguro } from "@/lib/contato-cliente";
import {
  Search, FileCheck, Lock, Pencil, FileText, MapPin, Headset, History,
  Building2, IdCard, Users, Paperclip, Globe, Send, Receipt, Wallet, StickyNote,
} from "lucide-react";
import { AlertaPerdasCliente, type PerdasCliente } from "@/components/financeiro/alerta-perdas-cliente";
import { FichaCliente, type PadraoDaFicha } from "@/components/clientes/ficha-cliente";
import type { ObraEntregueFicha } from "@/lib/projetos/entrega-server";
import { NomeNaTrilha } from "@/components/layout/nome-na-trilha";
import type { ResumoSatisfacao } from "@/lib/clientes/satisfacao";
import { useSalvarUmaVez } from "@/components/ui/use-salvar-uma-vez";
import { DICA_PADRAO_FORNECEDOR, PadraoFornecedor, type PadraoDoFornecedor } from "@/components/clientes/padrao-fornecedor";

const DICA_PERFIS = "Cliente: OS, orçamentos, contratos e contas a receber. Fornecedor: contas a pagar e compras. Desmarcar não apaga nada.";
const MOTIVO_SEM_PERFIL_FORNECEDOR = "Pede Financeiro › Fluxo de caixa ou Configurações › Gerenciar";

type ResponsavelItem = Pick<Tecnico, "id" | "nome" | "crea">;
export interface FornecedorAvulsoForm { id: string; nome: string; documento: string | null; telefone: string | null; email: string | null; observacoes: string | null; perfilFornecedor: boolean;
  categoriaPadraoId?: string | null; centroCustoPadraoId?: string | null;
  razaoSocial?: string | null; codigo?: string | null; rg?: string | null; dataNascimento?: Date | string | null; celular?: string | null; pais?: string | null;
  inscricaoEstadual?: string | null; indicadorInscricaoEstadual?: string | null; inscricaoMunicipal?: string | null;
  cep?: string | null; endereco?: string | null; numero?: string | null; complemento?: string | null; bairro?: string | null; cidade?: string | null; estado?: string | null;
  contatos?: { id: string; nome: string; cargo: string | null; tipo: string; telefone: string | null; whatsapp: string | null; email: string | null; principal: boolean }[]; marcadores?: Marcador[] }
interface CadastroAchado { ativo?: boolean; tipo: "cliente" | "fornecedor"; nome?: string; href?: string; etiquetas?: string[]; oculto?: boolean }
type AnexoItem = { id: string; nome: string; tipo: string; tamanho: number; criadoEm: string | Date };

interface ClienteFormProps {
  initialData?: Cliente & {
    responsavelTecnico?: ResponsavelItem | null;
    unidades?: Unidade[];
    anexos?: AnexoItem[];
    contatosCliente?: ContatoSeguro<ContatoCliente>[];
    unidadesInativas?: Unidade[];
    contatosInativos?: ContatoSeguro<ContatoCliente>[];
    _count?: { contratos: number };
    /** Projetos O-5 (PR C): as obras entregues e a garantia de cada uma (a ficha em consulta) */
    obrasEntregues?: ObraEntregueFicha[];
    /** Cadastro inativo: o que ainda segue em andamento (contrato, OS, conta) */
    pendencias?: string[];
    /** Frente F, item 5: o fornecedor ligado (etiqueta Fornecedor do cadastro único) */
    fornecedor?: ({ id: string; nome: string; perfilFornecedor?: boolean; categoriaPadraoId?: string | null; centroCustoPadraoId?: string | null } & PadraoDaFicha) | null;
    marcadores?: { marcador: Marcador }[] | null;
    relatorioModelo?: { id: string; nome: string } | null;
  };
  /**
   * Tela única (22/12): o cadastro de quem existe só como fornecedor (sem cliente ligado) abre neste mesmo formulário.
   * Sem a etiqueta Cliente, grava em fornecedores; marcando Cliente, o cliente nasce ligado a ele.
   */
  fornecedorAvulso?: FornecedorAvulsoForm;
  /** A etiqueta já marcada ao chegar (?perfil=, ex.: "Novo cadastro" na aba Fornecedores ou "Abrir cadastro") */
  perfilInicial?: IdPerfil;
  /** Total a receber nos próximos 30 dias (parcelas em aberto): o sinal só aparece com valor */
  totalProximos30Dias?: number;
  /** Quanto está em atraso (parcelas vencidas em aberto): "Inadimplente" só aparece com valor */
  valorEmAtraso?: number;
  /** O lado a pagar (o cadastro também é fornecedor), só para quem vê o Contas a pagar */
  aPagar?: LadoAPagar | null;
  /** Há atraso? (quem não vê o financeiro recebe só isto, sem os valores: "Inadimplente" sem o valor) */
  emAtraso?: boolean;
  /** Perdas (inadimplência) nos últimos 12 meses: alerta informativo, não bloqueia */
  perdas12m?: PerdasCliente | null;
  /** Sem nenhum histórico (o servidor calcula): "Excluir" aparece em Mais ações. "conferir": a consulta falhou, confere no clique */
  excluivel?: boolean | "conferir";
  /** FICHA em modo consulta (/clientes/[id]): o cadastro como texto, "Editar" como ação */
  consulta?: boolean;
  /** Aba aberta ao chegar (?aba=), para "Editar" manter a aba em que a pessoa estava */
  abaInicial?: string;
  /** A satisfação de verdade: a média das notas do aceite das OS do cliente (lib/clientes/satisfacao) */
  satisfacaoAceite?: ResumoSatisfacao | null;
  /** Atendimento WhatsApp (PR 4): as conversas do cliente (só para quem vê o atendimento; vazio sem o módulo) */
  conversasWhatsapp?: ConversaDoCliente[];
  /** A visita em andamento, a atrasada e a próxima, para o cabeçalho da ficha (vazio para quem não vê as OS) */
  visitas?: VisitaDoCliente[];
  /** Pendências técnicas ligadas na empresa: o "Novo ▾" oferece registrar a reclamação */
  ocorrenciasLigadas?: boolean;
}

/** As abas da ficha em consulta */
const IDS_ABAS = ["geral", "enderecos", "portal", "documentos", "historico", "comunicacao"];
/** O formulário é uma página só, com seções que recolhem (23/12, como no Conta Azul); estas já chegam abertas */
const SECOES_ABERTAS = ["geral", "endereco", "contatos", "padrao-fornecedor", "observacoes"];
/** Links antigos: ?aba=relacionamento virou o Histórico automático; ?aba=atendimento entrou no Histórico (IN-20) */
const ABA_ANTIGA: Record<string, string> = { relacionamento: "historico", atendimento: "historico" };

const ESTADOS_BR = [
  "AC","AL","AP","AM","BA","CE","DF","ES","GO","MA","MT","MS","MG",
  "PA","PB","PR","PE","PI","RJ","RN","RS","RO","RR","SC","SP","SE","TO",
];
const DICA_ENDERECO_PRINCIPAL ="O endereço de cobrança, que vai na nota fiscal. A consulta do CNPJ preenche os campos vazios; o CEP completa a rua, o bairro e a cidade.";
const DICA_LOCAIS = "Onde o serviço acontece: cada local tem seus equipamentos, OS, contratos e PMOC. O Principal é o padrão das telas.";

// Cada campo na sua seção: o ponto vermelho no título e o "abre a seção sozinha" (ERRO NO CAMPO)
const CAMPOS_DA_SECAO: Record<string, string[]> = {
  geral: ["tipoPessoa", "cpfCnpj", "pais", "perfis", "nomeFantasia", "codigo", "email", "telefone", "celular", "contato", "statusFinanceiro", "ativo"],
  adicionais: ["rg", "dataNascimento", "segmento", "relatorioModeloId"],
  fiscais: ["razaoSocial", "inscricaoEstadual", "optanteSimples", "orgaoPublico", "indicadorInscricaoEstadual", "inscricaoMunicipal", "inscricaoSuframa"],
  endereco: ["cep", "endereco", "numero", "complemento", "bairro", "cidade", "estado"],
  cobranca: ["emailsFaturamento", "whatsappFaturamento", "comprasNome", "comprasEmail", "comprasTelefone"],
  "padrao-fornecedor": ["categoriaPadraoId", "centroCustoPadraoId"],
  observacoes: ["observacoes"],
  comunicacao: ["emailsCopia"],
};
const CAMPO_SECAO: Record<string, string> = Object.fromEntries(Object.entries(CAMPOS_DA_SECAO).flatMap(([secao, campos]) => campos.map((c) => [c, secao])));

/** O que o cliente recebe por e-mail; desligada, o e-mail não sai para nenhum contato dele */
const EMAILS_DO_CLIENTE = [
  { campo: "emailReceberBoletos", rotulo: "Boletos", dica: "O boleto na emissão e a segunda via." },
  { campo: "emailReceberLembretes", rotulo: "Lembretes de cobrança", dica: "Os lembretes de vencimento e as cobranças em atraso." },
  { campo: "emailReceberConfirmacoes", rotulo: "Confirmação de pagamento", dica: "O aviso de que o pagamento foi recebido." },
  { campo: "emailReceberOrcamentos", rotulo: "Orçamentos", dica: "O orçamento enviado e os lembretes dele." },
  { campo: "emailReceberOs", rotulo: "Avisos de OS", dica: "Os avisos da visita e da OS." },
  { campo: "emailReceberRelatorios", rotulo: "Relatórios e faturas", dica: "O relatório do serviço e a fatura do mês." },
] as const;

/** A data gravada (DATE) como aaaa-mm-dd para o campo */
const diaDoCampo = (v: Date | string | null | undefined) => (v ? (v instanceof Date ? v.toISOString() : v).slice(0, 10) : "");

/** Valida com os nomes que serão gravados; na empresa, o obrigatório é o nome fantasia (a razão social é opcional) */
const validarCadastro: Resolver<ClienteInput> = async (valores, contexto, opcoes) => {
  const empresa = !ehPessoaFisica(valores.tipoPessoa);
  const r = await zodResolver(clienteSchema)({ ...valores, ...nomesParaGravar(valores.tipoPessoa, valores) }, contexto, opcoes) as { values: any; errors: any };
  if (!empresa || (valores.nomeFantasia?.trim() && !(r.errors.nome && !valores.nome?.trim()))) return r;
  // Sem razão social, o erro do nome é do campo que a pessoa vê primeiro
  const { nome, ...outros } = r.errors;
  return { values: {}, errors: { ...outros, nomeFantasia: valores.nomeFantasia?.trim() ? { type: "custom", message: nome?.message } : { type: "required", message: "Informe o nome fantasia." } } };
};

export function ClienteForm({ initialData, totalProximos30Dias, valorEmAtraso, emAtraso, aPagar, perdas12m, excluivel, consulta: consultaPedida, abaInicial, satisfacaoAceite, conversasWhatsapp = [], visitas, ocorrenciasLigadas = false, fornecedorAvulso, perfilInicial }: ClienteFormProps) {
  const router = useRouter();
  const painel = usePainelSobreLista();
  const telaCheia = useTelaCheia();
  const isEditing = !!initialData;
  // Consulta só existe para um cliente que já existe (o "novo" é sempre formulário)
  const consulta = !!consultaPedida && isEditing;
  const fichaHref = isEditing ? `/clientes/${initialData!.id}` : "/clientes";
  // RBAC (o servidor também valida): sem permissão de salvar, a ficha abre somente leitura.
  const { pode } = usePermissoes();
  const { tem: temModulo, desligados } = useModulos();
  // Tela única (22/12): as etiquetas Cliente e Fornecedor no topo. Pelo menos uma. Sem cliente gravado e sem a etiqueta
  // Cliente, o cadastro é só de fornecedor (grava em fornecedores); o formulário mostra só as seções do que está marcado
  const avulso = fornecedorAvulso ?? null;
  const podeFornecedor = podePerfilFornecedor(pode);
  const [perfis, setPerfis] = useState<Perfis>(() => {
    if (avulso) return { cliente: perfilInicial === "cliente", fornecedor: true };
    if (initialData) return {
      cliente: initialData.perfilCliente !== false || perfilInicial === "cliente",
      fornecedor: (!!initialData.fornecedor && initialData.fornecedor.perfilFornecedor !== false) || perfilInicial === "fornecedor",
    };
    return perfilInicial === "fornecedor" ? { cliente: false, fornecedor: true } : { cliente: true, fornecedor: false };
  });
  const perfilFornecedor = perfis.fornecedor;
  const [erroPerfis, setErroPerfis] = useState("");
  const [marcadores, setMarcadores] = useState<Marcador[]>(avulso?.marcadores ?? []);
  // A categoria e o centro de custo que as compras deste fornecedor já sugerem; só vão no salvar se a pessoa trocou
  const padraoAoAbrir: PadraoDoFornecedor = {
    categoriaId: (avulso ?? initialData?.fornecedor)?.categoriaPadraoId ?? "", centroCustoId: (avulso ?? initialData?.fornecedor)?.centroCustoPadraoId ?? "",
  };
  const [padraoFornecedor, setPadraoFornecedor] = useState(padraoAoAbrir);
  const trocas = Object.entries(padraoFornecedor).filter(([k, v]) => v !== padraoAoAbrir[k as keyof PadraoDoFornecedor]);
  const padraoParaSalvar = perfilFornecedor && podeFornecedor && trocas.length ? { padraoFornecedor: Object.fromEntries(trocas) } : {};
  const soFornecedor = !initialData && !perfis.cliente;
  const podeCliente = pode("clientes", isEditing ? "editar" : "criar");
  const podeSalvar = soFornecedor ? podeFornecedor : podeCliente;
  const { salvando, comecar, terminar, vaiSair } = useSalvarUmaVez();
  // "Mesmo CPF/CNPJ abre o cadastro que já existe, nunca cria outro": o achado aparece embaixo do campo
  const [achado, setAchado] = useState<CadastroAchado | null>(null);
  const [buscandoCnpj, setBuscandoCnpj] = useState(false);
  const [unidadesNovas, setUnidadesNovas] = useState<UnidadeLocal[]>([]);
  const [anexosNovos, setAnexosNovos] = useState<AnexoLocal[]>([]);
  const [contatosNovos, setContatosNovos] = useState<ContatoLocal[]>(() => (avulso?.contatos ?? []).map(({ id, ...c }) => ({
    _tempId: id, ...c, cargo: c.cargo ?? "", telefone: c.telefone ?? "", whatsapp: c.whatsapp ?? "", email: c.email ?? "",
  })));
  const [razaoSocialBloqueada, setRazaoSocialBloqueada] = useState(false);
  // Autofill da consulta de CNPJ na edição: o endereço/contato da consulta viram sugestão para os
  // managers (abrem o formulário já preenchido ao clicar em "Novo"); o nonce dispara o efeito.
  const [sugestaoContato, setSugestaoContato] = useState<ContatoConsulta | null>(null);
  const [consultaNonce, setConsultaNonce] = useState(0);
  // Os modelos de relatório da empresa; o do cliente já entra na lista, sem esperar a carga
  const [modelosRelatorio, setModelosRelatorio] = useState<{ id: string; nome: string }[]>(initialData?.relatorioModelo ? [initialData.relatorioModelo] : []);
  const [config, setConfig] = useState<Partial<Configuracao>>({});

  // Abas
  // Na consulta (igual ao Field), os locais estão na Geral: o link antigo ?aba=enderecos abre a Geral
  const abaPedida0 = abaInicial ? ABA_ANTIGA[abaInicial] ?? abaInicial : "";
  const abaPedida = consulta && abaPedida0 === "enderecos" ? "geral" : abaPedida0;
  const [aba, setAba] = useState(IDS_ABAS.includes(abaPedida) ? abaPedida : "geral");
  const faixaDeAbas = useFaixaDeAbas<HTMLElement>(aba);
  // No formulário, ?aba= abre a seção pedida e rola até ela
  const [abertas, setAbertas] = useState<ReadonlySet<string>>(() => new Set([...SECOES_ABERTAS, ...(abaPedida ? [abaPedida] : [])]));
  const alternarSecao = (id: string) => setAbertas((a) => { const n = new Set(a); if (!n.delete(id)) n.add(id); return n; });
  const abrirSecao = (id: string) => (consulta ? setAba(id) : setAbertas((a) => (a.has(id) ? a : new Set([...a, id]))));
  const naTela = (id: string) => (consulta ? aba === id : abertas.has(id));
  useEffect(() => {
    if (consulta || !abaPedida || abaPedida === "geral") return;
    document.querySelector(`[data-secao-cadastro="${abaPedida}"]`)?.scrollIntoView({ block: "start" });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // O que a consulta do CNPJ achou diferente do cadastro, e a situação que não é ativa
  const [avisosConsulta, setAvisosConsulta] = useState<{ situacao: string | null; mudancas: MudancasDaConsulta | null } | null>(null);
  const [cnpjInfo, setCnpjInfo] = useState<{ nome: string; cidade?: string; estado?: string } | null>(null);

  // UX-2/E5: salvar um cliente novo aterrissa NESTA ficha (?criado=1) — confirma e já oferece as ações (o "Novo ▾")
  const searchParams = useSearchParams();
  const chegouCriado = isEditing && searchParams.get("criado") === "1";
  useEffect(() => {
    if (chegouCriado) {
      toast("Cliente cadastrado.");
      router.replace(consulta ? `/clientes/${initialData!.id}` : `/clientes/${initialData!.id}/editar`, { scroll: false });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chegouCriado]);

  // QA-26: "Cadastrar contatos" (abas Portal e Comunicação) leva à parte de contatos. Na consulta a ficha é só leitura:
  // o atalho é um link para a edição já em Contatos; na edição, abre a seção e rola até lá.
  const linkContatos = consulta ? `/clientes/${initialData!.id}/editar#contatos` : undefined;
  const irParaContatos = () => {
    abrirSecao(consulta ? "geral" : "contatos");
    requestAnimationFrame(() => document.getElementById("contatos")?.scrollIntoView({ block: "start" }));
  };
  useEffect(() => {
    if (!consulta && typeof window !== "undefined" && window.location.hash === "#contatos") irParaContatos();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // O perfil de faturamento (tipo/dia/condição e canais de cobrança) saiu da UI do cliente: as colunas ficam no
  // banco e são preservadas na edição porque não entram mais no payload. A configuração de faturamento vive em
  // cada contrato. A tabela de preços também saiu (anotação 07/12, C4): é escolhida só em Tabelas de preços, e o
  // salvar não manda tabelaPrecoId (sem o campo, o servidor mantém a tabela ligada).
  // CLI-07: a chave "Portal ativo" saiu (o acesso é pelo convite de cada contato). O valor só serve ao aviso de
  // cadastro antigo com o portal desligado; liberar um acesso ou enviar um convite liga o portal do cliente.
  const [portalAtivo, setPortalAtivo] = useState<boolean>(initialData?.portalAtivo ?? false);
  // O que o cliente recebe por e-mail (aba Comunicação): cada chave é conferida no envio (lib/email)
  const [prefsEmail, setPrefsEmail] = useState({
    emailReceberBoletos: initialData?.emailReceberBoletos ?? true,
    emailReceberRelatorios: initialData?.emailReceberRelatorios ?? true,
    emailReceberLembretes: initialData?.emailReceberLembretes ?? true,
    emailReceberConfirmacoes: initialData?.emailReceberConfirmacoes ?? true,
    emailReceberOrcamentos: initialData?.emailReceberOrcamentos ?? true,
    emailReceberOs: initialData?.emailReceberOs ?? true,
  });
  const [emailsCopia, setEmailsCopia] = useState<string[]>(initialData?.emailsCopia ?? []);
  // Cobrança e faturamento (reaproveita colunas já existentes; sem schema novo). Salvos no create e edit.
  // "Boleto único mensal" e "Reembolsa as despesas de campo" saíram da tela (decisão de 07/12): as colunas ficam
  // e a edição não as envia, então o valor gravado continua como está.
  const [emailsFaturamento, setEmailsFaturamento] = useState<string[]>(initialData?.emailsFaturamento ?? []);
  // Pedido de compra do cliente (lib/pedido-cliente/regra): a caixa "Exige pedido de compra" e, marcada, o modo
  const [modoPedido, setModoPedido] = useState<ModoPedido>(modoDoCliente(initialData));
  const [agrupaAdicionais, setAgrupaAdicionais] = useState<boolean>(initialData?.agrupaAdicionais ?? false);
  // Faturar o mês: a fatura com aprovação do cliente (boletim de medição) e uma fatura por contrato
  const [faturaComAprovacao, setFaturaComAprovacao] = useState<boolean>(initialData?.tipoFaturamento === "COM_APROVACAO");
  const [faturaPorContrato, setFaturaPorContrato] = useState<boolean>(initialData?.faturaPorContrato ?? false);
  const [lembretesPedido, setLembretesPedido] = useState<boolean>(initialData?.pedidoLembretesAtivo !== false);

  useEffect(() => {
    fetch("/api/configuracoes").then((r) => r.json()).then(setConfig).catch(() => {});
    if (!consulta) fetch("/api/configuracoes/modelos-relatorio").then((r) => (r.ok ? r.json() : null)).then((j) => { if (Array.isArray(j?.modelos)) setModelosRelatorio(j.modelos); }).catch(() => {});
  }, []);

  const {
    register, handleSubmit, setValue, watch, getValues,
    formState: { errors, isSubmitting },
  } = useForm<ClienteInput>({
    resolver: validarCadastro,
    // O foco no 1º erro é do padrão do formulário (abre a aba certa antes de focar)
    shouldFocusError: false,
    defaultValues: initialData
      ? {
          tipoPessoa: initialData.tipoPessoa, ...nomesNoFormulario(initialData.tipoPessoa, initialData),
          // Gravado só com os números (planilha, integração): a edição mostra com a pontuação; o do estrangeiro fica como está
          cpfCnpj: initialData.tipoPessoa === "ESTRANGEIRA" ? initialData.cpfCnpj ?? "" : formatarDocumento(initialData.cpfCnpj ?? ""),
          codigo: initialData.codigo ?? "", rg: initialData.rg ?? "", dataNascimento: diaDoCampo(initialData.dataNascimento) as any,
          inscricaoEstadual: initialData.inscricaoEstadual ?? "",
          optanteSimples: initialData.optanteSimples ?? false,
          orgaoPublico: initialData.orgaoPublico ?? false,
          indicadorInscricaoEstadual: (initialData.indicadorInscricaoEstadual ?? "") as any,
          inscricaoMunicipal: initialData.inscricaoMunicipal ?? "",
          inscricaoSuframa: initialData.inscricaoSuframa ?? "",
          statusFinanceiro: initialData.statusFinanceiro, ativo: initialData.ativo, satisfacao: initialData.satisfacao,
          email: initialData.email ?? "", telefone: initialData.telefone ?? "",
          celular: initialData.celular ?? "", contato: initialData.contato ?? "",
          segmento: (initialData.segmento ?? "") as any,
          relatorioModeloId: initialData.relatorioModeloId ?? "",
          // CLI-01: o contato de compras carrega na edição (antes ia vazio e o salvar apagava o gravado)
          comprasNome: initialData.comprasNome ?? "", comprasEmail: initialData.comprasEmail ?? "",
          comprasTelefone: initialData.comprasTelefone ?? "",
          artNumero: initialData.artNumero ?? "",
          responsavelTecnicoId: initialData.responsavelTecnicoId ?? "",
          endereco: initialData.endereco ?? "", numero: initialData.numero ?? "",
          complemento: initialData.complemento ?? "", bairro: initialData.bairro ?? "",
          cidade: initialData.cidade ?? "", estado: initialData.estado ?? "",
          cep: initialData.cep ?? "", observacoes: initialData.observacoes ?? "",
          whatsappFaturamento: initialData.whatsappFaturamento ?? "",
          pais: initialData.pais ?? "",
        }
      : avulso
        ? {
            // Quem é só fornecedor: o que o cadastro dele tem (o resto fica vazio até marcar Cliente)
            tipoPessoa: tipoDoDocumento(avulso.documento),
            ...(ehPessoaFisica(tipoDoDocumento(avulso.documento)) ? { nome: avulso.nome } : { nome: avulso.razaoSocial ?? "", nomeFantasia: avulso.nome }),
            codigo: avulso.codigo ?? "", rg: avulso.rg ?? "", dataNascimento: diaDoCampo(avulso.dataNascimento) as any,
            celular: avulso.celular ? formatarTelefone(avulso.celular) : "", pais: avulso.pais ?? "",
            inscricaoEstadual: avulso.inscricaoEstadual ?? "", indicadorInscricaoEstadual: (avulso.indicadorInscricaoEstadual ?? "") as any, inscricaoMunicipal: avulso.inscricaoMunicipal ?? "",
            cep: avulso.cep ?? "", endereco: avulso.endereco ?? "", numero: avulso.numero ?? "", complemento: avulso.complemento ?? "",
            bairro: avulso.bairro ?? "", cidade: avulso.cidade ?? "", estado: avulso.estado ?? "",
            // o fornecedor grava só os dígitos: no formulário, com a máscara de sempre
            cpfCnpj: tipoDoDocumento(avulso.documento) === "ESTRANGEIRA" ? avulso.documento ?? "" : formatarCpfCnpj(avulso.documento ?? ""),
            telefone: avulso.telefone ? formatarTelefone(avulso.telefone) : "", email: avulso.email ?? "", observacoes: avulso.observacoes ?? "",
            statusFinanceiro: "ADIMPLENTE", ativo: true, optanteSimples: false,
          }
        : { tipoPessoa: "JURIDICA", statusFinanceiro: "ADIMPLENTE", ativo: true, optanteSimples: false },
  });

  const tipoPessoa = watch("tipoPessoa");
  // ERRO NO CAMPO: os erros do zod + os da tela/servidor no mesmo lugar; o 1º erro abre a aba e recebe o foco
  const erros = useErrosDoFormulario({
    // A razão social (nome) da empresa mora em Informações fiscais; o nome da pessoa física, nos Dados gerais
    rhf: errors, abaDoCampo: (c) => (c === "nome" ? (ehPessoaFisica(tipoPessoa) ? "geral" : "fiscais") : CAMPO_SECAO[c]), abrirAba: abrirSecao,
  });
  // "?campo=cep" (o botão do motivo da falha de uma nota): abre a seção do campo e deixa o cursor nele
  const campoDoLink = searchParams.get("campo");
  useEffect(() => {
    if (!consulta && campoDoLink && (campoDoLink === "nome" || CAMPO_SECAO[campoDoLink])) erros.focar(campoDoLink);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // Trocou o tipo de pessoa (ex.: PJ → PF depois de consultar o CNPJ): o nome volta a ser editável
  // e o nome já digitado acompanha o campo obrigatório do novo tipo (nome completo ou nome fantasia)
  const tipoAnterior = useRef(tipoPessoa);
  useEffect(() => {
    setRazaoSocialBloqueada(false);
    if (tipoAnterior.current === tipoPessoa) return;
    tipoAnterior.current = tipoPessoa;
    const nomes = nomesAoTrocarTipo(tipoPessoa, { nome: getValues("nome"), nomeFantasia: getValues("nomeFantasia") });
    if (nomes) { setValue("nome", nomes.nome); setValue("nomeFantasia", nomes.nomeFantasia); }
  }, [tipoPessoa, getValues, setValue]);
  const telefoneVal = watch("telefone") ?? "";
  const celularVal = watch("celular") ?? "";
  const ativoVal = watch("ativo") ?? true;
  const optanteSimplesVal = watch("optanteSimples") ?? false;
  const orgaoPublicoVal = watch("orgaoPublico") ?? false;
  const empresa = !ehPessoaFisica(tipoPessoa);
  /** Estrangeira: telefone, código postal, cidade e estado livres (o formato do Brasil não vale) */
  const deFora = tipoPessoa === "ESTRANGEIRA";

  async function buscarCnpj() {
    const cnpj = watch("cpfCnpj")?.replace(/\D/g, "") ?? "";
    // Sem os 14 dígitos (ou com dígito verificador errado) não consulta, e diz por quê
    // O erro fica no CAMPO do CNPJ (borda vermelha + mensagem abaixo), com foco nele
    const noCnpj = (m: string) => { erros.definirCampo("cpfCnpj", m); erros.focar("cpfCnpj"); };
    if (cnpj.length !== 14) { noCnpj(MSG_FORMATO.cnpjIncompleto); return; }
    if (!cnpjValido(cnpj)) { noCnpj(MSG_FORMATO.cnpjInvalido); return; }
    setBuscandoCnpj(true); erros.limpar("cpfCnpj"); setAvisosConsulta(null);
    try {
      const res = await fetch(`/api/cnpj/${cnpj}`);
      if (!res.ok) { const err = await res.json().catch(() => ({})); noCnpj(err.erro ?? "Não foi possível consultar o CNPJ. Tente de novo."); return; }
      const data = await res.json();
      setAvisosConsulta({
        situacao: avisoDaSituacao(data),
        mudancas: isEditing ? mudancasDaConsulta({ nome: watch("nome"), ...Object.fromEntries(CAMPOS_ENDERECO.map((c) => [c, watch(c) ?? ""])) }, data) : null,
      });
      if (data.nome) { setValue("nome", data.nome); setRazaoSocialBloqueada(true); }
      setCnpjInfo({ nome: data.nome ?? "", cidade: data.cidade, estado: data.estado });
      // Cliente que já existe: o fantasia e o Simples só se estiverem vazios (o que já está no cadastro fica)
      const fantasia = data.nomeFantasia || data.nome;
      // (o cadastro sem fantasia mostra a razão social no lugar dele: continua vazio)
      const noCampo = (watch("nomeFantasia") ?? "").trim();
      const semFantasia = !noCampo || (isEditing && !initialData!.nomeFantasia?.trim() && noCampo === initialData!.nome);
      if (fantasia && ((data.nomeFantasia && !isEditing) || semFantasia)) setValue("nomeFantasia", fantasia);
      if (data.dataAbertura && !watch("dataNascimento")) setValue("dataNascimento", data.dataAbertura as any, { shouldDirty: true });
      if (data.nome) abrirSecao("fiscais");
      // A opção pelo Simples vem na consulta federal (quando disponível); IE/IM/Suframa não vêm (manuais).
      if (typeof data.optanteSimples === "boolean" && (!isEditing || initialData!.optanteSimples == null)) setValue("optanteSimples", data.optanteSimples);
      // Leva H: o endereço da consulta vai para o ENDEREÇO PRINCIPAL (campos do cadastro), só se ainda não há
      // rua nem CEP (tudo ou nada: não mistura a rua digitada com o CEP/bairro/cidade da Receita)
      const atual = Object.fromEntries(CAMPOS_ENDERECO.map((c) => [c, watch(c) ?? ""]));
      for (const [c, v] of Object.entries(enderecoDaConsulta(data, atual))) setValue(c as (typeof CAMPOS_ENDERECO)[number], v, { shouldDirty: true });
      const contato: ContatoConsulta = { email: data.email ?? "", telefone: data.telefone ?? "" };
      const nomeCli = data.nome || watch("nome") || "";

      if (!isEditing) {
        // Cliente novo: mescla o contato direto no que vai ser salvo (sem duplicar).
        const rc = mesclarContato<ContatoLocal>(contatosNovos, contato, nomeCli, novoContatoLocal);
        if (rc.contatos !== contatosNovos) setContatosNovos(rc.contatos);
      } else {
        // Edição: o contato vira sugestão para o manager (o nonce abre "Novo contato" já preenchido).
        setSugestaoContato(contato.email || contato.telefone ? contato : null);
        setConsultaNonce((n) => n + 1);
      }
    } catch { noCnpj("Não foi possível consultar o CNPJ. Tente de novo ou preencha à mão."); } finally { setBuscandoCnpj(false); }
  }

  // Valida regras dinâmicas da empresa (o servidor confere de novo): os campos exigidos (CF-01) e o "exigir endereço"
  function validarConfigDinamica(): ErrosDeCampo {
    const e = faltandoNoCliente(config, { email: watch("email"), celular: watch("celular"), telefone: watch("telefone"), cep: watch("cep") });
    // O endereço principal vira o local "Principal" ao salvar: ele já atende a exigência de um local
    const locais = isEditing ? enderecosLocais ?? initialData!.unidades ?? [] : unidadesNovas;
    if (config.clienteExigirUnidade && locais.length === 0 && !temEndereco({ endereco: watch("endereco"), cidade: watch("cidade"), cep: watch("cep") }))
      e.endereco = MSG_EXIGIR_ENDERECO;
    return e;
  }
  // CF-01: os campos que a empresa exige aparecem como obrigatórios
  const exigidos = camposExigidos(config);

  // Zod recusou: os erros já estão nos campos (rhf); rola e foca o primeiro, abrindo a aba dele
  function onError() {
    // Junta o formato dos campos digitados (ex.: CNPJ incompleto) e foca o 1º. O foco é chamado sempre: aqui o
    // react-hook-form acabou de achar os erros dele e o `validar` ainda pode não enxergá-los
    erros.validar({});
    erros.focar();
  }

  // PJ4.2 (decisão 12): os locais como estão agora (a seção Locais edita sem recarregar a página)
  const [enderecosLocais, setEnderecosLocais] = useState<{ principal?: boolean; logradouro?: string | null; numero?: string | null; complemento?: string | null; bairro?: string | null; cidade?: string | null; estado?: string | null; cep?: string | null }[] | null>(null);
  // Os contatos ativos como estão agora na ficha: o título "Contatos (N)" e o "Contato responsável" dos locais
  // acompanham o que se cria ou inativa ali, sem recarregar.
  const [contatosAtivos, setContatosAtivos] = useState<{ id: string; nome: string }[]>(() =>
    (initialData?.contatosCliente ?? []).map((c) => ({ id: c.id, nome: c.nome })));

  // O que esta tela grava, montado sempre do mesmo jeito: ao abrir, é o `antes` (lib/ao-mesmo-tempo/cadastro)
  const montarCadastro = (data: ClienteInput): any => ({
      ...data,
      ...nomesParaGravar(data.tipoPessoa, data, initialData),
      rg: data.tipoPessoa === "FISICA" ? data.rg : null,
      // A Origem não é editável no formulário; preserva o valor já cadastrado (a edição zeraria o campo se ele
      // não viesse no payload). O Segmento voltou ao formulário (decisão de 07/12) e vem em `data`.
      origem: initialData?.origem ?? null,
      ...prefsEmail,
      emailsCopia,
      // Cobrança e faturamento: gravados no create e no edit (não ignora nem zera).
      emailsFaturamento,
      ...camposDoModo(modoPedido),
      pedidoLembretesAtivo: lembretesPedido,
      agrupaAdicionais,
      faturaComAprovacao,
      faturaPorContrato,
      // Frente F, item 5: só quem pode mexer manda o perfil Fornecedor (sem o campo, o servidor deixa como está)
      ...(podeFornecedor ? { perfilFornecedor } : {}),
      // Tela única: a etiqueta Cliente; quem era só fornecedor vira cliente ligado a ele (sem repetir o cadastro)
      perfilCliente: perfis.cliente,
      ...(avulso ? { fornecedorId: avulso.id } : {}),
      pais: data.tipoPessoa === "ESTRANGEIRA" ? data.pais || null : null,
  });
  const aoAbrir = useRef<any>(null);
  if (isEditing && !aoAbrir.current) aoAbrir.current = montarCadastro(getValues());

  async function onSubmit(data: ClienteInput) {
    if (!podeSalvar) return;
    erros.limparTudo();
    if (!erros.validar(validarConfigDinamica())) return;

    const payload: any = { ...montarCadastro(data), ...padraoParaSalvar };
    if (isEditing) payload.antes = aoAbrir.current;
    if (!isEditing) {
      if (marcadores.length) payload.marcadorIds = marcadores.map((m) => m.id);
      payload.unidades = unidadesNovas.map(({ _tempId, ...u }) => u);
      payload.anexos = anexosNovos.map(({ _tempId, ...a }) => a);
      payload.contatos = contatosNovos.map(({ _tempId, ...c }) => c);
    }

    // PJ4.2 (decisão 12): mudou o endereço principal e o local Principal tinha o de antes: pergunta (só com o "sim" ele muda)
    if (isEditing) {
      const localPrincipal = (enderecosLocais ?? initialData!.unidades ?? []).find((u) => u.principal) ?? null;
      if (perguntarAtualizarLocal(initialData!, data, localPrincipal)) payload.atualizarLocalPrincipal = await confirmar({ ...PERGUNTA_LOCAL_PRINCIPAL });
    }

    if (!comecar()) return;
    try {
      const url = isEditing ? `/api/clientes/${initialData!.id}` : "/api/clientes";
      // Na edição, o que outra pessoa mudou no mesmo cadastro continua; o que as duas mudaram, pergunta
      const enviar = () => gravarConferindoMudanca(url, payload, isEditing ? "PUT" : "POST");
      let res = await enviar();
      // Tirar uma etiqueta com conta em aberto: pergunta antes (o servidor não grava sem a confirmação)
      if (res.status === 409) {
        const r = await res.clone().json().catch(() => ({}));
        if (r?.precisaConfirmar) {
          const sim = await confirmar({ titulo: "Desmarcar etiqueta", mensagem: (r.avisos ?? [r.erro]).join("\n"), confirmarTexto: "Desmarcar mesmo assim", perigo: true });
          if (!sim) return;
          payload.confirmarPerfil = true;
          res = await enviar();
        }
      }
      // O erro do servidor cai no campo certo ({ erro, campos }: CNPJ já cadastrado, inválido…)
      if (!res.ok) {
        const r = await res.json().catch(() => ({}));
        if (r?.existente) setAchado(r.existente);
        erros.erroDaApi(r, "Não foi possível salvar o cadastro. Tente de novo."); return;
      }
      const saved = await res.json().catch(() => ({}));
      // Frente F, item 5: ligou ao fornecedor que já existia, criou, desligou ou recusou: a pessoa fica sabendo
      if (saved?.avisoPerfil) toast(saved.avisoPerfil, saved.perfilFornecedor?.acao === "recusado" ? "erro" : "info");
      vaiSair();
      // Cadastro NOVO: aterrissa na ficha do criado (UX-2/E5): "Nova OS", contatos e locais seguem dali
      if (!isEditing && saved?.id) return abrirFichaCriada(`/clientes/${saved.id}?criado=1`);
      // Em tela cheia, volta para onde a pessoa estava (a lista com os filtros ou a ficha)
      if (telaCheia) { toast("Cadastro salvo."); telaCheia.voltar({ salvo: true, recarregar: fichaHref }); return; }
      // Aberta por um link (fora do painel), /clientes/<id> é interceptado pela camada da lista: a ficha carrega de novo,
      // já no painel dela
      if (painel) { router.push(voltar.href); router.refresh(); } else window.location.assign(voltar.href);
    } catch { erros.definirGeral("Sem conexão. Tente de novo."); erros.focar(); } finally { terminar(); }
  }

  // Tela única: marca/desmarca a etiqueta no formulário (pelo menos uma); só o salvar grava
  function alternarPerfil(id: IdPerfil, marcar: boolean) {
    const novo = { ...perfis, [id]: marcar };
    if (!novo.cliente && !novo.fornecedor) { setErroPerfis(MSG_UM_PERFIL); return; }
    setErroPerfis("");
    setPerfis(novo);
  }
  const idFornecedor = avulso?.id ?? initialData?.fornecedor?.id ?? null;
  const regDocumento = register("cpfCnpj");
  // O CPF/CNPJ já está em outro cadastro da empresa: avisa e oferece abrir (nunca cria outro)
  async function conferirExistente(valor: string) {
    const d = valor.replace(/\D/g, "");
    if (d.length !== 11 && d.length !== 14) { setAchado(null); return; }
    const exceto = isEditing ? `&excetoTipo=cliente&excetoId=${initialData!.id}` : avulso ? `&excetoTipo=fornecedor&excetoId=${avulso.id}` : "";
    try {
      const r = await fetch(`/api/cadastros-perfis/existe?documento=${d}${exceto}`, { cache: "no-store" });
      const j = r.ok ? await r.json() : null;
      setAchado(j?.existente ?? null);
    } catch { /* sem rede: o salvar confere de novo */ }
  }
  const montarFornecedor = (v: ClienteInput) => {
    const { cpfCnpj, telefone, email, observacoes, codigo, rg, dataNascimento, celular, pais, inscricaoEstadual, indicadorInscricaoEstadual, inscricaoMunicipal, cep, endereco, numero, complemento, bairro, cidade, estado } = v;
    const pj = !ehPessoaFisica(v.tipoPessoa);
    return {
      tipoPessoa: v.tipoPessoa, cpfCnpj: cpfCnpj ?? "", telefone, email, observacoes, codigo, rg: pj ? null : rg, dataNascimento, celular, pais,
      inscricaoEstadual, indicadorInscricaoEstadual, inscricaoMunicipal, cep, endereco, numero, complemento, bairro, cidade, estado,
      // No fornecedor, "nome" é o de exibição e a razão social tem a coluna dela
      ...(pj ? { nome: v.nomeFantasia, razaoSocial: v.nome } : { nome: v.nome, razaoSocial: null }),
    };
  };
  const fornecedorAoAbrir = useRef<ReturnType<typeof montarFornecedor> | null>(null);
  if (avulso && !fornecedorAoAbrir.current) fornecedorAoAbrir.current = montarFornecedor(getValues());
  const partesDoFornecedor = () => ({ contatos: contatosNovos.map(({ _tempId, ...c }) => c), marcadorIds: marcadores.map((m) => m.id) });
  const partesAoAbrir = useRef<ReturnType<typeof partesDoFornecedor> | null>(null);
  if (avulso && !partesAoAbrir.current) partesAoAbrir.current = partesDoFornecedor();
  async function salvarFornecedor() {
    if (!podeSalvar || salvando) return;
    erros.limparTudo();
    const v = getValues();
    if (empresa && !(v.nomeFantasia ?? "").trim()) { erros.validar({ nomeFantasia: "Informe o nome fantasia." }); return; }
    if (!comecar()) return;
    try {
      // A lista que a pessoa não mexeu não vai: o contato ou o marcador que outra pessoa pôs enquanto isso continua
      const partes = partesDoFornecedor(), abertas = partesAoAbrir.current;
      const mexidas = Object.fromEntries(Object.entries(partes).filter(([k, lista]) => JSON.stringify(lista) !== JSON.stringify(abertas?.[k as keyof typeof partes])));
      const res = await gravarConferindoMudanca(avulso ? `/api/cadastros-perfis/fornecedor/${avulso.id}` : "/api/cadastros-perfis/fornecedor",
        { ...montarFornecedor(v), ...padraoParaSalvar, ...(avulso ? { ...mexidas, antes: { ...fornecedorAoAbrir.current, ...abertas } } : partes) }, avulso ? "PUT" : "POST");
      const r = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (r?.existente) setAchado(r.existente);
        if (empresa && r?.campos?.nome) { r.campos.nomeFantasia = r.campos.nome; delete r.campos.nome; }
        erros.erroDaApi(r, "Não foi possível salvar o cadastro. Tente de novo."); return;
      }
      vaiSair();
      toast("Cadastro salvo.");
      if (telaCheia) telaCheia.voltar({ salvo: true }); else window.location.assign("/clientes?perfil=fornecedores");
    } catch { erros.definirGeral("Sem conexão. Tente de novo."); erros.focar(); }
    finally { terminar(); }
  }

  const qtdAnexos = isEditing ? (initialData!.anexos?.length ?? 0) : anexosNovos.length;

  // A ficha em consulta, na ordem do Field: Geral (com os locais e os contatos), Anexos e Histórico; depois os do Frivo
  // (Portal e Comunicação). IN-20: a aba "Atendimento" entrou no Histórico. Modelos e Campos customizados do Field não têm
  // par (docs/os-field/cliques-cadastros.md). O formulário (novo e editar) não tem abas: são seções da mesma página
  const ABAS = [
    { id: "geral", label: "Geral", icone: FileText },
    { id: "documentos", label: "Anexos", icone: Paperclip, badge: qtdAnexos },
    { id: "historico", label: "Histórico", icone: History },
    { id: "portal", label: "Portal", icone: Headset },
    { id: "comunicacao", label: "Comunicação", icone: Send },
  ];
  /** O estado de cada bloco: aba na consulta, seção que recolhe no formulário */
  const secao = (id: string) => ({ id, consulta, aberta: naTela(id), aoAlternar: () => alternarSecao(id), erros: erros.porAba[id] ?? 0 });

  const salvarCliente = handleSubmit((d) => onSubmit(d), onError);
  // Só fornecedor: grava em fornecedores (sem as regras do cliente); o resto, como sempre
  const salvar = (e?: React.BaseSyntheticEvent) => { if (soFornecedor) { e?.preventDefault(); return salvarFornecedor(); } return salvarCliente(e); };

  // Cabeçalho: só o que importa (lib/clientes/cabecalho) e o botão único "Novo ▾" (na consulta, cliente ativo)
  const nomeExibido = isEditing ? (initialData!.nomeFantasia || initialData!.nome) : avulso ? avulso.nome : "Novo cadastro";
  // Sem o financeiro, nada de valores (a página nem os manda): só "Inadimplente"
  const veFinanceiro = veFinanceiroDoCliente(pode);
  const sinais = isEditing ? sinaisDoCliente({
    clienteId: initialData!.id, ativo: ativoVal, valorEmAtraso: veFinanceiro ? valorEmAtraso ?? 0 : 0, totalProximos30Dias: veFinanceiro ? totalProximos30Dias ?? 0 : 0,
    emAtraso: emAtraso ?? (valorEmAtraso ?? 0) > 0, aPagar,
    etiquetas: etiquetasDoTopo({ cliente: initialData!.perfilCliente !== false, fornecedor: !!initialData!.fornecedor && initialData!.fornecedor.perfilFornecedor !== false }),
    visitas, contratosAtivos: initialData!._count?.contratos ?? 0, satisfacao: satisfacaoAceite, podeVerReceber: pode("financeiro", "contasReceber") && temModulo("financeiro"),
    podeVerContratos: pode("contratos", "visualizar") && temModulo("contratos"),
  }) : [];
  // Loja de Módulos: o "Novo ▾" não oferece criar em módulo desligado (a permissão diz de qual módulo é)
  const podeNoModuloLigado = (m: string, a: Acao) => pode(m, a) && !permissaoDeModuloDesligado(new Set(desligados), m, a);
  const itensNovo = consulta ? itensDoNovo(initialData!.id, ativoVal, podeNoModuloLigado, ocorrenciasLigadas) : [];
  const editarHref = consulta && podeSalvar ? (aba === "geral" ? `${fichaHref}/editar` : `${fichaHref}/editar?aba=${aba}`) : null;
  const voltar = consulta || !isEditing
    ? { href: avulso || perfilInicial === "fornecedor" ? "/clientes?perfil=fornecedores" : "/clientes", rotulo: "Voltar para a lista" }
    : { href: ["documentos", "historico", "portal", "comunicacao"].includes(abaPedida) ? `${fichaHref}?aba=${abaPedida}` : fichaHref, rotulo: "Voltar para a ficha do cliente" };

  const acoesEdicao = consulta || !podeSalvar ? null : (
    <>
      {/* Um link (não router.push): o aviso de sair sem salvar pergunta antes, como no voltar. Na tela cheia (Novo
          cliente), o Cancelar dela: volta para onde a pessoa estava, com o mesmo aviso */}
      {telaCheia ? <SairDaTela aoSairFora={() => router.push(voltar.href)} className="min-h-[44px]" />
        : <Link href={voltar.href} className="btn-secondary min-h-[44px]" data-cancelar-cliente>Cancelar</Link>}
      <Button type="button" variant="primary" className="min-h-[44px]" loading={isSubmitting || salvando} onClick={salvar} data-salvar-cliente>
        <FileCheck className="w-4 h-4" /> Salvar
      </Button>
    </>
  );

  // Tela única (22/12): Orçar, Vender, Imprimir, Inativar ou Reativar e Excluir ficam em "Mais ações" do cadastro aberto
  // (na linha da lista, só Editar). Inativar exige "excluir"; reativar, "editar"; Excluir, só sem histórico.
  const inativar = consulta ? (
    <MaisAcoesCliente id={initialData!.id} nome={initialData?.nomeFantasia || initialData?.nome || ""} ativo={ativoVal}
      excluivel={excluivel ?? false} aoMudarAtivo={(novo) => setValue("ativo", novo)} />
  ) : null;

  const enderecoAtual = { endereco: watch("endereco"), cidade: watch("cidade"), cep: watch("cep") };

  return (
    <ErrosDoFormulario valor={erros}>
    <form ref={erros.ref} onSubmit={salvar} className={telaCheia ? undefined : "min-h-full -m-6 bg-surface-page p-4 sm:p-6"} noValidate>
      {isEditing && <NomeNaTrilha id={initialData!.id} nome={initialData!.nomeFantasia || initialData!.nome} />}
      <div className="space-y-5">
        {/* Na tela cheia (novo e editar), o título fica na barra dela; no rodapé fixo, Cancelar à esquerda e Salvar à direita */}
        {telaCheia ? (
          <RodapeTelaCheia><div className="flex items-center justify-between gap-2" data-rodape-cliente="tela-cheia">{acoesEdicao}</div></RodapeTelaCheia>
        ) : (
          <CabecalhoCliente
            titulo={nomeExibido}
            subtitulo={isEditing ? subtituloDoCliente(initialData!, consulta) : []}
            voltarHref={voltar.href} voltarRotulo={voltar.rotulo}
            sinais={consulta ? sinais : sinais.filter((x) => x.id === "inativo")}
            itensNovo={itensNovo} editarHref={editarHref} inativar={inativar} acoes={acoesEdicao}
            atualizadoEm={consulta ? initialData!.atualizadoEm : null} exportar={false}
          />
        )}

        {!podeSalvar && !consulta && (
          <div className="bg-atencao-claro border border-atencao/20 text-atencao-texto text-sm rounded-lg px-4 py-3 flex items-center gap-2">
            <Lock className="w-4 h-4 shrink-0" /> Somente leitura: seu perfil não pode {isEditing ? "editar" : "cadastrar"} clientes.
          </div>
        )}

        {consulta && !ativoVal && <AvisosImpacto avisos={initialData?.pendencias} titulo="Cadastro inativo com pendência:" />}
        {isEditing && <AlertaPerdasCliente clienteId={initialData!.id} perdas={perdas12m} />}

        {/* A faixa do topo é só o resumo: o erro mora no campo (ERRO NO CAMPO) */}
        <ResumoDeErros />

        <div className={consulta ? "bg-white rounded-card shadow-card border border-surface-border overflow-clip" : undefined} data-uma-pagina={consulta ? undefined : ""}>
          {/* Abas: no celular rolam de lado (uma linha), sem quebrar em três */}
          {consulta && <nav ref={faixaDeAbas} className="flex gap-1 px-3 sm:px-4 pt-3 border-b border-surface-border overflow-x-auto" role="tablist" data-abas-cliente>
            {ABAS.map((t) => {
              const ativa = aba === t.id;
              return (
                <button
                  key={t.id} type="button" role="tab" aria-selected={ativa} onClick={() => setAba(t.id)} data-aba={t.id}
                  className={cn(
                    "flex items-center gap-2 px-3.5 min-h-[44px] text-sm font-medium whitespace-nowrap border-b-2 -mb-px transition-colors",
                    ativa ? "border-acento text-acento" : "border-transparent text-ink-muted hover:text-ink",
                  )}
                >
                  <t.icone className="w-4 h-4" aria-hidden />
                  {t.label}
                  {t.badge != null && (
                    <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded-full bg-primary-500 text-white min-w-[1.25rem] text-center" data-selo-aba={t.id}>{t.badge}</span>
                  )}
                </button>
              );
            })}
          </nav>}

          <div className={consulta ? "p-4 sm:p-6" : undefined}>
          {consulta && (
            <div className={cn("space-y-6", aba !== "geral" && "hidden")} data-ficha-cliente>
              {/* Como no Field: Dados do cliente e Dados da localização à esquerda; Contatos numa coluna à direita */}
              <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_22rem]" data-geral-field>
                <div className="space-y-6 min-w-0">
                  <DadosDoClienteField cliente={initialData!} podeEditar={pode("clientes", "editar")} />
                  <section className="rounded-card border border-surface-border bg-white p-4 sm:p-5" data-dados-localizacao>
                    <h2 className="text-sm font-semibold text-ink mb-3">Dados da localização</h2>
                    <UnidadesManager clienteId={initialData!.id} unidadesIniciais={initialData!.unidades ?? []} inativosIniciais={initialData!.unidadesInativas ?? []}
                      somenteLeitura={!pode("clientes", "editar")}
                      contatos={contatosAtivos}
                      razaoSocialCliente={initialData!.tipoPessoa === "FISICA" ? null : initialData!.nome}
                      enderecoCliente={{ endereco: initialData!.endereco, numero: initialData!.numero, complemento: initialData!.complemento, bairro: initialData!.bairro, cidade: initialData!.cidade, estado: initialData!.estado, cep: initialData!.cep, telefone: initialData!.telefone }}
                      onLocais={setEnderecosLocais}
                      onEnderecoClienteAtualizado={() => router.refresh()} />
                  </section>
                </div>
                <div className="space-y-6 min-w-0 self-start">
                <aside className="rounded-card border border-surface-border bg-white p-4 sm:p-5 min-w-0" data-contatos-cliente>
                  {/* Como no Field: "Contatos (N)" e o Novo contato na mesma linha; sem contatos, só o aviso (nada de cartão alto vazio) */}
                  <ContatosManager comMatricula={orgaoPublicoVal} clienteId={initialData!.id} contatosIniciais={initialData!.contatosCliente ?? []} inativosIniciais={initialData!.contatosInativos ?? []}
                    titulo={<h2 className="text-sm font-semibold text-ink" data-titulo-contatos>Contatos ({contatosAtivos.length})</h2>}
                    onContatos={(ativos) => setContatosAtivos(ativos.map((c) => ({ id: c.id, nome: c.nome })))} />
                </aside>
                {/* Só o Frivo: a próxima manutenção combinada (retorno programado, com o módulo ligado e a permissão de ver),
                    embaixo dos contatos, no lugar que sobrava à direita */}
                {temModulo("retornos") && pode("retornos", "visualizar") && (
                  <section className="rounded-card border border-surface-border bg-white p-4 sm:p-5" data-manutencao-cliente>
                    <ProximaManutencao clienteId={initialData!.id} podeGerenciar={pode("retornos", "gerenciar")} />
                  </section>
                )}
                </div>
              </div>
              {/* Os outros dados do cadastro (fiscal, comercial, cobrança, obras), dois blocos por linha no computador */}
              <div className="grid gap-x-8 gap-y-6 items-start lg:grid-cols-2 empty:hidden" data-outros-dados-cliente>
                <FichaCliente cliente={initialData!} layoutField padraoFornecedor={perfis.fornecedor && temModulo("financeiro") ? initialData!.fornecedor : null} />
              </div>
            </div>
          )}
          <fieldset disabled={!podeSalvar && !consulta} className={cn("min-w-0", !consulta && "space-y-4")}>

      {/* DADOS — na consulta é a ficha (acima): o formulário nem é montado */}
      {!consulta && (<>
        <SecaoCadastro {...secao("geral")} titulo="Dados gerais" icone={<Building2 className="w-4 h-4" />}>
          {isEditing && (
            <div className="flex items-center gap-3 pb-1">
              <LogoUpload compacto clienteId={initialData!.id} logoInicial={initialData!.logo} />
            </div>
          )}
          <div className="grid gap-4 grid-cols-1 sm:grid-cols-2 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.3fr)_minmax(0,0.9fr)]" data-linha-identificacao>
            <FormField label="Tipo de pessoa" required name="tipoPessoa">
              <Select {...register("tipoPessoa")} data-campo-tipo-pessoa>
                <option value="JURIDICA">Pessoa jurídica</option>
                <option value="FISICA">Pessoa física</option>
                <option value="ESTRANGEIRA">Estrangeira</option>
              </Select>
            </FormField>
            <FormField label={tipoPessoa === "ESTRANGEIRA" ? "Documento" : tipoPessoa === "FISICA" ? "CPF" : "CNPJ"} name="cpfCnpj" formato={tipoPessoa === "ESTRANGEIRA" ? undefined : formatoDoDocumento(tipoPessoa)}>
              <div className="flex gap-2">
                <Input {...regDocumento} onBlur={(e) => { void regDocumento.onBlur(e); void conferirExistente(e.target.value); }}
                  placeholder={tipoPessoa === "ESTRANGEIRA" ? "Passaporte ou identificação fiscal" : tipoPessoa === "FISICA" ? "000.000.000-00" : "00.000.000/0001-00"} valido={!erros.erroDe("cpfCnpj") && !!cnpjInfo} className="flex-1" />
                {tipoPessoa === "JURIDICA" && (
                  <Button type="button" variant="secondary" loading={buscandoCnpj} onClick={buscarCnpj} aria-label="Consultar dados" className="shrink-0" data-consultar-cnpj>
                    {!buscandoCnpj && <Search className="w-4 h-4" />}
                    <span className="ml-1">Consultar<span className="max-sm:hidden"> dados</span></span>
                  </Button>
                )}
              </div>
            </FormField>
            {/* Tela única (22/12, retorno do Edione: discreto): Cliente e Fornecedor são duas caixas pequenas, padrão do
                sistema, na mesma linha de Tipo de pessoa e CPF/CNPJ (a 390, as duas lado a lado numa linha) */}
            <fieldset className="min-w-0 flex flex-col gap-1.5" data-perfis-cadastro>
              <legend className="flex items-center gap-1 text-sm font-medium text-ink mb-1.5">
                Este cadastro é <span className="text-atrasado" aria-hidden>*</span> <Dica rotulo="Cliente e fornecedor" texto={DICA_PERFIS} />
              </legend>
              <div className="flex items-center gap-5 min-h-[38px]">
                {PERFIS.map(({ id, rotulo }) => {
                  const marcado = perfis[id];
                  const permitido = id === "cliente" ? podeCliente || (!isEditing && pode("clientes", "criar")) : podeFornecedor;
                  return (
                    <label key={id} data-etiqueta-form={id} data-marcada={marcado ? "1" : "0"}
                      title={permitido ? undefined : id === "cliente" ? "Pede Clientes › Criar ou Editar" : MOTIVO_SEM_PERFIL_FORNECEDOR}
                      className={cn("inline-flex items-center gap-2 min-h-[44px] text-sm text-ink select-none", permitido ? "cursor-pointer" : "cursor-not-allowed opacity-60")}>
                      <input type="checkbox" className="w-4 h-4 shrink-0 accent-acento cursor-pointer disabled:cursor-not-allowed" checked={marcado} disabled={!permitido} data-perfil={id}
                        onChange={(e) => alternarPerfil(id, e.target.checked)} />
                      {rotulo}
                    </label>
                  );
                })}
              </div>
              {erroPerfis && <p className="text-xs text-atrasado" role="alert" data-erro-perfis>{erroPerfis}</p>}
            </fieldset>
          </div>
          {/* Os marcadores do cadastro (a lista da OS e do orçamento), de cliente e de fornecedor: na edição do cliente gravam
              na hora; no cadastro novo e no que é só fornecedor, junto com ele */}
          <MarcadoresOs osId={null} rota={isEditing ? `/api/clientes/${initialData!.id}/marcadores` : null} className=""
              iniciais={isEditing ? (initialData!.marcadores ?? []).map((v) => v.marcador) : marcadores} podeEditar={podeSalvar} podeCadastrar={pode("clientes", "editar") || pode("ordens", "editar") || podeFornecedor} onMudar={setMarcadores} />
          {avisosConsulta && tipoPessoa === "JURIDICA" && (
            <AvisosDaConsulta situacao={avisosConsulta.situacao} mudancas={avisosConsulta.mudancas}
              onManterRazao={(era) => { setValue("nome", era, { shouldDirty: true }); setRazaoSocialBloqueada(false); setAvisosConsulta((a) => a && { ...a, mudancas: a.mudancas && { ...a.mudancas, razaoSocial: null } }); }}
              onUsarEndereco={(campos) => {
                for (const c of CAMPOS_ENDERECO) setValue(c, c === "estado" ? campos[c].toUpperCase().slice(0, 2) : campos[c], { shouldDirty: true });
                setAvisosConsulta((a) => a && { ...a, mudancas: a.mudancas && { ...a.mudancas, endereco: null } });
              }} />
          )}
          {achado && <AvisoCadastroAchado achado={achado} perfis={perfis} />}
          {/* Cadastro novo: telefone, e-mail ou nome de quem já está na empresa, matriz e filial (só avisa) */}
          {!isEditing && !avulso && <AvisoParecidos semDocumento dados={{ nome: watch("nome"), nomeFantasia: watch("nomeFantasia"), documento: tipoPessoa === "ESTRANGEIRA" ? null : watch("cpfCnpj"), telefone: telefoneVal, celular: celularVal, email: watch("email") }} />}
          {tipoPessoa === "ESTRANGEIRA" && (
            <FormGrid>
              <FormField label="País" name="pais">
                <Input {...register("pais")} maxLength={60} placeholder="Ex.: Paraguai" data-campo-pais />
              </FormField>
            </FormGrid>
          )}
          {/* Na empresa, o nome fantasia vem primeiro e é obrigatório; a razão social fica em Informações fiscais (23/12) */}
          <FormGrid cols={3}>
            {empresa ? (
              <FormField label={tipoPessoa === "ESTRANGEIRA" ? "Nome" : "Nome fantasia"} required name="nomeFantasia" className="sm:col-span-2">
                <Input {...register("nomeFantasia")} maxLength={NOME_CLIENTE_MAX} caixa="nome" />
              </FormField>
            ) : (
              <FormField label="Nome completo" required name="nome" className="sm:col-span-2">
                <Input {...register("nome")} maxLength={NOME_CLIENTE_MAX} caixa="nome" />
              </FormField>
            )}
            <FormField label="Código" name="codigo" dica="Código próprio da empresa para este cadastro. Opcional e sem repetir.">
              <Input {...register("codigo")} maxLength={CODIGO_CADASTRO_MAX} data-campo-codigo />
            </FormField>
          </FormGrid>
          {/* IN-10: o telefone, o celular e o e-mail do próprio cadastro (a lista e a OS já usam) */}
          <div data-contato-do-cadastro>
            <FormGrid cols={3}>
              <FormField label="Telefone" name="telefone" formato={deFora ? undefined : "telefone"} required={exigidos.has("telefone") && !soFornecedor}>
                <PhoneInput {...register("telefone")} placeholder={deFora ? "Com o código do país" : "(00) 0000-0000"} />
              </FormField>
              <FormField label="Celular" name="celular" formato={deFora ? undefined : "telefone"} required={exigidos.has("celular") && !soFornecedor}>
                <PhoneInput {...register("celular")} placeholder={deFora ? "Com o código do país" : "(00) 00000-0000"} />
              </FormField>
              <FormField label="E-mail" name="email" formato="email" required={exigidos.has("email") && !soFornecedor}>
                <Input {...register("email")} type="email" placeholder="contato@cliente.com.br" />
              </FormField>
            </FormGrid>
          </div>
        </SecaoCadastro>

        <SecaoCadastro {...secao("adicionais")} titulo="Informações adicionais" icone={<IdCard className="w-4 h-4" />}
          resumo={LABELS_SEGMENTO[watch("segmento") ?? ""]}>
          <FormGrid cols={4}>
            {!empresa && (
              <FormField label="Apelido" name="nomeFantasia">
                <Input {...register("nomeFantasia")} maxLength={NOME_CLIENTE_MAX} caixa="nome" />
              </FormField>
            )}
            {!empresa && <FormField label="RG" name="rg"><Input {...register("rg")} maxLength={20} data-campo-rg /></FormField>}
            <FormField label={empresa ? "Data de abertura" : "Data de nascimento"} name="dataNascimento">
              <InputData value={(watch("dataNascimento") as unknown as string) || ""} aria-label={empresa ? "Data de abertura" : "Data de nascimento"}
                onChange={(v) => setValue("dataNascimento", v as any, { shouldDirty: true })} />
            </FormField>
            {/* CLI-04 (decisão de 07/12): o Segmento volta ao formulário; a lista já filtra e mostra por ele */}
            {perfis.cliente && (
              <FormField label="Segmento" name="segmento">
                <Select {...register("segmento")} placeholder="Sem segmento" data-segmento-cliente>
                  {Object.entries(LABELS_SEGMENTO).map(([v, r]) => <option key={v} value={v}>{r}</option>)}
                </Select>
              </FormField>
            )}
            {perfis.cliente && (
              <FormField label="Modelo de relatório" name="relatorioModeloId" dica="O que aparece no relatório da OS deste cliente. Sem escolha, vale o modelo do tipo de OS; sem ele, o padrão da empresa.">
                <Select value={watch("relatorioModeloId") ?? ""} onChange={(e) => setValue("relatorioModeloId", e.target.value, { shouldDirty: true })} data-modelo-relatorio-cliente>
                  <option value="">{PADRAO_DA_EMPRESA}</option>
                  {modelosRelatorio.map((m) => <option key={m.id} value={m.id}>{m.nome}</option>)}
                </Select>
              </FormField>
            )}
          </FormGrid>
        </SecaoCadastro>

        {/* Informações fiscais: recolhida por padrão, abre com a busca do CNPJ. A razão social fica aqui, como no Conta Azul */}
        <SecaoCadastro {...secao("fiscais")} titulo="Informações fiscais" icone={<Receipt className="w-4 h-4" />} resumo={empresa ? watch("nome") : undefined}>
          <div className="space-y-4" data-secao-fiscal>
            {empresa && (
              <FormField label="Razão social" name="nome" hint={(watch("nome") ?? "").trim() ? undefined : "Sem razão social, a nota fiscal sai com o nome fantasia."}>
              <div className="relative">
                <Input {...register("nome")} maxLength={NOME_CLIENTE_MAX} caixa="nome" valido={!erros.erroDe("nome") && razaoSocialBloqueada} readOnly={razaoSocialBloqueada} className={razaoSocialBloqueada ? "bg-surface-linha text-ink-muted pr-20" : ""} />
                {razaoSocialBloqueada && (
                  <div className="absolute right-2 top-1/2 -translate-y-1/2 flex items-center gap-1">
                    <Lock className="w-3.5 h-3.5 text-ink-muted" />
                    <button type="button" onClick={() => setRazaoSocialBloqueada(false)} className="text-[11px] text-frivo-600 hover:underline flex items-center gap-0.5">
                      <Pencil className="w-3 h-3" /> Editar
                    </button>
                  </div>
                )}
              </div>
              </FormField>
            )}
            <FormGrid cols={4}>
              {perfis.cliente && (<>
                <FormField label="Optante pelo Simples Nacional?" dica="Ao marcar Sim, não há retenção de PIS, Cofins e CSLL nas notas de serviço deste cliente.">
                  <div className="flex gap-2" role="radiogroup" aria-label="Optante pelo Simples Nacional">
                    {[{ v: true, r: "Sim" }, { v: false, r: "Não" }].map((o) => (
                      <button key={o.r} type="button" role="radio" aria-checked={optanteSimplesVal === o.v}
                        onClick={() => setValue("optanteSimples", o.v, { shouldDirty: true })}
                        className={cn("flex-1 h-11 rounded-lg border text-sm font-medium transition-colors",
                          optanteSimplesVal === o.v ? "border-acento bg-frivo-50 text-frivo-700" : "border-surface-campo bg-white text-ink hover:bg-surface-alt")}>
                        {o.r}
                      </button>
                    ))}
                  </div>
                </FormField>
                {/* 17/12, item 3: com a regra automática ligada (Dados fiscais), órgão público retém o IRRF de órgão público */}
                <FormField label="Órgão público?" dica="Ao marcar Sim e com a retenção automática ligada em Dados fiscais, o IRRF sai com a alíquota de órgão público (4,80% no padrão).">
                  <div className="flex gap-2" role="radiogroup" aria-label="Órgão público" data-campo-orgao-publico>
                    {[{ v: true, r: "Sim" }, { v: false, r: "Não" }].map((o) => (
                      <button key={o.r} type="button" role="radio" aria-checked={orgaoPublicoVal === o.v}
                        onClick={() => setValue("orgaoPublico", o.v, { shouldDirty: true })}
                        className={cn("flex-1 h-11 rounded-lg border text-sm font-medium transition-colors",
                          orgaoPublicoVal === o.v ? "border-acento bg-frivo-50 text-frivo-700" : "border-surface-campo bg-white text-ink hover:bg-surface-alt")}>
                        {o.r}
                      </button>
                    ))}
                  </div>
                </FormField>
              </>)}
              <FormField label="Indicador de Inscrição estadual">
                <Select {...register("indicadorInscricaoEstadual")} placeholder="Selecione">
                  <option value="CONTRIBUINTE">Contribuinte</option>
                  <option value="ISENTO">Isento</option>
                  <option value="NAO_CONTRIBUINTE">Não contribuinte</option>
                </Select>
              </FormField>
              <FormField label="Inscrição estadual"><Input {...register("inscricaoEstadual")} placeholder="Isento ou número" /></FormField>
              <FormField label="Inscrição municipal"><Input {...register("inscricaoMunicipal")} placeholder="Número" /></FormField>
              {perfis.cliente && (
                <FormField label="Inscrição SUFRAMA"><Input {...register("inscricaoSuframa")} placeholder="Número (Zona Franca)" /></FormField>
              )}
            </FormGrid>
          </div>
        </SecaoCadastro>

        {/* Endereço principal (o de cobrança e da nota fiscal): campos do cadastro, preenchidos pela consulta do
            CNPJ ou pelo CEP. Os locais de atendimento ficam na aba Endereços. */}
        <SecaoCadastro {...secao("endereco")} titulo={soFornecedor ? "Endereço" : "Endereço principal"} icone={<MapPin className="w-4 h-4" />} dica={soFornecedor ? undefined : DICA_ENDERECO_PRINCIPAL}
          resumo={[watch("cidade"), watch("estado")].filter(Boolean).join(", ")}>
          <div className="space-y-4" data-endereco-principal>
            <FormGrid cols={4}>
              {/* O campo de CEP de todo formulário (lib/cep pelo CampoCep): completou, preenche rua, bairro, cidade e UF */}
              {deFora ? (
                <FormField label="Código postal" name="cep"><Input {...register("cep")} maxLength={20} data-codigo-postal /></FormField>
              ) : <CampoCep nome="cep" required={exigidos.has("cep") && !soFornecedor} valor={watch("cep") ?? ""} onValor={(v) => setValue("cep", v, { shouldDirty: true })}
                onEndereco={(d) => {
                  const novo = enderecoDoCep({ endereco: watch("endereco"), bairro: watch("bairro"), cidade: watch("cidade"), estado: watch("estado") }, d, { logradouro: "endereco", bairro: "bairro", cidade: "cidade", estado: "estado" });
                  for (const [k, v] of Object.entries(novo)) setValue(k as "endereco", (v as string) ?? "", { shouldDirty: true });
                }} />}
              <FormField label="Logradouro" className="sm:col-span-2" name="endereco">
                <Input {...register("endereco")} caixa="endereco" placeholder="Rua, avenida…" />
              </FormField>
              <CampoNumero nome="numero" valor={watch("numero") ?? ""} onValor={(v) => setValue("numero", v, { shouldDirty: true })} />
              <FormField label="Complemento"><Input {...register("complemento")} caixa="endereco" /></FormField>
              <FormField label="Bairro"><Input {...register("bairro")} caixa="endereco" /></FormField>
              {/* A cidade sai da lista nacional de municípios (IBGE); escolher sem UF preenche a UF também */}
              <FormField label="Cidade" name="cidade">
                {deFora ? <Input {...register("cidade")} caixa="endereco" /> : <CampoMunicipio cidade={watch("cidade") ?? ""} uf={watch("estado") ?? ""}
                  onChange={({ cidade, uf }) => { setValue("cidade", cidade, { shouldDirty: true }); setValue("estado", uf, { shouldDirty: true }); }} />}
              </FormField>
              {deFora ? <FormField label="Estado ou província"><Input {...register("estado")} maxLength={60} /></FormField> : <FormField label="UF">
                <Select {...register("estado")} placeholder="UF">
                  {ESTADOS_BR.map((uf) => (<option key={uf} value={uf}>{uf}</option>))}
                </Select>
              </FormField>}
            </FormGrid>
          </div>
        </SecaoCadastro>

        {/* Os contatos valem para cliente e para fornecedor, como no Conta Azul */}
        <div id="contatos" className="scroll-mt-24" data-secao-contatos>
        <SecaoCadastro {...secao("contatos")} titulo="Contatos" icone={<Users className="w-4 h-4" />} selo={isEditing ? contatosAtivos.length : contatosNovos.length}>
          {isEditing ? (
            <ContatosManager comMatricula={orgaoPublicoVal} clienteId={initialData!.id} contatosIniciais={initialData!.contatosCliente ?? []} inativosIniciais={initialData!.contatosInativos ?? []}
              sugestao={sugestaoContato ? { nome: watch("nome"), email: sugestaoContato.email, telefone: sugestaoContato.telefone } : null}
              prefillNonce={consultaNonce} />
          ) : (
            <ContatosLocal contatos={contatosNovos} onChange={setContatosNovos} />
          )}
        </SecaoCadastro>
        </div>

        {/* Tela única: as seções do cliente só com a etiqueta Cliente (desmarcar esconde; nada é apagado) */}
        {perfis.cliente && (<>
        {/* LOCAIS: os locais do cliente (unidades no banco), ligados às OS, aos equipamentos, aos contratos e ao PMOC.
            Quem pode editar o cliente adiciona, edita e inativa daqui; na consulta, a lista está na aba Geral. */}
        <SecaoCadastro {...secao("enderecos")} titulo="Locais" icone={<MapPin className="w-4 h-4" />} dica={DICA_LOCAIS}
          selo={isEditing ? (enderecosLocais ?? initialData!.unidades ?? []).length : unidadesNovas.length}>
          {isEditing ? (
            <UnidadesManager clienteId={initialData!.id} unidadesIniciais={initialData!.unidades ?? []} inativosIniciais={initialData!.unidadesInativas ?? []}
              somenteLeitura={!pode("clientes", "editar")}
              contatos={(initialData!.contatosCliente ?? []).map((c) => ({ id: c.id, nome: c.nome }))}
              razaoSocialCliente={tipoPessoa === "FISICA" ? null : watch("nome")}
              enderecoCliente={{ endereco: watch("endereco"), numero: watch("numero"), complemento: watch("complemento"), bairro: watch("bairro"), cidade: watch("cidade"), estado: watch("estado"), cep: watch("cep"), telefone: initialData!.telefone }}
              onLocais={setEnderecosLocais}
              onEnderecoClienteAtualizado={(e) => {
                // PJ4.2 (decisão 12): o local Principal levou junto o endereço principal (com o "sim"): o formulário
                // passa a mostrar o novo — salvar depois não volta ao antigo
                for (const c of CAMPOS_ENDERECO) setValue(c, e[c] ?? "");
              }} />
          ) : (
            <div className="space-y-3">
              {temEndereco(enderecoAtual) && (
                <p className="text-sm text-ink-muted" data-principal-automatico>O endereço principal vira o local principal ao salvar, com o nome do cliente.</p>
              )}
              <UnidadesLocal unidades={unidadesNovas} onChange={setUnidadesNovas} principalNoCadastro={temEndereco(enderecoAtual)} />
            </div>
          )}
        </SecaoCadastro>

        {/* Cobrança e faturamento: para onde vão as faturas/cobranças (sem e-mail/WhatsApp, vai ao contato principal) */}
        <SecaoCadastro {...secao("cobranca")} titulo="Cobrança e faturamento" icone={<Wallet className="w-4 h-4" />} resumo={emailsFaturamento.join(", ")}>
          <FormGrid>
            <FormField label="E-mails de cobrança" name="emailsFaturamento" dica="Pode informar mais de um e-mail. Sem nenhum, a cobrança vai aos contatos marcados em Notas Fiscais e Boletos, na aba Comunicação; sem eles, ao principal.">
              <EmailsInput value={emailsFaturamento} onChange={setEmailsFaturamento} />
            </FormField>
            <FormField label="WhatsApp de cobrança" name="whatsappFaturamento" formato="telefone" dica="Sem este número, vai ao contato marcado em Notas Fiscais e Boletos por WhatsApp; sem ele, ao contato principal.">
              <WhatsAppInput {...register("whatsappFaturamento")} placeholder="(00) 00000-0000" />
            </FormField>
          </FormGrid>
          {/* Pedido de compra: a caixa diz se exige; marcada, abre quando (Para faturar | Para executar e faturar) */}
          <div className="space-y-2" data-pedido-compra>
            <div className="flex items-center gap-2">
              <label className="flex items-center gap-3 min-h-[44px] text-sm font-medium text-ink cursor-pointer">
                <input
                  type="checkbox" className="w-4 h-4 shrink-0 accent-acento cursor-pointer" data-exige-pedido
                  checked={modoPedido !== "NAO"}
                  onChange={(e) => setModoPedido(e.target.checked ? "FATURAR" : "NAO")}
                />
                Exige pedido de compra
              </label>
              <Dica rotulo="Exige pedido de compra" texto={<>
                O cliente só paga com o pedido de compra dele.<br />
                <strong>{ROTULO_MODO_PEDIDO.FATURAR}:</strong> {DICA_MODO_PEDIDO.FATURAR}<br />
                <strong>{ROTULO_MODO_PEDIDO.EXECUTAR}:</strong> {DICA_MODO_PEDIDO.EXECUTAR}<br />
                Um local pode ter a sua regra, no cadastro do local.
              </>} />
            </div>
            {modoPedido !== "NAO" && (
              <div className="flex flex-col sm:flex-row gap-2 sm:max-w-xl" role="radiogroup" aria-label="Quando o pedido de compra é exigido" data-modo-pedido>
                {MODOS_PEDIDO.filter((m) => m !== "NAO").map((m) => (
                  <button key={m} type="button" role="radio" aria-checked={modoPedido === m} data-modo={m}
                    onClick={() => setModoPedido(m)}
                    className={cn("flex-1 min-h-[44px] px-3 rounded-lg border text-sm font-medium transition-colors",
                      modoPedido === m ? "border-acento bg-frivo-50 text-frivo-700" : "border-surface-campo bg-white text-ink hover:bg-surface-alt")}>
                    {ROTULO_MODO_PEDIDO[m]}
                  </button>
                ))}
              </div>
            )}
          </div>
          {/* Contato de compras: só quando o cliente exige o pedido (é quem emite o pedido) */}
          {modoPedido !== "NAO" && (
            <div data-contato-compras><FormGrid>
              <FormField label="Contato de compras" dica="Quem emite o pedido do cliente: aparece na gaveta do pedido para cobrar quem precisa.">
                <Input caixa="nome" {...register("comprasNome")} placeholder="Nome" aria-label="Nome do contato de compras" />
              </FormField>
              <FormField label="E-mail de compras" name="comprasEmail" formato="email">
                <Input {...register("comprasEmail")} type="email" placeholder="compras@cliente.com.br" />
              </FormField>
              <FormField label="Telefone de compras" name="comprasTelefone" formato="telefone">
                <PhoneInput {...register("comprasTelefone")} placeholder="(00) 0000-0000" />
              </FormField>
            </FormGrid>
            <div className="mt-3" data-lembretes-cliente>
              <ToggleSwitch
                label="Lembrar o contato de compras por e-mail" checked={lembretesPedido} onChange={setLembretesPedido}
                dica="Lembretes do pedido de compra pendente, nos dias definidos em Configurações › Orçamentos e propostas, com o link do portal. O contato de compras vê a seção “Pedido de compra” no portal com este mesmo e-mail."
              />
            </div></div>
          )}
          <ToggleGroup title="Preferências de cobrança">
            <ToggleSwitch
              label="Agrupa adicionais na fatura" checked={agrupaAdicionais} onChange={setAgrupaAdicionais}
              dica="Serviços adicionais entram na mesma fatura do contrato, em vez de faturas separadas."
            />
            <ToggleSwitch
              label="Fatura com aprovação do cliente" checked={faturaComAprovacao} onChange={setFaturaComAprovacao}
              dica="No Faturar o mês, a fatura vai antes, pelo link, para o cliente aprovar (órgão público, indústria). Aprovada, a nota sai."
            />
            <ToggleSwitch
              label="Uma fatura por contrato" checked={faturaPorContrato} onChange={setFaturaPorContrato}
              dica="No Faturar o mês, cada contrato do cliente sai numa fatura própria; as OS e os orçamentos avulsos, numa fatura à parte."
            />
          </ToggleGroup>
        </SecaoCadastro>

        </>)}

        {!consulta && perfis.fornecedor && temModulo("financeiro") && (
          <SecaoCadastro {...secao("padrao-fornecedor")} titulo="Padrão das compras" icone={<Wallet className="w-4 h-4" />} dica={DICA_PADRAO_FORNECEDOR}>
            <PadraoFornecedor valor={padraoFornecedor} onChange={setPadraoFornecedor} podeEditar={podeFornecedor && podeSalvar} />
          </SecaoCadastro>
        )}

        {/* As do fornecedor só com a etiqueta Fornecedor (os anexos existem depois de gravado) */}
        {perfis.fornecedor && idFornecedor && (
          <SecaoCadastro {...secao("anexos-fornecedor")} titulo={perfis.cliente ? "Anexos do fornecedor" : "Anexos"} icone={<Paperclip className="w-4 h-4" />}>
            <div data-secao-fornecedor><AnexosFornecedor fornecedorId={idFornecedor} somenteLeitura={!podeFornecedor} semTitulo /></div>
          </SecaoCadastro>
        )}

        <SecaoCadastro {...secao("observacoes")} titulo="Observações" icone={<StickyNote className="w-4 h-4" />}>
          <FormField label="Observações internas" name="observacoes">
            <Textarea {...register("observacoes")} placeholder="Informações adicionais…" rows={3} />
          </FormField>
        </SecaoCadastro>
      </>)}

      {/* Os anexos do cliente, o acesso ao portal, o histórico e a comunicação: abas na consulta, seções na edição. O que só
          existe depois de salvar (portal, histórico, comunicação) não aparece no cadastro novo (IN-07). */}
      {(consulta || perfis.cliente) && (
        <SecaoCadastro {...secao("documentos")} titulo="Anexos" icone={<Paperclip className="w-4 h-4" />} selo={consulta ? undefined : qtdAnexos}>
          {isEditing
            ? <AnexosManager clienteId={initialData!.id} anexosIniciais={initialData!.anexos ?? []} somenteLeitura={consulta || !podeCliente} />
            : <AnexosLocal anexos={anexosNovos} onChange={setAnexosNovos} />}
        </SecaoCadastro>
      )}

      {isEditing && (consulta || perfis.cliente) && (
        <SecaoCadastro {...secao("portal")} titulo="Portal do cliente" icone={<Globe className="w-4 h-4" />} dica="Acesso individual por contato: convite por e-mail, senha provisória e revogação. Sem contato com acesso, ninguém deste cliente entra no portal.">
          {!temModulo("portal") ? (
            // Loja de Módulos: o módulo desligado guarda tudo (chave e acessos de cada contato) e volta igual ao religar
            <p className="text-sm text-ink-muted border border-dashed border-surface-border rounded-card p-4" data-portal-desligado-ficha>
              Portal do cliente desligado em Configurações › Empresa › Módulos. Os acessos ficam guardados.
            </p>
          ) : (
          <div className="min-w-0 space-y-4">
          {/* Na ficha (consulta) os botões ficam desligados: o caminho é o Editar, dito aqui (antes, nada explicava) */}
          {consulta && editarHref && (
            <p className="text-xs text-ink-muted" data-portal-consulta>
              Para dar acesso, reenviar o convite ou revogar, <Link href={editarHref} className="font-medium text-primary-600 hover:underline">edite o cliente</Link>.
            </p>
          )}
          {isEditing && !portalAtivo && initialData?.contatosCliente?.some((c) => c.temAcesso) && (
            <p className="text-xs text-atencao-texto bg-atencao-claro border border-atencao/30 rounded-card px-3 py-2" data-portal-legado-desligado>
              Portal desligado (cadastro antigo). Salvar o acesso de um contato ou enviar o convite religa.
            </p>
          )}
          {isEditing && <PortalContatos clienteId={initialData!.id} consulta={consulta} ativo={naTela("portal")} onGerenciar={irParaContatos} linkContatos={linkContatos} onAcessoLiberado={() => setPortalAtivo(true)} />}
          {isEditing && <fieldset disabled={consulta} className="min-w-0 empty:hidden"><PortalOrcamentoLocal clienteId={initialData!.id} ativo={naTela("portal")} /></fieldset>}
          </div>
          )}
        </SecaoCadastro>
      )}

      {/* HISTÓRICO: as atividades e as OS do cliente (a antiga aba Atendimento, IN-20), o cadastro de e para e o
          automático (OS, orçamentos, faturas e pagamentos, pedidos, portal, e-mails, contratos e notas) */}
      {isEditing && (
        <SecaoCadastro {...secao("historico")} titulo="Histórico do cliente" icone={<History className="w-4 h-4" />}>
          <HistoricoCadastroCliente clienteId={initialData!.id} ativo={naTela("historico")} />
          {conversasWhatsapp.length > 0 && (
            <FormSection title="Conversas do WhatsApp">
              <ConversasWhatsappCliente conversas={conversasWhatsapp} />
            </FormSection>
          )}
        </SecaoCadastro>
      )}

      {isEditing && (consulta || perfis.cliente) && (
        <SecaoCadastro {...secao("comunicacao")} titulo="Preferências de comunicação" icone={<Send className="w-4 h-4" />}
          dica={`Quais contatos recebem cada tipo de comunicação e por qual canal. Os contatos ficam em ${consulta ? "Geral" : "Contatos"}.`}>
          <fieldset disabled={consulta || !podeCliente} className="min-w-0 mb-6 space-y-3" data-emails-do-cliente>
            <h4 className="text-sm font-semibold text-ink">E-mails que o cliente recebe</h4>
            <div className="grid sm:grid-cols-2 gap-x-8">
              {EMAILS_DO_CLIENTE.map((e) => (
                <ToggleSwitch key={e.campo} checked={prefsEmail[e.campo]} onChange={(v) => setPrefsEmail((p) => ({ ...p, [e.campo]: v }))}
                  label={e.rotulo} dica={e.dica} disabled={consulta || !podeCliente} />
              ))}
            </div>
            <FormField label="E-mails em cópia" name="emailsCopia" dica="Recebem cópia dos boletos, cobranças, notas, orçamentos e avisos de OS enviados ao cliente.">
              <EmailsInput value={emailsCopia} onChange={setEmailsCopia} />
            </FormField>
            {!consulta && podeCliente && <p className="text-xs text-ink-muted">Vale depois de salvar o cadastro. Os contatos abaixo são salvos na hora.</p>}
          </fieldset>
          <fieldset disabled={consulta || !podeCliente} className="min-w-0"><ComunicacaoPreferencias clienteId={initialData!.id} ativo={naTela("comunicacao")} onGerenciar={irParaContatos} linkContatos={linkContatos} /></fieldset>
        </SecaoCadastro>
      )}
          </fieldset>
          </div>{/* fim do conteúdo */}
        </div>{/* fim do card */}
      </div>{/* fim do container */}
    </form>
    </ErrosDoFormulario>
  );
}

/** O CPF/CNPJ já está em outro cadastro: o nome, as etiquetas e "Abrir cadastro" (já com a etiqueta que faltava) */
function AvisoCadastroAchado({ achado, perfis }: { achado: CadastroAchado; perfis: Perfis }) {
  if (achado.oculto || !achado.href) {
    return <p className="text-xs text-atencao-texto" role="status" data-cadastro-achado>Este CPF/CNPJ já está cadastrado na empresa.</p>;
  }
  const falta = perfis.fornecedor && !achado.etiquetas?.includes("Fornecedor") ? "fornecedor"
    : perfis.cliente && !achado.etiquetas?.includes("Cliente") ? "cliente" : null;
  const href = falta ? `${achado.href}?perfil=${falta}` : achado.href;
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border border-atencao/30 bg-atencao-claro px-3 py-2 text-sm text-atencao-texto" role="status" data-cadastro-achado>
      <span>Já existe o cadastro <strong>{achado.nome}</strong>{achado.etiquetas?.length ? ` (${achado.etiquetas.join(", ")})` : ""} com este CPF/CNPJ{achado.ativo === false ? ", inativo" : ""}.</span>
      <a href={href} className="font-semibold underline underline-offset-2" data-abrir-cadastro-achado>Abrir cadastro</a>
    </div>
  );
}
