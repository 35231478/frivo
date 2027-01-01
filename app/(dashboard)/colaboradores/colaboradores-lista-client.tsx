"use client";

import { fraseVazia } from "@/lib/listagem/frase-vazia";
import { CheckboxLinha, CheckboxPagina, useAcoesMassaDisponiveis } from "@/components/acoes-massa/selecao";
import { useMemo, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { BadgeCheck, BellOff, CheckCircle2, ChevronRight, FileUp, FileWarning, FileX, Pencil, Phone, Plane, Star, UserX, Users, UsersRound, Ban, Sheet } from "lucide-react";
import { GavetaEquipes } from "@/components/equipes/gaveta-equipes";
import { PARAMS_GAVETA, inicioDaGaveta } from "@/lib/equipes/endereco";
import { cn, formatarCpfCnpj, formatarData, formatarDataHora, formatarTelefone } from "@/lib/utils";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import { AvatarTecnico } from "@/components/ui/avatar-tecnico";
import { textoDemitido } from "@/lib/colaborador/demissao";
import { CadastroRapidoModal, type CampoRapido } from "@/components/ui/select-cadastro-rapido";
import { TECNICO } from "@/components/cadastro-rapido/definicoes";
import { BarraCartoes } from "@/components/listagem/barra-cartoes";
import { CaixasEscolhas } from "@/components/listagem/filtro-escolhas";
import { useListagemUrl } from "@/components/listagem/use-listagem-url";
import { AlternarVisao, CampoBusca, sugerirPorUrl, Paginacao, SelectFiltro, type Opcao } from "@/components/listagem/listagem-ui";
import { BotaoNovo, CabecalhoLista, MaisAcoes, type AcaoLista } from "@/components/listagem/cabecalho-lista";
import { BarraDaLista, BotaoFiltros, ContadoresLista, FiltrosAplicados, type Contador } from "@/components/listagem/filtros-lista";
import type { FiltroDef } from "@/components/listagem/barra-filtros";
import { TabelaPro, type ColunaPro } from "@/components/listagem/tabela-pro";
import { detalheDaLocalizacao, ROTULO_LOCALIZACAO, type SituacaoLocalizacao } from "@/lib/colaborador/localizacao";
import { PLANILHA } from "@/lib/planilha";
import { textoSemNotificacoes } from "@/lib/push/regras-app";
import { toast } from "@/components/ui/avisos";
import type { FiltrosColaboradores, OrdemColaboradores } from "@/lib/colaborador-listagem";
import { GavetaImportacao } from "@/components/importacao/gaveta-importacao";
import { MSG_RT_SEM_CREA, ROTULO_CAMPO, ROTULO_RT, gravarFuncao } from "@/lib/colaborador/funcao";
import { TAMANHO_OPERACIONAL } from "@/lib/listagem";
import { AcaoVazio } from "@/components/listagem/acao-vazio";
import { PrimeiraVez, SemResultado } from "@/components/ui/sem-dado";
import { etiquetaDeOpcao, etiquetaDeCadastro } from "@/lib/listagem/etiqueta-filtro";
import { soAtivos } from "@/lib/listagem/ativo-ou-escolhido";


export type ColaboradorLinha = {
  id: string; nome: string; funcao: string; funcaoLabel: string; cargo: string | null;
  telefone: string; email: string | null; ativo: boolean; status: string; demitidoEm?: string | null; especialidades: string[];
  /** O login deste e-mail já entrou (lib/colaborador/email-confirmado) */
  emailConfirmado?: boolean;
  /** Colunas opcionais do Field. O CPF vem nulo para quem não gerencia a equipe */
  cpf?: string | null; endereco?: string | null; admitidoEm?: string | null;
  foto: string | null; equipes: { id: string; nome: string; cor: string }[]; lider: boolean; semEquipe: boolean;
  atividades: number; documento: { nome: string; data: string; vencido: boolean } | null;
  /** Aviso obrigatório pela empresa e o celular não recebe: há quantos dias (null = recebe, ou nada é obrigatório) */
  semNotificacaoDias?: number | null;
  /** O celular manda a posição? undefined = quem vê a lista não gerencia a equipe (a coluna some); null = não se aplica */
  localizacao?: SituacaoLocalizacao | null;
};

interface Props {
  itens: ColaboradorLinha[];
  total: number;
  filtros: FiltrosColaboradores;
  /** As vagas de técnico do plano; null = sem limite */
  vagas?: { usados: number; limite: number } | null;
  podeVerPlano?: boolean;
  opcoes: { funcoes: Opcao[]; cargos: Opcao[]; equipes: Opcao[] };
  resumo: { ativos: number; inativos: number; demitidos?: number; semEquipe: number; ausentes: number; docVencido: number; docVencendo: number; semNotificacoes?: number };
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

/** "8 de 10 técnicos de campo habilitados": o limite do plano conta quem é da equipe de campo */
const textoVagas = (v: { usados: number; limite: number }) => `${v.usados} de ${v.limite} ${v.limite === 1 ? "técnico de campo habilitado" : "técnicos de campo habilitados"}`;

/** "Técnico de campo · Eletricista" — função e cargo (o que houver). */
const funcaoCargo = (c: ColaboradorLinha) => [c.cargo, c.funcaoLabel].filter(Boolean).filter((v, i, a) => a.indexOf(v) === i).join(" · ");

export function ColaboradoresListaClient({ itens, total, filtros: f, opcoes, resumo, vagas = null, podeVerPlano = false }: Props) {
  const massa = useAcoesMassaDisponiveis("colaboradores");
  const { pode } = usePermissoes();
  const podeGerenciar = pode("equipes", "gerenciar");
  const podeAcesso = pode("configuracoes", "gerenciar");
  // Mesmo hook das listagens de Equipamentos e Veículos
  const { visao, trocarVisao, busca, setBusca, navegar, limpar, pendente } = useListagemUrl({ chave: "colaboradores", qAtual: f.q, rota: "/colaboradores" });
  const roteador = useRouter();
  const sugerir = useMemo(() => sugerirPorUrl("/api/listas/sugestoes?lista=colaboradores"), []);
  const [novoAberto, setNovoAberto] = useState(false);
  const novoUsaApp = useRef(false);
  const [importando, setImportando] = useState(false);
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
  const filtros = filtrosColaboradores({ f, opcoes, navegar });

  // Os contadores da equipe (só os que têm contagem; Ativos sempre). Ativos volta ao padrão: ativos, sem atalho
  const contadores: Contador[] = [
    { id: "ativos", rotulo: "Ativos", valor: resumo.ativos, principal: true, icone: CheckCircle2, cor: "text-ok-texto", ativo: f.status === "ativo" && !f.aviso, onClick: () => navegar({ status: null, inativos: null, aviso: null }) },
    { id: "inativos", rotulo: "Inativos", valor: resumo.inativos, icone: Ban, cor: "text-ink-muted", ativo: f.status === "inativo", onClick: () => navegar({ status: f.status === "inativo" ? null : "inativo", inativos: null, aviso: null }) },
    { id: "demitidos", rotulo: "Demitidos", valor: resumo.demitidos ?? 0, icone: UserX, cor: "text-atrasado", ativo: f.status === "demitido", onClick: () => navegar({ status: f.status === "demitido" ? null : "demitido", inativos: null, aviso: null }) },
    { id: "sem_equipe", rotulo: "Sem equipe", valor: resumo.semEquipe, icone: UserX, cor: "text-atencao-texto", ativo: f.aviso === "sem_equipe", onClick: () => alternarAviso("sem_equipe") },
    { id: "ausente", rotulo: "Férias / afastados", valor: resumo.ausentes, icone: Plane, cor: "text-acento-hover", ativo: f.aviso === "ausente", onClick: () => alternarAviso("ausente") },
    { id: "doc_vencido", rotulo: "Documento vencido", valor: resumo.docVencido, icone: FileX, cor: "text-atrasado", ativo: f.aviso === "doc_vencido", onClick: () => alternarAviso("doc_vencido") },
    { id: "doc_vencendo", rotulo: "Documento vencendo", valor: resumo.docVencendo, icone: FileWarning, cor: "text-atencao-texto", ativo: f.aviso === "doc_vencendo", onClick: () => alternarAviso("doc_vencendo") },
    { id: "sem_notificacoes", rotulo: "Sem notificações no celular", valor: resumo.semNotificacoes ?? 0, icone: BellOff, cor: "text-atencao-texto", ativo: f.aviso === "sem_notificacoes", onClick: () => alternarAviso("sem_notificacoes") },
  ];
  // Perfil com "Ocultar CPF, RG e documentos": sem os contadores de documento
  const contadoresUi = <ContadoresLista contadores={f.semDadosPessoais ? contadores.filter((c) => !c.id.startsWith("doc_")) : contadores} />;
  const alternar = <AlternarVisao visao={visao} onTrocar={trocarVisao} />;

  // Mais ações: o que antes eram botões soltos no alto (Importar planilha, Exportar para o Excel, Equipes).
  // A planilha (entrada e saída) só para quem gerencia a equipe: dados pessoais. A de saída leva o CPF: perfil com "Ocultar
  // CPF, RG e documentos" não a baixa, e o servidor recusa
  const maisAcoes: AcaoLista[] = [
    ...(podeGerenciar ? [
      { id: "importar", rotulo: "Importar planilha", icone: FileUp, onClick: () => setImportando(true), dados: { "data-importar": "colaboradores" } },
      ...(f.semDadosPessoais ? [] : [{ id: "exportar", rotulo: "Exportar para o Excel", icone: Sheet, href: "/api/importacao/colaboradores/exportar", download: true, dados: { "data-exportar-colaboradores": "" } } satisfies AcaoLista]),
    ] satisfies AcaoLista[] : []),
    { id: "equipes", rotulo: "Equipes", icone: UsersRound, onClick: () => setEquipesAberta(true), separar: podeGerenciar, dados: { "data-abrir-equipes": "" } },
  ];

  // Cadastro direto (mesmo mini-cadastro do #9/#10) + a função (as duas chaves da ficha, lib/colaborador/funcao) e cargo
  const camposNovo: CampoRapido[] = [
    ...TECNICO.campos,
    { nome: "campo", label: ROTULO_CAMPO, tipo: "select", colunas: 3, placeholder: "Sim", opcoes: [{ value: "nao", label: "Não" }] },
    { nome: "rt", label: ROTULO_RT, tipo: "select", colunas: 3, placeholder: "Não", opcoes: [{ value: "sim", label: "Sim" }] },
    { nome: "crea", label: "CREA (do responsável técnico)", colunas: 3, placeholder: "Ex: 5012345-D/SP", maxLength: 60 },
    ...(soAtivos(opcoes.cargos).length ? [{ nome: "cargoId", label: "Cargo", tipo: "select", colunas: 3, placeholder: "Sem cargo", opcoes: soAtivos(opcoes.cargos) } as CampoRapido] : []),
  ];

  return (
    <div className="space-y-3" data-listagem-colaboradores>
      <CabecalhoLista
        titulo="Colaboradores" total={total} carregando={pendente}
        busca={<CampoBusca valor={busca} onChange={setBusca} carregando={pendente} sugerir={sugerir} onEscolher={(s) => (s.href ? roteador.push(s.href) : setBusca(s.rotulo))} rotulo="Pesquisar colaborador" placeholder="Pesquisar colaboradores" />}
        filtros={<BotaoFiltros tela="colaboradores" filtros={filtros} navegar={navegar} />}
        maisAcoes={<MaisAcoes acoes={maisAcoes} />}
        novo={podeGerenciar ? <BotaoNovo rotulo="Novo colaborador" onClick={() => setNovoAberto(true)} dados={{ "data-novo-colaborador": "" }} /> : null}
      />
      {podeGerenciar && <GavetaImportacao entidade="colaboradores" aberto={importando} onFechar={() => setImportando(false)} onConcluido={() => roteador.refresh()} />}

      {/* Como no Field: quantos colaboradores o plano comporta; no limite, a faixa de aviso */}
      {vagas && (vagas.usados >= vagas.limite ? (
        <p role="status" data-vagas-plano="limite" className="flex flex-wrap items-center gap-x-2 gap-y-1 rounded-card border border-atrasado/20 bg-atrasado-claro px-4 py-2.5 text-sm text-atrasado-texto">
          <span><strong>{textoVagas(vagas)}.</strong> Limite do plano atingido.</span>
          {podeVerPlano && <Link prefetch={false} href="/configuracoes/assinatura" className="font-semibold underline underline-offset-2">Ver plano e assinatura</Link>}
        </p>
      ) : <p data-vagas-plano="livre" className="text-sm text-ink-muted">{textoVagas(vagas)}</p>)}

      <FiltrosAplicados filtros={filtros} navegar={navegar} onLimpar={limpar} />

      {/* ── Resultados ── */}
      <div className={cn("transition-opacity", pendente && "opacity-60")}>
        {itens.length === 0 ? (
          <div className="bg-white border border-surface-border rounded-card overflow-hidden">
            <BarraDaLista esquerda={contadoresUi} />
            {filtrosAtivos > 0
              ? <SemResultado busca={f.q} onLimpar={limpar} />
              : <PrimeiraVez frase={fraseVazia("colaborador", { inativos: resumo.inativos + (resumo.demitidos ?? 0) })} acao={podeGerenciar && <AcaoVazio rotulo="Novo colaborador" onClick={() => setNovoAberto(true)} data-vazio-novo />} />}
          </div>
        ) : (
          <>
            <div className="md:hidden bg-white border border-surface-border rounded-card overflow-hidden">
              <BarraDaLista esquerda={contadoresUi} />
              <BarraCartoes colunas={[...(massa ? [{ id: "sel", titulo: "Selecionar a página", cabecalho: <CheckboxPagina /> }] : []), ...COLUNAS]}
                ordenacao={{ ativa: f.ordem, dir: f.dir, onOrdenar: (k) => ordenar(k as OrdemColaboradores) }} />
              <div className="divide-y divide-surface-border" data-visao="mobile">
                {itens.map((c) => (
                  <div key={c.id} className="flex items-stretch">
                    {massa && <div className="pl-3 pt-4"><CheckboxLinha id={c.id} rotulo={c.nome} /></div>}
                    <div className="min-w-0 flex-1"><LinhaMobile c={c} podeGerenciar={podeGerenciar} /></div>
                  </div>
                ))}
              </div>
            </div>
            {/* Desktop: tabela (padrão) ou cartões; os contadores e a troca lista/cartões na faixa de cima */}
            <div className="hidden md:block">
              {visao === "lista"
                ? <Tabela massa={massa} itens={itens} f={f} onOrdenar={ordenar} podeGerenciar={podeGerenciar} barra={contadoresUi} barraDireita={alternar} />
                : (
                  <div className="space-y-3">
                    <div className="bg-white border border-surface-border rounded-card overflow-hidden">
                      <BarraDaLista esquerda={contadoresUi} direita={alternar} className="border-b-0" />
                    </div>
                    <Cards massa={massa} itens={itens} podeGerenciar={podeGerenciar} />
                  </div>
                )}
            </div>
          </>
        )}
      </div>

      <Paginacao total={total} pagina={f.pagina} porPagina={f.porPagina} onNavegar={navegar} estilo="field" padrao={TAMANHO_OPERACIONAL} />

      <GavetaEquipes aberto={equipesAberta} onFechar={fecharEquipes} podeGerenciar={podeGerenciar} inicio={inicioEquipes} />
      {podeGerenciar && (
        <CadastroRapidoModal
          aberto={novoAberto} onFechar={() => setNovoAberto(false)} titulo="Novo colaborador"
          campos={camposNovo} linkCadastroCompleto={TECNICO.link} rotuloSalvar="Cadastrar colaborador"
          criar={async (v) => {
            const cpf = (v.cpf ?? "").replace(/\D/g, "");
            if (cpf.length !== 11) throw new Error("CPF deve ter 11 dígitos.");
            novoUsaApp.current = v.campo !== "nao";
            const funcao = gravarFuncao({ campo: novoUsaApp.current, rt: v.rt === "sim" });
            const crea = (v.crea ?? "").trim();
            if (funcao.tipo === "RESPONSAVEL_TECNICO" && !crea) throw new Error(MSG_RT_SEM_CREA);
            const res = await fetch("/api/tecnicos", {
              method: "POST", headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                nome: v.nome, cpf: `${cpf.slice(0, 3)}.${cpf.slice(3, 6)}.${cpf.slice(6, 9)}-${cpf.slice(9)}`, telefone: v.telefone,
                ...funcao, ...(crea && { crea }), ...(v.cargoId && { cargoId: v.cargoId }),
              }),
            });
            const d = await res.json().catch(() => ({}));
            if (!res.ok) throw new Error(d.erro ?? "Não foi possível cadastrar o colaborador. Tente de novo.");
            return { value: d.id, label: d.nome };
          }}
          // Mostra quem acabou de ser cadastrado (senão ele poderia cair em outra página da lista)
          onCriado={(o) => {
            setNovoAberto(false); toast("Colaborador cadastrado.");
            // Quem usa o app ainda não tem login: a ficha abre no convite, como ao salvar o cadastro completo
            if (novoUsaApp.current && podeAcesso) { roteador.push(`/colaboradores/${o.value}/editar?aba=acesso`); roteador.refresh(); return; }
            setBusca(o.label); navegar({ q: o.label, status: null, aviso: null, funcoes: null, cargo: null, equipe: null });
          }}
        />
      )}
    </div>
  );
}

/* ───────── Filtros (o painel do botão Filtros e as etiquetas) ───────── */
const ROTULO_STATUS: Record<string, string> = { inativo: "Inativos", demitido: "Demitidos", todos: "Todos" };
const AVISOS: { value: Exclude<FiltrosColaboradores["aviso"], "">; label: string }[] = [
  { value: "sem_equipe", label: "Sem equipe" }, { value: "ausente", label: "Férias / afastados" },
  { value: "doc_vencido", label: "Documento vencido" }, { value: "doc_vencendo", label: "Documento vencendo" },
  { value: "sem_notificacoes", label: "Sem notificações no celular" },
];

function filtrosColaboradores({ f, opcoes, navegar }: {
  f: FiltrosColaboradores; opcoes: Props["opcoes"]; navegar: (m: Record<string, string | null>) => void;
}): FiltroDef[] {
  const largo = "w-full max-w-none";
  return [
    {
      // "?inativos=1" é o endereço antigo de "todos": a etiqueta e o X valem para ele também
      id: "status", label: "Situação", params: ["status", "inativos"], etiqueta: () => etiquetaDeOpcao("Situação", f.status, ROTULO_STATUS),
      render: () => (
        <SelectFiltro valor={f.status === "ativo" ? "" : f.status} onChange={(v) => navegar({ status: v || null, inativos: null })} vazio="Ativos" rotulo="Situação" className={largo}
          opcoes={[{ value: "inativo", label: "Inativos" }, { value: "demitido", label: "Demitidos" }, { value: "todos", label: "Todos" }]} />
      ),
    },
    {
      id: "funcoes", label: "Função", params: ["funcoes"],
      etiqueta: () => etiquetaDeOpcao("Função", f.funcoes.join(","), opcoes.funcoes),
      render: () => <CaixasEscolhas rotulo="Função" opcoes={opcoes.funcoes} valor={f.funcoes.join(",")} onChange={(v) => navegar({ funcoes: v })} />,
    },
    ...(opcoes.cargos.length || f.cargo ? [{
      id: "cargo", label: "Cargo", params: ["cargo"], etiqueta: () => etiquetaDeCadastro("Cargo", f.cargo, opcoes.cargos),
      render: () => <SelectFiltro rotulo="Cargo" valor={f.cargo} onChange={(v) => navegar({ cargo: v || null })} vazio="Todos os cargos" className={largo} opcoes={opcoes.cargos} />,
    } satisfies FiltroDef] : []),
    ...(opcoes.equipes.length || f.equipe ? [{
      id: "equipe", label: "Equipe", params: ["equipe"], etiqueta: () => etiquetaDeCadastro("Equipe", f.equipe, opcoes.equipes),
      render: () => <SelectFiltro rotulo="Equipe" valor={f.equipe} onChange={(v) => navegar({ equipe: v || null })} vazio="Todas as equipes" className={largo} opcoes={opcoes.equipes} />,
    } satisfies FiltroDef] : []),
    {
      // Os atalhos dos contadores (Sem equipe, Férias / afastados, documentos, notificações)
      id: "aviso", label: "Avisos", params: ["aviso"], etiqueta: () => etiquetaDeOpcao("Avisos", f.aviso, AVISOS),
      render: () => (
        <SelectFiltro rotulo="Avisos" valor={f.aviso} onChange={(v) => navegar({ aviso: v || null, ...(v && f.status === "inativo" ? { status: null } : {}) })} vazio="Todas" className={largo} opcoes={AVISOS.filter((a) => !f.semDadosPessoais || !a.value.startsWith("doc_"))} />
      ),
    },
  ];
}

/* ───────── Localização ───────── */
/** "Ativa", "Inativa" ou "Desligada" (com o ponto, como no Field); passar o mouse mostra a última posição */
function LocalizacaoSelo({ s, comNome }: { s: SituacaoLocalizacao | null | undefined; comNome?: boolean }) {
  if (!s) return <span className="text-ink-subtle">—</span>;
  return (
    <span data-localizacao={s.estado} title={detalheDaLocalizacao(s, formatarDataHora)} className="inline-flex items-center gap-1.5 text-[13px] text-ink whitespace-nowrap">
      <span aria-hidden className={cn("w-1.5 h-1.5 rounded-full", s.estado === "ATIVA" ? "bg-ok" : s.estado === "INATIVA" ? "bg-atencao" : "bg-ink-subtle")} />
      {comNome ? `Localização ${ROTULO_LOCALIZACAO[s.estado].toLowerCase()}` : ROTULO_LOCALIZACAO[s.estado]}
    </span>
  );
}

/* ───────── Equipes / avisos ───────── */
/** `linha`: na tabela, tudo numa linha só, com a estrela no lugar da palavra "Líder" */
function Equipes({ c, max = 2, linha }: { c: ColaboradorLinha; max?: number; linha?: boolean }) {
  if (c.semEquipe) return <span data-sem-equipe className="inline-flex items-center gap-1 text-[11px] font-medium px-2 py-0.5 rounded-full text-atencao-texto bg-atencao-claro"><UserX className="w-3 h-3" /> Sem equipe</span>;
  return (
    <span className={cn("items-center gap-1", linha ? "flex min-w-0" : "inline-flex flex-wrap max-w-full")}>
      {c.lider && linha && <Star role="img" aria-label="Líder de equipe" className="w-3.5 h-3.5 shrink-0 fill-current text-primary-600" data-selo-lider />}
      {c.lider && !linha && <span title="Líder de equipe" data-selo-lider className="text-[11px] font-semibold px-1.5 py-0.5 rounded bg-primary-50 text-primary-700">Líder</span>}
      {c.equipes.slice(0, max).map((e) => (
        <span key={e.id} title={e.nome} className="inline-flex items-center gap-1 text-[11px] text-ink bg-surface-alt border border-surface-border px-1.5 py-0.5 rounded-full min-w-0 max-w-full">
          <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: e.cor }} /><span className="truncate">{e.nome}</span>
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
  { id: "equipe", titulo: "Equipe", largura: 200 },
  { id: "contato", titulo: "Telefone", largura: 124, classe: "truncate" },
  { id: "email", titulo: "E-mail", ordenar: "email", largura: 176 },
  { id: "avisos", titulo: "Avisos", largura: 148 },
  { id: "status", titulo: "Situação", ordenar: "status", largura: 92 },
  { id: "localizacao", titulo: "Localização", largura: 118 },
  // As colunas do Field que o Frivo mostra sob pedido (Colunas): escondidas por padrão
  { id: "cpf", titulo: "CPF", ordenar: "cpf", largura: 130, classe: "truncate", oculta: true },
  { id: "endereco", titulo: "Endereço", largura: 240, classe: "truncate", oculta: true },
  { id: "admissao", titulo: "Admissão", ordenar: "admissao", largura: 104, oculta: true },
  { id: "demissao", titulo: "Demissão", ordenar: "demissao", largura: 104, oculta: true },
  { id: "atividades", titulo: "Atividades", ordenar: "atividades", largura: 104, alinhar: "direita", oculta: true },
  { id: "acoes", titulo: "Editar", fixa: true, largura: 60, alinhar: "direita", classe: "py-0.5" },
];

/**
 * A ficha do colaborador (CPF, documentos) só abre para quem tem Equipes › gerenciar — a página e a
 * rota recusam os demais. Sem a permissão, o nome não é link e a linha não tem Editar nem Inativar.
 */
function Tabela({ massa, itens, f, onOrdenar, podeGerenciar, barra, barraDireita }: {
  massa: boolean; itens: ColaboradorLinha[]; f: FiltrosColaboradores; onOrdenar: (k: OrdemColaboradores) => void; podeGerenciar: boolean;
  barra?: React.ReactNode; barraDireita?: React.ReactNode;
}) {
  return (
    <TabelaPro
      tela="colaboradores" className="bg-white border border-surface-border rounded-card overflow-hidden" atributos={{ "data-visao": "lista", "data-tabela-colaboradores": true }}
      ordenacao={{ ativa: f.ordem, dir: f.dir, onOrdenar: (k) => onOrdenar(k as OrdemColaboradores) }}
      barra={barra} barraDireita={barraDireita}
      colunas={[
        ...(massa ? [{ id: "sel", titulo: "Selecionar a página", fixa: true, largura: 36, cabecalho: <CheckboxPagina />, classe: "pl-3" }] : []),
        ...(itens.some((c) => c.localizacao !== undefined) ? COLUNAS : COLUNAS.filter((c) => c.id !== "localizacao")),
      ]}
      linhas={itens.map((c) => {
        const nome = <><AvatarTecnico nome={c.nome} fotoUrl={c.foto} size={26} /><span data-nome className={cn(PLANILHA.nome, "truncate")}>{c.nome}</span></>;
        const contato = formatarTelefone(c.telefone);
        return {
          id: c.id, atributos: { "data-colaborador-id": c.id }, classe: c.ativo ? undefined : "opacity-60",
          href: podeGerenciar ? `/colaboradores/${c.id}/editar` : undefined,
          titulos: { colaborador: c.nome, cargo: funcaoCargo(c), contato },
          celulas: {
            sel: massa ? <CheckboxLinha id={c.id} rotulo={c.nome} /> : null,
            colaborador: podeGerenciar
              ? <Link prefetch={false} href={`/colaboradores/${c.id}/editar`} className="flex items-center gap-2 min-w-0 hover:text-primary-600">{nome}</Link>
              : <span className="flex items-center gap-2 min-w-0">{nome}</span>,
            cargo: <span data-cargo className="text-ink">{funcaoCargo(c)}</span>,
            equipe: <Equipes c={c} max={1} linha />,
            contato: <span className={PLANILHA.apagado}>{contato}</span>,
            atividades: <span className="tabular-nums">{c.atividades}</span>,
            avisos: c.documento || c.semNotificacaoDias != null
              ? <span className="inline-flex flex-wrap gap-1 max-w-full"><DocSelo c={c} /><SemNotificacaoSelo c={c} compacto /></span>
              : <span className="text-xs text-ink-subtle">—</span>,
            status: <StatusColaboradorSelo status={c.status} demitidoEm={c.demitidoEm} />,
            localizacao: <LocalizacaoSelo s={c.localizacao} />,
            cpf: c.cpf ? <span className="tabular-nums" data-cpf>{formatarCpfCnpj(c.cpf)}</span> : <span className="text-ink-subtle">—</span>,
            email: c.email ? (
              <span className="flex items-center gap-1 min-w-0">
                <span className={cn(PLANILHA.apagado, "truncate")} title={c.email}>{c.email}</span>
                {c.emailConfirmado && <span role="img" aria-label="E-mail confirmado" title="E-mail confirmado: o acesso com este endereço já foi usado" data-email-confirmado className="shrink-0"><BadgeCheck className="w-3.5 h-3.5 text-ok-texto" aria-hidden /></span>}
              </span>
            ) : <span className="text-ink-subtle">—</span>,
            endereco: c.endereco ? <span className={PLANILHA.apagado} title={c.endereco}>{c.endereco}</span> : <span className="text-ink-subtle">—</span>,
            admissao: c.admitidoEm ? <span className={PLANILHA.data}>{formatarData(c.admitidoEm)}</span> : <span className="text-ink-subtle">—</span>,
            demissao: c.demitidoEm ? <span className={PLANILHA.data}>{formatarData(c.demitidoEm)}</span> : <span className="text-ink-subtle">—</span>,
            acoes: (
              <span className="inline-flex items-center justify-end gap-0.5" data-acoes-colaborador={c.id}>
                {/* Como no Field, a linha só tem o Editar; Inativar, Demitir e Readmitir ficam no topo da ficha.
                    Quem só visualiza não abre a ficha (o servidor recusaria): a linha fica sem botão */}
                {podeGerenciar && (
                  <Link prefetch={false} href={`/colaboradores/${c.id}/editar`} title="Editar" aria-label={`Editar ${c.nome}`} data-editar-colaborador
                    className="p-1.5 rounded text-ink-muted hover:text-primary-600 hover:bg-primary-50"><Pencil className="w-4 h-4" aria-hidden /></Link>
                )}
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
          {c.localizacao && <LocalizacaoSelo s={c.localizacao} comNome />}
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
        </div>
      ))}
    </div>
  );
}
