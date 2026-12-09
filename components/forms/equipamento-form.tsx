"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { FormField, FormGrid } from "@/components/ui/form-field";
import { GaleriaImagens } from "@/components/ui/galeria-imagens";
import { ROTA_FOTO, srcDaFoto } from "@/lib/arquivos/foto-equipamento-ref";
import { aliviarFotos } from "@/lib/imagem-cliente";
import { AvisoSerieDuplicada } from "@/components/equipamentos/aviso-serie-duplicada";
import { Bloco, Opcionais } from "@/components/ui/bloco-cadastro";
import { MapaEndereco } from "@/components/ui/mapa-endereco";
import { EquipamentoQrSection } from "@/components/forms/equipamento-qr-section";
import { useModulos } from "@/components/providers/modulos-provider";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import { TipoBadge, TipoIcone } from "@/components/equipamentos/tipo-equipamento";
import { StatusSelo } from "@/components/equipamentos/selos";
import { SelectCadastroRapido, type CampoRapido, type OpcaoCadastro } from "@/components/ui/select-cadastro-rapido";
import { CLIENTE, UNIDADE } from "@/components/cadastro-rapido/definicoes";
import Link from "next/link";
import { LABELS_TIPO_EQUIPAMENTO, cn, comparaNatural, formatarData } from "@/lib/utils";
import { opcoesTipoEquipamento, PREFIXO_TIPO_CUSTOM, type TipoEquipamentoCadastro } from "@/lib/cadastros/tipos-equipamento";
import { Thermometer, ImageIcon, MapPin, Cog, QrCode, History, CheckCircle2, ClipboardList, ChevronLeft, ExternalLink, Camera, Sparkles, ChevronDown, Circle } from "lucide-react";
import { chaveDiaCivil } from "@/lib/fuso";
import { InputData } from "@/components/ui/input-data";
import { hrefSecaoConfig } from "@/lib/navegacao/configuracoes";
import { toast } from "@/components/ui/avisos";
import { TabelaPro } from "@/components/listagem/tabela-pro";
import { PLANILHA } from "@/lib/planilha";
import { rotaInternaSegura } from "@/lib/permissoes";
import { condensadorasParaLigar, ehUnidadeExterna } from "@/lib/equipamento-externa";


type EquipamentoLigavel = { id: string; nome?: string | null; marca?: string | null; modelo?: string | null; localizacao?: string | null; tipoChave?: string | null; tipo?: { nome?: string | null } | null };
const nomeLigavel = (e: EquipamentoLigavel) =>
  [(e.nome ?? "").trim() || [e.tipo?.nome, e.marca, e.modelo].filter(Boolean).join(" "), e.localizacao].filter(Boolean).join(", ");

/**
 * T3 (17, leva de campo 05/12): a unidade externa, sempre OPCIONAL. Split 1 para 1: os dados dela aqui mesmo;
 * multi-split/VRF: "Ligada a" a condensadora do endereço (equipamento próprio). O equipamento que É a externa
 * (condensadora/VRF) não mostra a seção.
 */
function CamposUnidadeExterna({ form, set, daUnidade, proprioId, atual }: {
  form: { externaMarca: string; externaModelo: string; externaNumeroSerie: string; externaLocal: string; ligadaAId: string };
  set: (campo: string, valor: string) => void; daUnidade: EquipamentoLigavel[]; proprioId?: string | null;
  /** A condensadora gravada (pode não estar na lista: outro endereço do cliente) */
  atual?: EquipamentoLigavel | null;
}) {
  const opcoes = condensadorasParaLigar(daUnidade, proprioId);
  if (atual && !opcoes.some((o) => o.id === atual.id)) opcoes.unshift(atual);
  const ligada = !!form.ligadaAId;
  // Aberta quando já tem dado (a pessoa vê o que está gravado); vazia, recolhida
  const [aberta] = useState(() => ligada || !!(form.externaMarca || form.externaModelo || form.externaNumeroSerie || form.externaLocal));
  return (
    <details className="group/externa" open={aberta} data-secao-externa>
      <summary className="cursor-pointer list-none inline-flex items-center gap-1 text-sm font-medium text-primary-600 hover:text-primary-700">
        <ChevronDown className="w-4 h-4 transition-transform group-open/externa:rotate-180" /> Unidade externa
      </summary>
      <div className="mt-4 space-y-4">
        <FormField label="Ligada a" hint="Multi-split ou VRF: a condensadora cadastrada neste endereço">
          <Select aria-label="Ligada a" value={form.ligadaAId} onChange={(e) => set("ligadaAId", e.target.value)} data-ligada-a>
            <option value="">Nenhuma (split 1 para 1)</option>
            {opcoes.map((o) => <option key={o.id} value={o.id}>{nomeLigavel(o)}</option>)}
          </Select>
        </FormField>
        {!ligada && (
          <FormGrid cols={2}>
            <FormField label="Marca da externa"><Input aria-label="Marca da externa" caixa="nome" value={form.externaMarca} onChange={(e) => set("externaMarca", e.target.value)} maxLength={80} /></FormField>
            <FormField label="Modelo da externa"><Input aria-label="Modelo da externa" value={form.externaModelo} onChange={(e) => set("externaModelo", e.target.value)} maxLength={120} /></FormField>
            <FormField label="Nº de série da externa"><Input aria-label="Nº de série da externa" value={form.externaNumeroSerie} onChange={(e) => set("externaNumeroSerie", e.target.value)} maxLength={80} /></FormField>
            <FormField label="Local da externa"><Input aria-label="Local da externa" caixa="endereco" value={form.externaLocal} onChange={(e) => set("externaLocal", e.target.value)} maxLength={120} placeholder="Ex: Telhado, Fachada" /></FormField>
          </FormGrid>
        )}
      </div>
    </details>
  );
}

/** Tipos personalizados (sem `chaveEnum`) entram no select como "custom:<id>". */
const PREFIXO_CUSTOM = PREFIXO_TIPO_CUSTOM;
type TipoCustom = TipoEquipamentoCadastro;

// Cadastro rápido: só o essencial (o cadastro completo fica a um link de distância)
const CAMPOS_TIPO: CampoRapido[] = [
  { nome: "nome", label: "Nome do tipo", obrigatorio: true, placeholder: "Ex: Cortina de ar, Bebedouro, Purificador" },
];
const FLUIDOS = ["R22", "R410A", "R32", "R407C", "R404A", "R134a", "R290", "Outro"];
const TENSOES = ["110V", "127V", "220V", "380V", "440V"];
const FASES = ["Monofásico", "Bifásico", "Trifásico"];

const STATUS_OS: Record<string, { label: string; cor: string }> = {
  ABERTA: { label: "Aberta", cor: "text-previsto-texto bg-previsto-claro" },
  AGUARDANDO_ATENDIMENTO: { label: "Aguardando", cor: "text-previsto-texto bg-previsto-claro" },
  AGENDADA: { label: "Agendada", cor: "text-acento-hover bg-acento-claro" },
  EM_ANDAMENTO: { label: "Em andamento", cor: "text-atencao-texto bg-atencao-claro" },
  PAUSADA: { label: "Pausada", cor: "text-atencao-texto bg-atencao-claro" },
  AGUARDANDO_PECA: { label: "Aguardando peça", cor: "text-atencao-texto bg-atencao-claro" },
  CONCLUIDA: { label: "Concluída", cor: "text-ok-texto bg-ok-claro" },
  CANCELADA: { label: "Cancelada", cor: "text-atrasado-texto bg-atrasado-claro" },
};

function toDateInput(date: any): string {
  return date ? chaveDiaCivil(date) : "";
}
const dataBR = (d: any): string => formatarData(d);
const UNIDADES_CAPACIDADE = ["BTU/h", "TR"];

/** Separa "12.000 BTU/h" / "5 TR" em valor + unidade (valores antigos sem unidade = BTU/h). */
function separarCapacidade(cap?: string | null): { valor: string; unidade: string } {
  const txt = (cap ?? "").trim();
  const m = txt.match(/^(.*?)\s*(BTU\/h|BTU|TR)$/i);
  if (!m) return { valor: txt, unidade: "BTU/h" };
  return { valor: m[1].trim(), unidade: m[2].toUpperCase() === "TR" ? "TR" : "BTU/h" };
}

function opcoesComValor(base: string[], valor?: string) {
  return valor && !base.includes(valor) ? [valor, ...base] : base;
}

type UnidadeItem = { id: string; nome: string; cidade?: string | null; logradouro?: string | null; numero?: string | null; estado?: string | null; cep?: string | null; clienteId: string };

type Aba = "identificacao" | "localizacao" | "tecnicos" | "qrcode" | "historico";

interface EquipamentoFormProps {
  initialData?: any;
  unidadeIdFixo?: string;
  abaInicial?: string;
  /** De onde a pessoa veio (?de= da página, como nas equipes: o PMOC, a ficha, a lista). Só caminho interno vale. */
  voltar?: string | null;
}

const ABAS_VALIDAS: Aba[] = ["identificacao", "localizacao", "tecnicos", "qrcode", "historico"];

export function EquipamentoForm({ initialData, unidadeIdFixo, abaInicial, voltar }: EquipamentoFormProps) {
  const router = useRouter();
  const isEditing = !!initialData;
  // Salvar (e a seta de voltar) leva de volta à origem; sem origem, a ficha na edição e a lista no cadastro.
  // Endereço de fora do sistema (//site, https:, barra invertida) não é aceito (rotaInternaSegura)
  const destino = rotaInternaSegura(voltar) ?? (isEditing ? `/equipamentos/${initialData.id}` : "/equipamentos");
  const temQr = useModulos().tem("qrcodes");
  // EQP-01: a aba QR imprime a etiqueta como o botão "QR Code" da ficha (QR Codes › visualizar)
  const podeImprimirQr = usePermissoes().pode("qrcodes", "visualizar");

  const abaInicialValida =
    abaInicial && ABAS_VALIDAS.includes(abaInicial as Aba)
    && (isEditing || (abaInicial !== "qrcode" && abaInicial !== "historico"))
    && (abaInicial !== "qrcode" || temQr)
      ? (abaInicial as Aba)
      : "identificacao";
  const [aba, setAba] = useState<Aba>(abaInicialValida);
  const [erroGlobal, setErroGlobal] = useState("");
  const [salvando, setSalvando] = useState(false);

  // Os valores como estão no banco (data URL antiga ou "arquivo:"): voltam iguais ao salvar; a tela mostra por srcFoto
  const [fotos, setFotos] = useState<string[]>(initialData?.fotos ?? []);
  const srcFoto = (v: string) => srcDaFoto(v, ROTA_FOTO.escritorio(initialData?.id ?? "novo"));
  const [clienteId, setClienteId] = useState<string>(initialData?.unidade?.clienteId ?? "");
  const [clientes, setClientes] = useState<{ id: string; nome: string; nomeFantasia?: string | null }[]>([]);
  const [carregandoClientes, setCarregandoClientes] = useState(true);
  const [unidades, setUnidades] = useState<UnidadeItem[]>([]);
  const [carregandoUnidades, setCarregandoUnidades] = useState(false);
  const [tiposCustom, setTiposCustom] = useState<TipoCustom[]>([]);
  // Sugestões de setor/ambiente já usados em outros equipamentos do mesmo endereço
  const [sugestoesLocal, setSugestoesLocal] = useState<{ setores: string[]; ambientes: string[] }>({ setores: [], ambientes: [] });

  // Tipo personalizado (sem chave do enum) é identificado pelo id do cadastro
  const tipoInicial = initialData?.tipoEquipamento && !initialData.tipoEquipamento.chaveEnum
    ? `${PREFIXO_CUSTOM}${initialData.tipoEquipamento.id}`
    : initialData?.tipo ?? "";
  const [form, setForm] = useState({
    nome: initialData?.nome ?? "",
    marca: initialData?.marca ?? "",
    modelo: initialData?.modelo ?? "",
    numeroSerie: initialData?.numeroSerie ?? "",
    patrimonio: initialData?.patrimonio ?? "",
    tipo: tipoInicial,
    anoFabricacao: initialData?.anoFabricacao ?? "",
    observacoes: initialData?.observacoes ?? "",
    unidadeId: initialData?.unidadeId ?? unidadeIdFixo ?? "",
    setor: initialData?.setor ?? "",
    localizacao: initialData?.localizacao ?? "",
    fluido: initialData?.fluido ?? "",
    capacidade: separarCapacidade(initialData?.capacidade).valor,
    capacidadeUnidade: separarCapacidade(initialData?.capacidade).unidade,
    tensao: initialData?.tensao ?? "",
    potencia: initialData?.potencia ?? "",
    fase: initialData?.fase ?? "",
    correnteNominal: initialData?.correnteNominal ?? "",
    dataInstalacao: toDateInput(initialData?.dataInstalacao),
    garantiaInicio: toDateInput(initialData?.garantiaInicio),
    garantiaAte: toDateInput(initialData?.garantiaAte),
    observacoesTecnicas: initialData?.observacoesTecnicas ?? "",
    // T3 (17): a unidade externa, sempre opcional
    externaMarca: initialData?.externaMarca ?? "",
    externaModelo: initialData?.externaModelo ?? "",
    externaNumeroSerie: initialData?.externaNumeroSerie ?? "",
    externaLocal: initialData?.externaLocal ?? "",
    ligadaAId: initialData?.ligadaAId ?? "",
  });
  // Os equipamentos do endereço: as condensadoras que dá para escolher em "Ligada a"
  const [daUnidade, setDaUnidade] = useState<EquipamentoLigavel[]>([]);

  function set(campo: string, valor: any) {
    setForm((f) => ({ ...f, [campo]: valor }));
  }

  // O MESMO seletor de cliente da Nova OS (busca + "+ Novo cliente" com RBAC) — UX-2/E1
  useEffect(() => {
    fetch("/api/clientes")
      .then((r) => r.json())
      .then((d) => setClientes(Array.isArray(d) ? d : []))
      .catch(() => {})
      .finally(() => setCarregandoClientes(false));
  }, []);

  // Carrega unidades ao escolher cliente
  useEffect(() => {
    if (!clienteId) { setUnidades([]); return; }
    setCarregandoUnidades(true);
    fetch(`/api/unidades?clienteId=${clienteId}`)
      .then((r) => r.json())
      .then((lista: UnidadeItem[]) => {
        setUnidades(Array.isArray(lista) ? lista : []);
        // Auto-seleciona se houver apenas uma unidade (e ainda não há seleção)
        if (Array.isArray(lista) && lista.length === 1 && !form.unidadeId) set("unidadeId", lista[0].id);
      })
      .catch(() => {})
      .finally(() => setCarregandoUnidades(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clienteId]);

  // Tipos personalizados da empresa (os padrões vêm do enum)
  useEffect(() => {
    fetch("/api/tipos-equipamento")
      .then((r) => r.json())
      .then((d) => setTiposCustom(Array.isArray(d) ? d : []))
      .catch(() => {});
  }, []);

  // Só ativos para nova escolha; o tipo atual continua visível mesmo inativo (regra do SeletorCadastro)
  const opcoesTipo: OpcaoCadastro[] = useMemo(() => opcoesTipoEquipamento(tiposCustom, initialData ? tipoInicial : null), [tiposCustom, initialData, tipoInicial]);

  const opcoesUnidade: OpcaoCadastro[] = useMemo(
    () => unidades.map(UNIDADE.opcao),
    [unidades],
  );

  // O cliente atual do equipamento continua selecionável mesmo fora da lista (ex.: inativado)
  const opcoesCliente: OpcaoCadastro[] = useMemo(() => {
    const ops = clientes.map(CLIENTE.opcao);
    const atual = initialData?.unidade?.cliente;
    if (clienteId && atual && !ops.some((o) => o.value === clienteId)) {
      ops.unshift(CLIENTE.opcao({ id: clienteId, nome: atual.nome, nomeFantasia: atual.nomeFantasia }));
    }
    return ops;
  }, [clientes, clienteId, initialData]);

  async function criarCliente(v: Record<string, string>): Promise<OpcaoCadastro> {
    const c = await CLIENTE.criar(v);
    setClientes((lista) => [...lista, c].sort((x, y) => comparaNatural(x.nomeFantasia ?? x.nome, y.nomeFantasia ?? y.nome)));
    return CLIENTE.opcao(c);
  }

  async function criarUnidade(v: Record<string, string>): Promise<OpcaoCadastro> {
    const data = await UNIDADE.criar(clienteId, v, unidades.length === 0);
    setUnidades((lista) => [...lista, data].sort((x, y) => comparaNatural(x.nome, y.nome)));
    return UNIDADE.opcao(data);
  }

  // Editar no contexto a unidade escolhida (o cadastro dela): a lista do seletor acompanha o nome novo
  const edicaoUnidade = UNIDADE.edicao<UnidadeItem>(clienteId, (u) => setUnidades((lista) => lista.map((x) => (x.id === u.id ? { ...x, ...u } : x))));

  async function criarTipo(v: Record<string, string>): Promise<OpcaoCadastro> {
    const res = await fetch("/api/tipos-equipamento", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ nome: v.nome }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.erro ?? "Erro ao cadastrar o tipo.");
    setTiposCustom((lista) => [...lista, data].sort((a, b) => comparaNatural(a.nome, b.nome)));
    return { value: `${PREFIXO_CUSTOM}${data.id}`, label: data.nome };
  }

  // Carrega setores/ambientes já usados no endereço selecionado (autocomplete)
  useEffect(() => {
    if (!form.unidadeId) { setSugestoesLocal({ setores: [], ambientes: [] }); return; }
    fetch(`/api/equipamentos?unidadeId=${form.unidadeId}`)
      .then((r) => r.json())
      .then((d) => {
        const lista: any[] = Array.isArray(d) ? d : [];
        const unicos = (vals: (string | null | undefined)[]) =>
          [...new Set(vals.map((v) => (v ?? "").trim()).filter(Boolean))].sort(comparaNatural);
        setSugestoesLocal({ setores: unicos(lista.map((e) => e.setor)), ambientes: unicos(lista.map((e) => e.localizacao)) });
        setDaUnidade(lista.map((e) => ({ id: e.id, nome: e.nome, marca: e.marca, modelo: e.modelo, localizacao: e.localizacao, tipoChave: e.tipo, tipo: e.tipoEquipamento ?? { nome: LABELS_TIPO_EQUIPAMENTO[e.tipo] ?? e.tipo } })));
      })
      .catch(() => {});
  }, [form.unidadeId]);

  // Cadastro novo (página única): ao dar erro, leva a pessoa até a mensagem
  useEffect(() => {
    if (erroGlobal && !isEditing) document.querySelector("[data-erro]")?.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [erroGlobal, isEditing]);

  const ultimaManutencao = useMemo(() => {
    const concluidas = (initialData?.ordensServico ?? []).filter((o: any) => o.status === "CONCLUIDA" && o.dataConclusao);
    if (concluidas.length === 0) return null;
    return concluidas.reduce((a: any, b: any) => (new Date(a.dataConclusao) > new Date(b.dataConclusao) ? a : b)).dataConclusao;
  }, [initialData]);

  const unidadeSel = unidades.find((u) => u.id === form.unidadeId);

  async function salvar() {
    setErroGlobal("");
    // Validações mínimas com salto para a aba do erro
    if (!form.marca || !form.modelo || !form.tipo) {
      setAba("identificacao");
      setErroGlobal("Preencha marca, modelo e tipo de equipamento.");
      return;
    }
    if (!form.unidadeId) {
      setAba("localizacao");
      setErroGlobal("Selecione o cliente e o endereço/unidade.");
      return;
    }

    if (form.garantiaInicio && form.garantiaAte && form.garantiaInicio > form.garantiaAte) {
      setAba("tecnicos");
      setErroGlobal("O início da garantia deve ser anterior ao fim.");
      return;
    }

    setSalvando(true);
    try {
      const tipoCustomId = form.tipo.startsWith(PREFIXO_CUSTOM) ? form.tipo.slice(PREFIXO_CUSTOM.length) : null;
      const payload = {
        unidadeId: form.unidadeId,
        // Tipo personalizado: a API usa tipoEquipamentoId (o enum fica como OUTRO)
        tipo: tipoCustomId ? "OUTRO" : form.tipo,
        tipoEquipamentoId: tipoCustomId ?? undefined,
        nome: form.nome || undefined,
        marca: form.marca,
        modelo: form.modelo,
        numeroSerie: form.numeroSerie.trim() || undefined,
        patrimonio: form.patrimonio || undefined,
        anoFabricacao: form.anoFabricacao || undefined,
        capacidade: form.capacidade.trim() ? `${form.capacidade.trim()} ${form.capacidadeUnidade}` : undefined,
        fluido: form.fluido || undefined,
        tensao: form.tensao || undefined,
        potencia: form.potencia || undefined,
        fase: form.fase || undefined,
        correnteNominal: form.correnteNominal || undefined,
        setor: form.setor || undefined,
        localizacao: form.localizacao || undefined,
        dataInstalacao: form.dataInstalacao || undefined,
        garantiaInicio: form.garantiaInicio || undefined,
        garantiaAte: form.garantiaAte || undefined,
        observacoes: form.observacoes || undefined,
        observacoesTecnicas: form.observacoesTecnicas || undefined,
        // T3 (17): vazio = sem unidade externa / solta (a rota grava como nulo)
        externaMarca: form.externaMarca, externaModelo: form.externaModelo, externaNumeroSerie: form.externaNumeroSerie, externaLocal: form.externaLocal,
        ligadaAId: form.ligadaAId,
        // Fotos antigas salvas no tamanho original são recomprimidas antes de enviar
        fotos: await aliviarFotos(fotos),
      };
      const url = isEditing ? `/api/equipamentos/${initialData.id}` : "/api/equipamentos";
      const res = await fetch(url, {
        method: isEditing ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (res.status === 413) { setErroGlobal("As fotos ficaram grandes demais para enviar. Remova alguma foto e tente de novo."); return; }
      if (!res.ok) { const e = await res.json().catch(() => ({})); setErroGlobal(e.erro ?? "Erro ao salvar equipamento."); return; }
      // PMOC B-1: levado para a unidade de outro cliente, sai das OS futuras dos planos do cliente antigo (o aviso vem junto)
      const salvo = await res.json().catch(() => ({}));
      toast(isEditing ? "Equipamento atualizado." : "Equipamento cadastrado.");
      if (salvo?.pmoc) toast(salvo.pmoc, "info");
      router.push(destino);
      router.refresh();
    } catch { setErroGlobal("Sem conexão. Tente de novo."); } finally { setSalvando(false); }
  }

  const tipoLabel = form.tipo ? (opcoesTipo.find((o) => o.value === form.tipo)?.label ?? LABELS_TIPO_EQUIPAMENTO[form.tipo] ?? null) : null;
  // T3 (17): a condensadora/VRF É a unidade externa (a ficha dela lista as internas): sem a seção "Unidade externa"
  const externo = ehUnidadeExterna({ chave: form.tipo.startsWith(PREFIXO_CUSTOM) ? null : form.tipo, nome: tipoLabel });
  // Ícone/cor: tipo personalizado usa o visual de "Outro"
  const tipoVisual = form.tipo.startsWith(PREFIXO_CUSTOM) ? "OUTRO" : form.tipo;
  const nomeExibicao = form.nome || [form.marca, form.modelo].filter(Boolean).join(" ") || "Novo equipamento";
  const ativo = initialData?.ativo ?? true;
  const clienteNome = initialData?.unidade?.cliente
    ? (initialData.unidade.cliente.nomeFantasia ?? initialData.unidade.cliente.nome)
    : null;
  const localResumo = [clienteNome && clienteId === initialData?.unidade?.clienteId ? clienteNome : null, unidadeSel?.nome, form.setor, form.localizacao]
    .filter(Boolean).join(" › ");

  const abas: { id: Aba; label: string; icone: any; oculta?: boolean }[] = [
    { id: "identificacao", label: "Identificação", icone: ImageIcon },
    { id: "localizacao", label: "Localização", icone: MapPin },
    { id: "tecnicos", label: "Dados técnicos", icone: Cog },
    // Campo-ponte: com o módulo QR Codes desligado, a aba inteira some do formulário
    { id: "qrcode", label: "QR Code", icone: QrCode, oculta: !temQr },
    { id: "historico", label: "Atendimentos", icone: History, oculta: !isEditing },
  ];

  // ── NOVO EQUIPAMENTO: página única, em blocos, com a IA em destaque ──
  // (a edição continua em abas: QR Code e Atendimentos só fazem sentido depois de salvo)
  if (!isEditing) {
    const obrigatorios: [string, boolean][] = [
      ["Tipo", !!form.tipo], ["Marca", !!form.marca.trim()], ["Modelo", !!form.modelo.trim()],
      ["Cliente", !!clienteId], ["Unidade", !!form.unidadeId],
    ];
    const feitos = obrigatorios.filter(([, ok]) => ok).length;
    const linkFoto = "/equipamentos/novo/foto";
    return (
      <div className="space-y-6" data-cadastro-novo>
        {/* Título */}
        <div className="flex items-start gap-3">
          <Link href={destino} title="Voltar" className="mt-1 p-1.5 -ml-1 rounded-lg text-ink-muted hover:text-primary-600 hover:bg-surface-alt"><ChevronLeft className="w-5 h-5" /></Link>
          <div>
            <h1 className="text-2xl font-bold text-ink tracking-tight">Novo equipamento</h1>
            <p className="text-sm text-ink-muted mt-0.5">Cinco campos obrigatórios; os demais podem ser preenchidos depois.</p>
          </div>
        </div>

        {/* Caminho principal: IA */}
        <Link href={linkFoto} data-atalho-foto
          className="group block rounded-card border border-acento/30 bg-acento-claro p-5 sm:p-6 hover:border-acento/60 transition-all">
          <div className="flex flex-col sm:flex-row sm:items-center gap-4">
            <span className="w-12 h-12 rounded-card bg-primary-500 text-white flex items-center justify-center shrink-0 shadow-sm"><Camera className="w-6 h-6" /></span>
            <div className="flex-1 min-w-0">
              <p className="flex items-center gap-2 flex-wrap">
                <span className="text-lg font-semibold text-ink">Preencher com foto</span>
                <span className="inline-flex items-center gap-1 text-[11px] font-bold uppercase tracking-wide text-primary-700 bg-primary-100 px-2 py-0.5 rounded-full"><Sparkles className="w-3 h-3" /> Recomendado</span>
              </p>
              <p className="text-sm text-ink-muted mt-1">
                Fotografe a <strong className="text-ink">etiqueta</strong> e o <strong className="text-ink">equipamento</strong>: a IA lê marca, modelo, capacidade, tensão e gás para conferência.
              </p>
            </div>
            <span className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg bg-primary-500 group-hover:bg-primary-600 text-white text-sm font-semibold shrink-0">
              <Camera className="w-4 h-4" /> Usar fotos
            </span>
          </div>
        </Link>

        <div className="flex items-center gap-3 text-xs text-ink-subtle">
          <span className="h-px flex-1 bg-surface-border" /> ou preencha manualmente <span className="h-px flex-1 bg-surface-border" />
        </div>

        {/* Progresso dos obrigatórios */}
        <div className="flex items-center gap-2 flex-wrap text-xs" data-progresso>
          <span className="font-semibold text-ink">Obrigatórios {feitos}/{obrigatorios.length}:</span>
          {obrigatorios.map(([rotulo, ok]) => (
            <span key={rotulo} className={cn("inline-flex items-center gap-1 px-2 py-0.5 rounded-full border", ok ? "text-ok-texto bg-ok-claro border-ok/20" : "text-ink-muted bg-white border-surface-border")}>
              {ok ? <CheckCircle2 className="w-3 h-3" /> : <Circle className="w-3 h-3" />} {rotulo}
            </span>
          ))}
        </div>

        {erroGlobal && <div className="bg-atrasado-claro border border-atrasado/20 text-atrasado-texto text-sm rounded-lg px-4 py-3" data-erro>{erroGlobal}</div>}

        <Bloco numero={1} titulo="Identificação" descricao="Tipo, marca e modelo do equipamento.">
          <FormField label="Tipo de equipamento" required>
            <SelectCadastroRapido
              value={form.tipo} onChange={(v) => set("tipo", v)} opcoes={opcoesTipo}
              entidade={{ singular: "tipo de equipamento", plural: "tipos de equipamento" }} placeholder="Selecione o tipo"
              campos={CAMPOS_TIPO} campoBusca="nome" criar={criarTipo}
              permissao={{ modulo: "configuracoes", acao: "gerenciar" }} linkCadastroCompleto={hrefSecaoConfig("tipos-equipamento")}
            />
          </FormField>
          <FormGrid>
            <FormField label="Marca" required>
              <Input aria-label="Marca" caixa="nome" value={form.marca} onChange={(e) => set("marca", e.target.value)} placeholder="Ex: LG, Carrier, Daikin" />
            </FormField>
            <FormField label="Modelo" required>
              <Input aria-label="Modelo" value={form.modelo} onChange={(e) => set("modelo", e.target.value)} placeholder="Como está na etiqueta" />
            </FormField>
          </FormGrid>
          <Opcionais>
            <FormGrid cols={3}>
              <FormField label="Nº de série"><Input aria-label="Nº de série" value={form.numeroSerie} onChange={(e) => set("numeroSerie", e.target.value)} placeholder="S/N" /></FormField>
              <FormField label="Patrimônio / TAG"><Input aria-label="Patrimônio / TAG" value={form.patrimonio} onChange={(e) => set("patrimonio", e.target.value)} placeholder="Ex: TAG AC-07" /></FormField>
              <FormField label="Apelido"><Input aria-label="Apelido" value={form.nome} onChange={(e) => set("nome", e.target.value)} placeholder="Ex: Split da recepção" /></FormField>
            </FormGrid>
            <AvisoSerieDuplicada numero={form.numeroSerie} />
          </Opcionais>
        </Bloco>

        <Bloco numero={2} titulo="Localização" descricao="Cliente, endereço e ambiente de instalação.">
          <FormGrid>
            <FormField label="Cliente" required>
              <SelectCadastroRapido
                value={clienteId} onChange={(id) => { setClienteId(id); set("unidadeId", ""); }}
                opcoes={opcoesCliente} entidade={CLIENTE.entidade} placeholder="Selecione o cliente"
                carregando={carregandoClientes} campos={CLIENTE.campos} valoresIniciais={CLIENTE.valoresIniciais}
                campoBusca="nome" permissao={CLIENTE.permissao} linkCadastroCompleto={CLIENTE.link} criar={criarCliente}
                  edicao={CLIENTE.edicao()}
              />
            </FormField>
            <FormField label="Endereço / Unidade" required>
              <SelectCadastroRapido
                value={form.unidadeId} onChange={(v) => set("unidadeId", v)} opcoes={opcoesUnidade} entidade={UNIDADE.entidade}
                contexto="para este cliente" placeholder="Selecione o endereço" disabled={!clienteId} textoDesabilitado="Selecione um cliente primeiro"
                carregando={carregandoUnidades} campos={UNIDADE.campos} campoBusca="nome" criar={criarUnidade}
                permissao={UNIDADE.permissao} linkCadastroCompleto={clienteId ? UNIDADE.link(clienteId) : undefined}
                edicao={edicaoUnidade}
              />
            </FormField>
          </FormGrid>
          <Opcionais rotulo="Ambiente (recomendado)">
            <FormGrid>
              <FormField label="Ambiente / sala" dica="Sala ou ambiente de instalação, exibido na lista de equipamentos e no relatório da OS. Ex.: Recepção, Sala 201, CPD.">
                <Input aria-label="Ambiente" caixa="endereco" value={form.localizacao} onChange={(e) => set("localizacao", e.target.value)} placeholder="Ex: Recepção" list="sugestoes-ambiente-novo" />
                <datalist id="sugestoes-ambiente-novo">{sugestoesLocal.ambientes.map((v) => <option key={v} value={v} />)}</datalist>
              </FormField>
              <FormField label="Setor" dica="Andar, bloco ou área dentro do endereço.">
                <Input aria-label="Setor" caixa="endereco" value={form.setor} onChange={(e) => set("setor", e.target.value)} placeholder="Ex: 2º andar" list="sugestoes-setor-novo" />
                <datalist id="sugestoes-setor-novo">{sugestoesLocal.setores.map((v) => <option key={v} value={v} />)}</datalist>
              </FormField>
            </FormGrid>
          </Opcionais>
        </Bloco>

        <Bloco numero={3} titulo="Dados técnicos" descricao="Capacidade e tensão agilizam o atendimento." opcional>
          <FormGrid cols={3}>
            <FormField label="Capacidade">
              <div className="flex gap-2">
                <Input aria-label="Capacidade" value={form.capacidade} onChange={(e) => set("capacidade", e.target.value)} placeholder={form.capacidadeUnidade === "TR" ? "Ex: 5" : "Ex: 12.000"} inputMode="decimal" />
                <Select aria-label="Unidade da capacidade" value={form.capacidadeUnidade} onChange={(e) => set("capacidadeUnidade", e.target.value)} className="w-28 shrink-0">
                  {UNIDADES_CAPACIDADE.map((u) => (<option key={u} value={u}>{u}</option>))}
                </Select>
              </div>
            </FormField>
            <FormField label="Tensão">
              <Select aria-label="Tensão" value={form.tensao} onChange={(e) => set("tensao", e.target.value)} placeholder="Selecione">
                {opcoesComValor(TENSOES, form.tensao).map((t) => (<option key={t} value={t}>{t}</option>))}
              </Select>
            </FormField>
            <FormField label="Gás refrigerante">
              <Select aria-label="Gás refrigerante" value={form.fluido} onChange={(e) => set("fluido", e.target.value)} placeholder="Selecione">
                {opcoesComValor(FLUIDOS, form.fluido).map((x) => (<option key={x} value={x}>{x}</option>))}
              </Select>
            </FormField>
          </FormGrid>
          <details className="group/mais">
            <summary className="cursor-pointer list-none inline-flex items-center gap-1 text-sm font-medium text-primary-600 hover:text-primary-700">
              <ChevronDown className="w-4 h-4 transition-transform group-open/mais:rotate-180" /> Mais dados técnicos (fase, potência, corrente, ano)
            </summary>
            <div className="mt-4">
              <FormGrid cols={3}>
                <FormField label="Fase">
                  <Select value={form.fase} onChange={(e) => set("fase", e.target.value)} placeholder="Selecione">
                    {opcoesComValor(FASES, form.fase).map((x) => (<option key={x} value={x}>{x}</option>))}
                  </Select>
                </FormField>
                <FormField label="Potência (kW)"><Input value={form.potencia} onChange={(e) => set("potencia", e.target.value)} placeholder="Ex: 3,5" inputMode="decimal" /></FormField>
                <FormField label="Corrente nominal (A)"><Input value={form.correnteNominal} onChange={(e) => set("correnteNominal", e.target.value)} placeholder="Ex: 10" inputMode="decimal" /></FormField>
                <FormField label="Ano de fabricação"><Input value={form.anoFabricacao} onChange={(e) => set("anoFabricacao", e.target.value)} placeholder="Ex: 2022" inputMode="numeric" /></FormField>
              </FormGrid>
            </div>
          </details>
          {!externo && <CamposUnidadeExterna form={form} set={set} daUnidade={daUnidade} />}
        </Bloco>

        <Bloco numero={4} titulo="Fotos e outros detalhes" descricao="A primeira foto é a capa: use a do equipamento inteiro, não a da etiqueta." opcional>
          <GaleriaImagens fotos={fotos} onChange={setFotos} srcDe={srcFoto} />
          <details className="group/det">
            <summary className="cursor-pointer list-none inline-flex items-center gap-1 text-sm font-medium text-primary-600 hover:text-primary-700">
              <ChevronDown className="w-4 h-4 transition-transform group-open/det:rotate-180" /> Instalação, garantia e observações
            </summary>
            <div className="mt-4 space-y-4">
              <FormGrid cols={3}>
                <FormField label="Data de instalação"><InputData value={form.dataInstalacao} onChange={(v) => set("dataInstalacao", v)} /></FormField>
                <FormField label="Início da garantia"><InputData value={form.garantiaInicio} onChange={(v) => set("garantiaInicio", v)} /></FormField>
                <FormField label="Fim da garantia"><InputData value={form.garantiaAte} onChange={(v) => set("garantiaAte", v)} /></FormField>
              </FormGrid>
              <FormField label="Observações"><Textarea value={form.observacoes} onChange={(e) => set("observacoes", e.target.value)} rows={2} placeholder="Particularidades, acessórios…" /></FormField>
              <FormField label="Observações técnicas"><Textarea value={form.observacoesTecnicas} onChange={(e) => set("observacoesTecnicas", e.target.value)} rows={2} placeholder="Notas técnicas, peças trocadas…" /></FormField>
            </div>
          </details>
        </Bloco>

        {/* Barra de ações fixa */}
        <div className="sticky bottom-20 lg:bottom-4 z-20" data-barra-acoes>
          <div>
            <div className="flex items-center justify-between gap-3 bg-white/95 backdrop-blur border border-surface-border rounded-card shadow-lg px-4 py-3">
              <span className="text-xs text-ink-muted hidden sm:inline">{feitos === obrigatorios.length ? "Campos obrigatórios preenchidos." : `Faltam ${obrigatorios.length - feitos} campo(s) obrigatório(s).`}</span>
              <div className="flex items-center gap-2 ml-auto">
                <Button type="button" variant="secondary" onClick={() => router.back()}>Cancelar</Button>
                <Button type="button" onClick={salvar} loading={salvando}>Cadastrar equipamento</Button>
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Cabeçalho fixo — mesmo vocabulário visual da ficha (ícone do tipo, selos, local) */}
      <div className="sticky top-0 z-20 bg-white border border-surface-border rounded-card shadow-sm px-3 sm:px-4 py-3 flex items-center justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-3 min-w-0">
          <Link href={destino} title="Voltar" className="p-1.5 -ml-1 rounded-lg text-ink-muted hover:text-primary-600 hover:bg-surface-alt">
            <ChevronLeft className="w-5 h-5" />
          </Link>
          {fotos[0] && srcFoto(fotos[0])
            // eslint-disable-next-line @next/next/no-img-element
            ? <img src={srcFoto(fotos[0])!} alt="" className="w-12 h-12 rounded-lg object-cover border border-surface-border shrink-0" />
            : form.tipo ? <TipoIcone tipo={tipoVisual} tamanho="lg" className="w-12 h-12" /> : (
              <div className="w-12 h-12 rounded-lg bg-surface-alt border border-surface-border flex items-center justify-center shrink-0"><Thermometer className="w-6 h-6 text-ink-subtle" /></div>
            )}
          <div className="min-w-0">
            <h2 className="font-semibold text-ink truncate">{isEditing ? nomeExibicao : (form.marca || form.modelo || form.nome ? nomeExibicao : "Novo equipamento")}</h2>
            <div className="flex items-center gap-1.5 mt-0.5 flex-wrap">
              {form.tipo && <TipoBadge tipo={tipoVisual} label={tipoLabel ?? undefined} />}
              <StatusSelo ativo={ativo} />
              {localResumo && <span className="text-[11px] text-ink-muted truncate max-w-[280px] flex items-center gap-1"><MapPin className="w-3 h-3 shrink-0" />{localResumo}</span>}
            </div>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0 ml-auto">
          <Button type="button" variant="secondary" onClick={() => router.back()}>Cancelar</Button>
          <Button type="button" onClick={salvar} loading={salvando}>{isEditing ? "Salvar" : "Cadastrar"}</Button>
        </div>
      </div>

      {erroGlobal && <div className="bg-atrasado-claro border border-atrasado/20 text-atrasado-texto text-sm rounded-lg px-4 py-3">{erroGlobal}</div>}

      {/* Abas */}
      <div className="bg-white border border-surface-border rounded-card overflow-hidden">
        <div className="flex border-b border-surface-border overflow-x-auto">
          {abas.filter((a) => !a.oculta).map((a) => {
            const Icone = a.icone;
            const ativa = aba === a.id;
            return (
              <button
                key={a.id}
                type="button"
                onClick={() => setAba(a.id)}
                className={cn(
                  "flex items-center gap-2 px-4 py-3 text-sm font-medium whitespace-nowrap border-b-2 -mb-px transition-colors",
                  ativa ? "border-primary-500 text-primary-600 bg-primary-50/40" : "border-transparent text-ink-muted hover:text-ink hover:bg-surface-alt",
                )}
              >
                <Icone className="w-4 h-4" /> {a.label}
              </button>
            );
          })}
        </div>

        <div className="p-4 sm:p-6">
          {/* ABA 1 — Identificação */}
          {aba === "identificacao" && (
            <div className="space-y-5">
              <GaleriaImagens fotos={fotos} onChange={setFotos} srcDe={srcFoto} />
              <FormGrid>
                <FormField label="Nome do equipamento" dica="Apelido ou identificação interna. Opcional.">
                  <Input value={form.nome} onChange={(e) => set("nome", e.target.value)} placeholder="Ex: Split Sala de Reuniões" />
                </FormField>
                <FormField label="Tipo de equipamento" required>
                  <SelectCadastroRapido
                    value={form.tipo}
                    onChange={(v) => set("tipo", v)}
                    opcoes={opcoesTipo}
                    entidade={{ singular: "tipo de equipamento", plural: "tipos de equipamento" }}
                    placeholder="Selecione o tipo"
                    campos={CAMPOS_TIPO}
                    campoBusca="nome"
                    criar={criarTipo}
                    permissao={{ modulo: "configuracoes", acao: "gerenciar" }}
                    linkCadastroCompleto={hrefSecaoConfig("tipos-equipamento")}
                  />
                </FormField>
              </FormGrid>
              <FormGrid cols={3}>
                <FormField label="Marca" required>
                  <Input value={form.marca} onChange={(e) => set("marca", e.target.value)} placeholder="Ex: Trane, Carrier, LG" />
                </FormField>
                <FormField label="Modelo" required>
                  <Input value={form.modelo} onChange={(e) => set("modelo", e.target.value)} />
                </FormField>
                <FormField label="Número de série">
                  <Input aria-label="Número de série" value={form.numeroSerie} onChange={(e) => set("numeroSerie", e.target.value)} placeholder="S/N ou código" />
                  <AvisoSerieDuplicada numero={form.numeroSerie} ignorarId={initialData.id} />
                </FormField>
              </FormGrid>
              <FormGrid>
                <FormField label="Patrimônio / TAG" dica="Código de patrimônio do cliente ou etiqueta do equipamento.">
                  <Input value={form.patrimonio} onChange={(e) => set("patrimonio", e.target.value)} placeholder="Ex: PAT-00123, TAG AC-07" />
                </FormField>
                <FormField label="Ano de fabricação">
                  <Input value={form.anoFabricacao} onChange={(e) => set("anoFabricacao", e.target.value)} placeholder="Ex: 2022" />
                </FormField>
              </FormGrid>
              <FormField label="Observações">
                <Textarea value={form.observacoes} onChange={(e) => set("observacoes", e.target.value)} rows={3} placeholder="Histórico, particularidades, acessórios…" />
              </FormField>
            </div>
          )}

          {/* ABA 2 — Localização */}
          {aba === "localizacao" && (
            <div className="space-y-5">
              <FormField label="Cliente" required>
                <SelectCadastroRapido
                  value={clienteId} onChange={(id) => { setClienteId(id); set("unidadeId", ""); }}
                  opcoes={opcoesCliente} entidade={CLIENTE.entidade} placeholder="Selecione o cliente"
                  carregando={carregandoClientes} campos={CLIENTE.campos} valoresIniciais={CLIENTE.valoresIniciais}
                  campoBusca="nome" permissao={CLIENTE.permissao} linkCadastroCompleto={CLIENTE.link} criar={criarCliente}
                  edicao={CLIENTE.edicao()}
                />
              </FormField>
              <FormField label="Endereço / Unidade" required>
                <SelectCadastroRapido
                  value={form.unidadeId}
                  onChange={(v) => set("unidadeId", v)}
                  opcoes={opcoesUnidade}
                  entidade={UNIDADE.entidade}
                  contexto="para este cliente"
                  placeholder="Selecione o endereço"
                  disabled={!clienteId}
                  textoDesabilitado="Selecione um cliente primeiro"
                  carregando={carregandoUnidades}
                  campos={UNIDADE.campos}
                  campoBusca="nome"
                  criar={criarUnidade}
                  permissao={UNIDADE.permissao}
                  linkCadastroCompleto={clienteId ? UNIDADE.link(clienteId) : undefined}
                  edicao={edicaoUnidade}
                />
              </FormField>
              <FormGrid>
                <FormField label="Setor" dica="Andar, bloco ou área dentro do endereço.">
                  <Input value={form.setor} onChange={(e) => set("setor", e.target.value)} placeholder="Ex: 2º andar, Bloco B, Administrativo" list="sugestoes-setor" />
                  <datalist id="sugestoes-setor">{sugestoesLocal.setores.map((v) => <option key={v} value={v} />)}</datalist>
                </FormField>
                <FormField label="Ambiente" dica="Sala ou ambiente de instalação.">
                  <Input value={form.localizacao} onChange={(e) => set("localizacao", e.target.value)} placeholder="Ex: Sala de Reuniões, Recepção, CPD" list="sugestoes-ambiente" />
                  <datalist id="sugestoes-ambiente">{sugestoesLocal.ambientes.map((v) => <option key={v} value={v} />)}</datalist>
                </FormField>
              </FormGrid>
              {unidadeSel && (unidadeSel.logradouro || unidadeSel.cidade) && (
                <MapaEndereco logradouro={unidadeSel.logradouro ?? undefined} numero={unidadeSel.numero ?? undefined} cidade={unidadeSel.cidade ?? undefined} estado={unidadeSel.estado ?? undefined} cep={unidadeSel.cep ?? undefined} />
              )}
            </div>
          )}

          {/* ABA 3 — Dados Técnicos */}
          {aba === "tecnicos" && (
            <div className="space-y-5">
              <FormGrid cols={3}>
                <FormField label="Fluido refrigerante">
                  <Select value={form.fluido} onChange={(e) => set("fluido", e.target.value)} placeholder="Selecione">
                    {opcoesComValor(FLUIDOS, form.fluido).map((f) => (<option key={f} value={f}>{f}</option>))}
                  </Select>
                </FormField>
                <FormField label="Capacidade térmica">
                  <div className="flex gap-2">
                    <Input value={form.capacidade} onChange={(e) => set("capacidade", e.target.value)} placeholder={form.capacidadeUnidade === "TR" ? "Ex: 5" : "Ex: 12.000"} inputMode="decimal" />
                    <Select value={form.capacidadeUnidade} onChange={(e) => set("capacidadeUnidade", e.target.value)} className="w-28 shrink-0">
                      {UNIDADES_CAPACIDADE.map((u) => (<option key={u} value={u}>{u}</option>))}
                    </Select>
                  </div>
                </FormField>
                <FormField label="Tensão">
                  <Select value={form.tensao} onChange={(e) => set("tensao", e.target.value)} placeholder="Selecione">
                    {opcoesComValor(TENSOES, form.tensao).map((t) => (<option key={t} value={t}>{t}</option>))}
                  </Select>
                </FormField>
              </FormGrid>
              <FormGrid cols={3}>
                <FormField label="Potência (kW)">
                  <Input value={form.potencia} onChange={(e) => set("potencia", e.target.value)} placeholder="Ex: 3,5" inputMode="decimal" />
                </FormField>
                <FormField label="Fase">
                  <Select value={form.fase} onChange={(e) => set("fase", e.target.value)} placeholder="Selecione">
                    {opcoesComValor(FASES, form.fase).map((f) => (<option key={f} value={f}>{f}</option>))}
                  </Select>
                </FormField>
                <FormField label="Corrente nominal (A)">
                  <Input value={form.correnteNominal} onChange={(e) => set("correnteNominal", e.target.value)} placeholder="Ex: 10" inputMode="decimal" />
                </FormField>
              </FormGrid>
              <FormGrid cols={3}>
                <FormField label="Data de instalação">
                  <InputData value={form.dataInstalacao} onChange={(v) => set("dataInstalacao", v)} />
                </FormField>
                <FormField label="Última manutenção" hint="Preenchida automaticamente">
                  <Input value={dataBR(ultimaManutencao)} disabled readOnly />
                </FormField>
              </FormGrid>
              <FormGrid cols={3}>
                <FormField label="Início da garantia">
                  <InputData value={form.garantiaInicio} onChange={(v) => set("garantiaInicio", v)} />
                </FormField>
                <FormField label="Fim da garantia">
                  <InputData value={form.garantiaAte} onChange={(v) => set("garantiaAte", v)} />
                </FormField>
              </FormGrid>
              {!externo && <CamposUnidadeExterna form={form} set={set} daUnidade={daUnidade} proprioId={initialData?.id}
                atual={initialData?.ligadaA ? { ...initialData.ligadaA, tipoChave: initialData.ligadaA.tipo, tipo: initialData.ligadaA.tipoEquipamento } : null} />}
              <FormField label="Observações técnicas">
                <Textarea value={form.observacoesTecnicas} onChange={(e) => set("observacoesTecnicas", e.target.value)} rows={3} placeholder="Notas técnicas, calibrações, peças trocadas…" />
              </FormField>
            </div>
          )}

          {/* ABA 4 — QR Code */}
          {aba === "qrcode" && temQr && (
            isEditing ? (
              <EquipamentoQrSection
                equipamentoId={initialData.id}
                qrInicial={initialData.qrcode ? { id: initialData.qrcode.id, codigo: initialData.qrcode.codigo } : null}
                podeImprimir={podeImprimirQr}
              />
            ) : (
              <div className="text-center py-10 text-ink-muted">
                <QrCode className="w-10 h-10 mx-auto mb-2 text-ink-subtle" />
                <p>Salve o equipamento primeiro para gerar ou vincular um QR Code.</p>
              </div>
            )
          )}

          {/* ABA 5 — Histórico */}
          {aba === "historico" && isEditing && (
            <div className="space-y-3">
              <Link href={`/equipamentos/${initialData.id}?aba=atendimentos`} className="inline-flex items-center gap-1.5 text-sm font-medium text-primary-600 hover:text-primary-700">
                Ver linha do tempo completa na ficha <ExternalLink className="w-3.5 h-3.5" />
              </Link>
              {(initialData?.ordensServico ?? []).length === 0 ? (
                <div className="text-center py-10 text-ink-muted">
                  <ClipboardList className="w-10 h-10 mx-auto mb-2 text-ink-subtle" />
                  <p>Nenhuma ordem de serviço registrada para este equipamento.</p>
                </div>
              ) : (
                <HistoricoOs ordens={initialData.ordensServico as any[]} />
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

/** Aba Histórico: as OS do equipamento no padrão de lista (tabela no desktop, cartões no celular). */
function HistoricoOs({ ordens }: { ordens: any[] }) {
  const linhas = ordens.map((o) => {
    const st = STATUS_OS[o.status] ?? { label: o.status, cor: "text-ink-muted bg-surface-linha" };
    return {
      id: o.id as string, numero: o.numero as string, data: dataBR(o.dataConclusao ?? o.criadoEm),
      tipo: (o.atividades?.[0]?.tipoOs?.nome as string | undefined) ?? "", tecnico: (o.atividades?.[0]?.tecnico?.nome as string | undefined) ?? "",
      selo: (
        <span className={cn("inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium whitespace-nowrap", st.cor)}>
          {o.status === "CONCLUIDA" && <CheckCircle2 className="w-3 h-3" aria-hidden />}{st.label}
        </span>
      ),
    };
  });
  const numero = (l: (typeof linhas)[number]) => <Link href={`/ordens/${l.id}`} className={cn(PLANILHA.codigo, "text-primary-600 hover:underline")}>{l.numero}</Link>;
  return (
    <div className="rounded-lg border border-surface-border overflow-hidden" data-historico-os>
      <ul className="sm:hidden divide-y divide-surface-border" data-cartoes>
        {linhas.map((l) => (
          <li key={l.id} data-cartao={l.id} className="px-3 py-2.5 flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p>{numero(l)} <span className="text-xs text-ink-muted">{l.data}</span></p>
              <p className="text-sm text-ink truncate">{[l.tipo, l.tecnico].filter(Boolean).join(" · ") || "Sem tipo informado"}</p>
            </div>
            {l.selo}
          </li>
        ))}
      </ul>
      <TabelaPro
        tela="equipamento-historico" quebra="sm"
        barra={<span>{linhas.length === 1 ? "1 ordem de serviço" : `${linhas.length} ordens de serviço`}</span>}
        colunas={[
          { id: "numero", titulo: "OS", largura: 120, obrigatoria: true },
          { id: "data", titulo: "Data", largura: 100 },
          { id: "tipo", titulo: "Tipo", classe: "truncate", minimo: 140 },
          { id: "tecnico", titulo: "Técnico", largura: 200, classe: "truncate" },
          { id: "status", titulo: "Status", largura: 140 },
        ]}
        linhas={linhas.map((l) => ({
          id: l.id, titulos: { tipo: l.tipo || undefined, tecnico: l.tecnico || undefined },
          celulas: {
            numero: numero(l), data: <span className={cn(PLANILHA.data, PLANILHA.apagado)}>{l.data}</span>,
            tipo: l.tipo ? <span className="text-ink">{l.tipo}</span> : <span className="text-ink-subtle">—</span>,
            tecnico: l.tecnico ? <span className={PLANILHA.apagado}>{l.tecnico}</span> : <span className="text-ink-subtle">—</span>,
            status: l.selo,
          },
        }))}
      />
    </div>
  );
}
