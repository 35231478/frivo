"use client";

import { ItemExcluirRegistro } from "@/components/exclusao/excluir-registro";
import { comManter } from "@/lib/cadastros/manter";
import { EquipamentosEmQuantidade } from "@/components/orcamento/equipamentos-em-quantidade";
import { Button } from "@/components/ui/button";
import { hrefAcaoDaFicha } from "@/lib/contratos/acoes-linha";
import { avisoDaHeranca, comRtEArtDoContrato, type RtEArt } from "@/lib/pmoc-rt-art-do-contrato";
import { AbrirArt } from "@/components/arts/abrir-art";
import { AvisoLocaisFora } from "@/components/contratos/locais-fora";
import { type ContratoComLocaisFora } from "@/lib/contratos/locais";
import { AvisoArtSemUso } from "@/components/arts/aviso-sem-uso";
import type { AvisoSemUso } from "@/lib/arts/sem-uso";
import { CampoArt } from "@/components/arts/campo-art";
import { arquivoNoPlano, textoDias } from "@/lib/arts/art";
import { numeroArt } from "@/lib/arts/rotulo";
import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  Activity, FileBadge, ClipboardList, Thermometer, CalendarRange, AlertOctagon, Ban, ChevronDown, Copy, Download, RefreshCw, RotateCcw,
  CalendarPlus, ChevronLeft, Save, Loader2, CheckCircle2, FileText, Trash2, Send, Undo2, Plus, X, Info, History, ShieldAlert, ShieldX, DoorOpen, UserCheck, MapPin,
} from "lucide-react";
import { ItemMenu, MenuAcoes, SeparadorMenu } from "@/components/ui/menu-acoes";
import { CampoExecutor, codificarExecutor, decodificarExecutor, useOpcoesExecutor } from "@/components/pmoc/pmoc-executor-campo";
import { RodapeTelaCheia, SairDaTela, useTelaCheia } from "@/components/ui/tela-cheia";
import { PmocCancelarFuturas, type ContextoFuturas } from "@/components/pmoc/pmoc-futuras";
import { cn } from "@/lib/utils";
import { TabelaPro } from "@/components/listagem/tabela-pro";
import { PLANILHA } from "@/lib/planilha";
import { formatarCapacidade, rotuloTipoEquipamento, nomeOuFabricante } from "@/lib/equipamento-descricao";
import { setorESala } from "@/lib/equipamento/rotulo-sala";
import { Input } from "@/components/ui/input";
import { InputData } from "@/components/ui/input-data";
import { Textarea } from "@/components/ui/textarea";
import { Select } from "@/components/ui/select";
import { FormField, FormGrid, FormSection } from "@/components/ui/form-field";
import { ErrosDoFormulario, ResumoDeErros, useErrosDoFormulario } from "@/components/ui/formulario-erros";
import { camposDoZod } from "@/lib/forms/erros";
import { nomeExibido } from "@/lib/clientes/nome-exibido";
import { SelectCadastroRapido, type OpcaoCadastro } from "@/components/ui/select-cadastro-rapido";
import { CLIENTE, RESPONSAVEL_TECNICO, UNIDADE, type OpcaoRt } from "@/components/cadastro-rapido/definicoes";
import { confirmar, toast } from "@/components/ui/avisos";
import { nomeDaEquipePreventiva, textoDoContrato, type ComEquipePreventiva } from "@/lib/contratos/equipe-preventiva";
import { CaixaOsFuturas, textoLevarExecutor, useContagemFuturas } from "@/components/ui/caixa-os-futuras";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import { useModulos } from "@/components/providers/modulos-provider";
import { InativarRegistro } from "@/components/ui/inativar-registro";
import { PmocStatusSelo } from "@/components/pmoc/pmoc-status-selo";
import { copiarPmoc } from "@/components/pmoc/pmoc-copiar-botao";
import { PmocRenovar } from "@/components/pmoc/pmoc-renovar";
import { PmocProrrogar } from "@/components/pmoc/pmoc-prorrogar";
import { ResponsaveisDoPlano, TrocarRt } from "@/components/pmoc/trocar-rt";
import { umAnoDepois } from "@/lib/pmoc-renovacao";
import { registroRt, rtPadrao } from "@/lib/rt/registro";
import { PmocCronograma } from "@/components/pmoc/pmoc-cronograma";
import { CumpridoPorLocal, DocumentoPorLocal } from "@/components/pmoc/documento-por-local";
import { MesesAlterados, PmocEnviar, type DestinoEnvio } from "@/components/pmoc/pmoc-envio";
import { mesesDoRelatorio } from "@/lib/pmoc-relatorio-mensal";
import { PmocAcompanhamento, type DestinoNumero } from "@/components/pmoc/pmoc-acompanhamento";
import { PmocHistorico } from "@/components/pmoc/pmoc-historico";
import { PmocOcorrencias } from "@/components/pmoc/pmoc-ocorrencias";
import { PmocAmbientes } from "@/components/pmoc/pmoc-ambientes";
import { DESCRICAO_PADRAO_PMOC, cobertoPeloPlano, contarCobertos, dataBR, errosPublicacao, hojeISO, locaisDoPlano, pmocSchema, resumoDosLocais, serializarPmoc, situacaoNoPlano, situacaoPmoc, dataISO, locaisComEquipamento } from "@/lib/pmoc";
import { avisoDoPlano, bloqueioEnvio, textoAviso, vigenciaEncerradaEm, type ConfigPmoc, type TipoAviso } from "@/lib/pmoc-avisos";
import { rotuloEquipe } from "@/lib/atividade-equipe";
import { useSalvarUmaVez } from "@/components/ui/use-salvar-uma-vez";
import { PrimeiraVez, ErroAoCarregar, SemResultado } from "@/components/ui/sem-dado";
import { temAsPalavras } from "@/lib/locais/busca";

const serializar = (d: any) => serializarPmoc<PmocDados>(d);

/* ───────── Tipos (dados serializados pela página) ───────── */
export interface EquipamentoPmoc {
  id: string; nome: string | null; marca: string; modelo: string; patrimonio: string | null; tipo: string;
  capacidade: string | null; setor: string | null; localizacao: string | null; ativo: boolean; unidadeId: string;
  tipoEquipamento?: { nome: string } | null; unidade?: { nome: string; clienteId?: string } | null;
}
type ArtDoPlano = Parameters<typeof arquivoNoPlano>[0];

export interface PmocDados {
  id: string; nome: string; descricao: string | null; clienteId: string; unidadeId: string; dataInicio: string; dataExpiracao: string;
  status: "RASCUNHO" | "PUBLICADO"; responsavelTecnicoId: string | null; rtNome: string | null; rtCrea: string | null;
  artNumero: string | null; artArquivoNome: string | null; artArquivoTipo: string | null; artArquivoTamanho: number | null; ativo: boolean;
  /** Anotações 01/12 (D): a ART do cadastro único e o arquivo dela */
  artId?: string | null; art?: ArtDoPlano | null;
  cliente: { id: string; nome: string; nomeFantasia: string | null };
  unidade: { id: string; nome: string; cidade: string | null; estado: string | null };
  equipamentos: { id: string; equipamento: EquipamentoPmoc }[];
  /** PMOC B-1: quem executa as OS do cronograma (técnico OU equipe) e o contrato ligado (todos opcionais) */
  tecnicoPadraoId?: string | null; equipePadraoId?: string | null; contratoId?: string | null;
  tecnicoPadrao?: { id: string; nome: string } | null; equipePadrao?: { id: string; nome: string } | null;
  contrato?: ({ id: string; numero: string; status?: string } & ComEquipePreventiva) | null;
}

type Aba = "acompanhamento" | "identificacao" | "equipamentos" | "ambientes" | "cronograma" | "ocorrencias" | "historico";
const ABAS = [
  ["acompanhamento", "Acompanhamento", Activity],
  ["identificacao", "Identificação", ClipboardList], ["equipamentos", "Equipamentos AVAC", Thermometer], ["ambientes", "Ambientes", DoorOpen],
  ["cronograma", "Cronograma", CalendarRange], ["ocorrencias", "Ocorrências", AlertOctagon], ["historico", "Histórico", History],
] as const;
// As abas que só existem com o plano salvo
const SO_SALVO: Aba[] = ["acompanhamento", "equipamentos", "ambientes", "cronograma", "ocorrencias", "historico"];
/** Os campos do formulário da aba Identificação (o erro deles abre a aba) */
const CAMPOS_IDENTIFICACAO = new Set(["nome", "clienteId", "unidadeId", "dataInicio", "dataExpiracao", "responsavelTecnicoId", "rtNome", "rtCrea", "artNumero", "artArquivo", "descricao", "executorPadrao", "contratoId"]);
const RT_MANUAL = "Digitar manualmente";

/**
 * O equipamento que o plano deixou de cobrir (lib/pmoc › situacaoNoPlano): inativado, ou levado para a unidade
 * de OUTRO cliente. Fica na lista (nada é apagado), com o porquê, e não gera OS nem entra no documento.
 */
function SeloNoPlano({ e, clienteId, className }: { e: EquipamentoPmoc; clienteId: string; className?: string }) {
  const s = situacaoNoPlano({ ativo: e.ativo, unidade: e.unidade ?? null }, clienteId);
  if (s === "COBERTO") return null;
  const outro = s === "OUTRO_CLIENTE";
  return (
    <span data-selo-no-plano={s} title={outro ? "Está em um local de outro cliente: não gera OS nem entra no documento. Exclua-o deste plano." : "Inativo: não gera OS nem entra no documento."}
      className={cn("text-[10px] px-1 rounded whitespace-nowrap", outro ? "bg-atencao-claro text-atencao-texto font-semibold" : "text-ink-muted bg-surface-linha", className)}>
      {outro ? "outro cliente" : "inativo"}
    </span>
  );
}

/** Quantos equipamentos o plano cobre (ativos e do mesmo cliente): a mesma conta do servidor */
const cobertosDoPlano = (p: PmocDados) => contarCobertos(p.equipamentos.map((x) => ({ ativo: x.equipamento.ativo, unidade: x.equipamento.unidade ?? null })), p.clienteId);

const rotuloEquip = (e: EquipamentoPmoc) => nomeOuFabricante(e);
// Tipo e capacidade no formato único do sistema (lib/equipamento-descricao): "48.000 BTU/h", "5 TR"
const tipoEquip = (e: EquipamentoPmoc) => rotuloTipoEquipamento(e);
const capacidadeEquip = (e: EquipamentoPmoc) => formatarCapacidade(e.capacidade);
const localEquip = (e: EquipamentoPmoc) => setorESala(e, " › ") ?? "—";

export function PmocEditor({ inicial, abaInicial, copiaRecente, criadoRecente, renovadoRecente, config, avisoCiente, avisoArt, renovacao, destino, ocorrenciasPendentes, daObra }: {
  inicial?: PmocDados; abaInicial?: string; copiaRecente?: boolean; criadoRecente?: boolean; renovadoRecente?: boolean;
  /** Projetos O-5 (PR D): o plano novo sugerido pela obra entregue — o cliente, o local e os equipamentos (entram ao salvar) */
  /** Plano novo pré-preenchido pela URL: a obra entregue (O-5) ou o contrato ("Novo plano de manutenção", com o contratoId) */
  daObra?: { clienteId: string; unidadeId: string; equipamentoIds: string[]; numero: string | null; contratoId?: string; vigencia?: { dataInicio: string; dataExpiracao: string } | null } | null;
  /** Quantas ocorrências do plano ainda não foram resolvidas (o número na aba) */
  ocorrenciasPendentes?: number;
  /** O padrão da empresa: antecedência do aviso de vencimento e texto técnico dos planos novos */
  config?: ConfigPmoc;
  /** O aviso de vencimento de hoje que já teve ciência (some do cabeçalho) */
  avisoCiente?: TipoAviso | null;
  /** A ART do plano vencida ou perto de vencer (lib/arts/art-server › avisoDaArtDoPlano) */
  avisoArt?: { artId: string; numero: string; situacao: "VENCIDA" | "VENCENDO"; dias: number; termino: string } | null;
  /** O plano da próxima vigência, quando este já foi renovado */
  renovacao?: { id: string; nome: string } | null;
  /** Para quem o documento vai: o contato principal do cliente */
  destino?: DestinoEnvio;
}) {
  const router = useRouter();
  const telaCheia = useTelaCheia();
  const { pode } = usePermissoes();
  const [artsSemUso, setArtsSemUso] = useState<AvisoSemUso[]>([]);
  const [locaisFora, setLocaisFora] = useState<ContratoComLocaisFora[]>([]);
  const temContratos = useModulos().tem("contratos");
  const novo = !inicial;
  const textoProprio = !!config?.textoPadrao?.trim();
  const textoPadrao = config?.textoPadrao || DESCRICAO_PADRAO_PMOC;
  const [pmoc, setPmoc] = useState<PmocDados | undefined>(inicial);
  const somenteLeitura = novo ? !pode("pmoc", "criar") : !pode("pmoc", "editar") || !pmoc!.ativo;
  const [aba, setAba] = useState<Aba>(() => {
    if (novo) return "identificacao";
    const pedida = ABAS.find(([id]) => id === abaInicial)?.[0];
    // Sem aba no endereço: o plano valendo abre no Acompanhamento, como no Field; o rascunho, no que falta preencher
    return pedida ?? (inicial!.status === "PUBLICADO" && inicial!.ativo ? "acompanhamento" : "identificacao");
  });
  /** Vindo de um número do Acompanhamento: a lista da aba já abre filtrada */
  const [destinoNumero, setDestinoNumero] = useState<DestinoNumero | null>(null);
  const trocarAba = (id: Aba) => { setDestinoNumero(null); setAba(id); };

  // No celular a faixa de abas rola para os lados: a aba ativa fica sempre à vista
  const abasRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const faixa = abasRef.current;
    const ativa = faixa?.querySelector<HTMLElement>("[aria-selected='true']");
    if (!faixa || !ativa) return;
    // Rola só o necessário para a aba ativa caber inteira (no desktop, onde ela já aparece, não mexe)
    const inicio = ativa.offsetLeft - faixa.offsetLeft, fim = inicio + ativa.offsetWidth;
    if (inicio < faixa.scrollLeft) faixa.scrollLeft = Math.max(0, inicio - 16);
    else if (fim > faixa.scrollLeft + faixa.clientWidth) faixa.scrollLeft = fim - faixa.clientWidth + 16;
  }, [aba]);

  const hoje = hojeISO();
  const [form, setForm] = useState(() => ({
    nome: inicial?.nome ?? "",
    descricao: inicial ? (inicial.descricao ?? "") : textoPadrao,
    clienteId: inicial?.clienteId ?? daObra?.clienteId ?? "",
    unidadeId: inicial?.unidadeId ?? daObra?.unidadeId ?? "",
    // Aberto pelo contrato: a vigência dele (app/(dashboard)/pmoc/novo › vigenciaDoRascunho)
    dataInicio: inicial?.dataInicio ?? daObra?.vigencia?.dataInicio ?? hoje,
    dataExpiracao: inicial?.dataExpiracao ?? daObra?.vigencia?.dataExpiracao ?? umAnoDepois(hoje),
    responsavelTecnicoId: inicial?.responsavelTecnicoId ?? "",
    rtNome: inicial?.rtNome ?? "",
    rtCrea: inicial?.rtCrea ?? "",
    artNumero: inicial?.artNumero ?? "",
    artId: inicial?.artId ?? "",
    // PMOC B-1: "t:<id>" / "e:<id>" / "" (ninguém: a OS nasce sem técnico, como antes)
    executor: codificarExecutor({ tecnicoId: inicial?.tecnicoPadraoId, equipeId: inicial?.equipePadraoId }),
    contratoId: inicial?.contratoId ?? daObra?.contratoId ?? "",
  }));
  const set = (k: keyof typeof form, v: string) => setForm((f) => ({ ...f, [k]: v }));
  // Projetos O-5 (PR D): os equipamentos da obra valem enquanto o cliente for o da obra
  const equipamentosDaObra = novo && daObra && form.clienteId === daObra.clienteId ? daObra.equipamentoIds : [];
  const [removerArt, setRemoverArt] = useState(false);
  const [salvando, setSalvando] = useState<string | null>(null);
  const { comecar, terminar, vaiSair } = useSalvarUmaVez();
  // Erro fica NA TELA (perto do formulário); o que deu certo vira toast, como no resto do painel
  // Erro no campo (docs/erro-no-campo.md): os campos da Identificação são marcados, a faixa do topo é o resumo e
  // o foco vai ao primeiro (abrindo a aba Identificação, se a pessoa está em outra). O erro que não é de campo
  // (ciência, equipamentos, conexão) fica só na faixa, que entra na tela.
  const erros = useErrosDoFormulario({ abaDoCampo: (n) => (CAMPOS_IDENTIFICACAO.has(n) ? "identificacao" : null), abrirAba: (a) => setAba(a as Aba) });
  const { definirGeral, focar, validar } = erros;
  const setErro = (m: string) => { definirGeral(m || null); if (m) focar(); };
  // Chegou de uma gravação da tela anterior (criar, copiar, renovar): o aviso é um toast
  useEffect(() => {
    const t = renovadoRecente ? "Renovação criada como Rascunho, com o cronograma. Anexe a nova ART, confira e publique."
      : copiaRecente ? "Cópia criada como Rascunho. A ART não é copiada: informe a ART deste novo plano."
      : criadoRecente ? "PMOC criado como Rascunho. Agora adicione os equipamentos cobertos e publique." : "";
    if (t) toast(t);
  }, [renovadoRecente, copiaRecente, criadoRecente]);

  // Clientes / unidades / RTs
  const [clientes, setClientes] = useState<OpcaoCadastro[]>(inicial ? [CLIENTE.opcao(inicial.cliente)] : []);
  const [carregandoClientes, setCarregandoClientes] = useState(true);
  const [unidades, setUnidades] = useState<any[]>(inicial ? [{ ...inicial.unidade, clienteId: inicial.clienteId }] : []);
  const [carregandoUnidades, setCarregandoUnidades] = useState(false);
  // O RT deste plano entra na lista desde o começo (o que está gravado aparece mesmo antes de carregar)
  const [rts, setRts] = useState<OpcaoRt[]>(inicial?.responsavelTecnicoId
    ? [{ id: inicial.responsavelTecnicoId, nome: inicial.rtNome || "Responsável técnico", crea: inicial.rtCrea, ativo: true }] : []);
  // Inativado continua na lista só enquanto estiver escolhido neste plano (o vínculo não desaparece)
  const opcoesRt = rts.filter((t) => t.ativo || t.id === form.responsavelTecnicoId).map((t) => ({ value: t.id, label: RESPONSAVEL_TECNICO.rotulo(t) }));

  useEffect(() => {
    fetch("/api/clientes").then((r) => (r.ok ? r.json() : [])).then((l) => {
      if (Array.isArray(l) && l.length) setClientes(l.map(CLIENTE.opcao));
    }).catch(() => {}).finally(() => setCarregandoClientes(false));
    // A API devolve só os ATIVOS (e sem o campo `ativo`): quem está no plano e não voltou da API
    // foi inativado depois — continua na lista, marcado, em vez de o campo parecer vazio.
    fetch("/api/tecnicos?tipo=RESPONSAVEL_TECNICO").then((r) => (r.ok ? r.json() : [])).then((l: OpcaoRt[]) => {
      if (!Array.isArray(l)) return;
      const ativos = l.map((t) => ({ id: t.id, nome: t.nome, crea: t.crea ?? null, formacao: t.formacao ?? null, principal: !!t.principal, ativo: true }));
      setRts((antes) => [...ativos, ...antes.filter((a) => !ativos.some((t) => t.id === a.id)).map((a) => ({ ...a, ativo: false }))]);
      // Plano novo já vem com o responsável técnico principal da empresa (dá para trocar ou apagar)
      const principal = novo ? ativos.find((t) => t.id === rtPadrao(ativos)) : undefined;
      if (principal) setForm((f) => (f.responsavelTecnicoId || f.rtNome ? f : { ...f, responsavelTecnicoId: principal.id, rtNome: principal.nome, rtCrea: principal.crea ?? "" }));
    }).catch(() => {});
  }, []);
  // PMOC B-1: os contratos do cliente (o vínculo é opcional) e quem pode executar as OS
  const [contratos, setContratos] = useState<{ id: string; numero: string; status: string; equipe?: string | null }[]>(inicial?.contrato ? [{ id: inicial.contrato.id, numero: inicial.contrato.numero, status: "", equipe: nomeDaEquipePreventiva(inicial.contrato) }] : []);
  useEffect(() => {
    if (!form.clienteId || !temContratos) { setContratos([]); return; }
    fetch(`/api/contratos?clienteId=${form.clienteId}`).then((r) => (r.ok ? r.json() : [])).then((l) => {
      if (Array.isArray(l)) setContratos(l.map((c: { id: string; numero: string; status: string; equipe?: string | null }) => ({ id: c.id, numero: c.numero, status: c.status, equipe: c.equipe ?? null })));
    }).catch(() => {});
  }, [form.clienteId, temContratos]);
  // Item 2 (PMOC 12/2026): o plano ligado a um contrato herda o RT e a ART dele (editáveis) — no plano novo que vem do
  // contrato e ao trocar o contrato. O que o contrato não tem fica como estava.
  const [heranca, setHeranca] = useState("");
  const formRef = useRef(form);
  formRef.current = form;
  async function herdarDoContrato(contratoId: string) {
    setHeranca("");
    if (!contratoId) return;
    const r = await fetch(`/api/pmocs/rt-art-do-contrato?contratoId=${encodeURIComponent(contratoId)}`).catch(() => null);
    const c: (RtEArt & { clienteId?: string }) | null = r?.ok ? await r.json().catch(() => null) : null;
    if (!c) return;
    // A resposta que chega depois de a pessoa trocar de novo o contrato (ou o cliente) não vale mais
    if (formRef.current.contratoId !== contratoId) return;
    const { herdou } = comRtEArtDoContrato(formRef.current, c);
    setForm((f) => (f.contratoId === contratoId ? comRtEArtDoContrato(f, c).campos : f));
    if (c.responsavelTecnicoId && c.rtNome) {
      const rt = { id: c.responsavelTecnicoId, nome: c.rtNome, crea: c.rtCrea, ativo: true };
      setRts((l) => (l.some((x) => x.id === rt.id) ? l : [...l, rt]));
    }
    const numero = contratos.find((x) => x.id === contratoId)?.numero ?? null;
    setHeranca(avisoDaHeranca(herdou, numero));
  }
  // O "Novo plano de manutenção" do contrato: o plano novo já vem com o RT e a ART dele
  useEffect(() => {
    if (novo && daObra?.contratoId) void herdarDoContrato(daObra.contratoId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // Em branco, o plano mostra a Equipe da preventiva do contrato, sem copiar o valor (lib/pmoc-executor)
  const equipeDoContrato = contratos.find((c) => c.id === form.contratoId)?.equipe;
  const opcoesExecutor = useOpcoesExecutor(null, !somenteLeitura);
  const executorAtual = inicial?.tecnicoPadrao ? { valor: `t:${inicial.tecnicoPadrao.id}`, nome: inicial.tecnicoPadrao.nome }
    : inicial?.equipePadrao ? { valor: `e:${inicial.equipePadrao.id}`, nome: rotuloEquipe(inicial.equipePadrao.nome) } : null;
  // D-19: trocou quem executa? Pergunta, com a caixa marcada, se o novo vai para as OS futuras não iniciadas
  const executorSalvo = pmoc ? codificarExecutor({ tecnicoId: pmoc.tecnicoPadraoId, equipeId: pmoc.equipePadraoId }) : "";
  const executorNovo = decodificarExecutor(form.executor);
  const nFuturasExecutor = useContagemFuturas(pmoc && pmoc.ativo && !somenteLeitura && form.executor && form.executor !== executorSalvo
    ? `/api/pmocs/${pmoc.id}/executor?tecnicoId=${executorNovo.tecnicoId ?? ""}&equipeId=${executorNovo.equipeId ?? ""}` : null);
  const [levarExecutor, setLevarExecutor] = useState(true);
  useEffect(() => { setLevarExecutor(true); }, [form.executor]);
  // B2: depois de inativar, voltar para rascunho ou encurtar, o impacto nas OS futuras (e o cancelamento em lote)
  const [futuras, setFuturas] = useState<{ contexto: ContextoFuturas; apos?: string | null } | null>(null);
  // O cabeçalho: a ação que está no menu "Mais" e abre o diálogo dela
  const [locaisVersao, setLocaisVersao] = useState(0);
  /** Trocou o RT pela janela: a Identificação mostra o novo, sem perder o que está digitado nos outros campos */
  async function aoTrocarRt() {
    const r = await fetch(`/api/pmocs/${pmoc!.id}`, { cache: "no-store" }).catch(() => null), d = r?.ok ? await r.json().catch(() => null) : null;
    if (!d) { router.refresh(); return; }
    setPmoc(serializar(d)); setHistoricoVersao((v) => v + 1);
    setForm((f) => ({ ...f, responsavelTecnicoId: d.responsavelTecnicoId ?? "", rtNome: d.rtNome ?? "", rtCrea: d.rtCrea ?? "", artId: d.artId ?? "", artNumero: d.artNumero ?? "" }));
    router.refresh();
  }
  const [acaoMenu, setAcaoMenu] = useState<"enviar" | "renovar" | "prorrogar" | "trocar-rt" | "inativar" | "por-local" | null>(null);

  useEffect(() => {
    if (!form.clienteId) { setUnidades([]); return; }
    setCarregandoUnidades(true);
    fetch(comManter(`/api/unidades?clienteId=${form.clienteId}`, [inicial?.unidadeId])).then((r) => (r.ok ? r.json() : [])).then((l) => {
      const lista = Array.isArray(l) ? l : [];
      if (lista.length) setUnidades(lista);
      if (lista.length === 1 && !form.unidadeId) set("unidadeId", lista[0].id);
    }).catch(() => {}).finally(() => setCarregandoUnidades(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [form.clienteId]);



  // Aviso de vencimento: calculado pela data; some quando alguém dá ciência (até a próxima fase)
  const [ciente, setCiente] = useState<TipoAviso | null>(avisoCiente ?? null);
  const [dandoCiencia, setDandoCiencia] = useState(false);
  const aviso = pmoc ? avisoDoPlano(pmoc, config?.diasAviso) : null;
  const [historicoVersao, setHistoricoVersao] = useState(0);
  // Ocorrências: o número da aba acompanha o que a aba faz, e cada mudança dela entra no histórico
  const [pendentes, setPendentes] = useState(ocorrenciasPendentes ?? 0);
  // A relação dos ambientes conta só os equipamentos que o plano cobre (ativos e do mesmo cliente), como no documento
  const equipamentosDosAmbientes = useMemo(
    () => (pmoc?.equipamentos ?? []).map(({ equipamento: e }) => e).filter((e) => cobertoPeloPlano({ ativo: e.ativo, unidade: e.unidade ?? null }, pmoc!.clienteId)),
    [pmoc?.equipamentos, pmoc?.clienteId],
  );
  const equipamentosDoPlano = useMemo(
    () => (pmoc?.equipamentos ?? []).map(({ equipamento: e }) => ({ id: e.id, rotulo: [e.patrimonio, rotuloEquip(e)].filter(Boolean).join(" · ") })),
    [pmoc?.equipamentos],
  );
  async function darCiencia() {
    if (!pmoc) return;
    setDandoCiencia(true);
    try {
      const res = await fetch(`/api/pmocs/${pmoc.id}/aviso`, { method: "POST" });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) { setErro(d.erro ?? "Não foi possível registrar a ciência. Tente de novo."); return; }
      setCiente(d.tipo); setHistoricoVersao((v) => v + 1);
      router.refresh();
    } catch { setErro("Sem conexão. Tente de novo."); } finally { setDandoCiencia(false); }
  }

  async function salvar(statusDesejado?: "RASCUNHO" | "PUBLICADO") {
    erros.limparTudo();
    const status = statusDesejado ?? pmoc?.status ?? "RASCUNHO";
    const { executor, ...resto } = form;
    const ex = decodificarExecutor(executor);
    const body = {
      ...resto, status, responsavelTecnicoId: form.responsavelTecnicoId || null,
      tecnicoPadraoId: ex.tecnicoId, equipePadraoId: ex.equipeId, contratoId: form.contratoId || null,
      ...(removerArt ? { removerArt: true } : {}),
      ...(nFuturasExecutor && levarExecutor ? { levarExecutor: true } : {}),
    };
    // A mesma regra do servidor (pmocSchema), antes de enviar: cada erro no seu campo
    const v = pmocSchema.safeParse(body);
    const campos = v.success ? {} : camposDoZod(v.error.issues);
    let geral: string | null = null;
    if (status === "PUBLICADO") {
      // Só conta o que o plano cobre: ativo e do mesmo cliente (a mesma conta do servidor)
      const p = errosPublicacao(form, pmoc ? cobertosDoPlano(pmoc) : 0);
      Object.assign(campos, { ...p.campos, ...campos });
      geral = p.geral;
    }
    if (!validar(campos, geral) || !comecar()) return;
    setSalvando(statusDesejado ?? "salvar");
    try {
      const res = await fetch(novo ? "/api/pmocs" : `/api/pmocs/${pmoc!.id}`, {
        method: novo ? "POST" : "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) { erros.erroDaApi(d, "Não foi possível salvar. Tente de novo."); return; }
      if (novo) {
        // Projetos O-5 (PR D): os equipamentos da obra entram no plano recém-criado (o servidor confere o cliente)
        if (equipamentosDaObra.length) {
          const r = await fetch(`/api/pmocs/${d.id}/equipamentos`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ equipamentoIds: equipamentosDaObra }) }).catch(() => null);
          if (!r?.ok) toast((r ? (await r.json().catch(() => null))?.erro : null) ?? "Os equipamentos da obra não entraram no plano. Adicione na aba Equipamentos.", "erro");
        }
        vaiSair();
        router.push(`/pmoc/${d.id}?aba=equipamentos&criado=1`); router.refresh(); return;
      }
      const antes = pmoc!;
      setPmoc(serializar(d)); setRemoverArt(false); setHistoricoVersao((v) => v + 1);
      const geradas = Number(d.osGeradas) || 0, atribuidas = Number(d.osAtribuidas) || 0;
      const sufixo = (geradas ? ` ${geradas === 1 ? "1 OS gerada" : `${geradas} OS geradas`} pelo cronograma.` : "")
        + (atribuidas ? ` ${atribuidas === 1 ? "1 OS sem técnico recebeu" : `${atribuidas} OS sem técnico receberam`} o executor do plano.` : "")
        + (d.osExecutor ?? "");
      toast((statusDesejado === "PUBLICADO" ? "PMOC publicado." : statusDesejado === "RASCUNHO" ? "PMOC voltou para Rascunho." : "Alterações salvas.") + sufixo);
      // B3: outro plano vigente no mesmo local é permitido, mas avisa
      for (const a of (d.avisos ?? []) as string[]) toast(a, "info");
      // 30/12: a ART anterior que ficou sem plano nenhum: a faixa pergunta, nada é encerrado sozinho
      if (Array.isArray(d.artsSemUso) && d.artsSemUso.length) setArtsSemUso(d.artsSemUso);
      // O local fora do contrato: já publicou; a faixa oferece incluir
      if (status !== "PUBLICADO") setLocaisFora([]); else if (Array.isArray(d.locaisFora) && d.locaisFora.length) setLocaisFora(d.locaisFora);
      // B2: o que deixou OS futuras sobrando: voltou para rascunho, ou a vigência ficou mais curta
      if (antes.status === "PUBLICADO" && status === "RASCUNHO") setFuturas({ contexto: "rascunho" });
      else if (status === "PUBLICADO" && form.dataExpiracao < antes.dataExpiracao) setFuturas({ contexto: "encurtado", apos: form.dataExpiracao });
      router.refresh();
    } catch { setErro("Sem conexão. Tente de novo."); } finally { if (terminar()) setSalvando(null); }
  }

  const titulo = novo ? "Novo PMOC" : pmoc!.nome;
  // PMOC B-1: a ação principal do cabeçalho, pelo momento do plano; as outras vão para o menu "Mais"
  const encerradaEm = pmoc ? vigenciaEncerradaEm(pmoc) : null;
  // PMOC C4: os meses que já têm relatório mensal (do início do plano até o mês atual)
  const locaisDoDocumento = pmoc ? locaisComEquipamento(pmoc) : [];
  const mesesRelatorio = pmoc ? mesesDoRelatorio(pmoc, hojeISO()) : [];
  // Enviar ao cliente pede "Editar"; quem só visualiza vê e baixa
  const podeEnviar = pode("pmoc", "editar");
  const principal: "publicar" | "enviar" | "ver" | "renovar" | "reativar" | null = !pmoc ? null
    : !pmoc.ativo ? (pode("pmoc", "editar") ? "reativar" : null)
    : pmoc.status === "RASCUNHO" ? (somenteLeitura ? null : "publicar")
    : situacaoPmoc(pmoc).status === "EXPIRADO" && pode("pmoc", "criar") ? "renovar"
    : podeEnviar ? "enviar" : "ver";
  const temArt = !removerArt && !!pmoc?.artArquivoNome;
  // Anotações 01/12 (D): com a ART do cadastro, o arquivo é o dela (o anexo antigo do plano só aparece sem ART do cadastro)
  const artDoPlano = pmoc && form.artId && pmoc.artId === form.artId ? pmoc.art ?? null : null;
  const deOnde = artDoPlano && pmoc ? arquivoNoPlano(artDoPlano, pmoc) : null;
  const arquivoDoCadastro = deOnde ? (deOnde.itemId ? artDoPlano!.itens.find((i) => i.id === deOnde.itemId)?.arquivoNome : artDoPlano!.arquivoNome) ?? null : null;

  const botaoSalvar = (
    <button type="button" onClick={() => salvar()} disabled={!!salvando}
      className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-primary-500 hover:bg-primary-600 text-white text-sm font-semibold disabled:opacity-60">
      {salvando === "salvar" ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />} {novo ? "Criar PMOC" : "Salvar"}
    </button>
  );

  return (
    <ErrosDoFormulario valor={erros}>
    <div className="space-y-5" ref={erros.ref}>
      {/* Cabeçalho (no Novo PMOC em tela cheia, o título fica na barra dela) */}
      {!(telaCheia && !pmoc) && <div className="flex items-start justify-between gap-3 flex-wrap">
        <div className="flex items-start gap-2 min-w-0">
          <Link href="/pmoc" className="mt-1 p-2 rounded-lg text-ink-muted hover:bg-surface-alt" aria-label="Voltar"><ChevronLeft className="w-5 h-5" /></Link>
          <div className="min-w-0">
            <h1 className="text-xl sm:text-2xl font-bold text-ink flex items-center gap-2 flex-wrap">
              <FileBadge className="w-5 h-5 text-primary-500 shrink-0" /> <span className="truncate">{titulo}</span>
              {pmoc && <PmocStatusSelo pmoc={pmoc} detalhe diasAviso={config?.diasAviso} />}
            </h1>
            {pmoc && <p className="text-sm text-ink-muted" data-locais-plano title={locaisDoPlano(pmoc).join(", ")}>{nomeExibido(pmoc.cliente)} · {resumoDosLocais(locaisDoPlano(pmoc))}</p>}
          </div>
        </div>
        {pmoc && (
          <div className="flex items-center gap-2 flex-wrap" data-acoes-plano>
            {/* PMOC B-1: UMA ação principal (a do momento do plano) e o resto no menu "Mais" */}
            {principal === "publicar" && (
              <button type="button" onClick={() => salvar("PUBLICADO")} disabled={!!salvando} data-acao-principal="publicar"
                className="inline-flex items-center gap-1.5 text-sm rounded-lg px-3 py-2 bg-ok hover:bg-success-600 text-white font-semibold disabled:opacity-60">
                {salvando === "PUBLICADO" ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />} Publicar
              </button>
            )}
            {principal === "enviar" && <PmocEnviar pmocId={pmoc.id} bloqueio={bloqueioEnvio(pmoc)} destino={destino} encerradaEm={encerradaEm} meses={mesesRelatorio} aoEnviar={() => setHistoricoVersao((v) => v + 1)} />}
            {principal === "ver" && <PmocEnviar pmocId={pmoc.id} bloqueio={null} meses={mesesRelatorio} soVer aoEnviar={() => setHistoricoVersao((v) => v + 1)} />}
            {principal === "renovar" && <PmocRenovar pmocId={pmoc.id} principal />}
            {principal === "reativar" && (
              <InativarRegistro url={`/api/pmocs/${pmoc.id}`} modulo="pmoc" acaoReativar="editar" variante="botao" ativo={false} nome={pmoc.nome} entidade="PMOC" comMotivo={false}
                aoConcluir={(ativo) => { setPmoc((p) => (p ? { ...p, ativo } : p)); router.refresh(); }} />
            )}
            <MenuAcoes rotulo="Mais opções do plano" largura="min-w-64" dadosGatilho={{ "data-menu-mais": "" }}
              classeGatilho="inline-flex items-center gap-1.5 text-sm border border-surface-border rounded-lg px-3 py-2 bg-white text-ink hover:bg-surface-alt font-medium"
              gatilho={<>Mais <ChevronDown className="w-4 h-4" /></>}>
              {(fechar) => (
                <>
                  <ItemMenu id="baixar" icone={Download} href={`/api/pmocs/${pmoc.id}/documento`}>Baixar documento</ItemMenu>
                  {locaisDoDocumento.length > 1 && <ItemMenu id="por-local" icone={MapPin} onClick={() => { fechar(); setAcaoMenu("por-local"); }}>Documentos por local</ItemMenu>}
                  {podeEnviar && principal !== "enviar" && <ItemMenu id="enviar" icone={Send} onClick={() => { fechar(); setAcaoMenu("enviar"); }}>Enviar ao cliente</ItemMenu>}
                  {!somenteLeitura && pmoc.status === "PUBLICADO" && <ItemMenu id="trocar-rt" icone={UserCheck} onClick={() => { fechar(); setAcaoMenu("trocar-rt"); }}>Trocar o responsável técnico</ItemMenu>}
                  {!somenteLeitura && pmoc.status === "PUBLICADO" && (
                    <ItemMenu id="rascunho" icone={Undo2} onClick={() => { fechar(); salvar("RASCUNHO"); }}>Voltar para rascunho</ItemMenu>
                  )}
                  {!somenteLeitura && pmoc.ativo && pmoc.status === "PUBLICADO" && (
                    <ItemMenu id="prorrogar" icone={CalendarPlus} onClick={() => { fechar(); setAcaoMenu("prorrogar"); }}>Prorrogar</ItemMenu>
                  )}
                  {pode("pmoc", "criar") && (
                    <>
                      <SeparadorMenu />
                      {principal !== "renovar" && <ItemMenu id="renovar" icone={RefreshCw} onClick={() => { fechar(); setAcaoMenu("renovar"); }}>Renovar</ItemMenu>}
                      <ItemMenu id="copiar" icone={Copy} onClick={() => { fechar(); copiarPmoc(pmoc.id, router.push); }}>Clonar</ItemMenu>
                    </>
                  )}
                  {pmoc.ativo && pode("pmoc", "excluir") && (
                    <>
                      <SeparadorMenu />
                      <ItemMenu id="inativar" icone={Ban} perigo onClick={() => { fechar(); setAcaoMenu("inativar"); }}>Inativar</ItemMenu>
                    </>
                  )}
                  {!pmoc.ativo && principal !== "reativar" && pode("pmoc", "editar") && (
                    <ItemMenu id="reativar" icone={RotateCcw} onClick={() => { fechar(); setAcaoMenu("inativar"); }}>Reativar</ItemMenu>
                  )}
                  <ItemExcluirRegistro fechar={fechar} tipo="pmoc" id={pmoc.id} nome={pmoc.nome} voltarPara="/pmoc" />
                </>
              )}
            </MenuAcoes>
            {acaoMenu === "por-local" && <DocumentoPorLocal pmocId={pmoc.id} meses={mesesRelatorio} bloqueio={bloqueioEnvio(pmoc)} podeEnviar={podeEnviar} aoEnviar={() => setHistoricoVersao((v) => v + 1)} onFechar={() => { setAcaoMenu(null); setLocaisVersao((v) => v + 1); }} />}
            {acaoMenu === "enviar" && <PmocEnviar pmocId={pmoc.id} bloqueio={bloqueioEnvio(pmoc)} destino={destino} encerradaEm={encerradaEm} meses={mesesRelatorio} aoEnviar={() => setHistoricoVersao((v) => v + 1)} oculto abrirAoMontar onFechar={() => setAcaoMenu(null)} />}
            {acaoMenu === "renovar" && <PmocRenovar pmocId={pmoc.id} oculto abrirAoMontar onFechar={() => setAcaoMenu(null)} />}
            {acaoMenu === "prorrogar" && (
              <PmocProrrogar pmocId={pmoc.id} dataExpiracao={dataISO(pmoc.dataExpiracao)!} onFechar={() => setAcaoMenu(null)}
                onProrrogado={(nova) => {
                  setPmoc((p) => (p ? { ...p, dataExpiracao: nova } : p)); set("dataExpiracao", nova);
                  setAcaoMenu(null); setCiente(null); setHistoricoVersao((v) => v + 1); router.refresh();
                }} />
            )}
            {acaoMenu === "trocar-rt" && <TrocarRt pmocId={pmoc.id} onFechar={() => setAcaoMenu(null)} aoTrocar={() => void aoTrocarRt()} />}
            {acaoMenu === "inativar" && (
              <InativarRegistro url={`/api/pmocs/${pmoc.id}`} modulo="pmoc" acaoReativar="editar" variante="oculto" abrirAoMontar onFechar={() => setAcaoMenu(null)}
                ativo={pmoc.ativo} nome={pmoc.nome} entidade="PMOC" comMotivo={false}
                aoConcluir={(ativo) => {
                  setPmoc((p) => (p ? { ...p, ativo } : p)); setAcaoMenu(null);
                  // B2: as OS futuras que sobraram. A página só relê depois dessa pergunta: reler troca o editor inteiro
                  // (a `key` leva o ativo) e a pergunta sumia antes de aparecer
                  if (ativo) router.refresh(); else setFuturas({ contexto: "inativado" });
                }} />
            )}
          </div>
        )}
      </div>}

      {pmoc && !pmoc.ativo && (
        <div data-aviso-inativo className="bg-surface-alt border border-surface-border text-ink-muted rounded-xl px-4 py-3 text-sm">
          Este PMOC está <strong>inativo</strong> e não aparece na lista padrão. Use “Reativar” para voltar a editá-lo.
        </div>
      )}
      {pmoc && aviso && aviso.tipo !== ciente && (
        <div data-aviso-vencimento={aviso.tipo} role="status"
          className={cn("flex items-center gap-3 flex-wrap rounded-xl px-4 py-3 text-sm border", aviso.tipo === "EXPIRADO" ? "bg-atrasado-claro border-atrasado/20 text-atrasado-texto" : "bg-atencao-claro border-atencao/20 text-atencao-texto")}>
          {aviso.tipo === "EXPIRADO" ? <ShieldX className="w-4 h-4 shrink-0" /> : <ShieldAlert className="w-4 h-4 shrink-0" />}
          <span className="flex-1 min-w-[12rem]">
            <strong>{textoAviso(aviso, pmoc.dataExpiracao)}.</strong>{renovacao
              ? <> Próxima vigência: <Link href={`/pmoc/${renovacao.id}`} className="font-semibold underline" data-renovado-para>{renovacao.nome}</Link>.</>
              : pode("pmoc", "criar") && " Use “Renovar” para criar o plano da próxima vigência, já com o cronograma."}
          </span>
          {!renovacao && principal !== "renovar" && pode("pmoc", "criar") && (
            <button type="button" onClick={() => setAcaoMenu("renovar")} data-renovar-faixa
              className="inline-flex items-center gap-1.5 text-sm font-semibold rounded-lg px-3 py-1.5 bg-primary-500 hover:bg-primary-600 text-white">
              <RefreshCw className="w-4 h-4" aria-hidden /> Renovar
            </button>
          )}
          {pode("pmoc", "editar") && (
            <button type="button" onClick={darCiencia} disabled={dandoCiencia} data-ciente
              className="inline-flex items-center gap-1.5 text-sm font-semibold border border-current/30 rounded-lg px-3 py-1.5 bg-white/70 hover:bg-white disabled:opacity-60">
              {dandoCiencia ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />} Ciente
            </button>
          )}
        </div>
      )}
      <AvisoArtSemUso avisos={artsSemUso} podeEditar={pode("clientes", "editar")} aoMudar={() => router.refresh()} />
      <AvisoLocaisFora contratos={locaisFora} aoIncluir={() => setLocaisFora([])} />
      {/* A ART vencida (ou perto de vencer) do plano em vigor: o documento e o relatório do mês saem com o número dela */}
      {pmoc?.status === "PUBLICADO" && pmoc.ativo && avisoArt && pmoc.artId === avisoArt.artId && (
        <div data-aviso-art={avisoArt.situacao} role="status"
          className={cn("flex items-center gap-3 flex-wrap rounded-xl px-4 py-3 text-sm border", avisoArt.situacao === "VENCIDA" ? "bg-atrasado-claro border-atrasado/20 text-atrasado-texto" : "bg-atencao-claro border-atencao/20 text-atencao-texto")}>
          {avisoArt.situacao === "VENCIDA" ? <ShieldX className="w-4 h-4 shrink-0" /> : <ShieldAlert className="w-4 h-4 shrink-0" />}
          <span className="flex-1 min-w-[12rem]">
            <strong>ART {numeroArt(avisoArt.numero)} {textoDias(avisoArt.dias)} ({dataBR(avisoArt.termino)}).</strong> O documento e o relatório mensal saem com este número.
          </span>
          <AbrirArt artId={avisoArt.artId} data-abrir-art-faixa
            className="inline-flex items-center gap-1.5 text-sm font-semibold border border-current/30 rounded-lg px-3 py-1.5 bg-white/70 hover:bg-white">Abrir a ART</AbrirArt>
        </div>
      )}
      {pmoc?.status === "PUBLICADO" && pmoc.ativo && <MesesAlterados key={`alterados-${historicoVersao}`} pmocId={pmoc.id} aoMudar={() => setHistoricoVersao((v) => v + 1)} />}
      {/* A faixa do topo é o resumo (um erro: o texto dele; vários: "N campos para corrigir" com atalho para cada um) */}
      <div data-erro-pmoc className="empty:hidden"><ResumoDeErros /></div>

      {/* Abas */}
      <div ref={abasRef} className="flex gap-1 overflow-x-auto border-b border-surface-border -mx-1 px-1" role="tablist">
        {ABAS.filter(([id]) => !novo || id !== "acompanhamento").map(([id, rotulo, Icone]) => (
          <button key={id} type="button" role="tab" data-aba={id} aria-selected={aba === id} disabled={novo && SO_SALVO.includes(id)} onClick={() => trocarAba(id)}
            title={novo && SO_SALVO.includes(id) ? "Salve a identificação primeiro" : undefined}
            className={cn("flex items-center gap-2 px-3 sm:px-4 py-2.5 text-sm font-medium whitespace-nowrap border-b-2 -mb-px transition-colors disabled:opacity-40",
              aba === id ? "border-primary-500 text-primary-600" : "border-transparent text-ink-muted hover:text-ink")}>
            <Icone className="w-4 h-4" /> {rotulo}
            {id === "equipamentos" && pmoc && <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded-full bg-surface-alt" data-total-cobertos>{cobertosDoPlano(pmoc)}</span>}
            {id === "ocorrencias" && pendentes > 0 && (
              <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded-full bg-atencao-claro text-atencao-texto" data-ocorrencias-pendentes title="Ocorrências não resolvidas">{pendentes}</span>
            )}
          </button>
        ))}
        {/* PMOC B-1: as abas das próximas etapas ("em breve") ficam escondidas até existirem */}
      </div>

      {/* ── Acompanhamento: os números do plano ── */}
      {aba === "acompanhamento" && pmoc && (
        <div className="space-y-4">
          <PmocAcompanhamento key={historicoVersao} pmocId={pmoc.id} dataInicio={pmoc.dataInicio} dataExpiracao={pmoc.dataExpiracao} onAbrir={(d) => { setDestinoNumero(d); setAba(d.aba); }} />
          {locaisDoDocumento.length > 1 && <CumpridoPorLocal key={`locais-${locaisVersao}`} pmocId={pmoc.id} onDocumentos={() => setAcaoMenu("por-local")} />}
        </div>
      )}

      {/* ── Identificação ── */}
      {aba === "identificacao" && (
        <fieldset disabled={somenteLeitura} className="bg-white border border-surface-border rounded-xl p-4 sm:p-6 space-y-6">
          <FormSection title="Dados gerais">
            <FormGrid cols={4}>
              <FormField label="Nome do PMOC" required name="nome" className="sm:col-span-2">
                <Input aria-label="Nome do PMOC" value={form.nome} onChange={(e) => set("nome", e.target.value)} placeholder="Ex: PMOC 2026 — Hospital Santa Clara (Matriz)" />
              </FormField>
              <FormField label="Data de início" required name="dataInicio" valor={form.dataInicio}>
                <InputData aria-label="Data de início" value={form.dataInicio} onChange={(iso) => set("dataInicio", iso)} disabled={somenteLeitura} />
              </FormField>
              <FormField label="Data de expiração" required name="dataExpiracao" valor={form.dataExpiracao} dica="Vigente até este dia; depois vira Expirado sozinho.">
                <InputData aria-label="Data de expiração" value={form.dataExpiracao} onChange={(iso) => set("dataExpiracao", iso)} disabled={somenteLeitura} />
              </FormField>
            </FormGrid>
            <FormGrid>
              <FormField label="Cliente" required name="clienteId" valor={form.clienteId}>
                <SelectCadastroRapido
                  value={form.clienteId}
                  onChange={(v) => { if (v !== form.clienteId) setForm((f) => ({ ...f, clienteId: v, unidadeId: "", contratoId: "" })); }}
                  opcoes={clientes} entidade={CLIENTE.entidade} placeholder="Selecione o cliente" carregando={carregandoClientes}
                  campos={CLIENTE.campos} valoresIniciais={CLIENTE.valoresIniciais} campoBusca="nome" permissao={CLIENTE.permissao}
                  linkCadastroCompleto={CLIENTE.link} disabled={somenteLeitura}
                  criar={async (v) => { const c = await CLIENTE.criar(v); setClientes((l) => [...l, CLIENTE.opcao(c)]); return CLIENTE.opcao(c); }}
                  edicao={CLIENTE.edicao()}
                />
              </FormField>
              <FormField label="Local" required name="unidadeId" valor={form.unidadeId}>
                <SelectCadastroRapido
                  value={form.unidadeId} onChange={(v) => set("unidadeId", v)} opcoes={unidades.map(UNIDADE.opcao)} entidade={UNIDADE.entidade}
                  contexto="para este cliente" placeholder="Selecione o endereço" disabled={!form.clienteId || somenteLeitura}
                  textoDesabilitado={form.clienteId ? undefined : "Selecione um cliente primeiro"} carregando={carregandoUnidades}
                  campos={UNIDADE.campos} campoBusca="nome" permissao={UNIDADE.permissao}
                  linkCadastroCompleto={form.clienteId ? UNIDADE.link(form.clienteId) : undefined}
                  criar={async (v) => { const u = await UNIDADE.criar(form.clienteId, v, unidades.length === 0); setUnidades((l) => [...l, u]); return UNIDADE.opcao(u); }}
                  edicao={UNIDADE.edicao<{ id: string; nome: string }>(form.clienteId, (u) => setUnidades((l) => l.map((x) => (x.id === u.id ? { ...x, ...u } : x))))}
                />
              </FormField>
            </FormGrid>
            {equipamentosDaObra.length > 0 && (
              <p className="text-sm text-ink" data-equipamentos-da-obra>
                {equipamentosDaObra.length === 1 ? "1 equipamento" : `${equipamentosDaObra.length} equipamentos`}{daObra?.numero ? ` da obra ${daObra.numero}` : " da obra"} {equipamentosDaObra.length === 1 ? "entra" : "entram"} no plano ao salvar.
              </p>
            )}
          </FormSection>

          <FormSection title="Responsável técnico e ART">
            <FormGrid cols={4}>
              {!somenteLeitura && (
                <FormField label="Responsável técnico cadastrado" name="responsavelTecnicoId" valor={form.responsavelTecnicoId} className="sm:col-span-2"
                  dica="Plano novo já vem com o responsável técnico principal da empresa (Configurações › Dados da empresa). Escolher aqui preenche o nome e o registro, que continuam editáveis só neste plano: trocar o principal ou editar o cadastro depois não muda o plano já gravado.">
                  <SelectCadastroRapido
                    value={form.responsavelTecnicoId} placeholder={RT_MANUAL}
                    // Sem RT nenhum, o seletor mostra o estado vazio com "Cadastrar agora"; com algum, digitar à mão é uma escolha
                    opcoes={opcoesRt.length ? [{ value: "", label: RT_MANUAL }, ...opcoesRt] : []}
                    onChange={(v) => {
                      const rt = rts.find((r) => r.id === v);
                      setForm((f) => ({ ...f, responsavelTecnicoId: v, ...(rt ? { rtNome: rt.nome, rtCrea: rt.crea ?? f.rtCrea } : {}) }));
                    }}
                    entidade={RESPONSAVEL_TECNICO.entidade} campos={RESPONSAVEL_TECNICO.campos} campoBusca="nome"
                    permissao={RESPONSAVEL_TECNICO.permissao} linkCadastroCompleto={RESPONSAVEL_TECNICO.link}
                    criar={async (v) => {
                      const t = await RESPONSAVEL_TECNICO.criar(v);
                      setRts((l) => [...l, t].sort((a, b) => a.nome.localeCompare(b.nome)));
                      setForm((f) => ({ ...f, responsavelTecnicoId: t.id, rtNome: t.nome, rtCrea: t.crea ?? f.rtCrea }));
                      toast("Responsável técnico cadastrado.");
                      return { value: t.id, label: RESPONSAVEL_TECNICO.rotulo(t) };
                    }}
                    edicao={form.responsavelTecnicoId ? RESPONSAVEL_TECNICO.edicao((t) => {
                      setRts((l) => l.map((x) => (x.id === t.id ? { ...x, nome: t.nome, crea: t.crea } : x)));
                      setForm((f) => ({ ...f, rtNome: t.nome, rtCrea: t.crea ?? f.rtCrea }));
                    }) : undefined}
                  />
                </FormField>
              )}
              <FormField label="Nome do responsável técnico" name="rtNome">
                <Input aria-label="Nome do responsável técnico" value={form.rtNome} onChange={(e) => set("rtNome", e.target.value)} placeholder="Engenheiro(a) responsável" />
              </FormField>
              <FormField label="Registro (CREA/CFT/CRT)" name="rtCrea">
                <Input aria-label="Registro (CREA/CFT/CRT)" value={form.rtCrea} onChange={(e) => set("rtCrea", e.target.value)} placeholder="Ex: SP-5061234567" />
              </FormField>
            </FormGrid>
            {pmoc?.status === "PUBLICADO" && pmoc.responsavelTecnicoId && form.responsavelTecnicoId !== pmoc.responsavelTecnicoId && (
              <p className="text-sm text-atencao-texto" data-aviso-troca-rt>Os meses já encerrados continuam com {pmoc.rtNome || "o responsável anterior"}. Confira a ART.</p>
            )}
            <FormGrid>
              <FormField label="ART" name="artNumero" hint="Do cadastro de ARTs do cliente">
                <CampoArt clienteId={form.clienteId || null} artId={form.artId || null} numeroLegado={form.artId ? null : form.artNumero || null}
                  sugestao={{ responsavelTecnicoId: form.responsavelTecnicoId, registroRt: registroRt(form.rtCrea) ?? "", inicio: form.dataInicio, termino: form.dataExpiracao }}
                  podeCadastrar={!somenteLeitura} onChange={(id, numero) => setForm((f) => ({ ...f, artId: id ?? "", artNumero: numero ?? "" }))} />
              </FormField>
              {form.artId ? (
                <FormField label="Arquivo da ART" name="artArquivo" hint="O do cadastro da ART. Entra no fim do documento do plano.">
                  <div className="flex items-center gap-2 border border-surface-border rounded-lg px-3 py-2 text-sm" data-art-do-cadastro>
                    <FileText className="w-4 h-4 text-primary-600 shrink-0" />
                    {arquivoDoCadastro && pmoc
                      ? <a href={`/api/pmocs/${pmoc.id}/art?inline=1`} target="_blank" rel="noreferrer" className="truncate flex-1 text-primary-600 hover:underline">{arquivoDoCadastro}</a>
                      : <span className="truncate flex-1 text-ink-muted">{pmoc?.artId === form.artId ? (artDoPlano?.arquivoNome ? "O item deste cliente na ART está sem PDF" : "A ART do cadastro está sem arquivo") : "Vem do cadastro da ART ao salvar"}</span>}
                  </div>
                </FormField>
              ) : (
              <FormField label="Arquivo da ART" name="artArquivo" dica="O anexo antigo do plano. A ART nova vai no cadastro de ARTs.">
                {temArt ? (
                  <div className="flex items-center gap-2 border border-surface-border rounded-lg px-3 py-2 text-sm" data-art-arquivo>
                    <FileText className="w-4 h-4 text-primary-600 shrink-0" />
                    <a href={`/api/pmocs/${pmoc!.id}/art?inline=1`} target="_blank" rel="noreferrer" className="truncate flex-1 text-primary-600 hover:underline">{pmoc!.artArquivoNome}</a>
                    {!somenteLeitura && (
                      <button type="button" title="Excluir arquivo da ART" aria-label="Excluir arquivo da ART" onClick={() => setRemoverArt(true)} className="p-1 text-ink-muted hover:text-atrasado">
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                ) : (
                  <p className="text-sm text-ink-muted px-1 py-2" data-art-sem-cadastro>Escolha (ou cadastre) a ART do cliente acima: o arquivo fica no cadastro.</p>
                )}
              </FormField>
              )}
            </FormGrid>
          </FormSection>

          {pmoc && <ResponsaveisDoPlano key={`rts-${historicoVersao}`} pmocId={pmoc.id} />}

          <FormSection title="Execução das OS e contrato">
            <FormGrid>
              <FormField label="Quem executa as OS do cronograma" name="executorPadrao" valor={form.executor}
                dica="As OS do cronograma são criadas com este técnico ou equipe. Cada item pode ter outro. Ao trocar, a tela pergunta se as OS futuras mudam.">
                <CampoExecutor rotulo="Quem executa as OS do cronograma" valor={form.executor} onChange={(v) => set("executor", v)}
                  opcoes={opcoesExecutor} vazio={equipeDoContrato ? textoDoContrato(equipeDoContrato) : "Ninguém (atribuir na OS)"} disabled={somenteLeitura} atual={executorAtual} />
                <CaixaOsFuturas id="executor-plano" n={nFuturasExecutor} marcado={levarExecutor} onChange={setLevarExecutor} texto={textoLevarExecutor}
                  detalhe="Só as que estão com o executor anterior ou sem ninguém." />
              </FormField>
              {/* Loja de Módulos: com Contratos desligado o campo some (o vínculo que o plano já tem fica guardado) */}
              {temContratos && (
                <FormField label="Contrato do cliente" name="contratoId" valor={form.contratoId}
                  hint={(form.contratoId && heranca) || (form.clienteId ? "A ficha do contrato mostra este plano. O RT e a ART vêm dele." : "Selecione um cliente primeiro.")}>
                  <Select aria-label="Contrato do cliente" value={form.contratoId} disabled={somenteLeitura || !form.clienteId}
                    onChange={(e) => { const v = e.target.value; set("contratoId", v); void herdarDoContrato(v); }}>
                    <option value="">Sem contrato</option>
                    {contratos.map((c) => <option key={c.id} value={c.id}>{c.numero}{c.status && c.status !== "ATIVO" ? ` (${c.status.toLowerCase()})` : ""}</option>)}
                  </Select>
                </FormField>
              )}
            </FormGrid>
          </FormSection>

          <FormSection title="Descrição técnica / legal">
            {/* A dica cita a base legal do texto do FRIVO; com o texto próprio da empresa (Configurações), não afirma o que ele diz */}
            <FormField label="Texto do plano" name="descricao" hint={textoProprio ? "Texto padrão da empresa (Configurações do PMOC); pode ser editado." : "Texto padrão com a base legal; pode ser editado."}
              dica={textoProprio ? undefined : "Cita a Lei 13.589/2018, a Portaria 3.523/GM/1998, a RE ANVISA 09/2003 e as normas NBR 13971 e NBR 16401."}>
              <Textarea aria-label="Descrição" value={form.descricao} onChange={(e) => set("descricao", e.target.value)} rows={12} className="text-[13px] leading-relaxed" />
            </FormField>
            {!somenteLeitura && form.descricao !== textoPadrao && (
              <button type="button" onClick={() => set("descricao", textoPadrao)} className="text-xs text-primary-600 hover:underline" data-restaurar-descricao>Restaurar texto padrão</button>
            )}
          </FormSection>

          {!somenteLeitura && (
            // No Novo PMOC em tela cheia, o rodapé fixo dela (com o Cancelar); no plano aberto, embaixo da aba, como era
            <RodapeTelaCheia fora={
              <div className="flex justify-end gap-2 pt-2 border-t border-surface-border">{botaoSalvar}</div>
            }>
              <div className="flex justify-end gap-2" data-rodape-pmoc="tela-cheia">
                <SairDaTela aoSairFora={() => router.back()} />
                {botaoSalvar}
              </div>
            </RodapeTelaCheia>
          )}
        </fieldset>
      )}

      {/* ── Equipamentos AVAC ── */}
      {aba === "equipamentos" && pmoc && (
        <EquipamentosPmoc pmoc={pmoc} somenteLeitura={somenteLeitura} onAtualizar={(d) => setPmoc(serializar(d))} onErro={setErro} />
      )}

      {/* ── Ambientes: a relação dos ambientes climatizados (entra no documento) ── */}
      {aba === "ambientes" && pmoc && (
        <PmocAmbientes pmocId={pmoc.id} equipamentos={equipamentosDosAmbientes} somenteLeitura={somenteLeitura} />
      )}

      {/* ── Cronograma (Etapa 2): relê ao mudar o status, a validade ou os equipamentos do plano ── */}
      {aba === "cronograma" && pmoc && (
        <PmocCronograma key={`${pmoc.status}-${pmoc.dataExpiracao}-${pmoc.equipamentos.length}`} pmocId={pmoc.id} dataExpiracao={pmoc.dataExpiracao} somenteLeitura={somenteLeitura}
          filtroInicial={destinoNumero?.aba === "cronograma" ? destinoNumero.filtro : ""} irParaAtividades={destinoNumero?.aba === "cronograma"} />
      )}

      {/* ── Ocorrências: as não conformidades achadas na manutenção (entram no documento) ── */}
      {aba === "ocorrencias" && pmoc && (
        <PmocOcorrencias pmocId={pmoc.id} equipamentos={equipamentosDoPlano} somenteLeitura={!pode("pmoc", "editar") || !pmoc.ativo} situacaoInicial={destinoNumero?.aba === "ocorrencias" ? destinoNumero.filtro : ""}
          aoMudar={(n) => { setPendentes(n); setHistoricoVersao((v) => v + 1); }} />
      )}

      {/* ── Histórico (Etapa 3): relê depois de cada envio, ciência, salvamento ou ocorrência ── */}
      {aba === "historico" && pmoc && <PmocHistorico key={historicoVersao} pmocId={pmoc.id} />}

      {pmoc && futuras && (
        <PmocCancelarFuturas pmocId={pmoc.id} nomePlano={pmoc.nome} contexto={futuras.contexto} apos={futuras.apos}
          onFechar={(n) => { const inativou = futuras.contexto === "inativado"; setFuturas(null); if (n) setHistoricoVersao((v) => v + 1); if (n || inativou) router.refresh(); }} />
      )}
    </div>
    </ErrosDoFormulario>
  );
}


function EquipamentosPmoc({ pmoc, somenteLeitura, onAtualizar, onErro }: {
  pmoc: PmocDados; somenteLeitura: boolean; onAtualizar: (d: any) => void; onErro: (t: string) => void;
}) {
  // Cadastrar equipamento pede Equipamentos › Criar (sem ela a página nova volta para a lista)
  const podeCriarEquipamento = usePermissoes().pode("equipamentos", "criar");
  // O cadastro de equipamento aberto daqui volta para este plano (?de=)
  const [disponiveis, setDisponiveis] = useState<EquipamentoPmoc[] | null>(null);
  const [falhou, setFalhou] = useState(false);
  const [tentativa, setTentativa] = useState(0);
  const [outrasUnidades, setOutrasUnidades] = useState(false);
  const [buscaEquip, setBuscaEquip] = useState("");
  const [selecionados, setSelecionados] = useState<Set<string>>(new Set());
  const [ocupado, setOcupado] = useState(false);
  const [emQuantidade, setEmQuantidade] = useState(false);
  // O contrato que continua no mesmo valor depois da mudança (lib/contratos/valor-e-equipamentos)
  const [semMudarValor, setSemMudarValor] = useState<string | null>(null);

  useEffect(() => {
    if (somenteLeitura) return;
    fetch(`/api/equipamentos?resumo=1&clienteId=${pmoc.clienteId}`).then((r) => (r.ok ? r.json() : Promise.reject())).then((l) => setDisponiveis(Array.isArray(l) ? l : [])).catch(() => setFalhou(true));
  }, [pmoc.clienteId, somenteLeitura, tentativa]);

  const noPmoc = useMemo(() => new Set(pmoc.equipamentos.map((v) => v.equipamento.id)), [pmoc.equipamentos]);
  const semBusca = (disponiveis ?? []).filter((e) => !noPmoc.has(e.id) && (outrasUnidades || e.unidadeId === pmoc.unidadeId));
  // 380 equipamentos em 40 locais: acha pelo nome, TAG, tipo, setor ou local. O já marcado continua à vista
  const candidatos = semBusca.filter((e) => selecionados.has(e.id) || temAsPalavras([rotuloEquip(e), e.marca, e.modelo, e.patrimonio, tipoEquip(e), localEquip(e), e.unidade?.nome].filter(Boolean).join(" "), buscaEquip));
  const daUnidade = (disponiveis ?? []).filter((e) => !noPmoc.has(e.id) && e.unidadeId === pmoc.unidadeId);

  async function adicionar(ids: string[]): Promise<boolean> {
    if (!ids.length) return true;
    setOcupado(true);
    try {
      const res = await fetch(`/api/pmocs/${pmoc.id}/equipamentos`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ equipamentoIds: ids }) });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) { onErro(d.erro ?? "Não foi possível adicionar. Tente de novo."); setTentativa((n) => n + 1); return false; }
      onAtualizar(d); setSelecionados(new Set()); setSemMudarValor(d.contratoSemMudarValor ?? null);
      return true;
    } catch { onErro("Sem conexão. Tente de novo."); return false; } finally { setOcupado(false); }
  }
  async function remover(e: EquipamentoPmoc) {
    // auditoria 05/12, N10: confirmação da casa antes de excluir do plano
    const deOnde = pmoc.status === "PUBLICADO" ? "do plano e das OS futuras não iniciadas" : "do plano";
    const ok = await confirmar({
      titulo: "Excluir do PMOC?",
      mensagem: `${rotuloEquip(e) || "O equipamento"} sai ${deOnde}. O cadastro e o que já foi feito ficam.`,
      confirmarTexto: "Excluir", perigo: true,
    });
    if (!ok) return;
    setOcupado(true);
    try {
      const res = await fetch(`/api/pmocs/${pmoc.id}/equipamentos?equipamentoId=${e.id}`, { method: "DELETE" });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) { onErro(d.erro ?? "Não foi possível remover. Tente de novo."); return; }
      onAtualizar(d); setSemMudarValor(d.contratoSemMudarValor ?? null);
      if (d.retirada) toast(d.retirada);
    } catch { onErro("Sem conexão. Tente de novo."); } finally { setOcupado(false); }
  }
  const alternar = (id: string) => setSelecionados((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });

  const linhaEquip = (e: EquipamentoPmoc, extra?: React.ReactNode, prefixo?: React.ReactNode) => (
    <>
      {prefixo}
      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium text-ink truncate">{rotuloEquip(e)}<SeloNoPlano e={e} clienteId={pmoc.clienteId} className="ml-1" /></p>
        <p className="text-xs text-ink-muted flex flex-wrap gap-x-3">
          <span>TAG: <strong className="text-ink">{e.patrimonio || "—"}</strong></span>
          <span>{tipoEquip(e)}</span>
          <span>{capacidadeEquip(e) || "capacidade —"}</span>
          <span>{localEquip(e)}{e.unidade && e.unidadeId !== pmoc.unidadeId ? ` (${e.unidade.nome})` : ""}</span>
        </p>
      </div>
      {extra}
    </>
  );

  return (
    <div className="space-y-5">
      {/* Cobertos pelo PMOC */}
      <div className="bg-white border border-surface-border rounded-xl overflow-hidden">
        <div className="px-4 py-3 border-b border-surface-border flex items-center justify-between">
          {/* Conta só os que o plano cobre; os que ficaram fora (inativo, outro cliente) aparecem na lista com o selo */}
          <h2 className="font-semibold text-ink" data-titulo-cobertos>
            Equipamentos cobertos ({cobertosDoPlano(pmoc)})
            {pmoc.equipamentos.length > cobertosDoPlano(pmoc) && <span className="text-sm font-normal text-ink-muted"> · {pmoc.equipamentos.length - cobertosDoPlano(pmoc)} fora do plano</span>}
          </h2>
        </div>
        {semMudarValor && (
          <p className="border-b border-surface-border bg-atencao-claro px-4 py-2 text-sm text-atencao-texto" data-contrato-sem-mudar-valor>
            O valor do contrato{pmoc.contrato ? ` ${pmoc.contrato.numero}` : ""} não mudou. <a href={hrefAcaoDaFicha(semMudarValor, "editar")} className="font-medium text-acento hover:underline">Editar o valor</a>
          </p>
        )}
        {pmoc.equipamentos.length === 0 ? (
          <PrimeiraVez compacto frase="Nenhum equipamento neste PMOC." texto={somenteLeitura ? undefined : "Adicione abaixo os equipamentos do local."} />
        ) : (
          <TabelaPro
            tela="pmoc-cobertos" atributos={{ "data-tabela-cobertos": true }}
            colunas={[
              { id: "tag", titulo: "TAG", largura: 120 },
              { id: "equipamento", titulo: "Equipamento", obrigatoria: true, minimo: 200 },
              { id: "tipo", titulo: "Tipo", largura: 150, classe: "truncate" },
              { id: "capacidade", titulo: "Capacidade", largura: 130 },
              { id: "local", titulo: "Ambiente / local", minimo: 160, classe: "truncate" },
              ...(somenteLeitura ? [] : [{ id: "acoes", titulo: "Ações", fixa: true, semTitulo: true, largura: 56, alinhar: "direita" as const, classe: "py-0.5" }]),
            ]}
            linhas={pmoc.equipamentos.map(({ equipamento: e }) => ({
              id: e.id, atributos: { "data-coberto": e.id },
              titulos: { tipo: tipoEquip(e), local: localEquip(e) },
              celulas: {
                tag: <span className={cn(PLANILHA.codigo, "text-ink-muted")}>{e.patrimonio || "—"}</span>,
                equipamento: (
                  <span className="flex items-center gap-1.5 min-w-0">
                    <Link prefetch={false} href={`/equipamentos/${e.id}`} className={cn(PLANILHA.nome, "truncate hover:text-primary-600")}>{rotuloEquip(e)}</Link>
                    <SeloNoPlano e={e} clienteId={pmoc.clienteId} />
                  </span>
                ),
                tipo: <span className={PLANILHA.apagado}>{tipoEquip(e)}</span>,
                capacidade: <span className={PLANILHA.apagado}>{capacidadeEquip(e) || "—"}</span>,
                local: <span className={PLANILHA.apagado}>{localEquip(e)}{e.unidade && e.unidadeId !== pmoc.unidadeId ? ` (${e.unidade.nome})` : ""}</span>,
                acoes: somenteLeitura ? null : (
                  <button type="button" title="Excluir do PMOC" aria-label="Excluir do PMOC" disabled={ocupado} onClick={() => remover(e)}
                    className="p-1.5 rounded-md text-ink-muted hover:text-atrasado hover:bg-atrasado-claro disabled:opacity-50"><X className="w-4 h-4" aria-hidden /></button>
                ),
              },
            }))}
            cartoes={
              <ul className="divide-y divide-surface-border">
                {pmoc.equipamentos.map(({ equipamento: e }) => (
                  <li key={e.id} data-coberto-card={e.id} className="flex items-center gap-3 px-4 py-3">
                    {linhaEquip(e, !somenteLeitura && (
                      <button type="button" title="Excluir do PMOC" aria-label="Excluir do PMOC" disabled={ocupado} onClick={() => remover(e)} className="p-1.5 rounded-md text-ink-muted hover:text-atrasado shrink-0"><X className="w-4 h-4" aria-hidden /></button>
                    ))}
                  </li>
                ))}
              </ul>
            }
          />
        )}
      </div>

      {/* Sugestões / adicionar */}
      {!somenteLeitura && (
        <div className="bg-white border border-surface-border rounded-xl overflow-hidden" data-sugestoes>
          <div className="px-4 py-3 border-b border-surface-border flex items-center justify-between gap-2 flex-wrap">
            <div>
              <h2 className="font-semibold text-ink">Adicionar equipamentos</h2>
              <p className="text-xs text-ink-muted">Sugestão: os equipamentos de <strong>{pmoc.unidade.nome}</strong>.</p>
            </div>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
              <label className="inline-flex items-center gap-2 text-xs text-ink-muted select-none">
                <input type="checkbox" checked={outrasUnidades} onChange={(e) => setOutrasUnidades(e.target.checked)} className="accent-primary-600" />
                Mostrar outros locais do cliente
              </label>
              {podeCriarEquipamento && <Button type="button" variant="secondary" size="sm" onClick={() => setEmQuantidade(true)} data-cadastrar-em-quantidade><Plus className="w-4 h-4" aria-hidden /> Cadastrar em quantidade</Button>}
            </div>
          </div>
          {emQuantidade && (
            <EquipamentosEmQuantidade noPlano clienteId={pmoc.clienteId} locais={[{ id: pmoc.unidadeId, nome: pmoc.unidade.nome }]} onFechar={() => setEmQuantidade(false)} onCadastrados={adicionar} />
          )}
          {falhou && disponiveis === null ? (
            <ErroAoCarregar oque="os equipamentos" onTentar={() => { setFalhou(false); setTentativa((n) => n + 1); }} />
          ) : disponiveis === null ? (
            <p className="flex items-center justify-center gap-2 text-sm text-ink-muted py-6"><Loader2 className="w-4 h-4 animate-spin" /> Carregando equipamentos…</p>
          ) : semBusca.length === 0 ? (
            <p className="text-sm text-ink-muted text-center py-6 px-4 flex items-center justify-center gap-2">
              <Info className="w-4 h-4" /> {daUnidade.length === 0 && (disponiveis.length === 0 || !outrasUnidades)
                ? <>Todos os equipamentos deste local já estão no PMOC — ou não há equipamentos cadastrados.{podeCriarEquipamento && <> <Link prefetch={false} href={`/equipamentos/novo?unidadeId=${pmoc.unidadeId}&pmocId=${pmoc.id}&de=${encodeURIComponent(`/pmoc/${pmoc.id}?aba=equipamentos`)}`} data-cadastrar-equipamento className="text-primary-600 hover:underline">Cadastrar equipamento</Link></>}</>
                : "Nenhum outro equipamento disponível."}
            </p>
          ) : (
            <>
              {semBusca.length > 8 && (
                <div className="px-4 py-3 border-b border-surface-border">
                  <Input value={buscaEquip} onChange={(e) => setBuscaEquip(e.target.value)} placeholder={`Pesquisar entre ${semBusca.length} equipamentos`} aria-label="Pesquisar equipamento" autoComplete="off" data-busca-candidatos />
                </div>
              )}
              {candidatos.length === 0 && <SemResultado compacto busca={buscaEquip.trim()} rotulo="Limpar pesquisa" onLimpar={() => setBuscaEquip("")} />}
              <ul className="divide-y divide-surface-border max-h-[420px] overflow-y-auto">
                {candidatos.map((e) => (
                  <li key={e.id}>
                    <label data-candidato={e.id} className="flex items-center gap-3 px-4 py-2.5 cursor-pointer hover:bg-surface-alt/60">
                      {linhaEquip(e, undefined, <input type="checkbox" checked={selecionados.has(e.id)} onChange={() => alternar(e.id)} className="accent-primary-600 w-4 h-4 shrink-0" />)}
                    </label>
                  </li>
                ))}
              </ul>
              <div className="px-4 py-3 border-t border-surface-border flex items-center justify-between gap-2 flex-wrap bg-surface-alt/40">
                {daUnidade.length > 0 ? (
                  <button type="button" disabled={ocupado} onClick={() => adicionar(daUnidade.map((e) => e.id))} className="text-sm font-medium text-primary-600 hover:underline disabled:opacity-50">
                    Adicionar todos deste local ({daUnidade.length})
                  </button>
                ) : <span />}
                <button type="button" disabled={ocupado || selecionados.size === 0} onClick={() => adicionar([...selecionados])}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-primary-500 hover:bg-primary-600 text-white text-sm font-semibold disabled:opacity-50">
                  {ocupado ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />} Adicionar selecionados{selecionados.size ? ` (${selecionados.size})` : ""}
                </button>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}
