"use client";

import { CheckboxLinha, CheckboxPagina, useAcoesMassaDisponiveis } from "@/components/acoes-massa/selecao";
import { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
  BellOff,
  CheckCircle2, ChevronRight, FileWarning, FileX, HardHat, Loader2, Pencil, Phone, Plane, Plus,
  SlidersHorizontal, UserX, Users, UsersRound, Wrench, X, Ban, RefreshCw, Sheet,
} from "lucide-react";
import { GavetaEquipes } from "@/components/equipes/gaveta-equipes";
import { PARAMS_GAVETA, inicioDaGaveta } from "@/lib/equipes/endereco";
import { cn, formatarCpfCnpj, formatarData, formatarTelefone } from "@/lib/utils";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import { AvatarTecnico } from "@/components/ui/avatar-tecnico";
import { InativarRegistro } from "@/components/ui/inativar-registro";
import { textoDemitido } from "@/lib/colaborador/demissao";
import { CadastroRapidoModal, type CampoRapido } from "@/components/ui/select-cadastro-rapido";
import { TECNICO } from "@/components/cadastro-rapido/definicoes";
import { useListagemUrl } from "@/components/listagem/use-listagem-url";
import { AlternarVisao, CampoBusca, sugerirPorUrl, ChipResumo, MultiSelect, Paginacao, SelectFiltro, type Opcao } from "@/components/listagem/listagem-ui";
import { TabelaPro, type ColunaPro } from "@/components/listagem/tabela-pro";
import { PLANILHA } from "@/lib/planilha";
import { textoSemNotificacoes } from "@/lib/push/regras-app";
import { toast } from "@/components/ui/avisos";
import type { FiltrosColaboradores, OrdemColaboradores } from "@/lib/colaborador-listagem";
import { ImportarPlanilha } from "@/components/importacao/importar-planilha";
import { Button } from "@/components/ui/button";
import { MSG_RT_SEM_CREA, ROTULO_CAMPO, ROTULO_RT, gravarFuncao } from "@/lib/colaborador/funcao";

/** Os botões brancos do alto da lista (o mesmo tamanho do Equipes e do Importar planilha) */
const BOTAO_TOPO = "inline-flex items-center gap-2 shrink-0 border border-surface-border bg-white text-ink hover:bg-surface-page px-3 py-2.5 rounded-lg text-sm font-semibold transition-colors disabled:opacity-60";

export type ColaboradorLinha = {
  id: string; nome: string; funcao: string; funcaoLabel: string; cargo: string | null;
  telefone: string; email: string | null; ativo: boolean; status: string; demitidoEm?: string | null; especialidades: string[];
  /** Colunas opcionais do Field. O CPF vem nulo para quem não gerencia a equipe */
  cpf?: string | null; admitidoEm?: string | null;
  foto: string | null; equipes: { id: string; nome: string; cor: string }[]; lider: boolean; semEquipe: boolean;
  atividades: number; documento: { nome: string; data: string; vencido: boolean } | null;
  /** Aviso obrigatório pela empresa e o celular não recebe: há quantos dias (null = recebe, ou nada é obrigatório) */
  semNotificacaoDias?: number | null;
};

interface Props {
  itens: ColaboradorLinha[];
  total: number;
  filtros: FiltrosColaboradores;
  opcoes: { funcoes: Opcao[]; cargos: Opcao[]; equipes: Opcao[] };
  resumo: { ativos: number; inativos: number; demitidos?: number; tecnicos: number; semEquipe: number; ausentes: number; docVencido: number; docVencendo: number; semNotificacoes?: number };
}

const STATUS: Record<string, { txt: string; cls: string; dot: string }> = {
  ATIVO: { txt: "Ativo", cls: "text-ok-texto bg-ok-claro", dot: "bg-ok" },
  FERIAS: { txt: "Férias", cls: "text-acento-hover bg-acento-claro", dot: "bg-acento" },
  AFASTADO: { txt: "Afastado", cls: "text-atencao-texto bg-atencao-claro", dot: "bg-atencao" },
  INATIVO: { txt: "Inativo", cls: "text-ink-muted bg-surface-linha", dot: "bg-ink-subtle" },
  // Demitir (como no Field): inativo com a data da demissão
  DEMITIDO: { txt: "Demitido", cls: "text-atrasado bg-atrasado-claro", dot: "bg-atrasado" },
};

function StatusColaboradorSelo({ status, demitidoEm, className }: { status: string; demitidoEm?: string | null; className?: string }) {
  const s = STATUS[status] ?? STATUS.ATIVO;
  return (
    <span data-status-colaborador={status} title={demitidoEm ? textoDemitido(demitidoEm) : undefined} className={cn("inline-flex items-center gap-1 text-[11px] font-medium px-2 py-0.5 rounded-full whitespace-nowrap", s.cls, className)}>
      <span className={cn("w-1.5 h-1.5 rounded-full", s.dot)} />{s.txt}
    </span>
  );
}

/** Reativar um demitido é readmitir (a data e o motivo da demissão saem) */
const readmitir = (c: ColaboradorLinha) => c.status === "DEMITIDO"
  ? { rotuloReativar: "Readmitir", textoReativar: "Reativar um demitido é readmitir: a data e o motivo da demissão saem, e ele volta às listas e aos seletores.", avisoConcluido: "Colaborador readmitido." }
  : {};

/** "Técnico de campo · Eletricista" — função e cargo (o que houver). */
const funcaoCargo = (c: ColaboradorLinha) => [c.cargo, c.funcaoLabel].filter(Boolean).filter((v, i, a) => a.indexOf(v) === i).join(" · ");

export function ColaboradoresListaClient({ itens, total, filtros: f, opcoes, resumo }: Props) {
  const massa = useAcoesMassaDisponiveis("colaboradores");
  const { pode } = usePermissoes();
  const podeGerenciar = pode("equipes", "gerenciar");
  // Mesmo hook das listagens de Equipamentos e Veículos
  const { visao, trocarVisao, busca, setBusca, navegar, limpar, pendente } = useListagemUrl({ chave: "colaboradores", qAtual: f.q });
  const roteador = useRouter();
  const [atualizando, startAtualizar] = useTransition();
  const sugerir = useMemo(() => sugerirPorUrl("/api/listas/sugestoes?lista=colaboradores"), []);
  const [filtrosMobile, setFiltrosMobile] = useState(false);
  const [novoAberto, setNovoAberto] = useState(false);
  // Anotações 01/12 (C): as equipes abrem aqui, numa gaveta (?equipes=1 abre direto: o endereço antigo do montador)
  const sp = useSearchParams();
  const caminho = usePathname();
  const [equipesAberta, setEquipesAberta] = useState(sp?.get(PARAMS_GAVETA.abrir) === "1");
  // Decisão D19: /equipes redireciona para cá com a busca (e as inativas) que a lista antiga tinha
  const [inicioEquipes] = useState(() => inicioDaGaveta(sp));
  function fecharEquipes() {
    setEquipesAberta(false);
    if (sp?.get(PARAMS_GAVETA.abrir)) {
      const q = new URLSearchParams(sp.toString());
      for (const p of Object.values(PARAMS_GAVETA)) q.delete(p);
      roteador.replace(q.size ? `${caminho}?${q}` : caminho, { scroll: false });
    }
  }

  function ordenar(k: OrdemColaboradores) {
    const dir = f.ordem === k ? (f.dir === "asc" ? "desc" : "asc") : "asc";
    navegar({ ordem: k === "nome" ? null : k, dir: dir === "asc" ? null : "desc" });
  }
  const filtrosAtivos = [f.q, f.funcoes.length, f.cargo, f.equipe, f.status !== "ativo", f.aviso].filter(Boolean).length;
  const alternarAviso = (a: FiltrosColaboradores["aviso"]) => navegar({ aviso: f.aviso === a ? null : a, ...(f.status === "inativo" ? { status: null } : {}) });

  // Cadastro direto (mesmo mini-cadastro do #9/#10) + a função (as duas chaves da ficha, lib/colaborador/funcao) e cargo
  const camposNovo: CampoRapido[] = [
    ...TECNICO.campos,
    { nome: "campo", label: ROTULO_CAMPO, tipo: "select", colunas: 3, placeholder: "Sim", opcoes: [{ value: "nao", label: "Não" }] },
    { nome: "rt", label: ROTULO_RT, tipo: "select", colunas: 3, placeholder: "Não", opcoes: [{ value: "sim", label: "Sim" }] },
    { nome: "crea", label: "CREA (do responsável técnico)", colunas: 3, placeholder: "Ex: 5012345-D/SP", maxLength: 60 },
    ...(opcoes.cargos.length ? [{ nome: "cargoId", label: "Cargo", tipo: "select", colunas: 3, placeholder: "Sem cargo", opcoes: opcoes.cargos } as CampoRapido] : []),
  ];

  return (
    <div className="space-y-4" data-listagem-colaboradores>
      {/* ── Cabeçalho ── */}
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2 sm:gap-3 min-w-0">
          <div className="p-2 bg-surface-alt rounded-lg hidden sm:block"><HardHat className="w-5 h-5 text-ink-muted" /></div>
          <h1 className="page-title">Colaboradores</h1>
          <span data-total className="text-xs font-semibold text-ink-muted bg-surface-alt border border-surface-border px-2.5 py-1 rounded-full">{total.toLocaleString("pt-BR")}</span>
          {pendente && <Loader2 className="w-4 h-4 text-primary-500 animate-spin" />}
        </div>
        <div className="flex items-center gap-2">
          <AlternarVisao visao={visao} onTrocar={trocarVisao} />
          <button type="button" onClick={() => setEquipesAberta(true)} data-abrir-equipes aria-haspopup="dialog" aria-expanded={equipesAberta}
            className="inline-flex items-center gap-2 border border-surface-border bg-white text-ink hover:bg-surface-page px-3 py-2.5 rounded-lg text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-acento">
            <UsersRound className="w-4 h-4" aria-hidden /> <span className="hidden sm:inline">Equipes</span><span className="sr-only sm:hidden">Equipes</span>
          </button>
          {/* Exportar Excel e Atualizar, como no alto da lista do Field (a planilha sai para quem gerencia a equipe) */}
          {podeGerenciar && (
            <a href="/api/importacao/colaboradores/exportar" download className={BOTAO_TOPO} data-exportar-colaboradores
              title="Baixar a planilha com todos os colaboradores (o mesmo formato da importação: editar e subir de novo atualiza)">
              <Sheet className="w-4 h-4" aria-hidden /> <span className="hidden lg:inline">Exportar para o Excel</span>
            </a>
          )}
          <button type="button" className={BOTAO_TOPO} onClick={() => startAtualizar(() => roteador.refresh())} disabled={atualizando} data-atualizar-lista
            aria-label="Atualizar a lista" title={atualizando ? "Atualizando…" : "Carregar de novo os colaboradores"}>
            <RefreshCw className={cn("w-4 h-4", atualizando && "animate-spin")} aria-hidden /> <span className="hidden lg:inline">Atualizar</span>
          </button>
          {podeGerenciar && <ImportarPlanilha entidade="colaboradores" onConcluido={() => roteador.refresh()} />}
          {podeGerenciar && (
            <button onClick={() => setNovoAberto(true)} data-novo-colaborador
              className="inline-flex items-center gap-2 bg-primary-500 hover:bg-primary-600 text-white px-4 py-2.5 rounded-lg text-sm font-semibold transition-all shadow-sm hover:shadow">
              <Plus className="w-4 h-4" /> <span className="hidden sm:inline">Novo colaborador</span><span className="sm:hidden">Novo</span>
            </button>
          )}
        </div>
      </div>

      {/* ── Indicadores ── */}
      <div className="flex gap-2 overflow-x-auto pb-1 -mx-1 px-1" data-indicadores>
        <ChipResumo id="ativos" ativo={f.status === "ativo" && !f.aviso} onClick={() => navegar({ status: null, aviso: null })}
          icone={CheckCircle2} cor="text-ok-texto" rotulo="Ativos" valor={resumo.ativos} />
        <ChipResumo id="inativos" ativo={f.status === "inativo"} onClick={() => navegar({ status: f.status === "inativo" ? null : "inativo", aviso: null })}
          icone={Ban} cor="text-ink-muted" rotulo="Inativos" valor={resumo.inativos} />
        <ChipResumo id="demitidos" ativo={f.status === "demitido"} onClick={() => navegar({ status: f.status === "demitido" ? null : "demitido", aviso: null })}
          icone={UserX} cor="text-atrasado" rotulo="Demitidos" valor={resumo.demitidos ?? 0} />
        <ChipResumo id="tecnicos" ativo={f.aviso === "tecnicos"} onClick={() => alternarAviso("tecnicos")}
          icone={Wrench} cor="text-primary-600" rotulo="Técnicos" valor={resumo.tecnicos} />
        <ChipResumo id="sem_equipe" ativo={f.aviso === "sem_equipe"} onClick={() => alternarAviso("sem_equipe")}
          icone={UserX} cor="text-atencao-texto" rotulo="Sem equipe" valor={resumo.semEquipe} />
        <ChipResumo id="ausente" ativo={f.aviso === "ausente"} onClick={() => alternarAviso("ausente")}
          icone={Plane} cor="text-acento-hover" rotulo="Férias / afastados" valor={resumo.ausentes} />
        <ChipResumo id="doc_vencido" ativo={f.aviso === "doc_vencido"} onClick={() => alternarAviso("doc_vencido")}
          icone={FileX} cor="text-atrasado" rotulo="Documento vencido" valor={resumo.docVencido} />
        <ChipResumo id="doc_vencendo" ativo={f.aviso === "doc_vencendo"} onClick={() => alternarAviso("doc_vencendo")}
          icone={FileWarning} cor="text-atencao-texto" rotulo="Documento vencendo" valor={resumo.docVencendo} />
        {(!!resumo.semNotificacoes || f.aviso === "sem_notificacoes") && (
          <ChipResumo id="sem_notificacoes" ativo={f.aviso === "sem_notificacoes"} onClick={() => alternarAviso("sem_notificacoes")}
            icone={BellOff} cor="text-atencao-texto" rotulo="Sem notificações no celular" valor={resumo.semNotificacoes ?? 0} />
        )}
      </div>

      {/* ── Busca + filtros ── */}
      <div className="bg-white border border-surface-border rounded-card p-3 sm:p-4 space-y-3">
        <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1.4fr)_auto] gap-2 items-center">
          <CampoBusca valor={busca} onChange={setBusca} carregando={pendente} sugerir={sugerir} onEscolher={(s) => (s.href ? roteador.push(s.href) : setBusca(s.rotulo))} rotulo="Pesquisar colaborador" placeholder="Pesquisar nome, CPF, telefone, e-mail ou cargo…" />
          <button onClick={() => setFiltrosMobile((v) => !v)}
            className="lg:hidden w-full inline-flex items-center justify-center gap-1.5 text-sm font-medium text-primary-600 border border-surface-border rounded-lg py-2">
            <SlidersHorizontal className="w-4 h-4" />
            {filtrosMobile ? "Ocultar filtros" : `Filtros${filtrosAtivos > 0 ? ` (${filtrosAtivos})` : ""}`}
          </button>
          <div className={cn("flex-wrap items-center gap-2", filtrosMobile ? "flex" : "hidden lg:flex")}>
            <SelectFiltro rotulo="Status" valor={f.status === "ativo" ? "" : f.status} onChange={(v) => navegar({ status: v || null })}
              vazio="Status: ativos" opcoes={[{ value: "inativo", label: "Status: inativos" }, { value: "demitido", label: "Status: demitidos" }, { value: "todos", label: "Status: todos" }]} />
            <MultiSelect titulo="Função" opcoes={opcoes.funcoes} selecionados={f.funcoes} onChange={(v) => navegar({ funcoes: v.join(",") || null })} />
            {opcoes.cargos.length > 0 && <SelectFiltro rotulo="Cargo" valor={f.cargo} onChange={(v) => navegar({ cargo: v || null })} vazio="Cargo: todos" opcoes={opcoes.cargos} />}
            {opcoes.equipes.length > 0 && <SelectFiltro rotulo="Equipe" valor={f.equipe} onChange={(v) => navegar({ equipe: v || null })} vazio="Equipe: todas" opcoes={opcoes.equipes} />}
            <label className="inline-flex items-center gap-2 text-sm text-ink-muted select-none px-1">
              <input type="checkbox" checked={f.status === "todos"} onChange={(e) => navegar({ status: e.target.checked ? "todos" : null })} className="accent-primary-600" aria-label="Mostrar inativos" />
              Mostrar inativos
            </label>
            {filtrosAtivos > 0 && (
              <button onClick={limpar} className="ml-auto inline-flex items-center gap-1 text-xs font-medium text-ink-muted hover:text-atrasado">
                <X className="w-3.5 h-3.5" /> Limpar filtros ({filtrosAtivos})
              </button>
            )}
          </div>
        </div>
      </div>

      {/* ── Resultados ── */}
      <div className={cn("transition-opacity", pendente && "opacity-60")}>
        {itens.length === 0 ? (
          <div className="bg-white border border-surface-border rounded-card text-center py-16">
            <HardHat className="w-10 h-10 text-ink-subtle mx-auto mb-3" />
            <p className="text-ink font-medium">{f.q ? `Nenhum colaborador encontrado para “${f.q}”` : "Nenhum colaborador encontrado"}</p>
            {filtrosAtivos > 0 && <p className="text-sm text-ink-muted mt-1">Ajuste a busca ou os filtros.</p>}
            {filtrosAtivos > 0 && <button onClick={limpar} className="mt-4 text-sm font-medium text-primary-600 hover:text-primary-700">Limpar filtros</button>}
            {filtrosAtivos === 0 && podeGerenciar && (
              <Button type="button" className="mt-4" onClick={() => setNovoAberto(true)} data-vazio-novo>
                <Plus className="w-4 h-4" /> Novo colaborador
              </Button>
            )}
          </div>
        ) : (
          <>
            <div className="md:hidden bg-white border border-surface-border rounded-card divide-y divide-surface-border overflow-hidden" data-visao="mobile">
              {itens.map((c) => (
                <div key={c.id} className="flex items-stretch">
                  {massa && <div className="pl-3 pt-4"><CheckboxLinha id={c.id} rotulo={c.nome} /></div>}
                  <div className="min-w-0 flex-1"><LinhaMobile c={c} podeGerenciar={podeGerenciar} /></div>
                </div>
              ))}
            </div>
            <div className="hidden md:block">
              {visao === "lista" ? <Tabela massa={massa} itens={itens} f={f} onOrdenar={ordenar} podeGerenciar={podeGerenciar} /> : <Cards massa={massa} itens={itens} podeGerenciar={podeGerenciar} />}
            </div>
          </>
        )}
      </div>

      <Paginacao total={total} pagina={f.pagina} porPagina={f.porPagina} onNavegar={navegar} />

      <GavetaEquipes aberto={equipesAberta} onFechar={fecharEquipes} podeGerenciar={podeGerenciar} inicio={inicioEquipes} />
      {podeGerenciar && (
        <CadastroRapidoModal
          aberto={novoAberto} onFechar={() => setNovoAberto(false)} titulo="Novo colaborador"
          campos={camposNovo} linkCadastroCompleto={TECNICO.link} rotuloSalvar="Cadastrar colaborador"
          criar={async (v) => {
            const cpf = (v.cpf ?? "").replace(/\D/g, "");
            if (cpf.length !== 11) throw new Error("CPF deve ter 11 dígitos.");
            const funcao = gravarFuncao({ campo: v.campo !== "nao", rt: v.rt === "sim" });
            const crea = (v.crea ?? "").trim();
            if (funcao.tipo === "RESPONSAVEL_TECNICO" && !crea) throw new Error(MSG_RT_SEM_CREA);
            const res = await fetch("/api/tecnicos", {
              method: "POST", headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                nome: v.nome, cpf: `${cpf.slice(0, 3)}.${cpf.slice(3, 6)}.${cpf.slice(6, 9)}-${cpf.slice(9)}`, telefone: v.telefone,
                ...funcao, ...(crea && { crea }), ...(v.cargoId && { cargoId: v.cargoId }), competenciaIds: [],
              }),
            });
            const d = await res.json().catch(() => ({}));
            if (!res.ok) throw new Error(d.erro ?? "Erro ao cadastrar o colaborador.");
            return { value: d.id, label: d.nome };
          }}
          // Mostra quem acabou de ser cadastrado (senão ele poderia cair em outra página da lista)
          onCriado={(o) => { setNovoAberto(false); toast("Colaborador cadastrado."); setBusca(o.label); navegar({ q: o.label, status: null, aviso: null, funcoes: null, cargo: null, equipe: null }); }}
        />
      )}
    </div>
  );
}

/* ───────── Equipes / avisos ───────── */
function Equipes({ c, max = 2 }: { c: ColaboradorLinha; max?: number }) {
  if (c.semEquipe) return <span data-sem-equipe className="inline-flex items-center gap-1 text-[11px] font-medium px-2 py-0.5 rounded-full text-atencao-texto bg-atencao-claro"><UserX className="w-3 h-3" /> Sem equipe</span>;
  return (
    <span className="inline-flex items-center gap-1 flex-wrap">
      {c.lider && <span title="Líder de equipe" data-selo-lider className="text-[11px] font-semibold px-1.5 py-0.5 rounded bg-primary-50 text-primary-700">Líder</span>}
      {c.equipes.slice(0, max).map((e) => (
        <span key={e.id} className="inline-flex items-center gap-1 text-[11px] text-ink bg-surface-alt border border-surface-border px-1.5 py-0.5 rounded-full max-w-[140px] truncate">
          <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: e.cor }} />{e.nome}
        </span>
      ))}
      {c.equipes.length > max && <span className="text-[11px] text-ink-subtle">+{c.equipes.length - max}</span>}
    </span>
  );
}
/** Aviso obrigatório pela empresa e o celular do colaborador não recebe (nunca ativou, negou, a inscrição caiu) */
/** `compacto`: na coluna estreita da tabela (132 px), a forma curta e com quebra de linha — nunca invade o Status */
function SemNotificacaoSelo({ c, compacto }: { c: ColaboradorLinha; compacto?: boolean }) {
  if (c.semNotificacaoDias == null) return null;
  const texto = textoSemNotificacoes(c.semNotificacaoDias);
  return (
    <span data-aviso="sem-notificacao" title={`${texto}: notificação exigida pela empresa e o celular não recebe`}
      className={cn("inline-flex items-center gap-1 text-[11px] font-medium px-2 py-0.5 text-atencao-texto bg-atencao-claro",
        compacto ? "rounded-md max-w-full leading-tight" : "rounded-full whitespace-nowrap")}>
      <BellOff className="w-3 h-3 shrink-0" aria-hidden /> {compacto ? texto.replace(" no celular", "") : texto}
    </span>
  );
}
function DocSelo({ c }: { c: ColaboradorLinha }) {
  if (!c.documento) return null;
  const v = c.documento.vencido;
  return (
    <span data-aviso="documento" title={`${c.documento.nome}: ${v ? "venceu" : "vence"} em ${formatarData(c.documento.data)}`}
      className={cn("inline-flex items-center gap-1 text-[11px] font-medium px-2 py-0.5 rounded-full whitespace-nowrap", v ? "text-atrasado-texto bg-atrasado-claro" : "text-atencao-texto bg-atencao-claro")}>
      {v ? <FileX className="w-3 h-3" /> : <FileWarning className="w-3 h-3" />}
      {c.documento.nome.length > 14 ? "Documento" : c.documento.nome} {v ? "vencido" : formatarData(c.documento.data)}
    </span>
  );
}

/* ───────── Tabela (desktop) ───────── */
// As larguras somam o que cabe num notebook (1440px com o menu aberto) sem rolar de lado
const COLUNAS: ColunaPro[] = [
  { id: "colaborador", titulo: "Colaborador", ordenar: "nome", obrigatoria: true, minimo: 200 },
  { id: "cargo", titulo: "Cargo e função", ordenar: "cargo", largura: 168, classe: "truncate" },
  { id: "equipe", titulo: "Equipe", largura: 164 },
  { id: "contato", titulo: "Contato", largura: 142, classe: "truncate" },
  { id: "atividades", titulo: "Atividades", largura: 90, alinhar: "direita" },
  { id: "avisos", titulo: "Avisos", largura: 132 },
  { id: "status", titulo: "Status", largura: 96 },
  // As colunas do Field que o Frivo mostra sob pedido (Colunas): escondidas por padrão
  { id: "cpf", titulo: "CPF", largura: 130, classe: "truncate", oculta: true },
  { id: "email", titulo: "E-mail", largura: 190, classe: "truncate", oculta: true },
  { id: "admissao", titulo: "Admissão", largura: 96, oculta: true },
  { id: "demissao", titulo: "Demissão", largura: 96, oculta: true },
  { id: "acoes", titulo: "Ações", fixa: true, semTitulo: true, largura: 76, alinhar: "direita", classe: "py-0.5" },
];

/**
 * A ficha do colaborador (CPF, documentos) só abre para quem tem Equipes › gerenciar — a página e a
 * rota recusam os demais. Sem a permissão, o nome não é link e a linha não tem Editar nem Inativar.
 */
function Tabela({ massa, itens, f, onOrdenar, podeGerenciar }: {
  massa: boolean; itens: ColaboradorLinha[]; f: FiltrosColaboradores; onOrdenar: (k: OrdemColaboradores) => void; podeGerenciar: boolean;
}) {
  return (
    <TabelaPro
      tela="colaboradores" className="bg-white border border-surface-border rounded-card overflow-hidden" atributos={{ "data-visao": "lista", "data-tabela-colaboradores": true }}
      ordenacao={{ ativa: f.ordem, dir: f.dir, onOrdenar: (k) => onOrdenar(k as OrdemColaboradores) }}
      barra={<span>{itens.length === 1 ? "1 colaborador nesta página" : `${itens.length} colaboradores nesta página`}</span>}
      colunas={[
        ...(massa ? [{ id: "sel", titulo: "Selecionar a página", fixa: true, largura: 36, cabecalho: <CheckboxPagina />, classe: "pl-3" }] : []),
        ...COLUNAS,
      ]}
      linhas={itens.map((c) => {
        const nome = <><AvatarTecnico nome={c.nome} fotoUrl={c.foto} size={26} /><span data-nome className={cn(PLANILHA.nome, "truncate")}>{c.nome}</span></>;
        const contato = [formatarTelefone(c.telefone), c.email].filter(Boolean).join(" · ");
        return {
          id: c.id, atributos: { "data-colaborador-id": c.id }, classe: c.ativo ? undefined : "opacity-60",
          href: podeGerenciar ? `/colaboradores/${c.id}/editar` : undefined,
          titulos: { colaborador: c.nome, cargo: funcaoCargo(c), contato },
          celulas: {
            sel: massa ? <CheckboxLinha id={c.id} rotulo={c.nome} /> : null,
            colaborador: podeGerenciar
              ? <Link href={`/colaboradores/${c.id}/editar`} className="flex items-center gap-2 min-w-0 hover:text-primary-600">{nome}</Link>
              : <span className="flex items-center gap-2 min-w-0">{nome}</span>,
            cargo: <span data-cargo className="text-ink">{funcaoCargo(c)}</span>,
            equipe: <Equipes c={c} max={1} />,
            contato: <span className={PLANILHA.apagado}>{contato}</span>,
            atividades: <span className="tabular-nums">{c.atividades}</span>,
            avisos: c.documento || c.semNotificacaoDias != null
              ? <span className="inline-flex flex-wrap gap-1 max-w-full"><DocSelo c={c} /><SemNotificacaoSelo c={c} compacto /></span>
              : <span className="text-xs text-ink-subtle">—</span>,
            status: <StatusColaboradorSelo status={c.status} demitidoEm={c.demitidoEm} />,
            cpf: c.cpf ? <span className="tabular-nums" data-cpf>{formatarCpfCnpj(c.cpf)}</span> : <span className="text-ink-subtle">—</span>,
            email: c.email ? <span className={PLANILHA.apagado} title={c.email}>{c.email}</span> : <span className="text-ink-subtle">—</span>,
            admissao: c.admitidoEm ? <span className={PLANILHA.data}>{formatarData(c.admitidoEm)}</span> : <span className="text-ink-subtle">—</span>,
            demissao: c.demitidoEm ? <span className={PLANILHA.data}>{formatarData(c.demitidoEm)}</span> : <span className="text-ink-subtle">—</span>,
            acoes: (
              <span className="inline-flex items-center justify-end gap-0.5" data-acoes-colaborador={c.id}>
                {podeGerenciar && (
                  <Link href={`/colaboradores/${c.id}/editar`} title="Editar" aria-label={`Editar ${c.nome}`} data-editar-colaborador
                    className="p-1.5 rounded text-ink-muted hover:text-primary-600 hover:bg-primary-50"><Pencil className="w-4 h-4" aria-hidden /></Link>
                )}
                <InativarRegistro url={`/api/tecnicos/${c.id}`} modulo="equipes" acaoReativar="gerenciar" ativo={c.ativo} nome={c.nome} entidade="colaborador" {...readmitir(c)} />
              </span>
            ),
          },
        };
      })}
    />
  );
}

/* ───────── Celular ───────── */
function LinhaMobile({ c, podeGerenciar }: { c: ColaboradorLinha; podeGerenciar: boolean }) {
  const Caixa = podeGerenciar ? Link : SemLink;
  return (
    <Caixa href={`/colaboradores/${c.id}/editar`} data-colaborador-id={c.id} className={cn("flex items-start gap-3 p-3 active:bg-surface-alt", !c.ativo && "opacity-60")}>
      <AvatarTecnico nome={c.nome} fotoUrl={c.foto} size={44} />
      <div className="min-w-0 flex-1">
        <div className="flex items-start justify-between gap-2">
          <p data-nome className="font-semibold text-ink leading-tight truncate">{c.nome}</p>
          {podeGerenciar && <ChevronRight className="w-4 h-4 text-ink-subtle shrink-0 mt-0.5" aria-hidden />}
        </div>
        <p className="text-xs text-ink-muted truncate">{funcaoCargo(c)}</p>
        <div className="flex items-center gap-1.5 flex-wrap mt-1.5">
          {c.status !== "ATIVO" && <StatusColaboradorSelo status={c.status} demitidoEm={c.demitidoEm} />}
          <Equipes c={c} max={1} />
          <DocSelo c={c} /><SemNotificacaoSelo c={c} />
        </div>
      </div>
    </Caixa>
  );
}

/** O mesmo cartão sem navegação (quem não pode abrir a ficha) */
function SemLink({ href: _href, children, ...resto }: { href: string; children: React.ReactNode } & React.HTMLAttributes<HTMLDivElement>) {
  return <div {...resto}>{children}</div>;
}

/* ───────── Cards (desktop, alternativo) ───────── */
function Cards({ massa, itens, podeGerenciar }: { massa: boolean; itens: ColaboradorLinha[]; podeGerenciar: boolean }) {
  const Caixa = podeGerenciar ? Link : SemLink;
  return (
    <div className="grid grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4 gap-4" data-visao="cards">
      {itens.map((c) => (
        <div key={c.id} className="relative">
        {massa && <CheckboxLinha id={c.id} rotulo={c.nome} className="absolute top-2 left-2 z-10 bg-white rounded p-1.5 m-0 shadow-sm" />}
        <Caixa href={`/colaboradores/${c.id}/editar`} data-colaborador-id={c.id}
          className={cn("h-full group bg-white border border-surface-border rounded-card p-4 transition-all flex flex-col gap-3", podeGerenciar && "hover:shadow-md hover:border-primary-300", !c.ativo && "opacity-60")}>
          <div className="flex items-start gap-3">
            <AvatarTecnico nome={c.nome} fotoUrl={c.foto} size={56} />
            <div className="min-w-0 flex-1">
              <div className="flex items-start justify-between gap-2">
                <h3 data-nome className="font-semibold text-ink leading-tight truncate group-hover:text-primary-600">{c.nome}</h3>
                <StatusColaboradorSelo status={c.status} demitidoEm={c.demitidoEm} className="shrink-0" />
              </div>
              <p data-cargo className="text-sm text-ink-muted truncate">{c.cargo ?? c.funcaoLabel}</p>
              {c.cargo && <p className="text-xs text-ink-subtle truncate">{c.funcaoLabel}</p>}
            </div>
          </div>
          <div className="flex items-center gap-1.5 flex-wrap"><Equipes c={c} /><DocSelo c={c} /><SemNotificacaoSelo c={c} /></div>
          <p className="mt-auto text-xs text-ink-muted truncate flex items-center gap-1.5 pt-2 pr-8 border-t border-surface-border/70">
            <Phone className="w-3.5 h-3.5 shrink-0" /> {formatarTelefone(c.telefone)}
            <span className="ml-auto inline-flex items-center gap-1 text-ink-subtle"><Users className="w-3.5 h-3.5" />{c.atividades} ativ.</span>
          </p>
        </Caixa>
        {/* Fora do link (o modal não navega ao fechar): o mesmo Inativar/Reativar da lista */}
        <span className="absolute bottom-2 right-2" data-acoes-cartao={c.id}>
          <InativarRegistro url={`/api/tecnicos/${c.id}`} modulo="equipes" acaoReativar="gerenciar" ativo={c.ativo} nome={c.nome} entidade="colaborador" {...readmitir(c)} />
        </span>
        </div>
      ))}
    </div>
  );
}
