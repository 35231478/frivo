"use client";

import { CheckboxLinha, CheckboxPagina, useAcoesMassaDisponiveis } from "@/components/acoes-massa/selecao";
import { useMemo, useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { ambienteEquipamento, descricaoEquipamento, fabricanteModelo } from "@/lib/equipamento-descricao";
import { cn, formatarData } from "@/lib/utils";
import { Camera, ChevronRight, Eye, Pencil, QrCode, Sheet, FileUp,
  Building2, MapPin, ShieldAlert, ShieldX, CheckCircle2, CalendarCheck, Thermometer, PowerOff, AlertTriangle, BookOpen,
} from "lucide-react";
import type { OpcaoBusca } from "@/components/ui/busca-select";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import { useModulos } from "@/components/providers/modulos-provider";
import { TipoIcone } from "@/components/equipamentos/tipo-equipamento";
import { GarantiaSelo, SituacaoSelo, StatusSelo } from "@/components/equipamentos/selos";
import { DIAS_AVISO_GARANTIA } from "@/lib/equipamento-garantia";
import { urlQrDoEquipamento } from "@/lib/equipamento/qr";
import type { FiltrosListagem, OrdemListagem } from "@/lib/equipamento-listagem";
import { FILTROS_SITUACAO, ROTULO_FILTRO_SITUACAO } from "@/lib/equipamento/situacao-filtro";
import { DIAS_FORA_DA_FAIXA } from "@/lib/checklist/faixas";
import type { SituacaoEquipamento } from "@/lib/relatorio-os/situacao";
import { BarraCartoes } from "@/components/listagem/barra-cartoes";
import { useListagemUrl } from "@/components/listagem/use-listagem-url";
import { AlternarVisao, CampoBusca, sugerirPorUrl, Paginacao, SelectFiltro } from "@/components/listagem/listagem-ui";
import { TabelaPro, type ColunaPro } from "@/components/listagem/tabela-pro";
import { PLANILHA } from "@/lib/planilha";
import { GavetaImportacao } from "@/components/importacao/gaveta-importacao";
import { BotaoNovo, CabecalhoLista, MaisAcoes, type AcaoLista } from "@/components/listagem/cabecalho-lista";
import { AcaoVazio } from "@/components/listagem/acao-vazio";
import { BarraDaLista, BotaoFiltros, ContadoresLista, FiltrosAplicados, type Contador } from "@/components/listagem/filtros-lista";
import { FiltroBusca, type FiltroDef } from "@/components/listagem/barra-filtros";
import { TAMANHO_OPERACIONAL } from "@/lib/listagem";

export type EquipLinha = {
  id: string;
  nome: string; temNome: boolean; marca: string; modelo: string;
  numeroSerie: string | null; patrimonio: string | null;
  tipo: string; tipoLabel: string; capacidade: string | null;
  setor: string | null; ambiente: string | null;
  garantiaAte: string | null; ativo: boolean; qrcodeId: string | null;
  /** Colunas opcionais do Field (Colunas › Início da garantia, Criado em) */
  garantiaInicio?: string | null; criadoEm?: string;
  foto: string | null;
  clienteId: string; cliente: string; unidadeId: string; unidade: string;
  ultimoAtendimento: string | null;
  /** Situação atual Parado ou Atenção (lib/equipamento/situacao-atual); nulo = Normal ou sem situação */
  situacao: SituacaoEquipamento | null;
};

interface Props {
  itens: EquipLinha[];
  total: number;
  filtros: FiltrosListagem;
  opcoes: { clientes: OpcaoBusca[]; unidades: OpcaoBusca[]; setores: string[]; fluidos: string[]; tipos: OpcaoBusca[] };
  resumo: { ativos: number; vencendo: number; vencidas: number; semQr: number; parados: number; emAtencao: number };
  /** A empresa usa a situação do equipamento (desligada no app e sem nenhuma gravada: filtro e atalhos somem) */
  usaSituacao: boolean;
}

/** "Novo equipamento" leva o filtro da lista: o local (que traz o cliente) ou, sem local, o cliente. */
export function hrefNovoEquipamento(f: { cliente?: string | null; unidade?: string | null }): string {
  if (f.unidade) return `/equipamentos/novo?unidadeId=${encodeURIComponent(f.unidade)}`;
  if (f.cliente) return `/equipamentos/novo?clienteId=${encodeURIComponent(f.cliente)}`;
  return "/equipamentos/novo";
}

function haQuanto(iso: string | null) {
  if (!iso) return null;
  const dias = Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000);
  if (dias <= 0) return "hoje";
  if (dias < 30) return `há ${dias} d`;
  if (dias < 365) return `há ${Math.floor(dias / 30)} mês${Math.floor(dias / 30) > 1 ? "es" : ""}`;
  const anos = Math.floor(dias / 365);
  return `há ${anos} ano${anos > 1 ? "s" : ""}`;
}

/** "S/N … · TAG …" (o que houver). */
function identificadores(e: Pick<EquipLinha, "numeroSerie" | "patrimonio">) {
  return [e.numeroSerie && `S/N ${e.numeroSerie}`, e.patrimonio && `TAG ${e.patrimonio}`].filter(Boolean).join(" · ");
}

/** "Recepção · 2º andar" — ambiente primeiro, setor como complemento. */
function ambienteTexto(e: Pick<EquipLinha, "setor" | "ambiente">): string | null {
  const a = ambienteEquipamento(e);
  return a.principal ? [a.principal, a.complemento].filter(Boolean).join(" · ") : null;
}

export function EquipamentosListaClient({ itens, total, filtros: f, opcoes, resumo, usaSituacao }: Props) {
  const massa = useAcoesMassaDisponiveis("equipamentos");
  const { pode } = usePermissoes();
  // Campo-ponte: sem o módulo QR Codes somem o atalho "Sem QR", o filtro de QR e o botão da linha
  const temQr = useModulos().tem("qrcodes");
  const temManuais = useModulos().tem("frivoIa");
  const podeCriar = pode("equipamentos", "criar");
  const podeEditar = pode("equipamentos", "editar");
  // URL = fonte da verdade; filtros salvos e visão lista/cards (mesmo hook da listagem de Veículos)
  const { visao, trocarVisao, busca, setBusca, navegar, limpar, pendente } = useListagemUrl({ chave: "equipamentos", qAtual: f.q, rota: "/equipamentos" });
  const roteador = useRouter();
  const sugerir = useMemo(() => sugerirPorUrl("/api/listas/sugestoes?lista=equipamentos"), []);
  const [importando, setImportando] = useState(false);

  function ordenar(k: OrdemListagem) {
    const dir = f.ordem === k ? (f.dir === "asc" ? "desc" : "asc") : (k === "ultimo" ? "desc" : "asc");
    navegar({ ordem: k === "nome" ? null : k, dir: dir === "asc" ? null : "desc" });
  }

  const filtros = filtrosEquipamentos({ f, opcoes, navegar, usaSituacao, temQr });
  const filtrosAtivos = !!f.q || filtros.some((d) => d.params.some((k) => valorNaUrl(f, k)));

  // Os atalhos do parque (só os que têm contagem; Ativos sempre). Ativos volta ao padrão: ativos, sem atalho
  const contadores: Contador[] = [
    {
      id: "ativos", rotulo: "Ativos", valor: resumo.ativos, principal: true, icone: CheckCircle2, cor: "text-ok-texto",
      ativo: f.status === "ativo" && !f.garantia && !f.qr && !f.situacao, onClick: () => navegar({ status: null, garantia: null, qr: null, situacao: null }),
    },
    ...(usaSituacao ? [
      { id: "parados", rotulo: "Parados", valor: resumo.parados, icone: PowerOff, cor: "text-atrasado", ativo: f.situacao === "parado", onClick: () => navegar({ situacao: f.situacao === "parado" ? null : "parado" }) },
      { id: "atencao", rotulo: "Em atenção", valor: resumo.emAtencao, icone: AlertTriangle, cor: "text-atencao-texto", ativo: f.situacao === "atencao", onClick: () => navegar({ situacao: f.situacao === "atencao" ? null : "atencao" }) },
    ] : []),
    { id: "vencendo", rotulo: "Garantia vencendo", valor: resumo.vencendo, icone: ShieldAlert, cor: "text-atencao-texto", ativo: f.garantia === "vencendo", onClick: () => navegar({ garantia: f.garantia === "vencendo" ? null : "vencendo" }) },
    { id: "vencidas", rotulo: "Garantia vencida", valor: resumo.vencidas, icone: ShieldX, cor: "text-atrasado", ativo: f.garantia === "vencida", onClick: () => navegar({ garantia: f.garantia === "vencida" ? null : "vencida" }) },
    ...(temQr ? [{ id: "semqr", rotulo: "Sem QR", valor: resumo.semQr, icone: QrCode, cor: "text-ink-muted", ativo: f.qr === "sem", onClick: () => navegar({ qr: f.qr === "sem" ? null : "sem" }) }] : []),
  ];
  const contadoresUi = <ContadoresLista contadores={contadores} />;

  // Mais ações: o que antes eram botões soltos no alto (Importar planilha, Exportar para o Excel, QR Codes)
  const maisAcoes: AcaoLista[] = [
    ...(podeCriar ? [{ id: "importar", rotulo: "Importar planilha", icone: FileUp, onClick: () => setImportando(true), dados: { "data-importar": "equipamentos" } } satisfies AcaoLista] : []),
    ...(pode("equipamentos", "visualizar") ? [{ id: "exportar", rotulo: "Exportar para o Excel", icone: Sheet, href: "/api/importacao/equipamentos/exportar", download: true, dados: { "data-exportar-equipamentos": "" } } satisfies AcaoLista] : []),
    // Frivo IA › manuais: o PDF do manual ou a tabela de códigos por marca e modelo (o técnico consulta no app)
    ...(temManuais ? [{ id: "manuais", rotulo: "Manuais", icone: BookOpen, href: "/equipamentos/manuais", dados: { "data-ir-manuais": "" } } satisfies AcaoLista] : []),
    ...(temQr && pode("qrcodes", "visualizar") ? [{ id: "qrcodes", rotulo: "QR Codes", icone: QrCode, href: "/qrcodes", separar: true, dados: { "data-ir-qrcodes": "" } } satisfies AcaoLista] : []),
  ];

  return (
    <div className="space-y-3">
      <CabecalhoLista
        titulo="Equipamentos" total={total} carregando={pendente}
        busca={<CampoBusca valor={busca} onChange={setBusca} carregando={pendente} sugerir={sugerir} onEscolher={(s) => s.href && roteador.push(s.href)} placeholder="Pesquisar equipamentos" rotulo="Pesquisar nome, modelo, marca, nº série, TAG, cliente, setor" />}
        filtros={<BotaoFiltros tela="equipamentos" filtros={filtros} navegar={navegar} />}
        maisAcoes={<MaisAcoes acoes={maisAcoes} />}
        novo={podeCriar ? (
          <BotaoNovo
            rotulo="Novo equipamento" href={hrefNovoEquipamento(f)} dados={{ "data-novo-equipamento": "" }}
            opcoes={[{ id: "por-foto", rotulo: "Por foto da etiqueta", icone: Camera, href: "/equipamentos/novo/foto", dados: { "data-novo-por-foto": "" } }]}
          />
        ) : null}
      />
      {podeCriar && <GavetaImportacao entidade="equipamentos" aberto={importando} onFechar={() => setImportando(false)} onConcluido={() => roteador.refresh()} />}

      <FiltrosAplicados filtros={filtros} navegar={navegar} onLimpar={limpar} />

      {/* ── Resultados ── */}
      <div className={cn("transition-opacity", pendente && "opacity-60")}>
        {itens.length === 0 ? (
          <div className="bg-white border border-surface-border rounded-card overflow-hidden">
            <BarraDaLista esquerda={contadoresUi} />
            <div className="text-center py-16">
              <Thermometer className="w-10 h-10 text-ink-subtle mx-auto mb-3" />
              <p className="text-ink font-medium">{filtrosAtivos ? "Nenhum equipamento encontrado" : "Nenhum equipamento cadastrado"}</p>
              {filtrosAtivos && <button onClick={limpar} className="mt-4 text-sm font-medium text-primary-600 hover:text-primary-700">Limpar filtros</button>}
              {!filtrosAtivos && podeCriar && <div className="mt-3"><AcaoVazio rotulo="Novo equipamento" href={hrefNovoEquipamento(f)} /></div>}
            </div>
          </div>
        ) : (
          <>
            {/* Celular: lista compacta (sempre) */}
            <div className="md:hidden bg-white border border-surface-border rounded-card overflow-hidden">
              <BarraDaLista esquerda={contadoresUi} />
              <BarraCartoes colunas={[...(massa ? [{ id: "sel", titulo: "Selecionar a página", cabecalho: <CheckboxPagina /> }] : []), ...COLUNAS]}
                ordenacao={{ ativa: f.ordem, dir: f.dir, onOrdenar: (k) => ordenar(k as OrdemListagem) }} />
              <div className="divide-y divide-surface-border">
                {itens.map((e) => (
                  <div key={e.id} className="flex items-stretch">
                    {massa && <div className="pl-3 pt-4"><CheckboxLinha id={e.id} rotulo={descricaoEquipamento(e)} /></div>}
                    <div className="min-w-0 flex-1"><LinhaMobile e={e} avisoDias={f.avisoGarantiaDias} /></div>
                  </div>
                ))}
              </div>
            </div>
            {/* Desktop: tabela densa (padrão) ou cards; os contadores e a troca lista/cartões na faixa de cima */}
            <div className="hidden md:block">
              {visao === "lista"
                ? <Tabela itens={itens} f={f} onOrdenar={ordenar} onFiltrar={navegar} podeEditar={podeEditar} massa={massa}
                    barra={contadoresUi} barraDireita={<AlternarVisao visao={visao} onTrocar={trocarVisao} />} />
                : (
                  <div className="space-y-3">
                    <div className="bg-white border border-surface-border rounded-card overflow-hidden">
                      <BarraDaLista esquerda={contadoresUi} direita={<AlternarVisao visao={visao} onTrocar={trocarVisao} />} className="border-b-0" />
                    </div>
                    <Cards itens={itens} massa={massa} avisoDias={f.avisoGarantiaDias} />
                  </div>
                )}
            </div>
          </>
        )}
      </div>

      {/* ── Paginação ── */}
      <Paginacao total={total} pagina={f.pagina} porPagina={f.porPagina} onNavegar={navegar} estilo="field" padrao={TAMANHO_OPERACIONAL} />
    </div>
  );
}

/** O valor de um parâmetro de filtro, como a lista o leu (a contagem de "Limpar filtros" na lista vazia) */
function valorNaUrl(f: FiltrosListagem, param: string): boolean {
  switch (param) {
    case "cliente": return !!f.cliente;
    case "unidade": return !!f.unidade;
    case "setor": return !!f.setor;
    case "tipos": return f.tipos.length > 0;
    case "status": return f.status !== "ativo";
    case "situacao": return !!f.situacao;
    case "garantia": return !!f.garantia;
    case "semExterna": return f.semExterna;
    case "etiqueta": return f.etiquetaAConfirmar;
    case "qr": return !!f.qr;
    case "fluido": return !!f.fluido;
    case "medicao": return f.medicaoFora;
    default: return false;
  }
}

const ROTULO_STATUS: Record<string, string> = { inativo: "Inativos", todos: "Todos" };
const ROTULO_QR: Record<string, string> = { com: "Com QR", sem: "Sem QR" };

/**
 * Os filtros do painel Filtros (os mesmos parâmetros da URL de antes). A unidade só aparece depois do cliente; o
 * status padrão (ativos) não conta como filtro: o contador Ativos já diz isso.
 */
function filtrosEquipamentos({ f, opcoes, navegar, usaSituacao, temQr }: {
  f: FiltrosListagem; opcoes: Props["opcoes"]; navegar: (m: Record<string, string | null>) => void; usaSituacao: boolean; temQr: boolean;
}): FiltroDef[] {
  const garantias = [
    { value: "vigente", label: "Em garantia" }, { value: "vencendo", label: `Vencendo (≤${f.avisoGarantiaDias ?? DIAS_AVISO_GARANTIA}d)` },
    { value: "vencida", label: "Vencida" }, { value: "sem", label: "Sem garantia" },
  ];
  const cadastro = [{ value: "semExterna", label: "Sem unidade externa" }, { value: "etiqueta", label: "Falta nº de série, marca ou modelo" }];
  const valorCadastro = f.semExterna ? "semExterna" : f.etiquetaAConfirmar ? "etiqueta" : "";
  const rotuloDe = (ops: OpcaoBusca[], v: string) => ops.find((o) => o.value === v)?.label ?? v;
  const largo = "w-full max-w-none";
  return [
    {
      id: "cliente", label: "Cliente", params: ["cliente"],
      etiqueta: () => `Cliente: ${rotuloDe(opcoes.clientes, f.cliente)}`,
      render: () => (
        <FiltroBusca valor={f.cliente} onChange={(v) => navegar({ cliente: v || null, unidade: null, setor: null })} opcoes={opcoes.clientes} rotulo="Cliente" vazio="Todos os clientes" param="cliente" />
      ),
    },
    // A unidade depende do cliente: o filtro só aparece depois de escolher um
    ...(f.cliente || f.unidade ? [{
      id: "unidade", label: "Local", params: ["unidade"],
      etiqueta: () => `Unidade: ${rotuloDe(opcoes.unidades, f.unidade)}`,
      render: () => (
        <FiltroBusca valor={f.unidade} onChange={(v) => navegar({ unidade: v || null, setor: null })} opcoes={opcoes.unidades} rotulo="Local" vazio="Todos os locais" param="unidade" />
      ),
    } satisfies FiltroDef] : []),
    {
      id: "setor", label: "Setor", params: ["setor"], etiqueta: () => `Setor: ${f.setor}`,
      render: () => <SelectFiltro valor={f.setor} onChange={(v) => navegar({ setor: v || null })} vazio="Todos os setores" rotulo="Setor" className={largo} opcoes={opcoes.setores.map((x) => ({ value: x, label: x }))} />,
    },
    {
      id: "tipos", label: "Tipo", params: ["tipos"],
      etiqueta: () => `Tipo: ${f.tipos.map((t) => rotuloDe(opcoes.tipos, t)).join(", ")}`,
      render: () => (
        <div className="grid grid-cols-1 gap-0.5 max-h-64 overflow-y-auto" data-multiselect="Tipo">
          {opcoes.tipos.map((o) => (
            <label key={o.value} className="flex items-center gap-2 px-1 py-1 rounded hover:bg-surface-alt cursor-pointer text-sm">
              <input type="checkbox" className="accent-primary-600" checked={f.tipos.includes(o.value)}
                onChange={() => navegar({ tipos: (f.tipos.includes(o.value) ? f.tipos.filter((t) => t !== o.value) : [...f.tipos, o.value]).join(",") || null })} />
              <TipoIcone tipo={o.value} tamanho="sm" className="w-6 h-6" />
              <span className="truncate">{o.label}</span>
            </label>
          ))}
        </div>
      ),
    },
    {
      id: "status", label: "Status", params: ["status"], etiqueta: () => `Status: ${ROTULO_STATUS[f.status] ?? f.status}`,
      render: () => (
        <SelectFiltro valor={f.status === "ativo" ? "" : f.status} onChange={(v) => navegar({ status: v || null })} vazio="Ativos" rotulo="Status" className={largo}
          opcoes={[{ value: "inativo", label: "Inativos" }, { value: "todos", label: "Todos" }]} />
      ),
    },
    // Situação atual: a do último atendimento (lib/equipamento/situacao-atual)
    ...(usaSituacao || f.situacao ? [{
      id: "situacao", label: "Situação", params: ["situacao"],
      etiqueta: () => `Situação: ${f.situacao ? ROTULO_FILTRO_SITUACAO[f.situacao] : ""}`,
      render: () => (
        <SelectFiltro valor={f.situacao} onChange={(v) => navegar({ situacao: v || null })} vazio="Situação: todas" rotulo="Situação" className={largo}
          opcoes={FILTROS_SITUACAO.map((x) => ({ value: x, label: ROTULO_FILTRO_SITUACAO[x] }))} />
      ),
    } satisfies FiltroDef] : []),
    {
      id: "garantia", label: "Garantia", params: ["garantia"], etiqueta: () => `Garantia: ${rotuloDe(garantias, f.garantia)}`,
      render: () => <SelectFiltro valor={f.garantia} onChange={(v) => navegar({ garantia: v || null })} vazio="Todas" rotulo="Garantia" className={largo} opcoes={garantias} />,
    },
    // A24/A30: o que falta conferir no cadastro (a interna sem a externa; série, marca ou modelo a confirmar)
    {
      id: "cadastro", label: "Cadastro", params: ["semExterna", "etiqueta"], etiqueta: () => `Cadastro: ${rotuloDe(cadastro, valorCadastro)}`,
      render: () => (
        <SelectFiltro valor={valorCadastro} rotulo="Cadastro" className={largo} vazio="Todos" opcoes={cadastro}
          onChange={(v) => navegar({ semExterna: v === "semExterna" ? "1" : null, etiqueta: v === "etiqueta" ? "1" : null })} />
      ),
    },
    ...(temQr ? [{
      id: "qr", label: "QR Code", params: ["qr"], etiqueta: () => `QR: ${ROTULO_QR[f.qr] ?? f.qr}`,
      render: () => <SelectFiltro valor={f.qr} onChange={(v) => navegar({ qr: v || null })} vazio="Todos" rotulo="QR Code" className={largo} opcoes={[{ value: "com", label: "Com QR" }, { value: "sem", label: "Sem QR" }]} />,
    } satisfies FiltroDef] : []),
    {
      id: "fluido", label: "Fluido", params: ["fluido"], etiqueta: () => `Fluido: ${f.fluido}`,
      render: () => <SelectFiltro valor={f.fluido} onChange={(v) => navegar({ fluido: v || null })} vazio="Todos" rotulo="Fluido" className={largo} opcoes={opcoes.fluidos.map((x) => ({ value: x, label: x }))} />,
    },
    // DSH-02: o destino do indicador "Fora do esperado" do Painel (o mesmo número)
    {
      id: "medicao", label: "Medição", params: ["medicao"], etiqueta: () => "Medição fora do esperado",
      render: () => (
        <SelectFiltro valor={f.medicaoFora ? "fora" : ""} onChange={(v) => navegar({ medicao: v || null })} vazio="Todas" rotulo="Medição" className={largo}
          opcoes={[{ value: "fora", label: `Fora do esperado (${f.foraDaFaixaDias ?? DIAS_FORA_DA_FAIXA} dias)` }]} />
      ),
    },
  ];
}

/* ───────── Tabela (desktop), no padrão de lista ───────── */
// As larguras somam o que cabe num notebook (1440px com o menu aberto) sem rolar de lado: o status não
// tem coluna (o inativo leva o selo ao lado do nome) e cliente e unidade dividem uma.
const COLUNAS: ColunaPro[] = [
  { id: "equipamento", titulo: "Equipamento", ordenar: "tipo", obrigatoria: true, minimo: 200 },
  { id: "identificacao", titulo: "Identificação", largura: 170, classe: "truncate", ordenar: "nome" },
  { id: "ambiente", titulo: "Ambiente", largura: 140, classe: "truncate", ordenar: "ambiente" },
  { id: "local", titulo: "Cliente e local", largura: 198, ordenar: "cliente" },
  { id: "garantia", titulo: "Garantia", largura: 108, ordenar: "garantia" },
  { id: "ultimo", titulo: "Últ. atend.", largura: 112, ordenar: "ultimo" },
  // As colunas do Field que o Frivo mostra sob pedido (Colunas): escondidas por padrão
  { id: "serie", titulo: "Número de série", largura: 140, classe: "truncate", ordenar: "serie", oculta: true },
  { id: "modelo", titulo: "Modelo", largura: 150, classe: "truncate", ordenar: "modelo", oculta: true },
  { id: "tipo", titulo: "Tipo", largura: 130, classe: "truncate", oculta: true },
  { id: "situacao", titulo: "Situação", largura: 104, ordenar: "situacao", oculta: true },
  { id: "garantiaInicio", titulo: "Início da garantia", largura: 130, ordenar: "garantiaInicio", oculta: true },
  { id: "criadoEm", titulo: "Criado em", largura: 124, ordenar: "criadoEm", oculta: true },
  // 4 ícones de 28px + respiro: abaixo disso a célula estoura e a tabela ganha rolagem lateral
  { id: "acoes", titulo: "Editar", fixa: true, largura: 84, alinhar: "direita", classe: "py-0.5" },
];

function Tabela({
  itens, f, onOrdenar, onFiltrar, podeEditar, massa, barra, barraDireita,
}: {
  itens: EquipLinha[]; f: FiltrosListagem; onOrdenar: (k: OrdemListagem) => void;
  onFiltrar: (m: Record<string, string | null>) => void; podeEditar: boolean; massa: boolean;
  barra?: ReactNode; barraDireita?: ReactNode;
}) {
  const filtro = "block max-w-full truncate text-left hover:text-primary-600";
  return (
    <TabelaPro
      tela="equipamentos" className="bg-white border border-surface-border rounded-card overflow-hidden" atributos={{ "data-tabela-equipamentos": true }}
      ordenacao={{ ativa: f.ordem, dir: f.dir, onOrdenar: (k) => onOrdenar(k as OrdemListagem) }}
      barra={barra} barraDireita={barraDireita}
      colunas={[
        ...(massa ? [{ id: "sel", titulo: "Selecionar a página", fixa: true, largura: 36, cabecalho: <CheckboxPagina />, classe: "pl-3" }] : []),
        ...COLUNAS,
      ]}
      linhas={itens.map((e) => {
        const detalhe = [e.temNome ? e.nome : null, fabricanteModelo(e), identificadores(e) || null].filter(Boolean).join(" · ");
        const a = ambienteEquipamento(e);
        const ambiente = a.principal ? [a.principal, a.complemento].filter(Boolean).join(" · ") : null;
        return {
          id: e.id, atributos: { "data-equipamento": e.id }, classe: e.ativo ? undefined : "opacity-60", href: `/equipamentos/${e.id}`,
          titulos: { equipamento: descricaoEquipamento(e), identificacao: detalhe || undefined, ambiente: ambiente ?? undefined },
          celulas: {
            sel: massa ? <CheckboxLinha id={e.id} rotulo={descricaoEquipamento(e)} /> : null,
            equipamento: (
              <span className="flex items-center gap-2 min-w-0">
                <Link prefetch={false} href={`/equipamentos/${e.id}`} className="flex items-center gap-2 min-w-0 hover:text-primary-600">
                  <Miniatura e={e} pequena />
                  <span data-descricao className={cn(PLANILHA.nome, "truncate")}>{descricaoEquipamento(e)}</span>
                </Link>
                <SituacaoSelo situacao={e.situacao} className="shrink-0" />
                {!e.ativo && <StatusSelo ativo={false} className="shrink-0" />}
              </span>
            ),
            identificacao: detalhe ? <span className={PLANILHA.apagado}>{detalhe}</span> : <span className="text-ink-subtle">—</span>,
            ambiente: ambiente
              ? <button type="button" data-ambiente onClick={() => onFiltrar({ cliente: e.clienteId, unidade: e.unidadeId, setor: e.setor ?? null })} className={cn(filtro, "text-ink")} title={`Filtrar por ${ambiente}`}>{ambiente}</button>
              : <span className="text-ink-subtle">Não informado</span>,
            local: (
              <span className="flex items-center gap-1 min-w-0">
                <button type="button" onClick={() => onFiltrar({ cliente: e.clienteId, unidade: null, setor: null })} className={cn(filtro, "text-ink shrink min-w-0")} title={`Filtrar por ${e.cliente}`}>{e.cliente}</button>
                <span className="text-ink-subtle shrink-0" aria-hidden>·</span>
                <button type="button" onClick={() => onFiltrar({ cliente: e.clienteId, unidade: e.unidadeId, setor: null })} className={cn(filtro, PLANILHA.apagado, "shrink min-w-0")} title={`Filtrar por ${e.unidade}`}>{e.unidade}</button>
              </span>
            ),
            garantia: <GarantiaSelo fim={e.garantiaAte} compacto avisoDias={f.avisoGarantiaDias} />,
            ultimo: e.ultimoAtendimento
              ? <span className={PLANILHA.data} title={haQuanto(e.ultimoAtendimento) ?? undefined}>{formatarData(e.ultimoAtendimento)}</span>
              : <span className="text-ink-subtle">—</span>,
            serie: e.numeroSerie ? <span className={PLANILHA.apagado} title={e.numeroSerie}>{e.numeroSerie}</span> : <span className="text-ink-subtle">—</span>,
            modelo: e.modelo ? <span className="text-ink" title={e.modelo}>{e.modelo}</span> : <span className="text-ink-subtle">—</span>,
            // Uma situação por equipamento: a última registrada em campo (Parado, Atenção) ou Ativo e Inativo
            situacao: e.ativo && (e.situacao === "PARADO" || e.situacao === "COM_RESTRICAO") ? <SituacaoSelo situacao={e.situacao} /> : <StatusSelo ativo={e.ativo} />,
            tipo: e.tipoLabel || <span className="text-ink-subtle">—</span>,
            garantiaInicio: e.garantiaInicio ? <span className={PLANILHA.data}>{formatarData(e.garantiaInicio)}</span> : <span className="text-ink-subtle">—</span>,
            criadoEm: e.criadoEm ? <span className={PLANILHA.data}>{formatarData(e.criadoEm)}</span> : <span className="text-ink-subtle">—</span>,
            acoes: <AcoesLinha e={e} podeEditar={podeEditar} />,
          },
        };
      })}
    />
  );
}

function AcoesLinha({ e, podeEditar }: { e: EquipLinha; podeEditar: boolean }) {
  // Campo-ponte: o atalho do QR na linha só existe para quem usa o módulo QR Codes
  const temQr = useModulos().tem("qrcodes");
  const btn = "p-1.5 rounded text-ink-muted hover:text-primary-600 hover:bg-primary-50";
  const alvo = descricaoEquipamento(e);
  // Salvar a edição volta para esta lista como estava, com busca e filtros (?de=)
  const caminho = usePathname();
  const sp = useSearchParams();
  const de = encodeURIComponent(sp.toString() ? `${caminho}?${sp.toString()}` : caminho);
  return (
    <span className="inline-flex items-center justify-end gap-0.5" data-acoes-equipamento={e.id}>
      {/* Como no Field, a linha tem o Editar. Ver ficha, Inativar e Reativar ficam no equipamento aberto.
          Só no Frivo: o atalho do QR (módulo QR Codes). Quem só visualiza vê o "Ver ficha" no lugar do lápis. */}
      {podeEditar ? (
        <>
          {temQr && (
          <Link prefetch={false}
            href={urlQrDoEquipamento(e.id)} data-qr-equipamento
            title={e.qrcodeId ? "QR Code vinculado" : "Gerar ou vincular QR Code"} aria-label={`QR Code de ${alvo}`}
            className={cn(btn, e.qrcodeId && "text-ok-texto")}
          >
            <QrCode className="w-4 h-4" aria-hidden />
          </Link>
          )}
          <Link prefetch={false} href={`/equipamentos/${e.id}/editar?de=${de}`} title="Editar" aria-label={`Editar ${alvo}`} className={btn} data-editar-equipamento><Pencil className="w-4 h-4" aria-hidden /></Link>
        </>
      ) : (
        <Link prefetch={false} href={`/equipamentos/${e.id}`} title="Ver ficha" aria-label={`Ver a ficha de ${alvo}`} className={btn}><Eye className="w-4 h-4" aria-hidden /></Link>
      )}
    </span>
  );
}

/* ───────── Celular ───────── */
function LinhaMobile({ e, avisoDias }: { e: EquipLinha; avisoDias?: number }) {
  return (
    <Link prefetch={false} href={`/equipamentos/${e.id}`} className={cn("flex items-start gap-3 p-3 active:bg-surface-alt", !e.ativo && "opacity-60")}>
      <Miniatura e={e} />
      <div className="min-w-0 flex-1">
        <p data-ambiente className="text-[11px] font-semibold uppercase tracking-wide text-primary-700 truncate flex items-center gap-1">
          <MapPin className="w-3 h-3 shrink-0" />{ambienteTexto(e) ?? "Ambiente não informado"}
        </p>
        <div className="flex items-start justify-between gap-2 mt-0.5">
          <p data-descricao className="font-semibold text-ink leading-tight truncate">{descricaoEquipamento(e)}</p>
          <ChevronRight className="w-4 h-4 text-ink-subtle shrink-0 mt-0.5" />
        </div>
        <p className="text-xs text-ink-muted truncate mt-0.5">{[e.temNome ? e.nome : null, fabricanteModelo(e), e.patrimonio ? (/^tag\b/i.test(e.patrimonio) ? e.patrimonio : `TAG ${e.patrimonio}`) : null].filter(Boolean).join(" · ")}</p>
        <p className="text-xs text-ink-subtle truncate">{e.cliente} › {e.unidade}</p>
        <div className="flex items-center gap-1.5 flex-wrap mt-1.5">
          <SituacaoSelo situacao={e.situacao} />
          {e.garantiaAte && <GarantiaSelo fim={e.garantiaAte} compacto avisoDias={avisoDias} />}
          {!e.ativo && <StatusSelo ativo={false} />}
          {e.ultimoAtendimento && (
            <span className="inline-flex items-center gap-1 text-[11px] text-ink-muted"><CalendarCheck className="w-3 h-3" />{formatarData(e.ultimoAtendimento)}</span>
          )}
        </div>
      </div>
    </Link>
  );
}

/* ───────── Cards (desktop, alternativo) ───────── */
function Cards({ itens, massa, avisoDias }: { itens: EquipLinha[]; massa: boolean; avisoDias?: number }) {
  return (
    <div className="grid grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4 gap-4">
      {itens.map((e) => (
        <div key={e.id} className="relative">
        {massa && <CheckboxLinha id={e.id} rotulo={descricaoEquipamento(e)} className="absolute top-2 left-2 z-10 bg-white rounded p-1.5 m-0 shadow-sm" />}
        <Link prefetch={false} href={`/equipamentos/${e.id}`} className={cn("block h-full group bg-white border border-surface-border rounded-card overflow-hidden hover:shadow-md hover:border-primary-300 transition-all", !e.ativo && "opacity-60")}>
          <div className="aspect-[16/9] bg-surface-alt overflow-hidden">
            {e.foto
              // eslint-disable-next-line @next/next/no-img-element
              ? <img src={e.foto} alt={e.nome} loading="lazy" className="w-full h-full object-cover group-hover:scale-105 transition-transform" />
              : <TipoIcone tipo={e.tipo} tamanho="xl" className="rounded-none" />}
          </div>
          <div className="p-3.5 space-y-2">
            <div>
              <p data-ambiente className="text-[11px] font-semibold uppercase tracking-wide text-primary-700 truncate flex items-center gap-1">
                <MapPin className="w-3 h-3 shrink-0" />{ambienteTexto(e) ?? "Ambiente não informado"}
              </p>
              <h3 data-descricao className="font-semibold text-ink leading-tight truncate group-hover:text-primary-600 mt-0.5">{descricaoEquipamento(e)}</h3>
              <p className="text-xs text-ink-muted truncate">{[e.temNome ? e.nome : null, fabricanteModelo(e)].filter(Boolean).join(" · ")}</p>
            </div>
            <div className="flex items-center gap-1.5 flex-wrap">
              <SituacaoSelo situacao={e.situacao} />
              <GarantiaSelo fim={e.garantiaAte} compacto avisoDias={avisoDias} />
              <StatusSelo ativo={e.ativo} />
            </div>
            <p className="text-xs text-ink-muted truncate flex items-center gap-1.5 pt-2 border-t border-surface-border/70">
              <Building2 className="w-3.5 h-3.5 shrink-0" /> {e.cliente} › {e.unidade}
            </p>
          </div>
        </Link>
        </div>
      ))}
    </div>
  );
}

/* ───────── Peças ───────── */
function Miniatura({ e, pequena }: { e: EquipLinha; pequena?: boolean }) {
  if (!e.foto) return <TipoIcone tipo={e.tipo} tamanho={pequena ? "sm" : "md"} className={pequena ? "w-7 h-7 shrink-0" : undefined} />;
  const lado = pequena ? 28 : 48;
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={e.foto} alt="" loading="lazy" decoding="async" width={lado} height={lado} className={cn("object-cover border border-surface-border shrink-0 bg-surface-alt", pequena ? "w-7 h-7 rounded-md" : "w-12 h-12 rounded-lg")} />
  );
}
