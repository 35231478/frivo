"use client";

import { useState, useEffect, useRef } from "react";
import { confirmar, toast } from "@/components/ui/avisos";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { marcarFormularioSalvo } from "@/lib/ui/sair-sem-salvar";
import { clienteSchema, NOME_CLIENTE_MAX, type ClienteInput } from "@/lib/validations";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { enderecoDoCep } from "@/lib/cep";
import { cnpjValido } from "@/lib/documento";
import { CampoCep } from "@/components/ui/campo-cep";
import { CampoMunicipio } from "@/components/municipios/campo-municipio";
import { enderecoDaConsulta, temEndereco, CAMPOS_ENDERECO, PERGUNTA_LOCAL_PRINCIPAL, perguntarAtualizarLocal } from "@/lib/clientes/endereco-principal";
import { itensDoNovo, sinaisDoCliente, veFinanceiroDoCliente } from "@/lib/clientes/cabecalho";
import { CabecalhoCliente, subtituloDoCliente } from "@/components/clientes/cabecalho-cliente";
import { ConversasWhatsappCliente, type ConversaDoCliente } from "@/components/clientes/conversas-whatsapp";
import { PhoneInput } from "@/components/ui/phone-input";
import { WhatsAppInput } from "@/components/ui/whatsapp-input";
import { EmailsInput } from "@/components/ui/emails-input";
import { FormField, FormSection, FormGrid } from "@/components/ui/form-field";
import { ErrosDoFormulario, IndicadorErroAba, ResumoDeErros, useErrosDoFormulario } from "@/components/ui/formulario-erros";
import { formatoDoDocumento, MSG_FORMATO, type ErrosDeCampo } from "@/lib/forms/erros";
import { camposExigidos, faltandoNoCliente } from "@/lib/clientes/campos-obrigatorios";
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
import { DICA_MODO_PEDIDO, MODOS_PEDIDO, ROTULO_MODO_PEDIDO, camposDoModo, modoDoCliente, type ModoPedido } from "@/lib/pedido-cliente/regra";
import type { Cliente, Tecnico, Unidade, Configuracao, ContatoCliente } from "@prisma/client";
import type { ContatoSeguro } from "@/lib/contato-cliente";
import {
  Search, FileCheck, Lock, Pencil, FileText, MapPin, Headset, History,
  Building2, DollarSign, Users, Paperclip, Globe, Send, Receipt, ChevronDown, Wallet,
  MessageCircle,
} from "lucide-react";
import { AlertaPerdasCliente, type PerdasCliente } from "@/components/financeiro/alerta-perdas-cliente";
import { FichaCliente } from "@/components/clientes/ficha-cliente";
import type { ObraEntregueFicha } from "@/lib/projetos/entrega-server";
import { NomeNaTrilha } from "@/components/layout/nome-na-trilha";
import type { ResumoSatisfacao } from "@/lib/clientes/satisfacao";

const DICA_PERFIS = "Cliente: OS, orçamentos, contratos e contas a receber. Fornecedor: contas a pagar e compras. Desmarcar não apaga nada.";
const MOTIVO_SEM_PERFIL_FORNECEDOR = "Pede Financeiro › Fluxo de caixa ou Configurações › Gerenciar";

type ResponsavelItem = Pick<Tecnico, "id" | "nome" | "crea">;
export interface FornecedorAvulsoForm { id: string; nome: string; documento: string | null; telefone: string | null; email: string | null; observacoes: string | null; perfilFornecedor: boolean }
/** O tipo de pessoa pelo documento gravado no fornecedor (11 dígitos: CPF; 14: CNPJ; outro texto: estrangeiro) */
function tipoDoDocumento(doc: string | null): "FISICA" | "JURIDICA" | "ESTRANGEIRA" {
  const d = (doc ?? "").replace(/\D/g, "");
  return d.length === 11 ? "FISICA" : d.length === 14 || !doc?.trim() ? "JURIDICA" : "ESTRANGEIRA";
}
interface CadastroAchado { tipo: "cliente" | "fornecedor"; nome?: string; href?: string; etiquetas?: string[]; oculto?: boolean }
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
    /** Frente F, item 5: o fornecedor ligado (etiqueta Fornecedor do cadastro único) */
    fornecedor?: { id: string; nome: string; perfilFornecedor?: boolean } | null;
    marcadores?: { marcador: Marcador }[] | null;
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
}

const IDS_ABAS = ["geral", "enderecos", "portal", "documentos", "historico", "comunicacao"];
/** Links antigos: ?aba=relacionamento virou o Histórico automático; ?aba=atendimento entrou no Histórico (IN-20) */
const ABA_ANTIGA: Record<string, string> = { relacionamento: "historico", atendimento: "historico" };

const ESTADOS_BR = [
  "AC","AL","AP","AM","BA","CE","DF","ES","GO","MA","MT","MS","MG",
  "PA","PB","PR","PE","PI","RJ","RN","RS","RO","RR","SC","SP","SE","TO",
];
const DICA_ENDERECO_PRINCIPAL ="O endereço de cobrança, que vai na nota fiscal. A consulta do CNPJ preenche os campos vazios; o CEP completa a rua, o bairro e a cidade.";
const DICA_LOCAIS = "Onde o serviço acontece: cada local tem seus equipamentos, OS, contratos e PMOC. O Principal é o padrão das telas.";

// Mapeia cada campo à aba onde ele está: o ponto vermelho da aba e o "abre a aba sozinha" (ERRO NO CAMPO)
const CAMPO_ABA: Record<string, string> = {
  tipoPessoa: "geral", cpfCnpj: "geral", pais: "geral", perfis: "geral", nome: "geral", nomeFantasia: "geral", inscricaoEstadual: "geral",
  optanteSimples: "geral", orgaoPublico: "geral", indicadorInscricaoEstadual: "geral", inscricaoMunicipal: "geral", inscricaoSuframa: "geral",
  statusFinanceiro: "geral", ativo: "geral", segmento: "geral",
  email: "geral", telefone: "geral", celular: "geral", contato: "geral",
  emailsFaturamento: "geral", whatsappFaturamento: "geral",
  comprasNome: "geral", comprasEmail: "geral", comprasTelefone: "geral",
  observacoes: "geral",
  endereco: "geral", numero: "geral", complemento: "geral", bairro: "geral", cidade: "geral", estado: "geral", cep: "geral",
};

// Painel de aba (componente estável no escopo do módulo para não remontar
// os campos a cada render — abas inativas ficam apenas ocultas via CSS).
function Painel({ ativo, id, children }: { ativo: boolean; id: string; children: React.ReactNode }) {
  return <div className={cn("space-y-8", !ativo && "hidden")} data-aba-painel={id}>{children}</div>;
}

export function ClienteForm({ initialData, totalProximos30Dias, valorEmAtraso, emAtraso, perdas12m, excluivel, consulta: consultaPedida, abaInicial, satisfacaoAceite, conversasWhatsapp = [], fornecedorAvulso, perfilInicial }: ClienteFormProps) {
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
  const [marcadores, setMarcadores] = useState<Marcador[]>([]);
  const soFornecedor = !initialData && !perfis.cliente;
  const podeCliente = pode("clientes", isEditing ? "editar" : "criar");
  const podeSalvar = soFornecedor ? podeFornecedor : podeCliente;
  const [enviandoFornecedor, setEnviandoFornecedor] = useState(false);
  // "Mesmo CPF/CNPJ abre o cadastro que já existe, nunca cria outro": o achado aparece embaixo do campo
  const [achado, setAchado] = useState<CadastroAchado | null>(null);
  const [buscandoCnpj, setBuscandoCnpj] = useState(false);
  const [unidadesNovas, setUnidadesNovas] = useState<UnidadeLocal[]>([]);
  const [anexosNovos, setAnexosNovos] = useState<AnexoLocal[]>([]);
  const [contatosNovos, setContatosNovos] = useState<ContatoLocal[]>([]);
  const [razaoSocialBloqueada, setRazaoSocialBloqueada] = useState(false);
  // Autofill da consulta de CNPJ na edição: o endereço/contato da consulta viram sugestão para os
  // managers (abrem o formulário já preenchido ao clicar em "Novo"); o nonce dispara o efeito.
  const [sugestaoContato, setSugestaoContato] = useState<ContatoConsulta | null>(null);
  const [consultaNonce, setConsultaNonce] = useState(0);
  const [config, setConfig] = useState<Partial<Configuracao>>({});

  // Abas
  // Na consulta (igual ao Field), os locais estão na Geral: o link antigo ?aba=enderecos abre a Geral
  const abaPedida0 = abaInicial ? ABA_ANTIGA[abaInicial] ?? abaInicial : "";
  const abaPedida = consulta && abaPedida0 === "enderecos" ? "geral" : abaPedida0;
  const [aba, setAba] = useState(IDS_ABAS.includes(abaPedida) && (isEditing || !["historico", "comunicacao", "portal"].includes(abaPedida)) ? abaPedida : "geral");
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
  // o atalho é um link para a edição já em Dados gerais › Contatos; na edição, troca a aba e rola até lá.
  const linkContatos = consulta ? `/clientes/${initialData!.id}/editar?aba=geral#contatos` : undefined;
  const irParaContatos = () => {
    setAba("geral");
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
  const [prefsEmail] = useState({
    emailReceberBoletos: initialData?.emailReceberBoletos ?? true,
    emailReceberRelatorios: initialData?.emailReceberRelatorios ?? true,
    emailReceberLembretes: initialData?.emailReceberLembretes ?? true,
    emailReceberConfirmacoes: initialData?.emailReceberConfirmacoes ?? true,
    emailReceberOrcamentos: initialData?.emailReceberOrcamentos ?? true,
    emailReceberOs: initialData?.emailReceberOs ?? true,
  });
  const [emailsCopia] = useState<string[]>(initialData?.emailsCopia ?? []);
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
  }, []);

  const {
    register, handleSubmit, setValue, watch, getValues,
    formState: { errors, isSubmitting },
  } = useForm<ClienteInput>({
    resolver: zodResolver(clienteSchema),
    // O foco no 1º erro é do padrão do formulário (abre a aba certa antes de focar)
    shouldFocusError: false,
    defaultValues: initialData
      ? {
          tipoPessoa: initialData.tipoPessoa, nome: initialData.nome,
          nomeFantasia: initialData.nomeFantasia ?? "", cpfCnpj: initialData.cpfCnpj ?? "",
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
            tipoPessoa: tipoDoDocumento(avulso.documento), nome: avulso.nome,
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
    rhf: errors, abaDoCampo: CAMPO_ABA, abrirAba: setAba,
    abrirSecao: (s) => { if (["optanteSimples", "orgaoPublico", "indicadorInscricaoEstadual", "inscricaoEstadual", "inscricaoMunicipal", "inscricaoSuframa"].includes(s)) setFiscalAberto(true); },
  });
  // Trocou o tipo de pessoa (ex.: PJ → PF depois de consultar o CNPJ): o nome volta a ser editável
  useEffect(() => { setRazaoSocialBloqueada(false); }, [tipoPessoa]);
  const telefoneVal = watch("telefone") ?? "";
  const celularVal = watch("celular") ?? "";
  const ativoVal = watch("ativo") ?? true;
  const optanteSimplesVal = watch("optanteSimples") ?? false;
  const orgaoPublicoVal = watch("orgaoPublico") ?? false;
  // Informações fiscais: seção avançada, recolhida por padrão (só abre quem vai emitir nota).
  const [fiscalAberto, setFiscalAberto] = useState(false);

  async function buscarCnpj() {
    const cnpj = watch("cpfCnpj")?.replace(/\D/g, "") ?? "";
    // Sem os 14 dígitos (ou com dígito verificador errado) não consulta, e diz por quê
    // O erro fica no CAMPO do CNPJ (borda vermelha + mensagem abaixo), com foco nele
    const noCnpj = (m: string) => { erros.definirCampo("cpfCnpj", m); erros.focar("cpfCnpj"); };
    if (cnpj.length !== 14) { noCnpj(MSG_FORMATO.cnpjIncompleto); return; }
    if (!cnpjValido(cnpj)) { noCnpj(MSG_FORMATO.cnpjInvalido); return; }
    setBuscandoCnpj(true); erros.limpar("cpfCnpj");
    try {
      const res = await fetch(`/api/cnpj/${cnpj}`);
      if (!res.ok) { const err = await res.json().catch(() => ({})); noCnpj(err.erro ?? "Erro ao consultar CNPJ."); return; }
      const data = await res.json();
      if (data.nome) { setValue("nome", data.nome); setRazaoSocialBloqueada(true); }
      setCnpjInfo({ nome: data.nome ?? "", cidade: data.cidade, estado: data.estado });
      // Cliente que já existe: o fantasia e o Simples só se estiverem vazios (o que já está no cadastro fica)
      if (data.nomeFantasia && (!isEditing || !(watch("nomeFantasia") ?? "").trim())) setValue("nomeFantasia", data.nomeFantasia);
      // A opção pelo Simples vem na consulta federal (quando disponível); IE/IM/Suframa não vêm (manuais).
      if (typeof data.optanteSimples === "boolean" && (!isEditing || initialData!.optanteSimples == null)) { setValue("optanteSimples", data.optanteSimples); setFiscalAberto(true); }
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
    if (config.clienteExigirUnidade && !isEditing && unidadesNovas.length === 0 && !temEndereco({ endereco: watch("endereco"), cidade: watch("cidade"), cep: watch("cep") }))
      e.endereco = "Preencha o endereço principal ou adicione um local (configuração da empresa).";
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

  // PJ4.2 (decisão 12): os locais como estão agora (a aba Endereços edita sem recarregar a página)
  const [enderecosLocais, setEnderecosLocais] = useState<{ principal?: boolean; logradouro?: string | null; numero?: string | null; complemento?: string | null; bairro?: string | null; cidade?: string | null; estado?: string | null; cep?: string | null }[] | null>(null);
  // Os contatos ativos como estão agora na ficha: o título "Contatos (N)" e o "Contato responsável" dos locais
  // acompanham o que se cria ou inativa ali, sem recarregar.
  const [contatosAtivos, setContatosAtivos] = useState<{ id: string; nome: string }[]>(() =>
    (initialData?.contatosCliente ?? []).map((c) => ({ id: c.id, nome: c.nome })));

  async function onSubmit(data: ClienteInput, continuar = false) {
    if (!podeSalvar) return;
    erros.limparTudo();
    if (!erros.validar(validarConfigDinamica())) return;

    const payload: any = {
      ...data,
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
    };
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

    try {
      const url = isEditing ? `/api/clientes/${initialData!.id}` : "/api/clientes";
      const enviar = () => fetch(url, {
        method: isEditing ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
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
      // Cliente NOVO: qualquer salvar aterrissa na ficha do criado (UX-2/E5) —
      // o fluxo do balcão continua dali ("Nova OS", contatos, endereços…)
      if (!isEditing && saved?.id) {
        // Salvar: a ficha (com o "Novo ▾"); Salvar e continuar: segue na edição
        abrirFichaCriada(continuar ? `/clientes/${saved.id}/editar?criado=1` : `/clientes/${saved.id}?criado=1`);
      } else if (continuar) {
        // Fica na mesma tela: o aviso de sair sem salvar não pergunta mais (até a próxima alteração)
        marcarFormularioSalvo();
        toast("Cliente salvo.");
        router.refresh();
      } else {
        // Salvou a edição: volta para a ficha do cliente, em consulta, na aba em que estava
        // Cadastros iguais ao Field: no painel (aberta pela lista), a ficha volta no mesmo painel. Aberta por um link (fora
        // do painel), /clientes/<id> é interceptado pela camada da lista: a ficha carrega de novo, já no painel dela
        const destino = aba === "geral" ? fichaHref : `${fichaHref}?aba=${aba}`;
        if (painel) { router.push(destino); router.refresh(); } else window.location.assign(destino);
      }
    } catch { erros.definirGeral("Sem conexão. Tente de novo."); erros.focar(); }
  }

  // Tela única: marca/desmarca a etiqueta no formulário (pelo menos uma); só o salvar grava
  function alternarPerfil(id: IdPerfil, marcar: boolean) {
    const novo = { ...perfis, [id]: marcar };
    if (!novo.cliente && !novo.fornecedor) { setErroPerfis(MSG_UM_PERFIL); return; }
    setErroPerfis("");
    setPerfis(novo);
    if (id === "cliente" && !marcar) setAba("geral");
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
  async function salvarFornecedor(continuar: boolean) {
    if (!podeSalvar || enviandoFornecedor) return;
    erros.limparTudo();
    const v = getValues();
    setEnviandoFornecedor(true);
    try {
      const res = await fetch(avulso ? `/api/cadastros-perfis/fornecedor/${avulso.id}` : "/api/cadastros-perfis/fornecedor", {
        method: avulso ? "PUT" : "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ nome: v.nome, tipoPessoa: v.tipoPessoa, cpfCnpj: v.cpfCnpj ?? "", telefone: v.telefone, email: v.email, observacoes: v.observacoes }),
      });
      const r = await res.json().catch(() => ({}));
      if (!res.ok) { if (r?.existente) setAchado(r.existente); erros.erroDaApi(r, "Não foi possível salvar o cadastro. Tente de novo."); return; }
      marcarFormularioSalvo();
      toast("Cadastro salvo.");
      if (continuar) { if (avulso) router.refresh(); else window.location.assign(r.href); }
      else window.location.assign("/clientes?perfil=fornecedores");
    } catch { erros.definirGeral("Sem conexão. Tente de novo."); erros.focar(); }
    finally { setEnviandoFornecedor(false); }
  }

  const qtdAnexos = isEditing ? (initialData!.anexos?.length ?? 0) : anexosNovos.length;

  // Anotação do Edione: Dados · Locais · Portal · Anexos · Histórico · Comunicação (Histórico e Comunicação entre as
  // últimas). IN-20 (decisão de 17/12): a aba "Atendimento" (que se confundia com a tela Atendimento) entrou no
  // Histórico, que tem as atividades e as OS do cliente além do cadastro e de tudo o que aconteceu. O que só existe
  // depois de salvar (histórico, comunicação, portal) não aparece no cliente novo. O id "enderecos" fica (?aba= dos
  // links antigos); o rótulo segue o vocabulário (docs/vocabulario.md).
  // Na consulta, a ordem do Field: Geral (com os locais e os contatos), Anexos e Histórico; depois os do Frivo (Portal
  // e Comunicação). Modelos e Campos customizados do Field não têm par (docs/os-field/cliques-cadastros.md)
  const ABAS = consulta ? [
    { id: "geral", label: "Geral", icone: FileText },
    { id: "documentos", label: "Anexos", icone: Paperclip, badge: qtdAnexos, zero: true },
    { id: "historico", label: "Histórico", icone: History },
    { id: "portal", label: "Portal", icone: Headset },
    { id: "comunicacao", label: "Comunicação", icone: Send },
  ] : [
    { id: "geral", label: "Dados", icone: FileText },
    { id: "enderecos", label: "Locais", icone: MapPin },
    // Portal: o acesso é por contato salvo; no cliente novo a aba ficaria vazia (IN-07)
    ...(isEditing ? [{ id: "portal", label: "Portal", icone: Headset }] : []),
    { id: "documentos", label: "Anexos", icone: Paperclip, badge: qtdAnexos },
    ...(isEditing ? [
      { id: "historico", label: "Histórico", icone: History },
      { id: "comunicacao", label: "Comunicação", icone: Send },
    ] : []),
  ].filter((t) => perfis.cliente || t.id === "geral" || (isEditing && t.id === "historico"));

  const salvarCliente = handleSubmit((d) => onSubmit(d, false), onError);
  const salvarClienteEContinuar = handleSubmit((d) => onSubmit(d, true), onError);
  // Só fornecedor: grava em fornecedores (sem as regras do cliente); o resto, como sempre
  const salvar = (e?: React.BaseSyntheticEvent) => { if (soFornecedor) { e?.preventDefault(); return salvarFornecedor(false); } return salvarCliente(e); };
  const salvarEContinuar = (e?: React.BaseSyntheticEvent) => { if (soFornecedor) { e?.preventDefault(); return salvarFornecedor(true); } return salvarClienteEContinuar(e); };

  // Cabeçalho: só o que importa (lib/clientes/cabecalho) e o botão único "Novo ▾" (na consulta, cliente ativo)
  const nomeExibido = isEditing ? (initialData!.nomeFantasia || initialData!.nome) : avulso ? avulso.nome : "Novo cadastro";
  // Sem o financeiro, nada de valores (a página nem os manda): só "Inadimplente"
  const veFinanceiro = veFinanceiroDoCliente(pode);
  const sinais = isEditing ? sinaisDoCliente({
    clienteId: initialData!.id, ativo: ativoVal, valorEmAtraso: veFinanceiro ? valorEmAtraso ?? 0 : 0, totalProximos30Dias: veFinanceiro ? totalProximos30Dias ?? 0 : 0,
    emAtraso: emAtraso ?? (valorEmAtraso ?? 0) > 0,
    contratosAtivos: initialData!._count?.contratos ?? 0, satisfacao: satisfacaoAceite, podeVerReceber: pode("financeiro", "contasReceber") && temModulo("financeiro"),
    podeVerContratos: pode("contratos", "visualizar") && temModulo("contratos"),
  }) : [];
  // Loja de Módulos: o "Novo ▾" não oferece criar em módulo desligado (a permissão diz de qual módulo é)
  const podeNoModuloLigado = (m: string, a: Acao) => pode(m, a) && !permissaoDeModuloDesligado(new Set(desligados), m, a);
  const itensNovo = consulta ? itensDoNovo(initialData!.id, ativoVal, podeNoModuloLigado) : [];
  const editarHref = consulta && podeSalvar ? (aba === "geral" ? `${fichaHref}/editar` : `${fichaHref}/editar?aba=${aba}`) : null;
  const voltar = consulta || !isEditing
    ? { href: avulso || perfilInicial === "fornecedor" ? "/clientes?perfil=fornecedores" : "/clientes", rotulo: "Voltar para a lista" }
    : { href: aba === "geral" ? fichaHref : `${fichaHref}?aba=${aba}`, rotulo: "Voltar para a ficha do cliente" };

  const acoesEdicao = consulta || !podeSalvar ? null : (
    <>
      {/* Um link (não router.push): o aviso de sair sem salvar pergunta antes, como no voltar. Na tela cheia (Novo
          cliente), o Cancelar dela: volta para onde a pessoa estava, com o mesmo aviso */}
      {telaCheia ? <SairDaTela aoSairFora={() => router.push(voltar.href)} className="min-h-[44px]" />
        : <Link href={voltar.href} className="btn-secondary min-h-[44px]" data-cancelar-cliente>Cancelar</Link>}
      <Button type="button" variant="outline" className="min-h-[44px]" loading={isSubmitting || enviandoFornecedor} onClick={salvarEContinuar} data-salvar-continuar>
        <span className="hidden sm:inline">Salvar e continuar</span><span className="sm:hidden">Continuar</span>
      </Button>
      <Button type="button" variant="primary" className="min-h-[44px]" loading={isSubmitting || enviandoFornecedor} onClick={salvar} data-salvar-cliente>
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
        {/* Na tela cheia (Novo cliente), o título fica na barra dela e os botões no rodapé fixo */}
        {telaCheia ? (
          <RodapeTelaCheia><div className="flex items-center justify-end gap-2" data-rodape-cliente="tela-cheia">{acoesEdicao}</div></RodapeTelaCheia>
        ) : (
          <CabecalhoCliente
            titulo={nomeExibido}
            subtitulo={isEditing ? subtituloDoCliente(initialData!) : []}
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

        {isEditing && <AlertaPerdasCliente clienteId={initialData!.id} perdas={perdas12m} />}

        {/* A faixa do topo é só o resumo: o erro mora no campo (ERRO NO CAMPO) */}
        <ResumoDeErros />

        <div className="bg-white rounded-card shadow-card border border-surface-border overflow-hidden">
          {/* Abas: no celular rolam de lado (uma linha), sem quebrar em três */}
          <nav className="flex gap-1 px-3 sm:px-4 pt-3 border-b border-surface-border overflow-x-auto" role="tablist" data-abas-cliente>
            {ABAS.map((t) => {
              const ativa = aba === t.id;
              const nErros = erros.porAba[t.id] ?? 0;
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
                  {t.badge != null && (t.badge > 0 || ("zero" in t && t.zero)) && (
                    <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded-full bg-primary-500 text-white min-w-[1.25rem] text-center" data-selo-aba={t.id}>{t.badge}</span>
                  )}
                  <IndicadorErroAba n={nErros} />
                </button>
              );
            })}
          </nav>

          <div className="p-4 sm:p-6 lg:p-8">
          {consulta && (
            <div className={cn("space-y-8", aba !== "geral" && "hidden")} data-ficha-cliente>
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
                <aside className="rounded-card border border-surface-border bg-white p-4 sm:p-5 min-w-0 self-start" data-contatos-cliente>
                  <fieldset disabled={!pode("clientes", "editar")} className="min-w-0">
                    {/* Como no Field: "Contatos (N)" e o Novo contato na mesma linha; sem contatos, só o aviso (nada de cartão alto vazio) */}
                    <ContatosManager clienteId={initialData!.id} contatosIniciais={initialData!.contatosCliente ?? []} inativosIniciais={initialData!.contatosInativos ?? []}
                      titulo={<h2 className="text-sm font-semibold text-ink" data-titulo-contatos>Contatos ({contatosAtivos.length})</h2>}
                      onContatos={(ativos) => setContatosAtivos(ativos.map((c) => ({ id: c.id, nome: c.nome })))} />
                  </fieldset>
                </aside>
              </div>
              {/* Só o Frivo, no lugar natural, depois dos blocos do Field: a próxima manutenção combinada (retorno programado,
                  com o módulo ligado e a permissão de ver) e os outros dados do cadastro (fiscal, comercial, cobrança, obras) */}
              {temModulo("retornos") && pode("retornos", "visualizar") && (
                <ProximaManutencao clienteId={initialData!.id} podeGerenciar={pode("retornos", "gerenciar")} />
              )}
              <FichaCliente cliente={initialData!} layoutField />
            </div>
          )}
          <fieldset disabled={!podeSalvar && !consulta} className="min-w-0">

      {/* DADOS — na consulta é a ficha (acima): o formulário nem é montado */}
      {!consulta && (
      <Painel ativo={aba === "geral"} id="geral">
        <FormSection title="Identificação" icon={<Building2 className="w-3.5 h-3.5" />}>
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
                  <Button type="button" variant="secondary" loading={buscandoCnpj} onClick={buscarCnpj} className="shrink-0" data-consultar-cnpj>
                    {!buscandoCnpj && <Search className="w-4 h-4" />}
                    <span className="hidden sm:inline ml-1">Consultar</span>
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
          {/* Os marcadores do cliente (a lista da OS e do orçamento): na edição gravam na hora; no cadastro novo, junto com ele */}
          {perfis.cliente && (
            <MarcadoresOs osId={null} rota={isEditing ? `/api/clientes/${initialData!.id}/marcadores` : null} className=""
              iniciais={isEditing ? (initialData!.marcadores ?? []).map((v) => v.marcador) : marcadores} podeEditar={podeSalvar} podeCadastrar={pode("clientes", "editar") || pode("ordens", "editar")} onMudar={setMarcadores} />
          )}
          {achado && <AvisoCadastroAchado achado={achado} perfis={perfis} />}
          {tipoPessoa === "ESTRANGEIRA" && (
            <FormGrid>
              <FormField label="País" name="pais">
                <Input {...register("pais")} maxLength={60} placeholder="Ex.: Paraguai" data-campo-pais />
              </FormField>
            </FormGrid>
          )}
          <FormGrid>
            <FormField label={tipoPessoa === "FISICA" ? "Nome completo" : "Razão social"} required name="nome">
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
            {!soFornecedor && (
              <FormField label={tipoPessoa === "FISICA" ? "Apelido" : "Nome fantasia"} name="nomeFantasia">
                <Input {...register("nomeFantasia")} maxLength={NOME_CLIENTE_MAX} caixa="nome" />
              </FormField>
            )}
          </FormGrid>
          {/* IN-10: o telefone, o celular e o e-mail do próprio cadastro (a lista e a OS já usam) */}
          <div data-contato-do-cadastro>
            <FormGrid cols={3}>
              <FormField label="Telefone" name="telefone" formato="telefone" required={exigidos.has("telefone")}>
                <PhoneInput {...register("telefone")} placeholder="(00) 0000-0000" />
              </FormField>
              {!soFornecedor && (
                <FormField label="Celular" name="celular" formato="telefone" required={exigidos.has("celular")}>
                  <PhoneInput {...register("celular")} placeholder="(00) 00000-0000" />
                </FormField>
              )}
              <FormField label="E-mail" name="email" formato="email" required={exigidos.has("email")}>
                <Input {...register("email")} type="email" placeholder="contato@cliente.com.br" />
              </FormField>
            </FormGrid>
          </div>
        </FormSection>

        {/* Tela única: as seções do cliente só com a etiqueta Cliente (desmarcar esconde; nada é apagado) */}
        {perfis.cliente && (<>
        {/* Endereço principal (o de cobrança e da nota fiscal): campos do cadastro, preenchidos pela consulta do
            CNPJ ou pelo CEP. Os locais de atendimento ficam na aba Endereços. */}
        <FormSection title="Endereço principal" icon={<MapPin className="w-3.5 h-3.5" />} dica={DICA_ENDERECO_PRINCIPAL}>
          <div className="space-y-4" data-endereco-principal>
            <FormGrid cols={3}>
              {/* O campo de CEP de todo formulário (lib/cep pelo CampoCep): completou, preenche rua, bairro, cidade e UF */}
              <CampoCep nome="cep" required={exigidos.has("cep")} valor={watch("cep") ?? ""} onValor={(v) => setValue("cep", v, { shouldDirty: true })}
                onEndereco={(d) => {
                  const novo = enderecoDoCep({ endereco: watch("endereco"), bairro: watch("bairro"), cidade: watch("cidade"), estado: watch("estado") }, d, { logradouro: "endereco", bairro: "bairro", cidade: "cidade", estado: "estado" });
                  for (const [k, v] of Object.entries(novo)) setValue(k as "endereco", (v as string) ?? "", { shouldDirty: true });
                }} />
              <FormField label="Logradouro" className="sm:col-span-2" name="endereco">
                <Input {...register("endereco")} caixa="endereco" placeholder="Rua, avenida…" />
              </FormField>
            </FormGrid>
            <FormGrid cols={3}>
              <FormField label="Número" name="numero"><Input {...register("numero")} /></FormField>
              <FormField label="Complemento"><Input {...register("complemento")} caixa="endereco" /></FormField>
              <FormField label="Bairro"><Input {...register("bairro")} caixa="endereco" /></FormField>
            </FormGrid>
            <FormGrid cols={3}>
              {/* A cidade sai da lista nacional de municípios (IBGE); escolher sem UF preenche a UF também */}
              <FormField label="Cidade" className="sm:col-span-2" name="cidade">
                <CampoMunicipio cidade={watch("cidade") ?? ""} uf={watch("estado") ?? ""}
                  onChange={({ cidade, uf }) => { setValue("cidade", cidade, { shouldDirty: true }); setValue("estado", uf, { shouldDirty: true }); }} />
              </FormField>
              <FormField label="UF">
                <Select {...register("estado")} placeholder="UF">
                  {ESTADOS_BR.map((uf) => (<option key={uf} value={uf}>{uf}</option>))}
                </Select>
              </FormField>
            </FormGrid>
          </div>
        </FormSection>

        <div id="contatos" className="scroll-mt-24" data-secao-contatos>
        <FormSection title="Contatos" icon={<Users className="w-3.5 h-3.5" />}>
          {isEditing ? (
            <ContatosManager clienteId={initialData!.id} contatosIniciais={initialData!.contatosCliente ?? []} inativosIniciais={initialData!.contatosInativos ?? []}
              sugestao={sugestaoContato ? { nome: watch("nome"), email: sugestaoContato.email, telefone: sugestaoContato.telefone } : null}
              prefillNonce={consultaNonce} />
          ) : (
            <ContatosLocal contatos={contatosNovos} onChange={setContatosNovos} />
          )}
        </FormSection>
        </div>

        {/* Informações fiscais — recolhida por padrão: só abre quem vai emitir nota */}
        <div className="space-y-4">
          <button type="button" onClick={() => setFiscalAberto((v) => !v)} aria-expanded={fiscalAberto} data-secao-fiscal-toggle
            className="flex items-center gap-2 w-full min-h-[44px] text-xs font-semibold text-ink-muted uppercase tracking-wider border-b border-surface-border">
            <span className="text-acento"><Receipt className="w-3.5 h-3.5" /></span>
            Informações fiscais
            <ChevronDown className={cn("w-4 h-4 ml-auto text-ink-muted transition-transform", fiscalAberto && "rotate-180")} />
          </button>
          {fiscalAberto && (
            <div className="space-y-4" data-secao-fiscal>
              <FormGrid>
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
              </FormGrid>
              <FormGrid>
                <FormField label="Indicador de Inscrição estadual">
                  <Select {...register("indicadorInscricaoEstadual")} placeholder="Selecione">
                    <option value="CONTRIBUINTE">Contribuinte</option>
                    <option value="ISENTO">Isento</option>
                    <option value="NAO_CONTRIBUINTE">Não contribuinte</option>
                  </Select>
                </FormField>
              </FormGrid>
              <FormGrid>
                <FormField label="Inscrição estadual"><Input {...register("inscricaoEstadual")} placeholder="Isento ou número" /></FormField>
                <FormField label="Inscrição municipal"><Input {...register("inscricaoMunicipal")} placeholder="Número" /></FormField>
              </FormGrid>
              <FormGrid>
                <FormField label="Inscrição SUFRAMA"><Input {...register("inscricaoSuframa")} placeholder="Número (Zona Franca)" /></FormField>
              </FormGrid>
            </div>
          )}
        </div>

        <FormSection title="Comercial" icon={<DollarSign className="w-3.5 h-3.5" />}>
          <FormGrid>
            {/* CLI-04 (decisão de 07/12): o Segmento volta ao formulário; a lista já filtra e mostra por ele */}
            <FormField label="Segmento" name="segmento">
              <Select {...register("segmento")} placeholder="Sem segmento" data-segmento-cliente>
                {Object.entries(LABELS_SEGMENTO).map(([v, r]) => <option key={v} value={v}>{r}</option>)}
              </Select>
            </FormField>
          </FormGrid>
        </FormSection>

        {/* Cobrança e faturamento: para onde vão as faturas/cobranças (sem e-mail/WhatsApp, vai ao contato principal) */}
        <FormSection title="Cobrança e faturamento" icon={<Wallet className="w-3.5 h-3.5" />}>
          <FormGrid>
            <FormField label="E-mails de cobrança" name="emailsFaturamento" dica="Pode informar mais de um e-mail. Sem nenhum, a cobrança vai para o e-mail do contato principal do cliente.">
              <EmailsInput value={emailsFaturamento} onChange={setEmailsFaturamento} />
            </FormField>
            <FormField label="WhatsApp de cobrança" name="whatsappFaturamento" formato="telefone" dica="Sem este número, a cobrança por WhatsApp vai para o WhatsApp do contato principal do cliente.">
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
              dica="No Faturar o mês, a fatura vai antes como boletim de medição, pelo link, para o cliente aprovar (órgão público, indústria). Aprovada, a nota sai."
            />
            <ToggleSwitch
              label="Uma fatura por contrato" checked={faturaPorContrato} onChange={setFaturaPorContrato}
              dica="No Faturar o mês, cada contrato do cliente sai numa fatura própria; as OS e os orçamentos avulsos, numa fatura à parte."
            />
          </ToggleGroup>
        </FormSection>

        </>)}

        {/* As do fornecedor só com a etiqueta Fornecedor (os anexos existem depois de gravado) */}
        {perfis.fornecedor && idFornecedor && (
          // (o componente já traz o título "Anexos")
          <div className="mb-8" data-secao-fornecedor><AnexosFornecedor fornecedorId={idFornecedor} somenteLeitura={!podeFornecedor} /></div>
        )}

        <FormSection title="Observações" icon={<FileText className="w-3.5 h-3.5" />}>
          <FormField label="Observações internas">
            <Textarea {...register("observacoes")} placeholder="Informações adicionais…" rows={3} />
          </FormField>
        </FormSection>
      </Painel>
      )}

      {/* LOCAIS — os locais do cliente (unidades no banco): ligados às OS, aos equipamentos, aos contratos e ao PMOC.
          Na consulta também: a lista é a mesma, e quem pode editar o cliente adiciona, edita e inativa daqui. */}
      {!consulta && <Painel ativo={aba === "enderecos"} id="enderecos">
        <FormSection title="Locais" icon={<MapPin className="w-3.5 h-3.5" />} dica={DICA_LOCAIS}>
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
        </FormSection>
      </Painel>}

      {/* HISTÓRICO — as atividades e as OS do cliente (a antiga aba Atendimento, IN-20), o cadastro de e para e o
          automático (OS, orçamentos, faturas e pagamentos, pedidos, portal, e-mails, contratos e notas). Igual na
          consulta e na edição */}
      {isEditing && (
        <Painel ativo={aba === "historico"} id="historico">
          <FormSection title="Histórico do cliente" icon={<History className="w-3.5 h-3.5" />}>
            <HistoricoCadastroCliente clienteId={initialData!.id} ativo={aba === "historico"} />
          </FormSection>
          {conversasWhatsapp.length > 0 && (
            <FormSection title="Conversas do WhatsApp" icon={<MessageCircle className="w-3.5 h-3.5" />}>
              <ConversasWhatsappCliente conversas={conversasWhatsapp} />
            </FormSection>
          )}
        </Painel>
      )}

      {isEditing && (
        <Painel ativo={aba === "comunicacao"} id="comunicacao">
          <FormSection title="Preferências de comunicação" icon={<Send className="w-3.5 h-3.5" />} dica={`Quais contatos recebem cada tipo de comunicação e por qual canal. Os contatos ficam na aba ${consulta ? "Geral" : "Dados"}.`}>
            <fieldset disabled={consulta || !podeCliente} className="min-w-0"><ComunicacaoPreferencias clienteId={initialData!.id} ativo={aba === "comunicacao"} onGerenciar={irParaContatos} linkContatos={linkContatos} /></fieldset>
          </FormSection>
        </Painel>
      )}

      <Painel ativo={aba === "documentos"} id="documentos">
        <FormSection title="Anexos" icon={<Paperclip className="w-3.5 h-3.5" />}>
          {isEditing
            ? <AnexosManager clienteId={initialData!.id} anexosIniciais={initialData!.anexos ?? []} somenteLeitura={consulta || !podeCliente} />
            : <AnexosLocal anexos={anexosNovos} onChange={setAnexosNovos} />}
        </FormSection>
      </Painel>

      <Painel ativo={aba === "portal"} id="portal">
        <FormSection title="Portal do cliente" icon={<Globe className="w-3.5 h-3.5" />} dica="Acesso individual por contato: convite por e-mail, senha provisória e revogação. Sem contato com acesso, ninguém deste cliente entra no portal.">
          {!temModulo("portal") ? (
            // Loja de Módulos: o módulo desligado guarda tudo (chave e acessos de cada contato) e volta igual ao religar
            <p className="text-sm text-ink-muted border border-dashed border-surface-border rounded-card p-4" data-portal-desligado-ficha>
              Portal do cliente desligado em Configurações › Empresa › Módulos. Os acessos ficam guardados.
            </p>
          ) : (
          <fieldset disabled={consulta} className="min-w-0 space-y-4">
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
          {isEditing && <PortalContatos clienteId={initialData!.id} ativo={aba === "portal"} onGerenciar={irParaContatos} linkContatos={linkContatos} onAcessoLiberado={() => setPortalAtivo(true)} />}
          {isEditing && <PortalOrcamentoLocal clienteId={initialData!.id} ativo={aba === "portal"} />}
          </fieldset>
          )}
        </FormSection>
      </Painel>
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
      <span>Já existe o cadastro <strong>{achado.nome}</strong>{achado.etiquetas?.length ? ` (${achado.etiquetas.join(", ")})` : ""} com este CPF/CNPJ.</span>
      <a href={href} className="font-semibold underline underline-offset-2" data-abrir-cadastro-achado>Abrir cadastro</a>
    </div>
  );
}
