"use client";

import { aVista } from "@/components/ui/a-vista";
import { fraseDoErro } from "@/lib/forms/erros";
import { marcarFormularioSalvo } from "@/lib/ui/sair-sem-salvar";
import { useFaixaDeAbas } from "@/components/ui/aba-ativa-visivel";
import { MultaDoDocumento } from "@/components/veiculos/multa-do-documento";
import { comManter, nomeComSituacao } from "@/lib/cadastros/manter";
import { TIPOS_IMAGEM } from "@/lib/anexos";
import { prepararDataUrl } from "@/lib/anexos-enviar";
import { confirmar, toast } from "@/components/ui/avisos";
import { gravarConferindoMudanca } from "@/lib/ao-mesmo-tempo/gravar";
import { resumoDasFotos, resumoDosDocumentos } from "@/lib/veiculos/edicao-simultanea";
import { SelectCadastroRapido, usePodeCriar } from "@/components/ui/select-cadastro-rapido";
import { COLABORADOR, EQUIPE } from "@/components/cadastro-rapido/definicoes";
import { useState, useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { RODAPE_DO_PAINEL, usePainelSobreLista } from "@/components/listagem/painel-sobre-lista";
import Link from "next/link";
import { cn, formatarData, formatarMoeda } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { RodapeTelaCheia, SairDaTela, useTelaCheia } from "@/components/ui/tela-cheia";
import { Input } from "@/components/ui/input";
import { usoComoPadrao } from "@/lib/veiculos/responsavel-padrao";
import { Select } from "@/components/ui/select";
import { plural } from "@/lib/texto/plural";
import { Textarea } from "@/components/ui/textarea";
import { FormField, FormSection, FormGrid } from "@/components/ui/form-field";
import { Bloco, Opcionais } from "@/components/ui/bloco-cadastro";
import { FotosVeiculo } from "@/components/veiculos/fotos-veiculo";
import { CrlvPorFoto, type DadosCrlv } from "@/components/veiculos/crlv-por-foto";
import { PedirFotosVeiculo } from "@/components/veiculos/pedir-fotos-veiculo";
import { ChecklistsPreenchidos } from "@/components/veiculos/checklists-preenchidos";
import { HistoricoVeiculo } from "@/components/veiculos/historico-veiculo";
import { aliviarFotos } from "@/lib/imagem-cliente";
import { COMBUSTIVEIS } from "@/lib/veiculo-campos";
import { organizarFotosVeiculo, type RotuloFotoVeiculo } from "@/lib/veiculo-fotos";
import {
  Truck, UserCog, FileText, Wrench, ClipboardCheck, AlertCircle, Plus, Trash2, Upload, X, ChevronLeft, CheckCircle2, Circle, ChevronDown, Lock,
  ExternalLink, Pencil, Wallet, History,
} from "lucide-react";
import { InputData } from "@/components/ui/input-data";
import { InputDinheiro } from "@/components/ui/input-dinheiro";
import { VisitasDoVeiculo } from "@/components/veiculos/visitas-do-veiculo";
import { CampoCadastro } from "@/components/cadastros/campo-cadastro";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import { AvisoOsMarcadas } from "@/components/veiculos/aviso-os-marcadas";
import type { OsMarcada } from "@/lib/veiculos/os-marcadas-server";
import { AvisoInativacaoStatus } from "@/components/ui/aviso-inativacao-status";
import { mostrarOpcaoInativo } from "@/lib/cadastros/regras-arquivar";
import { AvariasDoVeiculo } from "@/components/veiculos/avarias-do-veiculo";
import type { Avaria } from "@/lib/veiculos/avarias";
import { proximaRevisaoAposManutencao } from "@/lib/veiculos/revisao";
import { DICA_RESPONSAVEL_DO_VEICULO } from "@/lib/veiculos/responsavel-padrao";
import { VEICULO_AVISO_DIAS_PADRAO, avisoDoVencimento, diasParaVencer, documentoSubstituido, vencimentoDoSeguro, rotuloVencendo, tipoQuitavel, tipoTemDespesa } from "@/lib/veiculos/despesas";
import { chaveHojeBR } from "@/lib/fuso";
import { equipesDoMotorista, type EquipeResumo } from "@/lib/veiculos/equipe-do-motorista";
import { PrimeiraVez } from "@/components/ui/sem-dado";
import { AvisoSemCategoria } from "@/components/veiculos/aviso-sem-categoria";
import { useSalvarUmaVez } from "@/components/ui/use-salvar-uma-vez";

type Aba = "identificacao" | "responsavel" | "documentos" | "manutencoes" | "checklists" | "historico";

const TIPOS_VEICULO = [
  { v: "CARRO", l: "Carro" }, { v: "VAN", l: "Van" }, { v: "MOTO", l: "Moto" },
  { v: "CAMINHAO", l: "Caminhão" }, { v: "OUTRO", l: "Outro" },
];
const STATUS_VEICULO = [
  { v: "ATIVO", l: "Disponível" }, { v: "INATIVO", l: "Inativo" }, { v: "MANUTENCAO", l: "Em manutenção" },
];
const TIPOS_DOC_VEICULO = [
  { v: "CRLV", l: "CRLV (licenciamento)" }, { v: "SEGURO", l: "Seguro" }, { v: "IPVA", l: "IPVA" },
  { v: "CNH_MOTORISTA", l: "CNH do Motorista" }, { v: "OUTRO", l: "Multa ou outro" },
];
const TIPOS_MANUT = [
  { v: "PREVENTIVA", l: "Preventiva" }, { v: "CORRETIVA", l: "Corretiva" }, { v: "REVISAO", l: "Revisão" },
];

interface Opt { id: string; nome: string; ativo?: boolean }
/** `valor` e `contaPagarId`: a despesa do documento (seguro, IPVA, licenciamento) e a conta a pagar já gerada (PR 6) */
/** `pagoAte`: o vencimento que a conta paga cobriu (D-43); mudou a data, o aviso volta */
interface DocItem { tipo: string; nome: string; arquivoUrl: string | null; dataVencimento: string | null; valor: string; contaPagarId: string | null; pagoAte?: string | null; infracaoEm: string | null; condutorId: string | null; dataInicioValidade: string | null }
const DOC_NOVO = { arquivoUrl: null, dataVencimento: null, valor: "", contaPagarId: null, dataInicioValidade: null, infracaoEm: null, condutorId: null };
/** A conta a pagar do documento, para o link (só de quem vê o Financeiro) */
export interface ContaDaDespesa { numero: string; status: string; semCategoria?: boolean }

/** O valor do formulário (texto) no campo de dinheiro. Em type="number", "1.500,50" virava 1,50 */
const reaisOuNulo = (v: string | number | null | undefined) => (v === "" || v == null || !Number.isFinite(Number(v)) ? null : Number(v));

function formatarPlaca(v: string): string {
  const s = v.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 7);
  if (s.length >= 5 && /[A-Z]/.test(s[4])) return s; // Mercosul (LLLNLNN)
  if (s.length > 3) return `${s.slice(0, 3)}-${s.slice(3)}`;
  return s;
}

const ABAS_VEICULO: Aba[] = ["identificacao", "responsavel", "documentos", "manutencoes", "checklists", "historico"];

export function VeiculoForm({ initialData, ocorrencias, somenteLeitura = false, abaInicial, diasAviso = VEICULO_AVISO_DIAS_PADRAO, geraConta = false, contasDespesa = {}, lancaManutencao = false, osMarcadas = [], avarias = [] }: {
  initialData?: any;
  /** Os dias de aviso da empresa (Configurações; padrão 30): o destaque "vencendo" dos documentos */
  diasAviso?: number;
  /** A empresa tem o Financeiro: o documento de despesa mostra o Valor (com vencimento, vira conta a pagar) */
  geraConta?: boolean;
  /** As contas a pagar dos documentos e das manutenções, por id (vazio para quem não vê o Financeiro) */
  contasDespesa?: Record<string, ContaDaDespesa>;
  /** D-44: quem cria conta a pagar lança a manutenção no Financeiro */
  lancaManutencao?: boolean;
  /** As OS por fazer que saem com o veículo: em manutenção ou inativo, o Status avisa */
  osMarcadas?: OsMarcada[];
  /** Os itens do checklist com avaria em aberto */
  avarias?: Avaria[];
  /** A aba que abre (`?aba=` da ficha: o sino leva a Documentos ou Checklists) */
  abaInicial?: string;
  ocorrencias?: { descricao: string; count: number }[];
  /** Sem "veiculos.gerenciar": a ficha abre para consulta, sem salvar nem ler documento por IA. */
  somenteLeitura?: boolean;
}) {
  const router = useRouter();
  const painel = usePainelSobreLista();
  const telaCheia = useTelaCheia();
  const { pode } = usePermissoes();
  const podeChecklist = pode("veiculos", "checklist");
  const isEditing = !!initialData;
  const veiculoId = initialData?.id as string | undefined;

  const [aba, setAba] = useState<Aba>(() => (initialData && ABAS_VEICULO.includes(abaInicial as Aba) ? (abaInicial as Aba) : "identificacao"));
  const faixaDeAbas = useFaixaDeAbas<HTMLElement>(aba);
  const [erro, setErro] = useState("");
  const { salvando, comecar, terminar, vaiSair } = useSalvarUmaVez();
  // Enquanto a conferência do CRLV está aberta, o formulário manual fica escondido (evita salvar sem conferir)
  const [conferindo, setConferindo] = useState(false);

  // Fotos por ângulo (Frente = capa); veículos antigos sem rótulo aparecem em "Outros"
  const [fotos, setFotos] = useState<string[]>(() => organizarFotosVeiculo(initialData?.fotos ?? [], initialData?.fotosRotulos ?? []).fotos);
  const [fotosRotulos, setFotosRotulos] = useState<RotuloFotoVeiculo[]>(() => organizarFotosVeiculo(initialData?.fotos ?? [], initialData?.fotosRotulos ?? []).fotosRotulos);
  const mudarFotos = (f: string[], r: RotuloFotoVeiculo[]) => { setFotos(f); setFotosRotulos(r); };
  const [form, setForm] = useState({
    placa: initialData?.placa ?? "",
    marca: initialData?.marca ?? "",
    modelo: initialData?.modelo ?? "",
    ano: initialData?.ano ?? "",
    anoModelo: initialData?.anoModelo ?? "",
    combustivel: initialData?.combustivel ?? "",
    cor: initialData?.cor ?? "",
    tipo: initialData?.tipo ?? "CARRO",
    chassi: initialData?.chassi ?? "",
    renavam: initialData?.renavam ?? "",
    status: initialData?.status ?? "ATIVO",
    observacoes: initialData?.observacoes ?? "",
    responsavelId: initialData?.responsavelId ?? "",
    // sem equipeId: a tela não grava a equipe (o vínculo é no cadastro da equipe; o servidor mantém o gravado)
    quilometragemAtual: initialData?.quilometragemAtual?.toString() ?? "",
    proximaRevisaoKm: initialData?.proximaRevisaoKm?.toString() ?? "",
    proximaRevisaoData: initialData?.proximaRevisaoData ? String(initialData.proximaRevisaoData).slice(0, 10) : "",
    seguroVencimento: initialData?.seguroVencimento ? String(initialData.seguroVencimento).slice(0, 10) : "",
  });
  const upd = (k: string, v: string) => setForm((f) => ({ ...f, [k]: v }));

  const [documentos, setDocumentos] = useState<DocItem[]>(
    (initialData?.documentos ?? []).map((d: any) => ({
      tipo: d.tipo, nome: d.nome, arquivoUrl: d.arquivoUrl ?? null,
      dataVencimento: d.dataVencimento ? String(d.dataVencimento).slice(0, 10) : null,
      dataInicioValidade: d.dataInicioValidade ? String(d.dataInicioValidade).slice(0, 10) : null,
      valor: d.valor != null ? String(Number(d.valor)) : "", contaPagarId: d.contaPagarId ?? null, infracaoEm: d.infracaoEm ?? null, condutorId: d.condutorId ?? null,
      pagoAte: d.pago && d.dataVencimento ? String(d.dataVencimento).slice(0, 10) : null,
    })),
  );
  // O que a tela abriu (lib/ao-mesmo-tempo/cadastro): o servidor só troca o que esta pessoa mexeu
  const [aoAbrir] = useState(() => ({ ...form, documentos: resumoDosDocumentos(documentos), fotos: resumoDasFotos(fotos, fotosRotulos) }));
  const docRef = useRef<HTMLInputElement>(null);
  const docIdx = useRef<number | null>(null);

  const [colaboradores, setColaboradores] = useState<Opt[]>([]);
  const [equipes, setEquipes] = useState<EquipeResumo[]>([]);
  const [manutencoes, setManutencoes] = useState<any[]>(initialData?.manutencoes ?? []);
  const [manutencaoDaAvaria, setManutencaoDaAvaria] = useState<{ descricao: string } | null>(null);

  useEffect(() => {
    fetch(comManter("/api/tecnicos", [initialData?.responsavelId, ...(initialData?.documentos ?? []).map((d: any) => d.condutorId)])).then((r) => r.json()).then((d) => setColaboradores(Array.isArray(d) ? d : [])).catch(() => {});
    // As equipes ativas com líder e membros: a Equipe do veículo é a do motorista (só leitura)
    fetch("/api/equipes?resumo=1").then((r) => r.json()).then((d) => setEquipes(Array.isArray(d) ? d : [])).catch(() => {});
  }, []);

  /** Dados conferidos do CRLV → campos do cadastro (só os que a pessoa manteve preenchidos). */
  function aplicarCrlv(d: DadosCrlv) {
    setForm((f) => ({
      ...f,
      ...(d.placa && { placa: formatarPlaca(d.placa) }),
      ...(d.marca && { marca: d.marca }),
      ...(d.modelo && { modelo: d.modelo }),
      ...(d.ano_fabricacao && { ano: d.ano_fabricacao }),
      ...(d.ano_modelo && { anoModelo: d.ano_modelo }),
      ...(d.cor && { cor: d.cor }),
      ...(d.combustivel && { combustivel: d.combustivel }),
      ...(d.tipo && { tipo: d.tipo }),
      ...(d.chassi && { chassi: d.chassi }),
      ...(d.renavam && { renavam: d.renavam }),
    }));
    if (d.registrarCrlv && d.exercicio) {
      const nome = `CRLV ${d.exercicio}`;
      setDocumentos((p) => (p.some((x) => x.tipo === "CRLV" && x.nome === nome) ? p : [...p, { ...DOC_NOVO, tipo: "CRLV", nome }]));
    }
    setErro("");
  }

  function addDoc() { setDocumentos((p) => [...p, { ...DOC_NOVO, tipo: "CRLV", nome: "" }]); }
  function updDoc(i: number, k: keyof DocItem, v: string | null) {
    const novos = documentos.map((d, idx) => (idx === i ? { ...d, [k]: v } : d));
    setDocumentos(novos);
    // Uma data só para o seguro: o campo do veículo acompanha a apólice que vence por último
    const era = documentos[i];
    if (k !== "dataVencimento" && k !== "tipo") return;
    setForm((f) => ({ ...f, seguroVencimento: vencimentoDoSeguro(era.tipo === "SEGURO" && era.dataVencimento === f.seguroVencimento ? null : f.seguroVencimento, novos) ?? "" }));
  }
  function removeDoc(i: number) { setDocumentos((p) => p.filter((_, idx) => idx !== i)); }
  /** Abre o arquivo anexado (guardado como data URL) numa aba nova: o navegador não abre data URL direto, então vira blob */
  function abrirArquivo(dataUrl: string) {
    const [cabecalho, base64 = ""] = dataUrl.split(",");
    const tipo = /data:([^;]+)/.exec(cabecalho)?.[1] ?? "application/octet-stream";
    const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
    const url = URL.createObjectURL(new Blob([bytes], { type: tipo }));
    window.open(url, "_blank", "noopener");
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  }
  function escolherArquivo(i: number) { docIdx.current = i; docRef.current?.click(); }
  async function handleDocFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]; const i = docIdx.current;
    if (docRef.current) docRef.current.value = "";
    if (!file || i == null) return;
    const p = await prepararDataUrl(file, { tipos: ["application/pdf", ...TIPOS_IMAGEM], mensagemTipo: "Envie um PDF ou uma imagem." });
    if (!p.ok) { setErro(p.erro); return; }
    setErro(""); updDoc(i, "arquivoUrl", p.dataUrl);
  }

  // Cadastro novo (página única): ao dar erro, leva a pessoa até a mensagem
  useEffect(() => {
    if (erro && !isEditing) document.querySelector("[data-erro]")?.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [erro, isEditing]);

  // Inativar pelo seletor de status (só na edição, saindo de outro status): o mesmo do botão Inativar
  const inativandoPeloStatus = isEditing && form.status === "INATIVO" && initialData?.status !== "INATIVO";
  const [motivoInativacao, setMotivoInativacao] = useState("");

  async function salvar() {
    setErro("");
    if (!form.placa.trim()) { setErro("Informe a placa."); setAba("identificacao"); return; }
    if (!form.modelo.trim()) { setErro("Informe o modelo."); setAba("identificacao"); return; }
    if (documentos.some((d) => !d.nome.trim())) { setErro("Preencha o nome de todos os documentos."); setAba("documentos"); return; }
    if (!comecar()) return;
    try {
      const url = isEditing ? `/api/veiculos/${veiculoId}` : "/api/veiculos";
      const res = await gravarConferindoMudanca(url, {
        ...form, fotos: await aliviarFotos(fotos), fotosRotulos, documentos,
        ...(inativandoPeloStatus && { motivoInativacao }),
        quilometragemAtual: form.quilometragemAtual || null,
        proximaRevisaoKm: form.proximaRevisaoKm || null,
        proximaRevisaoData: form.proximaRevisaoData || null,
        seguroVencimento: form.seguroVencimento || null,
        // As fotos vão mais leves: se ninguém trocou nenhuma aqui, o servidor deixa as gravadas
        ...(isEditing && { antes: aoAbrir, fotosMexidas: JSON.stringify(resumoDasFotos(fotos, fotosRotulos)) !== JSON.stringify(aoAbrir.fotos) }),
      }, isEditing ? "PUT" : "POST");
      if (res.status === 413) { setErro("As fotos e os documentos somam mais que o limite de um envio. Remova algum, salve e anexe depois."); return; }
      if (!res.ok) { const e = await res.json().catch(() => ({})); setErro(fraseDoErro(e, "Não foi possível salvar o veículo. Tente de novo.")); return; }
      const salvo = await res.json().catch(() => ({}));
      const criadas = Number(salvo?.despesas?.criadas ?? 0);
      const contas = criadas === 1 ? " Conta a pagar gerada." : criadas > 1 ? ` ${criadas} contas a pagar geradas.` : "";
      toast((isEditing ? "Veículo salvo." : "Veículo cadastrado.") + contas);
      // A despesa do documento num mês fechado não foi lançada: o motivo fica na tela
      if (salvo?.despesas?.aviso) toast(salvo.despesas.aviso, "erro");
      vaiSair();
      // No painel sobre a lista (como no Field), volta à lista como estava; fora dele, à lista
      // Gravou: o painel fecha sem perguntar "Descartar edições?" (o salvar daqui é um botão, não o envio de um formulário)
      marcarFormularioSalvo();
      if (painel) painel.fechar(); else router.push("/veiculos");
      router.refresh();
    } catch { setErro("Sem conexão. Tente de novo."); } finally { terminar(); }
  }

  // Responsável e equipe: escolher ou cadastrar na hora; para corrigir o cadastro, o nome abre o cadastro dele em
  // outra aba (Leva I: sem o "editar no contexto" aqui — o veículo não perde o que está sendo preenchido)
  const porNome = (a: Opt, b: Opt) => a.nome.localeCompare(b.nome, "pt-BR");
  // auditoria 05/12, E5: o link só aparece para quem pode abrir o cadastro (a mesma permissão do cadastro rápido)
  const podeAbrirColaborador = usePodeCriar(COLABORADOR.permissao);
  const podeAbrirEquipe = usePodeCriar(EQUIPE.permissao);
  const padrao = usoComoPadrao(initialData?.colaboradoresPadrao ?? [], colaboradores.find((c) => c.id === form.responsavelId) ?? null);
  const seletorResponsavel = (
    <div data-responsavel-veiculo={form.responsavelId}>
      <SelectCadastroRapido
        value={form.responsavelId} onChange={(v) => upd("responsavelId", v)} placeholder="Sem responsável" disabled={somenteLeitura}
        textoDesabilitado={colaboradores.find((c) => c.id === form.responsavelId)?.nome ?? "Sem responsável"}
        opcoes={colaboradores.length ? [{ value: "", label: "Sem responsável" }, ...colaboradores.map((c) => ({ value: c.id, label: nomeComSituacao(c) }))] : []}
        entidade={COLABORADOR.entidade} campos={COLABORADOR.campos} campoBusca="nome" permissao={COLABORADOR.permissao} linkCadastroCompleto={COLABORADOR.link}
        criar={async (v) => {
          const c = await COLABORADOR.criar(v);
          setColaboradores((l) => [...l, { id: c.id, nome: c.nome }].sort(porNome));
          toast("Colaborador cadastrado.");
          return { value: c.id, label: c.nome };
        }}
      />
      {form.responsavelId && podeAbrirColaborador && <LinkDoCadastro href={`/colaboradores/${form.responsavelId}/editar`} nome={colaboradores.find((c) => c.id === form.responsavelId)?.nome} tipo="colaborador" />}
      {isEditing && padrao && <p className={cn("mt-1 text-xs", padrao.aviso ? "text-atencao-texto" : "text-ink-muted")} data-uso-padrao={padrao.aviso ? "aviso" : "ok"}>{padrao.texto}</p>}
    </div>
  );
  // Anotação do Edione (varredura operacional, PR 6): a Equipe só aparece se o motorista tem equipe, e é só leitura
  // (muda no cadastro da equipe; lib/veiculos/equipe-do-motorista)
  const equipesMotorista = equipesDoMotorista(equipes, form.responsavelId);
  const campoEquipe = equipesMotorista.length > 0 && (
    <FormField label={equipesMotorista.length > 1 ? "Equipes do motorista" : "Equipe do motorista"} dica="Muda no cadastro da equipe.">
      <div className="flex min-h-[44px] flex-wrap items-center gap-x-3 gap-y-1 text-sm text-ink" data-equipe-veiculo={equipesMotorista.map((e) => e.id).join(",")}>
        {equipesMotorista.map((e) => (
          <span key={e.id} className="inline-flex flex-col" data-equipe-motorista={e.id}>
            <span className="font-medium">{e.nome}</span>
            {/* o nome abre o cadastro da equipe em outra aba (Leva I), para quem pode abrir */}
            {podeAbrirEquipe && <LinkDoCadastro href={`/equipes/${e.id}/editar`} nome="Abrir a equipe" tipo="equipe" />}
          </span>
        ))}
      </div>
    </FormField>
  );

  const seletorCombustivel = (
    <Select aria-label="Combustível" value={form.combustivel} onChange={(e) => upd("combustivel", e.target.value)}>
      <option value="">Selecione</option>
      {COMBUSTIVEIS.map((c) => <option key={c} value={c}>{c}</option>)}
      {form.combustivel && !(COMBUSTIVEIS as readonly string[]).includes(form.combustivel) && <option value={form.combustivel}>{form.combustivel}</option>}
    </Select>
  );

  const listaDocumentos = (
    <>
      <AvisoSemCategoria aba="documentos" contas={documentos.map((d) => (d.contaPagarId ? contasDespesa[d.contaPagarId] : undefined))}
        gera={geraConta && documentos.some((d) => !d.contaPagarId && tipoTemDespesa(d.tipo) && !!reaisOuNulo(d.valor))} />
      {documentos.length === 0 ? (
        <PrimeiraVez compacto frase="Nenhum documento adicionado." />
      ) : (
        <div className="space-y-3">
          {documentos.map((doc, i) => {
            // Vencido ou vencendo nos dias de aviso da empresa (a mesma regra do sino e de Pendências)
            // D-43: o IPVA e o licenciamento pagos não avisam mais
            const renovado = documentoSubstituido(doc, documentos, form.seguroVencimento);
            const pago = !renovado && !!doc.pagoAte && doc.pagoAte === doc.dataVencimento && tipoQuitavel(doc.tipo);
            const aviso = pago || renovado ? null : avisoDoVencimento(doc.dataVencimento, diasAviso, chaveHojeBR());
            const vencido = aviso === "vencido";
            const alerta = aviso === "vencendo";
            const despesa = geraConta && tipoTemDespesa(doc.tipo);
            const conta = doc.contaPagarId ? contasDespesa[doc.contaPagarId] : undefined;
            return (
              <div key={i} className="border border-surface-border rounded-lg p-3 space-y-3" data-documento-veiculo={doc.tipo}>
                <div className={cn("grid grid-cols-1 gap-3", despesa ? "sm:grid-cols-2 lg:grid-cols-5" : "sm:grid-cols-3")}>
                  <FormField label="Tipo">
                    <Select value={doc.tipo} onChange={(e) => updDoc(i, "tipo", e.target.value)}>
                      {TIPOS_DOC_VEICULO.map((t) => <option key={t.v} value={t.v}>{t.l}</option>)}
                    </Select>
                  </FormField>
                  <FormField label="Nome / descrição"><Input value={doc.nome} onChange={(e) => updDoc(i, "nome", e.target.value)} placeholder={doc.tipo === "OUTRO" ? "Ex: Multa, rastreador, tag" : "Ex: CRLV 2026"} /></FormField>
                  {despesa && (
                    <FormField label="Início da validade" dica="A despesa entra na DRE neste mês. Sem a data, entra no mês do vencimento.">
                      <InputData value={doc.dataInicioValidade ?? ""} onChange={(v) => updDoc(i, "dataInicioValidade", v || null)} />
                    </FormField>
                  )}
                  <FormField label="Vencimento"><InputData value={doc.dataVencimento ?? ""} onChange={(v) => updDoc(i, "dataVencimento", v || null)} /></FormField>
                  {despesa && (
                    <FormField label="Valor" dica="Com valor e vencimento, vira conta a pagar ao salvar.">
                      <InputDinheiro valor={reaisOuNulo(doc.valor)} onChange={(v) => updDoc(i, "valor", v == null ? "" : String(v))} data-valor-despesa />
                    </FormField>
                  )}
                </div>
                {doc.tipo === "OUTRO" && veiculoId && (
                  <MultaDoDocumento veiculoId={veiculoId} infracaoEm={doc.infracaoEm ?? ""} condutorId={doc.condutorId ?? ""} colaboradores={colaboradores}
                    onMudar={(m) => setDocumentos((p) => p.map((d, idx) => (idx === i ? { ...d, ...m } : d)))} />
                )}
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-2">
                    <Button type="button" variant="secondary" onClick={() => escolherArquivo(i)} className="text-xs py-1 px-2.5 h-auto">
                      <Upload className="w-3.5 h-3.5" /> {doc.arquivoUrl ? "Trocar arquivo" : "Anexar arquivo"}
                    </Button>
                    {doc.arquivoUrl && (
                      <button type="button" onClick={() => abrirArquivo(doc.arquivoUrl!)} className="text-xs text-acento hover:underline inline-flex items-center gap-1" data-abrir-documento>
                        Abrir arquivo <ExternalLink className="w-3 h-3" />
                      </button>
                    )}
                    {pago && <span className="text-xs font-semibold bg-ok-claro text-ok-texto px-2 py-0.5 rounded-full" data-documento-pago>Pago</span>}
                    {renovado && <span className="text-xs font-semibold bg-surface-alt text-ink-muted px-2 py-0.5 rounded-full" data-documento-renovado>Renovado</span>}
                    {vencido && <span className="text-xs font-semibold bg-atrasado-claro text-atrasado-texto px-2 py-0.5 rounded-full">Vencido</span>}
                    {alerta && <span className="text-xs font-semibold bg-atencao-claro text-atencao-texto px-2 py-0.5 rounded-full">{rotuloVencendo(diasParaVencer(doc.dataVencimento!, chaveHojeBR()))}</span>}
                    {conta && (
                      <Link href={`/financeiro/contas-pagar/${doc.contaPagarId}`} target="_blank" className="text-xs text-acento hover:underline inline-flex items-center gap-1" data-conta-despesa>
                        Conta a pagar {conta.numero} <ExternalLink className="w-3 h-3" />
                      </Link>
                    )}
                  </div>
                  <button type="button" onClick={() => removeDoc(i)} className="text-atrasado hover:text-atrasado-texto p-1.5"><Trash2 className="w-4 h-4" /></button>
                </div>
              </div>
            );
          })}
        </div>
      )}
      <Button type="button" variant="secondary" onClick={addDoc} className="w-full justify-center border-dashed">
        <Plus className="w-4 h-4" /> Adicionar documento
      </Button>
    </>
  );

  const ABAS: { id: Aba; label: string; icone: any; badge?: number }[] = [
    { id: "identificacao", label: "Identificação", icone: Truck },
    { id: "responsavel", label: "Responsável", icone: UserCog },
    { id: "documentos", label: "Documentos", icone: FileText, badge: documentos.length },
    { id: "manutencoes", label: "Manutenções", icone: Wrench, badge: manutencoes.length },
    { id: "checklists", label: "Checklists", icone: ClipboardCheck, badge: initialData?.checklists?.length },
    { id: "historico", label: "Histórico", icone: History },
  ];

  /* ───────── Cadastro novo: página única em blocos, com a leitura do CRLV em destaque ───────── */
  if (!isEditing) {
    const obrigatorios: [string, boolean][] = [["Placa", !!form.placa.trim()], ["Modelo", !!form.modelo.trim()]];
    const feitos = obrigatorios.filter(([, ok]) => ok).length;
    return (
      <div className="space-y-6" data-cadastro-novo-veiculo>
        <input ref={docRef} type="file" accept="application/pdf,image/*" onChange={handleDocFile} className="hidden" hidden />
        {/* Na tela cheia, o título fica na barra dela */}
        {!telaCheia && (
          <div className="flex items-start gap-3">
            <Link href="/veiculos" title="Voltar" className="mt-1 p-1.5 -ml-1 rounded-lg text-ink-muted hover:text-primary-600 hover:bg-surface-alt"><ChevronLeft className="w-5 h-5" /></Link>
            <div>
              <h1 className="text-2xl font-bold text-ink tracking-tight">Novo veículo</h1>
              <p className="text-sm text-ink-muted mt-0.5">Só placa e modelo são obrigatórios. O resto pode ser completado depois.</p>
            </div>
          </div>
        )}

        <CrlvPorFoto onAplicar={aplicarCrlv} onConferindo={setConferindo} />

        <div className={cn("space-y-6", conferindo && "hidden")}>
        <div className="flex items-center gap-3 text-xs text-ink-subtle">
          <span className="h-px flex-1 bg-surface-border" /> ou preencha manualmente <span className="h-px flex-1 bg-surface-border" />
        </div>

        <div className="flex items-center gap-2 flex-wrap text-xs" data-progresso>
          <span className="font-semibold text-ink">Obrigatórios {feitos}/{obrigatorios.length}:</span>
          {obrigatorios.map(([rotulo, ok]) => (
            <span key={rotulo} className={cn("inline-flex items-center gap-1 px-2 py-0.5 rounded-full border", ok ? "text-ok-texto bg-ok-claro border-ok/20" : "text-ink-muted bg-white border-surface-border")}>
              {ok ? <CheckCircle2 className="w-3 h-3" /> : <Circle className="w-3 h-3" />} {rotulo}
            </span>
          ))}
        </div>

        {erro && <div ref={aVista} className="flex items-center gap-2 bg-atrasado-claro border border-atrasado/20 text-atrasado-texto text-sm rounded-lg px-4 py-3" data-erro><AlertCircle className="w-4 h-4 shrink-0" /> {erro}</div>}

        <Bloco numero={1} titulo="Identificação" descricao="Os dados do documento do veículo (CRLV).">
          <FormGrid cols={3}>
            <FormField label="Placa" required>
              <Input aria-label="Placa" value={form.placa} onChange={(e) => upd("placa", formatarPlaca(e.target.value))} placeholder="AAA-0000 ou AAA0A00" />
            </FormField>
            <FormField label="Marca"><Input aria-label="Marca" value={form.marca} onChange={(e) => upd("marca", e.target.value)} placeholder="Ex: Fiat" /></FormField>
            <FormField label="Modelo" required><Input aria-label="Modelo" value={form.modelo} onChange={(e) => upd("modelo", e.target.value)} placeholder="Ex: Strada Freedom" /></FormField>
          </FormGrid>
          <FormGrid cols={3}>
            <FormField label="Tipo">
              <Select aria-label="Tipo" value={form.tipo} onChange={(e) => upd("tipo", e.target.value)}>
                {TIPOS_VEICULO.map((t) => <option key={t.v} value={t.v}>{t.l}</option>)}
              </Select>
            </FormField>
            <FormField label="Combustível">{seletorCombustivel}</FormField>
            <FormField label="Cor"><Input aria-label="Cor" value={form.cor} onChange={(e) => upd("cor", e.target.value)} placeholder="Ex: Branca" /></FormField>
          </FormGrid>
          <Opcionais rotulo="Documento">
            <FormGrid cols={2}>
              <FormField label="Ano de fabricação"><Input aria-label="Ano de fabricação" value={form.ano} onChange={(e) => upd("ano", e.target.value)} placeholder="2022" inputMode="numeric" /></FormField>
              <FormField label="Ano modelo"><Input aria-label="Ano modelo" value={form.anoModelo} onChange={(e) => upd("anoModelo", e.target.value)} placeholder="2023" inputMode="numeric" /></FormField>
            </FormGrid>
            <FormGrid cols={2}>
              <FormField label="Chassi"><Input aria-label="Chassi" value={form.chassi} onChange={(e) => upd("chassi", e.target.value.toUpperCase())} placeholder="17 caracteres" /></FormField>
              <FormField label="RENAVAM"><Input aria-label="RENAVAM" value={form.renavam} onChange={(e) => upd("renavam", e.target.value.replace(/\D/g, ""))} inputMode="numeric" placeholder="11 dígitos" /></FormField>
            </FormGrid>
          </Opcionais>
        </Bloco>

        <Bloco numero={2} titulo="Fotos do veículo" descricao="Uma foto por ângulo. A da frente é a capa (aparece na lista)." opcional>
          <FotosVeiculo fotos={fotos} rotulos={fotosRotulos} onChange={mudarFotos} />
        </Bloco>

        <Bloco numero={3} titulo="Responsável e equipe" descricao="Quem dirige. A equipe vem do motorista." opcional>
          <FormGrid>
            <FormField label="Colaborador / motorista responsável" dica={DICA_RESPONSAVEL_DO_VEICULO}>{seletorResponsavel}</FormField>
            {campoEquipe}
          </FormGrid>
          <FormField label="Quilometragem atual">
            <Input type="number" value={form.quilometragemAtual} onChange={(e) => upd("quilometragemAtual", e.target.value)} placeholder="0" className="sm:max-w-xs" />
          </FormField>
        </Bloco>

        <Bloco numero={4} titulo="Documentos e revisão" descricao="Seguro, CRLV, IPVA e a próxima revisão — geram alertas antes de vencer." opcional>
          <FormGrid cols={3}>
            <FormField label="Vencimento do seguro"><InputData value={form.seguroVencimento} onChange={(v) => upd("seguroVencimento", v)} /></FormField>
            <FormField label="Próxima revisão — km"><Input type="number" value={form.proximaRevisaoKm} onChange={(e) => upd("proximaRevisaoKm", e.target.value)} placeholder="Ex: 60000" /></FormField>
            <FormField label="Próxima revisão — data"><InputData value={form.proximaRevisaoData} onChange={(v) => upd("proximaRevisaoData", v)} /></FormField>
          </FormGrid>
          <details className="group/det" open={documentos.length > 0}>
            <summary className="cursor-pointer list-none inline-flex items-center gap-1 text-sm font-medium text-primary-600 hover:text-primary-700">
              <ChevronDown className="w-4 h-4 transition-transform group-open/det:rotate-180" /> Documentos ({documentos.length}) e observações
            </summary>
            <div className="mt-4 space-y-4" data-documentos>
              {listaDocumentos}
              <FormField label="Observações"><Textarea value={form.observacoes} onChange={(e) => upd("observacoes", e.target.value)} rows={2} /></FormField>
            </div>
          </details>
        </Bloco>

        {/* Na tela cheia, o rodapé fixo dela; no painel sobre a lista, a barra fixa de sempre */}
        <RodapeTelaCheia fora={
          <div className="sticky bottom-20 lg:bottom-4 z-20" data-barra-acoes>
            <div className="flex items-center justify-between gap-3 bg-white/95 backdrop-blur border border-surface-border rounded-card shadow-lg px-4 py-3">
              <span className="text-xs text-ink-muted hidden sm:inline">{feitos === obrigatorios.length ? "Campos obrigatórios preenchidos." : `${obrigatorios.length - feitos === 1 ? "Falta" : "Faltam"} ${plural(obrigatorios.length - feitos, "campo obrigatório", "campos obrigatórios")}.`}</span>
              <div className="flex items-center gap-2 ml-auto">
                <Button type="button" variant="secondary" onClick={() => (painel ? painel.fechar() : router.back())}>Cancelar</Button>
                <Button type="button" onClick={salvar} loading={salvando}>Cadastrar veículo</Button>
              </div>
            </div>
          </div>
        }>
          <div className="flex items-center justify-between gap-3" data-barra-acoes="tela-cheia">
            <span className="text-xs text-ink-muted hidden sm:inline">{feitos === obrigatorios.length ? "Campos obrigatórios preenchidos." : `${obrigatorios.length - feitos === 1 ? "Falta" : "Faltam"} ${plural(obrigatorios.length - feitos, "campo obrigatório", "campos obrigatórios")}.`}</span>
            <div className="flex items-center gap-2 ml-auto">
              <SairDaTela aoSairFora={() => (painel ? painel.fechar() : router.back())} />
              <Button type="button" onClick={salvar} loading={salvando}>Cadastrar veículo</Button>
            </div>
          </div>
        </RodapeTelaCheia>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <input ref={docRef} type="file" accept="application/pdf,image/*" onChange={handleDocFile} className="hidden" />

      <div className="bg-white rounded-card shadow-card border border-surface-border overflow-hidden">
        <nav ref={faixaDeAbas} className="flex gap-1.5 overflow-x-auto px-4 pt-4 pb-4 border-b border-surface-border" role="tablist" aria-label="Seções do veículo">
          {ABAS.map((t) => {
            const ativa = aba === t.id;
            return (
              <button key={t.id} type="button" role="tab" aria-selected={ativa} onClick={() => setAba(t.id)}
                className={cn(
                  "flex items-center gap-2 px-4 py-2.5 text-sm font-medium rounded-card whitespace-nowrap transition-all",
                  ativa ? "bg-primary-500 text-white shadow-sm" : "text-ink-muted hover:text-ink hover:bg-surface-alt",
                )}>
                <t.icone className="w-4 h-4" />
                {t.label}
                {t.badge != null && t.badge > 0 && (
                  <span className={cn("text-[10px] font-semibold px-1.5 py-0.5 rounded-full", ativa ? "bg-white/25 text-white" : "bg-surface-alt text-ink-muted")}>{t.badge}</span>
                )}
              </button>
            );
          })}
        </nav>
        {/* Fora do fieldset: quem só consulta também abre a foto da avaria */}
        {aba === "manutencoes" && <AvariasDoVeiculo avarias={avarias} manutencoes={manutencoes} podeRegistrar={!somenteLeitura} onRegistrar={(descricao) => setManutencaoDaAvaria({ descricao })} />}

        {/* Veículo quebrou: fora do fieldset, porque quem só vê o veículo também pode trocar o das visitas */}
        {isEditing && veiculoId && aba === "identificacao" && pode("ordens", "editar") && (
          <div className="px-5 sm:px-6 lg:px-8 pt-5 -mb-4">
            <VisitasDoVeiculo veiculoId={veiculoId} status={initialData?.status ?? "ATIVO"} podeMudarStatus={!somenteLeitura && form.status === "ATIVO"} onManutencao={() => upd("status", "MANUTENCAO")} onTrocou={() => router.refresh()} />
          </div>
        )}
        <fieldset disabled={somenteLeitura} className={cn("p-5 sm:p-6 lg:p-8 min-w-0", aba === "checklists" && "hidden")}>
          {/* ABA 1 — Identificação */}
          <div className={cn("space-y-8", aba !== "identificacao" && "hidden")}>
            {/* Os dados primeiro (a primeira linha visível sem rolar, como no Field); o leitor do CRLV, o pedido de fotos
                ao responsável e as fotos vêm juntos logo abaixo (anotação do Edione, 17/12) */}
            <div className={cn(conferindo && "hidden")}>
            <FormSection title="Dados do veículo">
              <FormGrid cols={3}>
                <FormField label="Placa" required>
                  <Input aria-label="Placa" value={form.placa} onChange={(e) => upd("placa", formatarPlaca(e.target.value))} placeholder="AAA-0000 ou AAA0A00" />
                </FormField>
                <FormField label="Tipo">
                  <Select value={form.tipo} onChange={(e) => upd("tipo", e.target.value)}>
                    {TIPOS_VEICULO.map((t) => <option key={t.v} value={t.v}>{t.l}</option>)}
                  </Select>
                </FormField>
                <FormField label="Status">
                  <Select value={form.status} onChange={(e) => upd("status", e.target.value)}>
                    {STATUS_VEICULO.filter((s) => s.v !== "INATIVO" || mostrarOpcaoInativo(pode("veiculos", "excluir"), initialData?.status))
                      .map((s) => <option key={s.v} value={s.v}>{s.l}</option>)}
                  </Select>
                </FormField>
              </FormGrid>
              {form.status !== "ATIVO" && <AvisoOsMarcadas ordens={osMarcadas} passaJunto={pode("ordens", "editar")} />}
              {/* "Inativo" no seletor faz o mesmo que o botão Inativar: impacto, bloqueio e motivo */}
              {isEditing && <AvisoInativacaoStatus url={`/api/veiculos/${veiculoId}`} mostrar={inativandoPeloStatus} motivo={motivoInativacao} onMotivo={setMotivoInativacao} />}
              <FormGrid cols={3}>
                <FormField label="Marca"><Input aria-label="Marca" value={form.marca} onChange={(e) => upd("marca", e.target.value)} placeholder="Ex: Fiat" /></FormField>
                <FormField label="Modelo" required><Input aria-label="Modelo" value={form.modelo} onChange={(e) => upd("modelo", e.target.value)} placeholder="Ex: Fiorino" /></FormField>
                <FormField label="Cor"><Input aria-label="Cor" value={form.cor} onChange={(e) => upd("cor", e.target.value)} /></FormField>
              </FormGrid>
              <FormGrid cols={3}>
                <FormField label="Ano de fabricação"><Input aria-label="Ano de fabricação" value={form.ano} onChange={(e) => upd("ano", e.target.value)} placeholder="2022" inputMode="numeric" /></FormField>
                <FormField label="Ano modelo"><Input aria-label="Ano modelo" value={form.anoModelo} onChange={(e) => upd("anoModelo", e.target.value)} placeholder="2023" inputMode="numeric" /></FormField>
                <FormField label="Combustível">{seletorCombustivel}</FormField>
              </FormGrid>
              <FormGrid cols={3}>
                <FormField label="Chassi"><Input aria-label="Chassi" value={form.chassi} onChange={(e) => upd("chassi", e.target.value.toUpperCase())} /></FormField>
                <FormField label="RENAVAM"><Input aria-label="RENAVAM" value={form.renavam} onChange={(e) => upd("renavam", e.target.value.replace(/\D/g, ""))} inputMode="numeric" /></FormField>
              </FormGrid>
              <FormField label="Observações"><Textarea value={form.observacoes} onChange={(e) => upd("observacoes", e.target.value)} rows={2} /></FormField>
            </FormSection>
            </div>
            {!somenteLeitura && <CrlvPorFoto compacto onAplicar={aplicarCrlv} onConferindo={setConferindo} />}
            <div className={cn("space-y-8", conferindo && "hidden")}>
            {veiculoId && <PedirFotosVeiculo veiculoId={veiculoId} className="" />}
            <FormSection title="Fotos do veículo">
              <FotosVeiculo fotos={fotos} rotulos={fotosRotulos} onChange={mudarFotos} somenteLeitura={somenteLeitura} />
            </FormSection>
            </div>
          </div>

          {/* ABA 2 — Responsável */}
          <div className={cn("space-y-8", aba !== "responsavel" && "hidden")}>
            <FormSection title="Responsável e equipe">
              <FormGrid>
                <FormField label="Colaborador / motorista responsável" dica={DICA_RESPONSAVEL_DO_VEICULO}>{seletorResponsavel}</FormField>
                {campoEquipe}
              </FormGrid>
              <FormField label="Quilometragem atual">
                <Input type="number" value={form.quilometragemAtual} onChange={(e) => upd("quilometragemAtual", e.target.value)} placeholder="0" />
              </FormField>
            </FormSection>
          </div>

          {/* ABA 3 — Documentos */}
          <div className={cn("space-y-6", aba !== "documentos" && "hidden")}>
            <FormSection title="Vencimento do seguro">
              <FormField label="Vencimento" dica={`Acompanha o documento de seguro que vence por último. Avisa no sino ${diasAviso} dias antes.`}>
                <InputData value={form.seguroVencimento} onChange={(v) => upd("seguroVencimento", v)} className="sm:max-w-xs" />
              </FormField>
            </FormSection>
            <FormSection title="Documentos do veículo" dica={`CRLV, seguro, IPVA e demais documentos. Vencidos ou vencendo em ${diasAviso} dias são destacados.`}>
              {listaDocumentos}
            </FormSection>
          </div>

          {/* ABA 4 — Manutenções */}
          <div className={cn("space-y-8", aba !== "manutencoes" && "hidden")}>
            <FormSection title="Próxima revisão">
              <FormGrid>
                <FormField label="Próxima revisão — Quilometragem"><Input type="number" value={form.proximaRevisaoKm} onChange={(e) => upd("proximaRevisaoKm", e.target.value)} placeholder="Ex: 60000" /></FormField>
                <FormField label="Próxima revisão — Data"><InputData value={form.proximaRevisaoData} onChange={(v) => upd("proximaRevisaoData", v)} /></FormField>
              </FormGrid>
            </FormSection>
            {isEditing && <ManutencoesPanel pedida={manutencaoDaAvaria} contas={contasDespesa} lanca={lancaManutencao} veiculoId={veiculoId!} manutencoes={manutencoes} setManutencoes={setManutencoes} somenteLeitura={somenteLeitura}
              onRegistrada={(nova) => setForm((f) => ({ ...f, ...proximaRevisaoAposManutencao(f, nova) }))}
              onRevisao={(r) => setForm((f) => ({ ...f, ...r }))} />}
          </div>

        </fieldset>
        {/* Fora do fieldset: quem só consulta abre o detalhe do checklist; cada ação confere a própria permissão */}
        <div className={cn("p-5 sm:p-6 lg:p-8", aba !== "checklists" && "hidden")} data-aba-checklists-veiculo>
          {/* ABA 5 — Checklists */}
          <div className="space-y-6">
            <FormSection title="Histórico de checklists">
              {podeChecklist && (
                <Link href={`/veiculos/checklist?veiculoId=${veiculoId ?? ""}`} className="inline-flex items-center gap-2 text-sm font-semibold text-primary-600 hover:text-primary-700" data-preencher-checklist>
                  <ClipboardCheck className="w-4 h-4" aria-hidden /> Preencher novo checklist
                </Link>
              )}
              {/* Só monta com a aba aberta: a lista vem da rota (com Detalhe, Editar e Inativar por permissão) */}
              {aba === "checklists" && veiculoId && (
                <ChecklistsPreenchidos veiculoId={veiculoId} colaboradores={colaboradores} onMudou={() => router.refresh()} />
              )}
            </FormSection>
            {ocorrencias && ocorrencias.length > 0 && (
              <FormSection title="Ocorrências por item (alertas recorrentes)">
                <div className="space-y-2">
                  {ocorrencias.map((o) => {
                    const max = Math.max(...ocorrencias.map((x) => x.count));
                    return (
                      <div key={o.descricao} className="flex items-center gap-3">
                        <span className="text-sm text-ink w-48 shrink-0 truncate" title={o.descricao}>{o.descricao}</span>
                        <div className="flex-1 bg-surface-alt rounded-full h-4 overflow-hidden">
                          <div className="bg-atencao h-full rounded-full" style={{ width: `${(o.count / max) * 100}%` }} />
                        </div>
                        <span className="text-xs font-semibold text-ink-muted w-8 text-right">{o.count}</span>
                      </div>
                    );
                  })}
                </div>
              </FormSection>
            )}
          </div>
        </div>
        {/* Fora do fieldset, porque quem só vê também consulta; a margem compensa o respiro do fieldset vazio logo acima */}
        {aba === "historico" && veiculoId && <div className="-mt-5 px-5 pb-5 sm:-mt-6 sm:px-6 sm:pb-6 lg:-mt-8 lg:px-8 lg:pb-8" data-aba-historico-veiculo><HistoricoVeiculo veiculoId={veiculoId} /></div>}
      </div>

      {conferindo ? null : somenteLeitura ? (
        <p data-somente-leitura className="flex items-center justify-end gap-1.5 text-xs text-ink-muted pt-1"><Lock className="w-3.5 h-3.5" /> Somente leitura: requer a permissão Veículos › gerenciar.</p>
      ) : (
        <div className={cn("flex flex-wrap items-center justify-end gap-3", painel ? RODAPE_DO_PAINEL : "pt-1")} data-rodape-veiculo>
          {/* Ao lado do Salvar: com o rodapé preso, o aviso no alto ficaria fora da tela */}
          {erro && (
            <div role="alert" className="flex items-center gap-2 bg-atrasado-claro border border-atrasado/20 text-atrasado-texto text-sm rounded-lg px-3 py-2 min-w-0 sm:mr-auto" data-erro>
              <AlertCircle className="w-4 h-4 shrink-0" aria-hidden /> <span>{erro}</span>
            </div>
          )}
          <Button type="button" variant="secondary" onClick={() => (painel ? painel.fechar() : router.back())}>Cancelar</Button>
          <Button type="button" loading={salvando} onClick={salvar} data-salvar-veiculo>{isEditing ? "Salvar alterações" : "Cadastrar veículo"}</Button>
        </div>
      )}
    </div>
  );
}

const MANUTENCAO_NOVA = { tipo: "PREVENTIVA", descricao: "", quilometragem: "", custo: "", dataRealizacao: "", proximaData: "", proximaKm: "", fornecedorId: "" };

/** O erro que a rota devolveu ({ erro }) ou o texto de reserva */
async function erroDa(res: Response, reserva: string): Promise<string> {
  return fraseDoErro(await res.json().catch(() => null), reserva);
}

function ManutencoesPanel({ pedida, veiculoId, manutencoes, setManutencoes, somenteLeitura, contas, lanca, onRegistrada, onRevisao }: {
  /** D-44: as contas a pagar das manutenções, por id, e se a pessoa pode lançar */
  contas: Record<string, ContaDaDespesa>; lanca: boolean;
  /** O conserto de uma avaria: abre o registro com a descrição */
  pedida?: { descricao: string } | null;
  veiculoId: string; manutencoes: any[]; setManutencoes: (m: any[]) => void; somenteLeitura?: boolean;
  /** A manutenção registrada com próxima data ou km: o formulário do veículo passa a mostrar o que o servidor gravou */
  onRegistrada: (m: { proximaKm: string; proximaData: string }) => void;
  /** VO-42: a próxima revisão que ficou gravada no veículo depois de registrar ou excluir (o servidor decide) */
  onRevisao?: (r: { proximaRevisaoData: string; proximaRevisaoKm: string }) => void;
}) {
  const [mostra, setMostra] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const [m, setM] = useState(MANUTENCAO_NOVA);
  const [editando, setEditando] = useState<string | null>(null);
  const registroRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!pedida) return;
    setEditando(null);
    setM({ ...MANUTENCAO_NOVA, tipo: "CORRETIVA", descricao: pedida.descricao, dataRealizacao: chaveHojeBR() });
    setMostra(true);
    requestAnimationFrame(() => registroRef.current?.scrollIntoView?.({ block: "center" }));
  }, [pedida]);
  /** A conta da manutenção que ainda vale: a cancelada libera o botão de novo */
  const contaDa = (mn: any) => { const c = mn.contaPagarId ? contas[mn.contaPagarId] : undefined; return c && c.status !== "CANCELADO" ? c : null; };

  async function registrar() {
    if (!m.descricao.trim() || !m.dataRealizacao) { toast("Informe a data e a descrição da manutenção.", "erro"); return; }
    setSalvando(true);
    try {
      const res = await fetch(`/api/veiculos/${veiculoId}/manutencoes`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...m,
          quilometragem: m.quilometragem || null, custo: m.custo || null,
          proximaData: m.proximaData || null, proximaKm: m.proximaKm || null, fornecedorId: m.fornecedorId || null,
        }),
      });
      // Recusado: o formulário fica aberto com o que foi digitado e a tela diz por quê
      if (!res.ok) { toast(await erroDa(res, "Não foi possível registrar a manutenção. Tente de novo."), "erro"); return; }
      const { revisaoDoVeiculo, ...nova } = await res.json();
      setManutencoes([nova, ...manutencoes]);
      if (revisaoDoVeiculo && onRevisao) onRevisao(revisaoDoVeiculo);
      else onRegistrada({ proximaKm: m.proximaKm, proximaData: m.proximaData });
      setM(MANUTENCAO_NOVA);
      setMostra(false);
      toast("Manutenção registrada.");
    } catch { toast("Sem conexão. Tente de novo.", "erro"); } finally { setSalvando(false); }
  }

  // auditoria 05/12, E8: corrigir uma manutenção já registrada (o mesmo formulário, PUT na rota)
  const dia = (v: unknown) => (v ? String(v).slice(0, 10) : "");
  function editar(mn: any) {
    setM({ tipo: mn.tipo, descricao: mn.descricao ?? "", quilometragem: mn.quilometragem?.toString() ?? "", custo: mn.custo != null ? String(Number(mn.custo)) : "",
      dataRealizacao: dia(mn.dataRealizacao), proximaData: dia(mn.proximaData), proximaKm: mn.proximaKm?.toString() ?? "", fornecedorId: mn.fornecedorId ?? "" });
    setEditando(mn.id);
    setMostra(true);
  }
  // Fechar o formulário sai da edição e não deixa os dados dela para o próximo registro
  useEffect(() => {
    if (!mostra && editando) { setEditando(null); setM(MANUTENCAO_NOVA); }
  }, [mostra, editando]);
  async function salvarEdicao() {
    if (!m.descricao.trim() || !m.dataRealizacao) { toast("Informe a data e a descrição da manutenção.", "erro"); return; }
    setSalvando(true);
    try {
      const res = await fetch(`/api/veiculos/${veiculoId}/manutencoes?manutencaoId=${editando}`, {
        method: "PUT", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...m, quilometragem: m.quilometragem || null, custo: m.custo || null, proximaData: m.proximaData || null, proximaKm: m.proximaKm || null, fornecedorId: m.fornecedorId || null }),
      });
      if (!res.ok) { toast(await erroDa(res, "Não foi possível salvar a manutenção. Tente de novo."), "erro"); return; }
      const salva = await res.json();
      setManutencoes(manutencoes.map((x) => (x.id === salva.id ? salva : x)));
      setMostra(false);
      toast("Manutenção salva.");
    } catch { toast("Sem conexão. Tente de novo.", "erro"); } finally { setSalvando(false); }
  }

  async function remover(id: string) {
    const conta = contaDa(manutencoes.find((x) => x.id === id) ?? {});
    if (!(await confirmar({ titulo: "Excluir esta manutenção?", mensagem: `O registro sai do histórico do veículo. ${conta ? `A conta a pagar ${conta.numero} continua no Financeiro. ` : ""}Esta ação não pode ser desfeita.`, perigo: true, confirmarTexto: "Excluir" }))) return;
    try {
      const res = await fetch(`/api/veiculos/${veiculoId}/manutencoes?manutencaoId=${id}`, { method: "DELETE" });
      // Recusado (sem permissão…): a manutenção continua na lista
      if (!res.ok) { toast(await erroDa(res, "Não foi possível excluir a manutenção. Tente de novo."), "erro"); return; }
      setManutencoes(manutencoes.filter((x) => x.id !== id));
      // VO-42: a revisão que veio da manutenção excluída sai também do formulário (senão o Salvar a gravaria de volta)
      const d = await res.json().catch(() => null);
      if (d?.revisaoDoVeiculo && onRevisao) onRevisao(d.revisaoDoVeiculo);
      toast("Manutenção excluída.");
    } catch { toast("Sem conexão. Tente de novo.", "erro"); }
  }

  return (
    <FormSection title="Histórico de manutenções">
      <AvisoSemCategoria aba="manutencoes" contas={manutencoes.map((mn) => contas[mn.contaPagarId])}
        gera={lanca && manutencoes.some((mn) => Number(mn.custo) > 0 && !contaDa(mn))} />
      {manutencoes.length === 0 ? (
        <PrimeiraVez compacto frase="Nenhuma manutenção registrada." />
      ) : (
        <div className="space-y-2">
          {manutencoes.map((mn) => (
            <div key={mn.id} className="flex items-start justify-between gap-3 border border-surface-border rounded-lg p-3">
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-xs font-semibold bg-primary-50 text-primary-700 px-2 py-0.5 rounded-full">{TIPOS_MANUT.find((t) => t.v === mn.tipo)?.l ?? mn.tipo}</span>
                  <span className="text-sm font-medium text-ink">{mn.descricao}</span>
                </div>
                <p className="text-xs text-ink-muted mt-1">
                  {formatarData(mn.dataRealizacao)}
                  {mn.quilometragem != null && ` · ${Number(mn.quilometragem).toLocaleString("pt-BR")} km`}
                  {mn.custo != null && ` · ${formatarMoeda(Number(mn.custo))}`}
                  {mn.fornecedor && ` · ${mn.fornecedor.nome}`}
                </p>
                {contaDa(mn) ? (
                  <Link href={`/financeiro/contas-pagar/${mn.contaPagarId}`} target="_blank" className="mt-1.5 text-xs text-acento hover:underline inline-flex items-center gap-1" data-conta-manutencao={mn.id}>
                    Conta a pagar {contaDa(mn)!.numero} <ExternalLink className="w-3 h-3" aria-hidden />
                  </Link>
                ) : lanca && (
                  <Link href={`/financeiro/contas-pagar/nova?manutencao=${mn.id}`} className="mt-1.5 text-xs font-medium text-acento hover:underline inline-flex items-center gap-1" data-lancar-manutencao={mn.id}>
                    <Wallet className="w-3.5 h-3.5" aria-hidden /> Lançar no financeiro
                  </Link>
                )}
              </div>
              {!somenteLeitura && (
                <button type="button" onClick={() => editar(mn)} aria-label={`Editar a manutenção ${mn.descricao}`} title="Editar" className="ml-auto text-ink-muted hover:text-ink p-1.5 shrink-0" data-editar-manutencao={mn.id}><Pencil className="w-4 h-4" aria-hidden /></button>
              )}
              {!somenteLeitura && (
                <button type="button" onClick={() => remover(mn.id)} aria-label={`Excluir a manutenção ${mn.descricao}`} title="Excluir" className="text-atrasado hover:text-atrasado-texto p-1.5 shrink-0" data-excluir-manutencao={mn.id}><Trash2 className="w-4 h-4" aria-hidden /></button>
              )}
            </div>
          ))}
        </div>
      )}

      {mostra ? (
        <div ref={registroRef} className="border border-surface-border bg-surface-alt/60 rounded-lg p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h4 className="text-sm font-semibold text-ink">{editando ? "Editar manutenção" : "Registrar manutenção"}</h4>
            <button type="button" onClick={() => setMostra(false)} className="text-ink-muted hover:text-ink"><X className="w-4 h-4" /></button>
          </div>
          <FormGrid cols={3}>
            <FormField label="Tipo"><Select value={m.tipo} onChange={(e) => setM((s) => ({ ...s, tipo: e.target.value }))}>{TIPOS_MANUT.map((t) => <option key={t.v} value={t.v}>{t.l}</option>)}</Select></FormField>
            <FormField label="Data" required><InputData value={m.dataRealizacao} onChange={(v) => setM((s) => ({ ...s, dataRealizacao: v }))} /></FormField>
            <FormField label="Quilometragem"><Input type="number" value={m.quilometragem} onChange={(e) => setM((s) => ({ ...s, quilometragem: e.target.value }))} /></FormField>
          </FormGrid>
          <FormField label="Descrição" required><Input value={m.descricao} onChange={(e) => setM((s) => ({ ...s, descricao: e.target.value }))} placeholder="Ex: Troca de óleo e filtros" /></FormField>
          <FormField label="Fornecedor" name="fornecedorId" valor={m.fornecedorId}>
            <CampoCadastro papel="fornecedor" soDoTipo value={m.fornecedorId} onChange={(v) => setM((s) => ({ ...s, fornecedorId: v }))} nome="fornecedorId" placeholder="Oficina ou loja" initialLabel={manutencoes.find((x) => x.id === editando)?.fornecedor?.nome} />
          </FormField>
          <FormGrid cols={3}>
            <FormField label="Custo"><InputDinheiro aria-label="Custo" valor={reaisOuNulo(m.custo)} onChange={(v) => setM((s) => ({ ...s, custo: v == null ? "" : String(v) }))} /></FormField>
            <FormField label="Próxima — Data"><InputData value={m.proximaData} onChange={(v) => setM((s) => ({ ...s, proximaData: v }))} /></FormField>
            <FormField label="Próxima — Km"><Input type="number" value={m.proximaKm} onChange={(e) => setM((s) => ({ ...s, proximaKm: e.target.value }))} /></FormField>
          </FormGrid>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setMostra(false)}>Cancelar</Button>
            <Button type="button" loading={salvando} onClick={editando ? salvarEdicao : registrar} data-registrar-manutencao>{editando ? "Salvar" : "Registrar"}</Button>
          </div>
        </div>
      ) : !somenteLeitura && (
        <Button type="button" variant="secondary" onClick={() => setMostra(true)} className="w-full justify-center border-dashed" data-nova-manutencao>
          <Plus className="w-4 h-4" aria-hidden /> Registrar manutenção
        </Button>
      )}
    </FormSection>
  );
}

/** O nome do escolhido como link para o cadastro dele, em outra aba (o formulário do veículo continua aberto) */
function LinkDoCadastro({ href, nome, tipo }: { href: string; nome?: string; tipo: "colaborador" | "equipe" }) {
  if (!nome) return null;
  return (
    <a href={href} target="_blank" rel="noopener" className="mt-1 inline-flex items-center gap-1 text-xs text-primary-700 hover:underline" data-link-cadastro={tipo}
      title={`Abrir o cadastro ${tipo === "equipe" ? "da equipe" : "do colaborador"} em outra aba`}>
      {nome} <ExternalLink className="w-3 h-3" aria-hidden />
    </a>
  );
}
