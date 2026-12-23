"use client";

import { CheckboxLinha, CheckboxPagina, useAcoesMassaDisponiveis, useIdsMarcados } from "@/components/acoes-massa/selecao";
import { useMemo, useState, type ReactNode } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  CheckCircle2, ChevronRight, ClipboardCheck, ClipboardX, Eye, FileUp, FileWarning, FileX, Fuel, Pencil, QrCode,
  Sheet, Truck, UserCog, Users, Wrench, Ban,
} from "lucide-react";
import { cn, formatarData } from "@/lib/utils";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import { BarraCartoes } from "@/components/listagem/barra-cartoes";
import { useListagemUrl } from "@/components/listagem/use-listagem-url";
import { AlternarVisao, CampoBusca, sugerirPorUrl, Paginacao, SelectFiltro, type Opcao } from "@/components/listagem/listagem-ui";
import { AcaoVazio } from "@/components/listagem/acao-vazio";
import { BOTAO_SECUNDARIO, BotaoNovo, CabecalhoLista, MaisAcoes, type AcaoLista } from "@/components/listagem/cabecalho-lista";
import { BarraDaLista, BotaoFiltros, ContadoresLista, FiltrosAplicados, type Contador } from "@/components/listagem/filtros-lista";
import type { FiltroDef } from "@/components/listagem/barra-filtros";
import { TabelaPro, type ColunaPro } from "@/components/listagem/tabela-pro";
import { PLANILHA } from "@/lib/planilha";
import { ChecklistSelo, DocumentoSelo, RevisaoSelo, VeiculoStatusSelo } from "@/components/veiculos/selos";
import type { FiltrosVeiculos, OrdemVeiculos } from "@/lib/veiculo-listagem";
import { VEICULO_AVISO_DIAS_PADRAO } from "@/lib/veiculos/despesas";
import { GavetaImportacao } from "@/components/importacao/gaveta-importacao";
import { PERMISSOES_EXPORTACAO } from "@/lib/importacao/permissoes-exportacao";
import { TAMANHO_OPERACIONAL } from "@/lib/listagem";

export type VeiculoLinha = {
  id: string;
  placa: string; marca: string | null; modelo: string;
  ano: string | null; anoModelo: string | null; combustivel: string | null; cor: string | null;
  renavam: string | null; criadoEm: string;
  tipo: string; tipoLabel: string; status: string; km: number | null;
  foto: string | null;
  responsavel: string | null; equipe: { nome: string; cor: string } | null;
  documento: { situacao: "vencido" | "vencendo"; nome: string; data: string } | null;
  revisao: { situacao: "vencida" | "proxima"; data: string | null; km: number | null } | null;
  checklistHoje: string | null;
};

interface Props {
  itens: VeiculoLinha[];
  total: number;
  filtros: FiltrosVeiculos;
  tipos: Opcao[];
  resumo: {
    ativos: number; disponiveis: number; manutencao: number; inativos: number;
    docVencido: number; docVencendo: number; revisaoVencida: number; revisaoProxima: number;
    /** null = a empresa não usa checklist (sem modelo ativo): o indicador não aparece */
    semChecklist: number | null;
    /** Os dias de aviso da empresa (Configurações; padrão 30) */
    diasAviso?: number;
  };
}

/** "2022/2023" (fabricação/modelo) ou só um deles. */
function anoTexto(v: Pick<VeiculoLinha, "ano" | "anoModelo">) {
  if (v.ano && v.anoModelo && v.ano !== v.anoModelo) return `${v.ano}/${v.anoModelo}`;
  return v.ano ?? v.anoModelo ?? null;
}
const marcaModelo = (v: Pick<VeiculoLinha, "marca" | "modelo">) => [v.marca, v.modelo].filter(Boolean).join(" ");
/** "2022/2023 · Flex · Carro" */
const detalhes = (v: VeiculoLinha) => [anoTexto(v), v.combustivel, v.tipoLabel].filter(Boolean).join(" · ");

export function VeiculosListaClient({ itens, total, filtros: f, tipos, resumo }: Props) {
  const massa = useAcoesMassaDisponiveis("veiculos");
  const { pode } = usePermissoes();
  const podeGerenciar = pode("veiculos", "gerenciar");
  const podeChecklist = pode("veiculos", "checklist");
  // Mesmo hook da listagem de Equipamentos: URL = fonte da verdade, filtro salvo, visão lista/cards
  const { visao, trocarVisao, busca, setBusca, navegar, limpar, pendente } = useListagemUrl({ chave: "veiculos", qAtual: f.q });
  const roteador = useRouter();
  const sugerir = useMemo(() => sugerirPorUrl("/api/listas/sugestoes?lista=veiculos"), []);
  const [importando, setImportando] = useState(false);

  function ordenar(k: OrdemVeiculos) {
    const dir = f.ordem === k ? (f.dir === "asc" ? "desc" : "asc") : "asc";
    navegar({ ordem: k === "placa" ? null : k, dir: dir === "asc" ? null : "desc" });
  }
  const filtrosAtivos = [f.q, f.tipos.length, f.status !== "ativo", f.aviso].filter(Boolean).length;
  const alternarAviso = (a: FiltrosVeiculos["aviso"]) => navegar({ aviso: f.aviso === a ? null : a, ...(f.status === "inativo" ? { status: null } : {}) });
  const filtros = filtrosVeiculos({ f, tipos, navegar, diasAviso: resumo.diasAviso, usaChecklist: resumo.semChecklist != null });

  // Como no Field, "Gerar QR Code" no topo: as etiquetas dos marcados ou, sem nenhum marcado, de todos os da lista filtrada
  const selecionados = useIdsMarcados();
  const sp = useSearchParams();
  const hrefQr = `/veiculos/qrcode?${selecionados.size ? new URLSearchParams({ ids: [...selecionados].join(",") }) : sp?.toString() ?? ""}`;

  // Os indicadores da frota (só os que têm contagem; Frota sempre). Frota volta ao padrão: sem os inativos, sem atalho
  const contadores: Contador[] = [
    { id: "ativos", rotulo: "Frota", valor: resumo.ativos, principal: true, icone: Truck, cor: "text-ink-muted", ativo: f.status === "ativo" && !f.aviso, onClick: () => navegar({ status: null, inativos: null, aviso: null }) },
    { id: "disponiveis", rotulo: "Disponíveis", valor: resumo.disponiveis, icone: CheckCircle2, cor: "text-ok-texto", ativo: f.status === "disponivel", onClick: () => navegar({ status: f.status === "disponivel" ? null : "disponivel", inativos: null, aviso: null }) },
    { id: "manutencao", rotulo: "Em manutenção", valor: resumo.manutencao, icone: Wrench, cor: "text-atencao-texto", ativo: f.status === "manutencao", onClick: () => navegar({ status: f.status === "manutencao" ? null : "manutencao", inativos: null, aviso: null }) },
    { id: "inativos", rotulo: "Inativos", valor: resumo.inativos, icone: Ban, cor: "text-ink-muted", ativo: f.status === "inativo", onClick: () => navegar({ status: f.status === "inativo" ? null : "inativo", inativos: null, aviso: null }) },
    { id: "doc_vencido", rotulo: "Documento vencido", valor: resumo.docVencido, icone: FileX, cor: "text-atrasado", ativo: f.aviso === "doc_vencido" || f.aviso === "documentos", onClick: () => alternarAviso("doc_vencido") },
    { id: "doc_vencendo", rotulo: "Documento vencendo", valor: resumo.docVencendo, icone: FileWarning, cor: "text-atencao-texto", ativo: f.aviso === "doc_vencendo" || f.aviso === "documentos", onClick: () => alternarAviso("doc_vencendo") },
    { id: "revisao_vencida", rotulo: "Revisão vencida", valor: resumo.revisaoVencida, icone: Wrench, cor: "text-atrasado", ativo: f.aviso === "revisao_vencida", onClick: () => alternarAviso("revisao_vencida") },
    { id: "revisao_proxima", rotulo: `Revisão em ${resumo.diasAviso ?? VEICULO_AVISO_DIAS_PADRAO} dias`, valor: resumo.revisaoProxima, icone: Wrench, cor: "text-atencao-texto", ativo: f.aviso === "revisao_proxima", onClick: () => alternarAviso("revisao_proxima") },
    ...(resumo.semChecklist != null ? [{ id: "sem_checklist", rotulo: "Sem checklist", valor: resumo.semChecklist, icone: ClipboardX, cor: "text-ink-muted", ativo: f.aviso === "sem_checklist", onClick: () => alternarAviso("sem_checklist") }] : []),
  ];
  const contadoresUi = <ContadoresLista contadores={contadores} />;
  const alternar = <AlternarVisao visao={visao} onTrocar={trocarVisao} />;

  // Mais ações: Importar planilha (o que antes era o botão solto no alto), para quem gerencia a frota; Exportar para o
  // Excel (VO-05: a planilha da frota já existia no servidor, sem o item na tela), para quem vê a lista
  // A mesma regra da rota da planilha (lib/importacao/servidor › temRequisito): sem requisito, liberado
  const reqExportar = PERMISSOES_EXPORTACAO.veiculos;
  const podeExportar = !reqExportar || reqExportar.some(([m, a]) => pode(m, a));
  const maisAcoes: AcaoLista[] = [
    ...(podeGerenciar ? [{ id: "importar", rotulo: "Importar planilha", icone: FileUp, onClick: () => setImportando(true), dados: { "data-importar": "veiculos" } } satisfies AcaoLista] : []),
    ...(podeExportar ? [{ id: "exportar", rotulo: "Exportar para o Excel", icone: Sheet, href: "/api/importacao/veiculos/exportar", download: true, dados: { "data-exportar-veiculos": "" } } satisfies AcaoLista] : []),
  ];

  return (
    <div className="space-y-3" data-listagem-veiculos>
      <CabecalhoLista
        titulo="Veículos" total={total} carregando={pendente}
        busca={<CampoBusca valor={busca} onChange={setBusca} carregando={pendente} sugerir={sugerir} onEscolher={(s) => s.href && roteador.push(s.href)} rotulo="Pesquisar veículo" placeholder="Pesquisar veículos" />}
        filtros={<BotaoFiltros tela="veiculos" filtros={filtros} navegar={navegar} />}
        maisAcoes={(
          <>
            <Link prefetch={false} href={hrefQr} className={BOTAO_SECUNDARIO} data-qr-veiculos title={selecionados.size ? "Gerar o QR Code dos veículos marcados" : "Gerar o QR Code dos veículos da lista"} aria-label="Gerar QR Code">
              <QrCode className="w-4 h-4" aria-hidden /><span className="hidden lg:inline">Gerar QR Code</span>
            </Link>
            <MaisAcoes acoes={maisAcoes} />
          </>
        )}
        novo={podeGerenciar ? <BotaoNovo rotulo="Novo veículo" href="/veiculos/novo" dados={{ "data-novo-veiculo": "" }} /> : null}
      />
      {podeGerenciar && <GavetaImportacao entidade="veiculos" aberto={importando} onFechar={() => setImportando(false)} onConcluido={() => roteador.refresh()} />}

      <FiltrosAplicados filtros={filtros} navegar={navegar} onLimpar={limpar} />

      {/* ── Resultados ── */}
      <div className={cn("transition-opacity", pendente && "opacity-60")}>
        {itens.length === 0 ? (
          <div className="bg-white border border-surface-border rounded-card overflow-hidden">
            <BarraDaLista esquerda={contadoresUi} />
            <div className="text-center py-16">
            <Truck className="w-10 h-10 text-ink-subtle mx-auto mb-3" />
            <p className="text-ink font-medium">{f.q ? `Nenhum veículo encontrado para “${f.q}”` : filtrosAtivos > 0 ? "Nenhum veículo encontrado" : "Nenhum veículo cadastrado"}</p>
            <p className="text-sm text-ink-muted mt-1">{filtrosAtivos > 0 ? "Ajuste a busca ou os filtros." : "Cadastre o primeiro veículo da frota."}</p>
            {filtrosAtivos > 0 && <button onClick={limpar} className="mt-4 text-sm font-medium text-primary-600 hover:text-primary-700">Limpar filtros</button>}
            {filtrosAtivos === 0 && podeGerenciar && <div className="mt-3"><AcaoVazio rotulo="Novo veículo" href="/veiculos/novo" /></div>}
            </div>
          </div>
        ) : (
          <>
            {/* Celular: lista compacta (sempre) */}
            <div className="md:hidden bg-white border border-surface-border rounded-card overflow-hidden">
              <BarraDaLista esquerda={contadoresUi} />
              <BarraCartoes colunas={[...(massa ? [{ id: "sel", titulo: "Selecionar a página", cabecalho: <CheckboxPagina /> }] : []), ...COLUNAS]}
                ordenacao={{ ativa: f.ordem, dir: f.dir, onOrdenar: (k) => ordenar(k as OrdemVeiculos) }} />
              <div className="divide-y divide-surface-border" data-visao="mobile">
                {itens.map((v) => (
                  <div key={v.id} className="flex items-stretch">
                    {massa && <div className="pl-3 pt-4"><CheckboxLinha id={v.id} rotulo={v.placa} /></div>}
                    <div className="min-w-0 flex-1"><LinhaMobile v={v} /></div>
                  </div>
                ))}
              </div>
            </div>
            {/* Desktop: tabela (padrão) ou cartões; os indicadores e a troca lista/cartões na faixa de cima */}
            <div className="hidden md:block">
              {visao === "lista"
                ? <Tabela massa={massa} itens={itens} f={f} onOrdenar={ordenar} podeGerenciar={podeGerenciar} podeChecklist={podeChecklist} barra={contadoresUi} barraDireita={alternar} />
                : (
                  <div className="space-y-3">
                    <div className="bg-white border border-surface-border rounded-card overflow-hidden">
                      <BarraDaLista esquerda={contadoresUi} direita={alternar} className="border-b-0" />
                    </div>
                    <Cards massa={massa} itens={itens} />
                  </div>
                )}
            </div>
          </>
        )}
      </div>

      <Paginacao total={total} pagina={f.pagina} porPagina={f.porPagina} onNavegar={navegar} estilo="field" padrao={TAMANHO_OPERACIONAL} />
    </div>
  );
}

/* ───────── Filtros (o painel do botão Filtros e as etiquetas) ───────── */
const ROTULO_STATUS: Record<string, string> = { disponivel: "Disponíveis", manutencao: "Em manutenção", inativo: "Inativos", todos: "Todos" };

function filtrosVeiculos({ f, tipos, navegar, diasAviso, usaChecklist }: {
  f: FiltrosVeiculos; tipos: Opcao[]; navegar: (m: Record<string, string | null>) => void; diasAviso?: number; usaChecklist: boolean;
}): FiltroDef[] {
  const largo = "w-full max-w-none";
  const avisos: { value: Exclude<FiltrosVeiculos["aviso"], "">; label: string }[] = [
    { value: "doc_vencido", label: "Documento vencido" }, { value: "doc_vencendo", label: "Documento vencendo" },
    { value: "documentos", label: "Documento vencido ou vencendo" },
    { value: "revisao_vencida", label: "Revisão vencida" }, { value: "revisao_proxima", label: `Revisão em ${diasAviso ?? VEICULO_AVISO_DIAS_PADRAO} dias` },
    ...(usaChecklist || f.aviso === "sem_checklist" ? [{ value: "sem_checklist" as const, label: "Sem checklist" }] : []),
  ];
  return [
    {
      // "?inativos=1" é o endereço antigo de "todos": a etiqueta e o X valem para ele também
      id: "status", label: "Status", params: ["status", "inativos"], etiqueta: () => `Status: ${ROTULO_STATUS[f.status] ?? f.status}`,
      render: () => (
        <SelectFiltro rotulo="Status" valor={f.status === "ativo" ? "" : f.status} onChange={(v) => navegar({ status: v || null, inativos: null })} vazio="Disponíveis e em manutenção" className={largo}
          opcoes={[{ value: "disponivel", label: "Disponíveis" }, { value: "manutencao", label: "Em manutenção" }, { value: "inativo", label: "Inativos" }, { value: "todos", label: "Todos" }]} />
      ),
    },
    {
      id: "tipos", label: "Tipo", params: ["tipos"],
      etiqueta: () => `Tipo: ${f.tipos.map((t) => tipos.find((o) => o.value === t)?.label ?? t).join(", ")}`,
      render: () => (
        <div className="grid grid-cols-1 gap-0.5 max-h-64 overflow-y-auto" data-multiselect="Tipo">
          {tipos.map((o) => (
            <label key={o.value} className="flex items-center gap-2 px-1 py-1 rounded hover:bg-surface-alt cursor-pointer text-sm">
              <input type="checkbox" className="accent-primary-600" checked={f.tipos.includes(o.value)}
                onChange={() => navegar({ tipos: (f.tipos.includes(o.value) ? f.tipos.filter((t) => t !== o.value) : [...f.tipos, o.value]).join(",") || null })} />
              <span className="truncate">{o.label}</span>
            </label>
          ))}
        </div>
      ),
    },
    {
      // Os atalhos dos indicadores (documentos, revisão, checklist)
      id: "aviso", label: "Avisos", params: ["aviso"], etiqueta: () => `Avisos: ${avisos.find((a) => a.value === f.aviso)?.label ?? f.aviso}`,
      render: () => (
        <SelectFiltro rotulo="Avisos" valor={f.aviso} onChange={(v) => navegar({ aviso: v || null, ...(v && f.status === "inativo" ? { status: null } : {}) })} vazio="Todas" className={largo} opcoes={avisos} />
      ),
    },
  ];
}

/* ───────── Avisos da linha ───────── */
function Avisos({ v, vazio }: { v: VeiculoLinha; vazio?: React.ReactNode }) {
  // "Sem checklist" (no período, FR 4) fica só no indicador do topo (em toda linha viraria ruído); na linha, só o que pede ação
  const checklistAlerta = v.checklistHoje === "COM_ALERTAS";
  const tem = v.documento || v.revisao || checklistAlerta;
  if (!tem) return <>{vazio ?? null}</>;
  return (
    <div className="flex items-center gap-1 flex-wrap">
      {v.documento && <DocumentoSelo doc={v.documento} />}
      {v.revisao && <RevisaoSelo rev={v.revisao} />}
      {checklistAlerta && <ChecklistSelo status="COM_ALERTAS" />}
    </div>
  );
}

/* ───────── Tabela (desktop) ───────── */
// As larguras somam o que cabe num notebook (1440px com o menu aberto) sem rolar de lado
const COLUNAS: ColunaPro[] = [
  // Uma coluna para cada dado, como no Field; Combustível, Cor, RENAVAM e Criado em ficam sob pedido (Colunas)
  { id: "veiculo", titulo: "Placa", ordenar: "placa", obrigatoria: true, largura: 138 },
  { id: "modelo", titulo: "Modelo", ordenar: "modelo", minimo: 130, classe: "truncate" },
  { id: "marca", titulo: "Marca", ordenar: "marca", largura: 116, classe: "truncate" },
  { id: "tipo", titulo: "Tipo", ordenar: "tipo", largura: 90 },
  { id: "ano", titulo: "Ano", ordenar: "ano", largura: 92 },
  { id: "responsavel", titulo: "Responsável e equipe", ordenar: "responsavel", largura: 180 },
  { id: "avisos", titulo: "Avisos", largura: 176 },
  { id: "status", titulo: "Status", ordenar: "status", largura: 128 },
  { id: "combustivel", titulo: "Combustível", largura: 120, classe: "truncate", oculta: true },
  { id: "cor", titulo: "Cor", largura: 96, classe: "truncate", oculta: true },
  { id: "renavam", titulo: "RENAVAM", ordenar: "renavam", largura: 130, oculta: true },
  { id: "km", titulo: "Quilometragem", largura: 120, alinhar: "direita", oculta: true },
  { id: "criadoEm", titulo: "Criado em", ordenar: "criadoEm", largura: 124, oculta: true },
  // 3 ícones de 28px + respiro
  { id: "acoes", titulo: "Editar", fixa: true, largura: 84, alinhar: "direita", classe: "py-0.5" },
];

function Tabela({ massa, itens, f, onOrdenar, podeGerenciar, podeChecklist, barra, barraDireita }: {
  massa: boolean; itens: VeiculoLinha[]; f: FiltrosVeiculos; onOrdenar: (k: OrdemVeiculos) => void; podeGerenciar: boolean; podeChecklist: boolean;
  barra?: ReactNode; barraDireita?: ReactNode;
}) {
  const btn = "p-1.5 rounded text-ink-muted hover:text-primary-600 hover:bg-primary-50";
  return (
    <TabelaPro
      tela="veiculos" className="bg-white border border-surface-border rounded-card overflow-hidden" atributos={{ "data-visao": "lista", "data-tabela-veiculos": true }}
      ordenacao={{ ativa: f.ordem, dir: f.dir, onOrdenar: (k) => onOrdenar(k as OrdemVeiculos) }}
      barra={barra} barraDireita={barraDireita}
      colunas={[
        ...(massa ? [{ id: "sel", titulo: "Selecionar a página", fixa: true, largura: 36, cabecalho: <CheckboxPagina />, classe: "pl-3" }] : []),
        ...COLUNAS,
      ]}
      linhas={itens.map((v) => {
        const vazio = <span className="text-ink-subtle">—</span>;
        return {
          id: v.id, atributos: { "data-veiculo-id": v.id }, classe: v.status === "INATIVO" ? "opacity-60" : undefined, href: `/veiculos/${v.id}/editar`,
          titulos: { veiculo: v.placa, modelo: v.modelo, marca: v.marca ?? undefined },
          celulas: {
            sel: massa ? <CheckboxLinha id={v.id} rotulo={v.placa} /> : null,
            veiculo: (
              <Link prefetch={false} href={`/veiculos/${v.id}/editar`} className="flex items-center gap-2 min-w-0 hover:text-primary-600">
                <Miniatura v={v} pequena />
                <span data-placa className={cn(PLANILHA.codigo, "truncate")}>{v.placa}</span>
              </Link>
            ),
            modelo: v.modelo ? <span data-modelo className="text-ink">{v.modelo}</span> : vazio,
            marca: v.marca ? <span data-marca className="text-ink">{v.marca}</span> : vazio,
            tipo: <span data-tipo className={PLANILHA.apagado}>{v.tipoLabel}</span>,
            ano: <span data-ano className={PLANILHA.apagado}>{anoTexto(v) ?? "—"}</span>,
            combustivel: v.combustivel
              ? <span data-combustivel className="inline-flex items-center gap-1 text-ink min-w-0"><Fuel className="w-3.5 h-3.5 text-ink-subtle shrink-0" aria-hidden /><span className="truncate">{v.combustivel}</span></span>
              : vazio,
            cor: v.cor ? <span className={PLANILHA.apagado}>{v.cor}</span> : vazio,
            renavam: v.renavam ? <span className="tabular-nums" data-renavam>{v.renavam}</span> : vazio,
            responsavel: v.responsavel || v.equipe ? (
              <span className="flex items-center gap-1.5 min-w-0">
                {v.equipe && <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: v.equipe.cor }} title={v.equipe.nome} />}
                <span className="truncate text-ink" title={[v.responsavel, v.equipe?.nome].filter(Boolean).join(" · ")}>{[v.responsavel, v.equipe?.nome].filter(Boolean).join(" · ")}</span>
              </span>
            ) : <span className="text-ink-subtle">—</span>,
            avisos: <Avisos v={v} vazio={<span className="text-xs text-ink-subtle">—</span>} />,
            status: <VeiculoStatusSelo status={v.status} />,
            km: v.km != null ? <span className="tabular-nums">{v.km.toLocaleString("pt-BR")} km</span> : <span className="text-ink-subtle">—</span>,
            criadoEm: <span className={PLANILHA.data}>{formatarData(v.criadoEm)}</span>,
            acoes: (
              <span className="inline-flex items-center justify-end gap-0.5" data-acoes-veiculo={v.id}>
                {podeChecklist && v.status !== "INATIVO" && (
                  <Link prefetch={false} href={`/veiculos/checklist?veiculoId=${v.id}`} title="Preencher checklist" aria-label={`Preencher o checklist de ${v.placa}`} className={btn} data-checklist-veiculo><ClipboardCheck className="w-4 h-4" aria-hidden /></Link>
                )}
                <Link prefetch={false} href={`/veiculos/${v.id}/editar`} title={podeGerenciar ? "Editar" : "Ver ficha"} aria-label={`${podeGerenciar ? "Editar" : "Ver a ficha de"} ${v.placa}`} className={btn} data-abrir-veiculo>
                  {podeGerenciar ? <Pencil className="w-4 h-4" aria-hidden /> : <Eye className="w-4 h-4" aria-hidden />}
                </Link>
              </span>
            ),
          },
        };
      })}
    />
  );
}

/* ───────── Celular ───────── */
function LinhaMobile({ v }: { v: VeiculoLinha }) {
  return (
    <Link prefetch={false} href={`/veiculos/${v.id}/editar`} data-veiculo-id={v.id} className={cn("flex items-start gap-3 p-3 active:bg-surface-alt", v.status === "INATIVO" && "opacity-60")}>
      <Miniatura v={v} />
      <div className="min-w-0 flex-1">
        <div className="flex items-start justify-between gap-2">
          <p data-placa className="font-mono font-bold text-ink tracking-wide leading-tight">{v.placa}</p>
          <ChevronRight className="w-4 h-4 text-ink-subtle shrink-0 mt-0.5" />
        </div>
        <p className="text-sm text-ink truncate">{marcaModelo(v) || "—"}</p>
        <p data-detalhes className="text-xs text-ink-muted truncate">{detalhes(v)}</p>
        {(v.responsavel || v.equipe) && <p className="text-xs text-ink-subtle truncate">{[v.responsavel, v.equipe?.nome].filter(Boolean).join(" · ")}</p>}
        <div className="flex items-center gap-1.5 flex-wrap mt-1.5">
          {v.status !== "ATIVO" && <VeiculoStatusSelo status={v.status} />}
          <Avisos v={v} />
        </div>
      </div>
    </Link>
  );
}

/* ───────── Cards (desktop, alternativo) ───────── */
function Cards({ massa, itens }: { massa: boolean; itens: VeiculoLinha[] }) {
  return (
    <div className="grid grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4 gap-4" data-visao="cards">
      {itens.map((v) => (
        <div key={v.id} className="relative">
        {massa && <CheckboxLinha id={v.id} rotulo={v.placa} className="absolute top-2 left-2 z-10 bg-white rounded p-1.5 m-0 shadow-sm" />}
        <Link prefetch={false} href={`/veiculos/${v.id}/editar`} data-veiculo-id={v.id}
          className={cn("block h-full group bg-white border border-surface-border rounded-card overflow-hidden hover:shadow-md hover:border-primary-300 transition-all", v.status === "INATIVO" && "opacity-60")}>
          <div className="aspect-[16/9] bg-surface-alt overflow-hidden relative">
            {v.foto
              // eslint-disable-next-line @next/next/no-img-element
              ? <img src={v.foto} alt={`${v.placa} — frente`} loading="lazy" decoding="async" className="w-full h-full object-cover group-hover:scale-105 transition-transform" />
              : <div className="w-full h-full flex items-center justify-center text-ink-subtle"><Truck className="w-10 h-10" /></div>}
            <VeiculoStatusSelo status={v.status} className="absolute top-2 right-2 shadow-sm" />
          </div>
          <div className="p-3.5 space-y-2">
            <div>
              <div className="flex items-center justify-between gap-2">
                <h3 data-placa className="font-mono font-bold text-ink tracking-wide group-hover:text-primary-600">{v.placa}</h3>
                <span className="text-xs text-ink-muted">{v.tipoLabel}</span>
              </div>
              <p data-marca-modelo className="text-sm text-ink truncate">{marcaModelo(v) || "—"}</p>
              <p data-detalhes className="text-xs text-ink-muted truncate">{[anoTexto(v), v.combustivel, v.cor].filter(Boolean).join(" · ") || "—"}</p>
            </div>
            <Avisos v={v} />
            <p className="text-xs text-ink-muted truncate flex items-center gap-1.5 pt-2 pr-8 border-t border-surface-border/70">
              {v.equipe ? <><Users className="w-3.5 h-3.5 shrink-0" />{v.equipe.nome}</> : <><UserCog className="w-3.5 h-3.5 shrink-0" />{v.responsavel ?? "Sem responsável"}</>}
            </p>
          </div>
        </Link>
        </div>
      ))}
    </div>
  );
}

/* ───────── Peças ───────── */
function Miniatura({ v, pequena }: { v: VeiculoLinha; pequena?: boolean }) {
  const lado = pequena ? "w-7 h-7 rounded" : "w-12 h-12 rounded-lg";
  if (!v.foto) {
    return <span className={cn(lado, "bg-surface-alt border border-surface-border flex items-center justify-center text-ink-subtle shrink-0")}><Truck className={pequena ? "w-3.5 h-3.5" : "w-5 h-5"} aria-hidden /></span>;
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={v.foto} alt={`${v.placa} — frente`} loading="lazy" decoding="async" width={pequena ? 28 : 48} height={pequena ? 28 : 48} className={cn(lado, "object-cover border border-surface-border shrink-0 bg-surface-alt")} />
  );
}
