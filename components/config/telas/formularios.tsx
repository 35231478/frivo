"use client";

import { ExcluirRegistro, ItemExcluirRegistro } from "@/components/exclusao/excluir-registro";
import { confirmar, toast } from "@/components/ui/avisos";
import { Fragment, useState, useEffect, useMemo, useRef, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { FormField, FormGrid } from "@/components/ui/form-field";
import { Select } from "@/components/ui/select";
import { ToggleSwitch } from "@/components/ui/toggle-switch";
import { Dica } from "@/components/ui/dica";
import { InativarRegistro } from "@/components/ui/inativar-registro";
import { Drawer } from "@/components/ui/drawer";
import { BOTAO_NOME } from "@/components/ui/acoes-linha";
import { ItemMenu, MenuAcoes } from "@/components/ui/menu-acoes";
import { BOTAO_SECUNDARIO, BotaoNovo, CabecalhoLista, MaisAcoes } from "@/components/listagem/cabecalho-lista";
import { SomenteLeitura, erroDaResposta, usePodeGerenciarConfig } from "@/components/config/permissao-config";
import { CampoBusca, Paginacao, SkeletonLista } from "@/components/listagem/listagem-ui";
import { CheckboxSelecao, CheckboxSelecaoPagina, SelecaoLinhasProvider, useSelecaoLinhas } from "@/components/listagem/selecao-linhas";
import { proximaOrdem, semAcento, TAMANHO_OPERACIONAL, type Ordem } from "@/lib/listagem";
import { ordenarFormularios } from "@/lib/formularios/ordenar-lista";
import { AbasSituacao, type AbaAtivosInativos } from "@/components/listagem/abas-situacao";
import { LugarBarraCartoes } from "@/components/listagem/barra-cartoes";
import { TabelaPro, type ColunaPro } from "@/components/listagem/tabela-pro";
import { PLANILHA } from "@/lib/planilha";
import { cn, formatarData } from "@/lib/utils";
import { ConstrutorPerguntas, MAX_DESCRICAO, comChave, copiarPerguntas, type PerguntaTela } from "@/components/config/formularios/construtor";
import { MODELOS_FORMULARIO, type ModeloFormulario } from "@/lib/formularios/modelos";
import { duplicarPergunta, ehEscolha, erroSemPerguntas, opcoesDaEscolha, problemaDaCondicao, problemaDaPergunta } from "@/lib/formularios/perguntas";
import { pontosParaGravar } from "@/lib/os/ficha/formularios-field";
import { BibliotecaFormularios } from "@/components/config/formularios/biblioteca";
import { FormularioHistorico, FormularioVinculos } from "@/components/config/formularios/vinculos-historico";
import { MAX_BYTES_MODELO, MSG_MODELO_GRANDE, lerArquivoDeModelo, modeloParaArquivo, nomeDoArquivo } from "@/lib/formularios/exportacao";
import { PERIODOS_DATA, dentroDoPeriodo, type PeriodoData } from "@/lib/formularios/filtros";
import {
  Archive, ArchiveRestore, Pencil, Check, Copy, FilePlus2,
  ListChecks, Link2, History, Upload, FileDown, FileSpreadsheet, BookOpen,
} from "lucide-react";
import { PrimeiraVez, SemResultado, ErroAoCarregar } from "@/components/ui/sem-dado";

const AJUDA = "Perguntas que o técnico responde no celular, por equipamento. Os tipos de equipamento e de OS que pedem cada formulário ficam na aba Vínculos. Arquivar tira o formulário das próximas OS; as respostas já dadas continuam no histórico.";

// Modelo único (22/12): a lista no padrão do Field (Nome, Visibilidade, Perguntas, Criado em, Última atualização)
const COLUNA_SELECAO: ColunaPro = { id: "sel", titulo: "Selecionar", cabecalho: <CheckboxSelecaoPagina />, fixa: true, largura: 44 };
const COLUNAS: ColunaPro[] = [
  { id: "nome", titulo: "Nome", ordenar: "nome", obrigatoria: true, minimo: 160 },
  { id: "visibilidade", titulo: "Visibilidade", ordenar: "visibilidade", largura: 128 },
  { id: "campos", titulo: "Perguntas", ordenar: "campos", largura: 124, alinhar: "direita" },
  { id: "criadoEm", titulo: "Criado em", ordenar: "criadoEm", largura: 140 },
  { id: "atualizadoEm", titulo: "Última atualização", ordenar: "atualizadoEm", largura: 178 },
  { id: "acoes", titulo: "Ações", fixa: true, grudada: true, largura: 184, alinhar: "direita" },
];

const ABAS: readonly { id: AbaAtivosInativos; label: string }[] = [{ id: "ativos", label: "Ativos" }, { id: "inativos", label: "Arquivados" }];
type Visibilidade = "PUBLICO" | "INTERNO";
const ROTULO_VISIBILIDADE: Record<Visibilidade, string> = { PUBLICO: "Público", INTERNO: "Interno" };
const DICA_VISIBILIDADE = "Público: as respostas saem no relatório do cliente. Interno: ficam só na gestão, também nas OS já respondidas.";

interface Campo {
  id?: string; label: string; descricao?: string | null; tipo: string; obrigatorio: boolean; ordem: number; opcoes?: unknown; pontos?: unknown;
  condicoes?: { campoOrigemId: string; operador: string; valor: string }[] | null;
}
/** Data e hora como no Field: 24/08/2026 17:36 */
const dataHora = (d: string) => formatarData(d, "dd/MM/yyyy HH:mm");
/** Limite do nome do formulário (o mesmo do Field) */
const MAX_NOME = 255;
// CF-02 (decisão do Edione, 17/12): o "Tipo de OS vinculado" do formulário saiu (não decidia nada: vale o vínculo por tipo
// de equipamento e de OS, em Tipos de equipamento). O valor antigo fica no banco; a tela não lê nem grava mais.
interface Formulario {
  id: string; nome: string; descricao?: string | null; campos: Campo[];
  visibilidade?: Visibilidade; avaliado?: boolean; criadoEm?: string; atualizadoEm?: string;
  /** Importado da biblioteca de climatização ("split/preventiva-mensal@1") */
  origemBiblioteca?: string | null;
}
type DadosGerais = { nome: string; descricao: string; visibilidade: Visibilidade; avaliado: boolean };
const GERAIS_VAZIO: DadosGerais = { nome: "", descricao: "", visibilidade: "PUBLICO", avaliado: false };
const geraisDe = (f: Formulario): DadosGerais => ({ nome: f.nome, descricao: f.descricao ?? "", visibilidade: f.visibilidade ?? "PUBLICO", avaliado: !!f.avaliado });

/** Baixa um arquivo gerado na tela */
function baixar(blob: Blob, nome: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url; a.download = nome;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const porNome = (a: { nome: string }, b: { nome: string }) => a.nome.localeCompare(b.nome, "pt-BR");

/** Lê uma lista da API; falha (rede, status ou resposta que não é lista) vira erro com a mensagem a mostrar (C4) */
async function lerLista<T>(url: string, reserva: string): Promise<T[]> {
  const r = await fetch(url).catch(() => null);
  if (!r) throw new Error("Sem conexão. Tente de novo.");
  if (!r.ok) throw new Error(await erroDaResposta(r, reserva));
  const d = await r.json().catch(() => null);
  if (!Array.isArray(d)) throw new Error(reserva);
  return d as T[];
}

/** A escolha grava só as opções preenchidas; o resto do `opcoes` vai como veio (campo não mexido não muda) */
const opcoesParaGravar = (c: Campo) => (ehEscolha(c.tipo) && Array.isArray(c.opcoes)
  ? (c.opcoes as unknown[]).map((o) => String(o).trim()).filter(Boolean)
  : c.opcoes);

/** Os pontos de cada opção (OS igual ao Field, parte 3): só na escolha que tem pontos; sem eles não vão (ficam como estão) */
const pontosDaPergunta = (c: Campo) => (ehEscolha(c.tipo) && c.pontos != null
  ? pontosParaGravar(opcoesDaEscolha(opcoesParaGravar(c)), (c.pontos ?? null) as Record<string, number> | null)
  : undefined);

/**
 * Configurações › Formulários: os modelos de formulário (checklist) das atividades da OS, no padrão de
 * lista — busca, tabela no desktop e cartões no celular. Novo, Editar e Inativar só para quem tem
 * Configurações › Gerenciar (o servidor recusa de qualquer jeito); sem ela, a tela é só leitura.
 * Toda gravação avisa (toast) e nenhuma falha fica em silêncio.
 */
export function TelaFormularios() {
  const podeGerenciar = usePodeGerenciarConfig();
  const [formularios, setFormularios] = useState<Formulario[] | null>(null);
  const [editando, setEditando] = useState<string | "novo" | null>(null);
  const [abaForm, setAbaForm] = useState<"campos" | "vinculos" | "historico">("campos");
  const [form, setForm] = useState<DadosGerais>(GERAIS_VAZIO);
  const [campos, setCampos] = useState<PerguntaTela[]>([]);
  /** Muda a cada formulário carregado: o construtor recomeça (cartões abertos e prévia) */
  const [carga, setCarga] = useState(0);
  /** Novo formulário: primeiro escolhe por onde começar (em branco ou um modelo pronto) */
  const [escolhendoModelo, setEscolhendoModelo] = useState(false);
  /** A biblioteca de modelos de climatização (gaveta própria) */
  const [biblioteca, setBiblioteca] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const [exportandoExcel, setExportandoExcel] = useState(false);
  const [erro, setErro] = useState("");
  const [busca, setBusca] = useState("");
  const [aba, setAba] = useState<AbaAtivosInativos>("ativos");
  const [filtroVisibilidade, setFiltroVisibilidade] = useState<"" | Visibilidade>("");
  const [filtroCriacao, setFiltroCriacao] = useState<PeriodoData>("");
  const [filtroAtualizacao, setFiltroAtualizacao] = useState<PeriodoData>("");
  const [inativos, setInativos] = useState<Formulario[] | null>(null);
  const [ordem, setOrdem] = useState<Ordem>({ campo: "nome", dir: "asc" });
  const [pagina, setPagina] = useState(1);
  const [porPagina, setPorPagina] = useState<number>(TAMANHO_OPERACIONAL);

  // auditoria 05/12, C4: falha na leitura é ERRO (mensagem + Tentar de novo), não "Nenhum formulário cadastrado"
  const [erroLista, setErroLista] = useState("");
  /** O formulário do Arquivar ou Desarquivar escolhido no menu da linha */
  const [arquivando, setArquivando] = useState<Formulario | null>(null);
  /** Celular: os filtros abrem pelo Filtrar do topo */
  const [filtrosAbertos, setFiltrosAbertos] = useState(false);
  const arquivoRef = useRef<HTMLInputElement>(null);
  async function carregarLista() {
    setErroLista(""); setFormularios(null); setInativos(null);
    const reserva = "Não foi possível carregar os formulários. Tente de novo.";
    try {
      const [at, inat] = await Promise.all([lerLista<Formulario>("/api/formularios", reserva), lerLista<Formulario>("/api/formularios?inativos=1", reserva)]);
      setFormularios(at); setInativos(inat);
    } catch (e) { setErroLista((e as Error).message); }
  }
  useEffect(() => {
    void carregarLista();
  }, []);

  function abrirNovo() {
    setForm(GERAIS_VAZIO);
    setCampos([]);
    setEditando("novo");
    setEscolhendoModelo(true);
    setAbaForm("campos");
    setErro("");
  }

  function usarModelo(m: ModeloFormulario | null) {
    setForm((f) => ({ ...f, nome: m?.nome ?? "" }));
    setCampos((m?.campos ?? []).map((c) => comChave(duplicarPergunta(c))));
    setCarga((n) => n + 1);
    setEscolhendoModelo(false);
  }

  function abrir(f: Formulario) {
    setForm(geraisDe(f));
    setCampos(f.campos.map(comChave)); // o campo vem inteiro (id e opcoes como estão): sem mexer, volta igual
    setCarga((n) => n + 1);
    setEditando(f.id);
    setEscolhendoModelo(false);
    setAbaForm("campos");
    setErro("");
  }

  /** Clonar o formulário: abre um NOVO com tudo copiado (perguntas sem id); só existe depois do Salvar */
  function duplicarFormulario(f: Formulario) {
    setForm({ ...geraisDe(f), nome: `${f.nome} (cópia)` });
    setCampos(copiarPerguntas(f.campos));
    setCarga((n) => n + 1);
    setEditando("novo");
    setEscolhendoModelo(false);
    setAbaForm("campos");
    setErro("");
  }

  /** Exportar modelo: o formulário gravado num arquivo .json (definições gerais e perguntas) */
  function exportarModelo(f: Formulario) {
    const blob = new Blob([JSON.stringify(modeloParaArquivo(f), null, 2)], { type: "application/json" });
    baixar(blob, nomeDoArquivo(f.nome, "json"));
  }

  async function exportarExcel(f: Formulario) {
    setExportandoExcel(true);
    const r = await fetch(`/api/formularios/${f.id}/excel`).catch(() => null);
    setExportandoExcel(false);
    if (!r?.ok) { toast(r ? await erroDaResposta(r, "Não foi possível exportar. Tente de novo.") : "Sem conexão. Tente de novo.", "erro"); return; }
    baixar(await r.blob(), nomeDoArquivo(f.nome, "xlsx"));
  }

  async function importar(e: React.ChangeEvent<HTMLInputElement>) {
    const arq = e.target.files?.[0];
    e.target.value = ""; // o mesmo arquivo pode ser escolhido de novo
    if (!arq) return;
    if (arq.size > MAX_BYTES_MODELO) { toast(MSG_MODELO_GRANDE, "erro"); return; }
    const lido = lerArquivoDeModelo(await arq.text());
    if (!lido.ok) { toast(lido.erro, "erro"); return; }
    const m = lido.formulario;
    setForm({ nome: m.nome, descricao: m.descricao ?? "", visibilidade: m.visibilidade, avaliado: m.avaliado });
    setCampos(copiarPerguntas(m.campos));
    setCarga((n) => n + 1);
    setEditando("novo");
    setEscolhendoModelo(false);
    setAbaForm("campos");
    setErro("");
    toast("Modelo importado. Revise e salve.");
  }

  async function salvar() {
    if (!form.nome.trim()) { setErro("Informe o nome do formulário."); return; }
    const semPerguntas = erroSemPerguntas(campos);
    if (semPerguntas) { setErro(semPerguntas); return; }
    const camposValidos = campos.filter((c) => c.label.trim());
    const problema = camposValidos.map((c, i) => [c, problemaDaPergunta(c) ?? problemaDaCondicao(c, i, camposValidos)] as const).find(([, p]) => p);
    if (problema) { setErro(`“${problema[0].label.trim()}”: ${problema[1]}`); return; }

    setSalvando(true); setErro("");
    const origens = new Set(camposValidos.flatMap((c) => (c.condicao ? [c.condicao.origem] : [])));
    const payload = {
      ...form,
      // id dos campos existentes: o servidor atualiza no lugar (removido vira inativo, não é apagado)
      campos: camposValidos.map((c, i) => ({
        id: c.id, label: c.label, ...(c.descricao !== undefined && { descricao: c.descricao }), tipo: c.tipo, obrigatorio: c.obrigatorio, ordem: i + 1,
        opcoes: opcoesParaGravar(c), pontos: pontosDaPergunta(c),
        // A condição vai com a chave da pergunta de origem: a gravada é o próprio id; a nova manda a provisória
        ...(origens.has(c._k) && !c.id && { chave: c._k }),
        ...(c.condicao && { condicao: c.condicao }),
      })),
    };

    try {
      const novo = editando === "novo";
      const res = await fetch(novo ? "/api/formularios" : `/api/formularios/${editando}`, {
        method: novo ? "POST" : "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload),
      });
      if (!res.ok) { setErro(await erroDaResposta(res, novo ? "Não foi possível criar o formulário. Tente de novo." : "Não foi possível salvar o formulário. Tente de novo.")); return; }
      const salvo: Formulario = await res.json();
      setFormularios((p) => (novo ? [...(p ?? []), salvo] : (p ?? []).map((f) => (f.id === salvo.id ? salvo : f))).sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR")));
      setEditando(null);
      toast(novo ? "Formulário criado." : "Formulário salvo.");
    } catch { setErro("Sem conexão. Tente de novo."); } finally { setSalvando(false); }
  }

  const q = semAcento(busca);
  const daAba = aba === "inativos" ? inativos : formularios;
  const filtrados = useMemo(() => ordenarFormularios((daAba ?? []).filter((f) => (!q || semAcento(f.nome).includes(q))
    && (!filtroVisibilidade || (f.visibilidade ?? "PUBLICO") === filtroVisibilidade)
    && dentroDoPeriodo(f.criadoEm, filtroCriacao) && dentroDoPeriodo(f.atualizadoEm, filtroAtualizacao)), ordem), [daAba, q, filtroVisibilidade, filtroCriacao, filtroAtualizacao, ordem]);
  const comFiltro = !!q || !!filtroVisibilidade || !!filtroCriacao || !!filtroAtualizacao;
  const nFiltros = [filtroVisibilidade, filtroCriacao, filtroAtualizacao].filter(Boolean).length;
  // 25 por página, como no Field; outro filtro ou outra aba volta à primeira
  useEffect(() => { setPagina(1); }, [aba, q, filtroVisibilidade, filtroCriacao, filtroAtualizacao, porPagina, ordem]);
  const paginaAtual = Math.min(pagina, Math.max(1, Math.ceil(filtrados.length / porPagina)));
  const daPagina = useMemo(() => filtrados.slice((paginaAtual - 1) * porPagina, paginaAtual * porPagina), [filtrados, paginaAtual, porPagina]);
  const idsDaPagina = useMemo(() => daPagina.map((f) => f.id), [daPagina]);

  /** Arquivar ou desarquivar os marcados, um a um (a mesma ação da linha); o que falhar continua na aba. O aviso traz Desfazer */
  async function arquivarMarcados(ids: string[]) {
    const arquiva = aba !== "inativos";
    const n = ids.length === 1 ? "1 formulário" : `${ids.length} formulários`;
    if (!(await confirmar({
      titulo: `${arquiva ? "Arquivar" : "Desarquivar"} ${n}?`, confirmarTexto: arquiva ? "Arquivar" : "Desarquivar",
      mensagem: arquiva ? "Eles saem das próximas OS. As respostas já dadas continuam no histórico, e eles podem ser desarquivados." : "Eles voltam a valer nas próximas OS.",
    }))) return;
    await moverMarcados((daAba ?? []).filter((f) => ids.includes(f.id)), arquiva);
  }
  async function moverMarcados(lista: Formulario[], arquiva: boolean, desfazendo = false) {
    const n = lista.length === 1 ? "1 formulário" : `${lista.length} formulários`;
    const ids = lista.map((f) => f.id);
    const feitos = new Set<string>();
    for (const id of ids) {
      const r = await fetch(`/api/formularios/${id}`, arquiva ? { method: "DELETE" } : { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ativo: true }) }).catch(() => null);
      if (r?.ok) feitos.add(id);
    }
    const movidos = lista.filter((f) => feitos.has(f.id));
    const [tira, poe] = arquiva ? [setFormularios, setInativos] : [setInativos, setFormularios];
    tira((p) => (p ?? []).filter((f) => !feitos.has(f.id)));
    poe((p) => [...(p ?? []), ...movidos].sort(porNome));
    if (feitos.size < ids.length) toast(`${arquiva ? "Arquivados" : "Desarquivados"}: ${feitos.size} de ${ids.length}. Tente de novo.`, "erro");
    else toast(`${n} ${arquiva ? "arquivado" : "desarquivado"}${ids.length === 1 ? "" : "s"}.`, "sucesso",
      desfazendo ? undefined : { rotulo: "Desfazer", onClick: () => void moverMarcados(movidos, !arquiva, true) });
  }


  /** Tira o formulário excluído das duas abas (e da gaveta, se era ele) */
  const aoExcluir = (f: Formulario) => () => {
    setFormularios((p) => (p ?? []).filter((x) => x.id !== f.id));
    setInativos((p) => (p ? p.filter((x) => x.id !== f.id) : p));
    setEditando((e) => (e === f.id ? null : e));
  };

  /** Como nos outros cadastros: Editar e Excluir com o nome à vista e o resto no ⋮ (no cartão do celular, tudo no ⋮, menos o Editar) */
  const acoes = (f: Formulario, cartao = false) => {
    const ativo = aba !== "inativos";
    const menu = podeGerenciar && (
      <MenuAcoes rotulo={`Ações de ${f.nome}`} dadosGatilho={{ "data-menu-formulario": f.id }}>
        {(fechar) => (
          <>
            <ItemMenu id="duplicar" icone={Copy} onClick={() => { fechar(); duplicarFormulario(f); }} dados={{ "data-duplicar-formulario": f.id }}>Clonar</ItemMenu>
            <ItemMenu id="arquivar" icone={ativo ? Archive : ArchiveRestore} onClick={() => { fechar(); setArquivando(f); }}
              dados={ativo ? { "data-inativar-formulario": f.id } : { "data-reativar-formulario": f.id }}>{ativo ? "Arquivar" : "Desarquivar"}</ItemMenu>
            {cartao && <ItemExcluirRegistro tipo="formulario" id={f.id} nome={f.nome} fechar={fechar} aoExcluir={aoExcluir(f)} />}
          </>
        )}
      </MenuAcoes>
    );
    return (
      <span className="inline-flex items-center justify-end gap-1" data-acoes-formulario>
        <button type="button" onClick={() => abrir(f)} aria-label={`${podeGerenciar ? "Editar" : "Ver"} ${f.nome}`} title={podeGerenciar ? "Editar" : "Ver"} data-abrir-formulario={f.id}
          className={cartao ? "p-1.5 text-ink-muted hover:text-primary-600 hover:bg-primary-50 rounded transition-colors" : `${BOTAO_NOME} text-primary-700 hover:border-primary-300 hover:bg-primary-50`}>
          {!cartao ? (podeGerenciar ? "Editar" : "Ver") : podeGerenciar ? <Pencil className="w-4 h-4" aria-hidden /> : <ListChecks className="w-4 h-4" aria-hidden />}
        </button>
        {!cartao && <ExcluirRegistro tipo="formulario" id={f.id} nome={f.nome} variante="nome" permitido={podeGerenciar} aoExcluir={aoExcluir(f)} />}
        {menu}
      </span>
    );
  };

  /** Arquivar e desarquivar (o Inativar dos cadastros, com o nome do Field): some das próximas OS, as respostas ficam */
  // Função que devolve o JSX (e não um componente declarado aqui dentro): o modal aberto não remonta a cada render
  function botaoArquivar(f: Formulario, variante: "icone" | "botao" | "oculto" = "botao") {
    const ativo = aba !== "inativos";
    return (
      <InativarRegistro url={`/api/formularios/${f.id}`} modulo="configuracoes" acaoReativar="gerenciar" permitido={podeGerenciar}
        ativo={ativo} nome={f.nome} entidade="formulário" comMotivo={false} variante={variante}
        {...(variante === "oculto" && { abrirAoMontar: true, onFechar: () => setArquivando(null) })}
        rotuloInativar="Arquivar" rotuloReativar="Desarquivar"
        textoInativar="O formulário sai das próximas OS. As respostas já dadas continuam no histórico, e ele pode ser desarquivado."
        textoReativar="O formulário volta a valer nas próximas OS."
        atributos={ativo ? { "data-inativar-formulario": f.id } : { "data-reativar-formulario": f.id }}
        reativarCom={{ metodo: "PUT", corpo: { ativo: true } }}
        avisoConcluido={ativo ? "Formulário arquivado. Está na aba Arquivados." : "Formulário desarquivado."}
        aoConcluir={(reativado, salvo) => {
          if (reativado) {
            setInativos((p) => (p ?? []).filter((x) => x.id !== f.id));
            setFormularios((p) => [...(p ?? []), { ...f, ...salvo }].sort(porNome));
          } else {
            setFormularios((p) => (p ?? []).filter((x) => x.id !== f.id));
            setInativos((p) => [...(p ?? []), f].sort(porNome));
          }
          setEditando((e) => (e === f.id ? null : e));
        }} />
    );
  }

  const somenteLeitura = !podeGerenciar;
  const tituloGaveta = editando === "novo" ? "Novo formulário" : (form.nome || (podeGerenciar ? "Editar formulário" : "Formulário"));
  const aberto = editando && editando !== "novo" ? [...(formularios ?? []), ...(inativos ?? [])].find((f) => f.id === editando) ?? null : null;

  return (
    <>
      <div className="space-y-3" data-formularios>
        <CabecalhoLista titulo="Formulários" ajuda={<Dica texto={AJUDA} rotulo="Formulários" />} atualizarSozinha={false} larguraBusca="sm:w-64"
          total={daAba ? filtrados.length : undefined}
          busca={<CampoBusca valor={busca} onChange={setBusca} placeholder="Pesquisar formulário" rotulo="Pesquisar formulário" atalho={false} />}
          filtros={
            <button type="button" onClick={() => setFiltrosAbertos((v) => !v)} aria-expanded={filtrosAbertos} data-abrir-filtros
              className={cn(BOTAO_SECUNDARIO, "sm:hidden", nFiltros > 0 && "border-primary-300 text-primary-700")}>
              Filtrar{nFiltros > 0 && ` (${nFiltros})`}
            </button>
          }
          maisAcoes={podeGerenciar && (
            <MaisAcoes rotulo="Mais opções" acoes={[
              { id: "biblioteca", rotulo: "Biblioteca", icone: BookOpen, onClick: () => setBiblioteca(true), dados: { "data-abrir-biblioteca": "" } },
              { id: "importar", rotulo: "Importar modelo", icone: Upload, onClick: () => arquivoRef.current?.click(), dados: { "data-importar-formulario": "" } },
            ]} />
          )}
          novo={podeGerenciar && <BotaoNovo rotulo="Novo formulário" onClick={abrirNovo} dados={{ "data-novo-formulario": "" }} />} />
        {/* Importar (Field): o arquivo de "Exportar modelo" abre um formulário novo já preenchido; nada grava sem Salvar */}
        {podeGerenciar && <input ref={arquivoRef} type="file" accept=".json,application/json" className="hidden" aria-label="Arquivo do modelo" onChange={importar} data-arquivo-modelo />}
        <div className="flex items-center gap-2 flex-wrap">
          <AbasSituacao abas={ABAS} valor={aba} onChange={setAba} rotulo="Situação dos formulários" className="max-sm:basis-full"
            contagem={formularios && inativos ? { ativos: formularios.length, inativos: inativos.length } : null} />
          {/* No celular os filtros abrem pelo Filtrar do topo */}
          <div className={cn("sm:ml-auto flex-wrap items-center gap-2 max-sm:w-full", filtrosAbertos ? "flex" : "hidden sm:flex")} data-filtros-formularios>
            <div className="w-full sm:w-36">
              <Select value={filtroVisibilidade} onChange={(e) => setFiltroVisibilidade(e.target.value as "" | Visibilidade)} aria-label="Filtrar por visibilidade" data-filtro-visibilidade>
                <option value="">Visibilidade</option>
                <option value="PUBLICO">Público</option>
                <option value="INTERNO">Interno</option>
              </Select>
            </div>
            <div className="w-full sm:w-44">
              <Select value={filtroCriacao} onChange={(e) => setFiltroCriacao(e.target.value as PeriodoData)} aria-label="Filtrar por data de criação" data-filtro-criacao>
                <option value="">Data de criação</option>
                {PERIODOS_DATA.map((p) => <option key={p.id} value={p.id}>{p.rotulo}</option>)}
              </Select>
            </div>
            <div className="w-full sm:w-48">
              <Select value={filtroAtualizacao} onChange={(e) => setFiltroAtualizacao(e.target.value as PeriodoData)} aria-label="Filtrar por data de atualização" data-filtro-atualizacao>
                <option value="">Data de atualização</option>
                {PERIODOS_DATA.map((p) => <option key={p.id} value={p.id}>{p.rotulo}</option>)}
              </Select>
            </div>
          </div>
        </div>

        {erroLista ? (
          <ErroAoCarregar oque="os formulários" motivo={erroLista} onTentar={() => void carregarLista()} />
        ) : daAba === null ? (
          <div className="border border-surface-border rounded-lg"><SkeletonLista linhas={4} /></div>
        ) : filtrados.length === 0 ? (
          <div className="border border-surface-border rounded-lg">
            {comFiltro
              ? <SemResultado busca={q ? busca.trim() : undefined} onLimpar={() => { setBusca(""); setFiltroVisibilidade(""); setFiltroCriacao(""); setFiltroAtualizacao(""); }} />
              : <PrimeiraVez frase={aba === "inativos" ? "Nenhum formulário arquivado." : "Nenhum formulário cadastrado."}
                  acao={podeGerenciar && aba === "ativos" ? <Button type="button" onClick={() => setBiblioteca(true)} data-biblioteca-vazio><BookOpen className="w-4 h-4" aria-hidden /> Abrir a biblioteca</Button> : undefined} />}
          </div>
        ) : (
          <SelecaoLinhasProvider idsPagina={idsDaPagina}>
            {podeGerenciar && <BarraMarcados arquivados={aba === "inativos"} onArquivar={arquivarMarcados} />}
            {/* Celular: Selecionar a página e Ordenar, e cada registro vira um cartão */}
            <LugarBarraCartoes tela="config-formularios" className="sm:hidden" />
            <ul className="sm:hidden space-y-2" data-cartoes>
                {daPagina.map((f) => (
                  <li key={f.id} data-cartao={f.id} className="border border-surface-border rounded-lg bg-white p-3 flex items-start gap-2">
                    {podeGerenciar && <CheckboxSelecao id={f.id} rotulo={f.nome} />}
                    <div className="min-w-0 flex-1">
                      <button type="button" onClick={() => abrir(f)} className="text-left text-sm font-medium text-ink break-words hover:text-acento" data-abrir-cartao={f.id}>{f.nome}</button>
                      {f.origemBiblioteca && <SeloBiblioteca />}
                      <dl className="mt-1.5 grid grid-cols-[auto,1fr] gap-x-3 gap-y-0.5 text-xs">
                        <dt className="text-ink-subtle">Visibilidade</dt><dd className="text-ink"><SeloVisibilidade v={f.visibilidade} /></dd>
                        <dt className="text-ink-subtle">Perguntas</dt><dd className="text-ink tabular-nums">{f.campos.length}</dd>
                        {f.atualizadoEm && <><dt className="text-ink-subtle">Atualizado</dt><dd className="text-ink tabular-nums">{dataHora(f.atualizadoEm)}</dd></>}
                      </dl>
                    </div>
                    <div className="shrink-0">{acoes(f, true)}</div>
                  </li>
                ))}
              </ul>
            <TabelaPro
            tela="config-formularios" quebra="sm" className="hidden sm:block border border-surface-border rounded-lg overflow-hidden" colunas={podeGerenciar ? [COLUNA_SELECAO, ...COLUNAS] : COLUNAS} atributos={{ "data-tabela-formularios": true }}
            ordenacao={{ ativa: ordem.campo, dir: ordem.dir, onOrdenar: (campo) => setOrdem((o) => proximaOrdem(o, campo)) }}
            barra={<span className="text-xs text-ink-muted" data-total-formularios>{filtrados.length} {filtrados.length === 1 ? "formulário" : "formulários"}</span>}
            linhas={daPagina.map((f) => ({
              id: f.id, atributos: { "data-formulario": f.id }, titulos: { nome: f.nome }, aoAbrir: () => abrir(f),
              celulas: {
                sel: <CheckboxSelecao id={f.id} rotulo={f.nome} />,
                nome: <span className="inline-flex items-center gap-2 min-w-0"><span className={PLANILHA.nome}>{f.nome}</span>{f.origemBiblioteca && <SeloBiblioteca />}</span>, visibilidade: <SeloVisibilidade v={f.visibilidade} />,
                campos: <span className="tabular-nums">{f.campos.length}</span>,
                criadoEm: <span className="tabular-nums text-ink-muted">{f.criadoEm ? dataHora(f.criadoEm) : "-"}</span>,
                atualizadoEm: <span className="tabular-nums text-ink-muted">{f.atualizadoEm ? dataHora(f.atualizadoEm) : "-"}</span>,
                acoes: acoes(f),
              },
            }))}
            />
            <Paginacao estilo="field" padrao={TAMANHO_OPERACIONAL} total={filtrados.length} pagina={paginaAtual} porPagina={porPagina}
              onNavegar={(m) => { if ("por" in m) setPorPagina(Number(m.por) || TAMANHO_OPERACIONAL); if ("pagina" in m) setPagina(Number(m.pagina) || 1); }} />
          </SelecaoLinhasProvider>
        )}

        {somenteLeitura && <SomenteLeitura />}
        {arquivando && <Fragment key={arquivando.id}>{botaoArquivar(arquivando, "oculto")}</Fragment>}
      </div>

      {podeGerenciar && (
        <BibliotecaFormularios aberto={biblioteca} onFechar={() => setBiblioteca(false)} ativos={formularios ?? []}
          onImportado={(f: Formulario) => setFormularios((p) => [...(p ?? []), f].sort(porNome))}
          onEditar={(f: Formulario) => { setBiblioteca(false); abrir(f); }} />
      )}

      {/* Gaveta de cadastro/edição (sem a permissão: só leitura, sem Salvar) */}
      <Drawer
        aberto={!!editando}
        onFechar={() => setEditando(null)}
        titulo={aberto?.atualizadoEm ? (
          <span className="inline-flex items-baseline gap-2 min-w-0">
            <span className="truncate">{tituloGaveta}</span>
            <span className="text-xs font-normal italic text-ink-subtle whitespace-nowrap hidden sm:inline" data-atualizado-em>Atualizado em {dataHora(aberto.atualizadoEm)}</span>
          </span>
        ) : tituloGaveta}
        largura="w-full sm:w-[88vw] lg:w-[80vw] lg:max-w-[1120px]"
        acoes={aberto && !escolhendoModelo ? (
          <>
            <Button type="button" variant="secondary" size="sm" onClick={() => exportarModelo(aberto)} title="Exportar modelo" aria-label="Exportar modelo" data-exportar-modelo>
              <FileDown className="w-4 h-4" aria-hidden /> <span className="hidden md:inline">Exportar modelo</span>
            </Button>
            <Button type="button" variant="secondary" size="sm" loading={exportandoExcel} onClick={() => exportarExcel(aberto)} title="Exportar planilha" aria-label="Exportar planilha" data-exportar-excel>
              <FileSpreadsheet className="w-4 h-4" aria-hidden /> <span className="hidden md:inline">Exportar para o Excel</span>
            </Button>
            {podeGerenciar && aba !== "inativos" && (
              <Button type="button" variant="secondary" size="sm" onClick={() => duplicarFormulario(aberto)} title="Clonar" aria-label="Clonar" data-duplicar-gaveta>
                <Copy className="w-4 h-4" aria-hidden /> <span className="hidden md:inline">Clonar</span>
              </Button>
            )}
            {/* no celular, só o ícone: o título do formulário continua visível */}
            {podeGerenciar && <span className="md:hidden">{botaoArquivar(aberto, "icone")}</span>}
            {podeGerenciar && <span className="hidden md:inline-flex">{botaoArquivar(aberto, "botao")}</span>}
          </>
        ) : undefined}
        abas={editando && editando !== "novo" ? [
          { id: "campos", label: "Formulário", icone: ListChecks },
          { id: "vinculos", label: "Vínculos", icone: Link2 },
          { id: "historico", label: "Histórico", icone: History },
        ] : undefined}
        abaAtiva={abaForm}
        onAbaChange={(id) => setAbaForm(id as "campos" | "vinculos" | "historico")}
        rodape={escolhendoModelo ? (
          <Button type="button" variant="secondary" onClick={() => setEditando(null)}>Cancelar</Button>
        ) : abaForm === "campos" && podeGerenciar ? (
          <>
            <Button type="button" variant="secondary" onClick={() => setEditando(null)}>Cancelar</Button>
            <Button type="button" loading={salvando} onClick={salvar} data-salvar-formulario><Check className="w-4 h-4" aria-hidden /> Salvar</Button>
          </>
        ) : (
          <Button type="button" variant="secondary" onClick={() => setEditando(null)}>Fechar</Button>
        )}
      >
        {abaForm === "vinculos" && editando && editando !== "novo" ? (
          <FormularioVinculos formId={editando} podeGerenciar={podeGerenciar} />
        ) : abaForm === "historico" && editando && editando !== "novo" ? (
          <FormularioHistorico formId={editando} />
        ) : escolhendoModelo ? (
          <EscolhaDeModelo onEscolher={usarModelo} onBiblioteca={() => { setEditando(null); setBiblioteca(true); }} />
        ) : (
          <div className="space-y-4" data-form-formulario>
            {erro && <div role="alert" className="bg-atrasado-claro border border-atrasado/20 text-atrasado-texto text-sm rounded-lg px-3 py-2" data-erro-formulario>{erro}</div>}
            {somenteLeitura && <SomenteLeitura />}
            {/* Definições gerais (Field): nome, visibilidade, descrição e formulário avaliado */}
            <fieldset disabled={somenteLeitura} className="space-y-4 min-w-0 rounded-lg border border-surface-border p-4" data-definicoes-gerais>
              <legend className="px-1 text-sm font-semibold text-ink">Definições gerais</legend>
              <FormGrid>
                <FormField label="Nome" required>
                  <Input value={form.nome} maxLength={MAX_NOME} onChange={(e) => setForm((f) => ({ ...f, nome: e.target.value }))} placeholder="Ex.: Checklist de manutenção preventiva" data-nome-formulario />
                  <span className="block text-right text-[11px] text-ink-subtle tabular-nums mt-0.5" data-contador-nome>{form.nome.length} / {MAX_NOME}</span>
                </FormField>
                <FormField label="Visibilidade" dica={DICA_VISIBILIDADE}>
                  <Select value={form.visibilidade} onChange={(e) => setForm((f) => ({ ...f, visibilidade: e.target.value as Visibilidade }))} data-visibilidade-formulario>
                    <option value="PUBLICO">Público</option>
                    <option value="INTERNO">Interno</option>
                  </Select>
                </FormField>
              </FormGrid>
              <FormField label="Descrição">
                <Textarea value={form.descricao} maxLength={MAX_DESCRICAO} onChange={(e) => setForm((f) => ({ ...f, descricao: e.target.value }))} rows={3} placeholder="Opcional" data-descricao-formulario />
                <span className="block text-right text-[11px] text-ink-subtle tabular-nums mt-0.5" data-contador-descricao>{form.descricao.length} / {MAX_DESCRICAO}</span>
              </FormField>
              <div className="border-t border-surface-border" data-avaliado-formulario>
                <ToggleSwitch checked={form.avaliado} onChange={(v) => setForm((f) => ({ ...f, avaliado: v }))} disabled={somenteLeitura}
                  label="Formulário avaliado" description="Cada opção das perguntas de seleção vale pontos, e as respostas geram pontuação." />
              </div>
            </fieldset>
            <ConstrutorPerguntas key={`${editando}:${carga}`} perguntas={campos} onChange={setCampos} somenteLeitura={somenteLeitura} nomeFormulario={form.nome} avaliado={form.avaliado} />
          </div>
        )}
      </Drawer>
    </>
  );
}

/** Novo formulário: em branco ou um dos modelos prontos de climatização (só preenche; o dono revisa e salva) */
function EscolhaDeModelo({ onEscolher, onBiblioteca }: { onEscolher: (m: ModeloFormulario | null) => void; onBiblioteca: () => void }) {
  const cartao = "text-left rounded-lg border border-surface-border bg-white p-3 hover:border-acento focus-visible:border-acento transition-colors";
  return (
    <div className="space-y-3" data-modelos-formulario>
      <p className="text-sm text-ink-muted">Como começar?</p>
      <div className="grid gap-2 sm:grid-cols-2">
        <button type="button" onClick={() => onEscolher(null)} className={cartao} data-modelo-formulario="branco">
          <span className="flex items-center gap-2 text-sm font-medium text-ink"><FilePlus2 className="w-4 h-4 text-ink-muted" aria-hidden /> Em branco</span>
          <span className="block text-xs text-ink-muted mt-0.5">Sem perguntas prontas</span>
        </button>
        <button type="button" onClick={onBiblioteca} className={cartao} data-modelo-formulario="biblioteca">
          <span className="flex items-center gap-2 text-sm font-medium text-ink"><BookOpen className="w-4 h-4 text-ink-muted" aria-hidden /> Biblioteca de climatização</span>
          <span className="block text-xs text-ink-muted mt-0.5">Modelos por equipamento e serviço</span>
        </button>
        {MODELOS_FORMULARIO.map((m) => (
          <button key={m.id} type="button" onClick={() => onEscolher(m)} className={cartao} data-modelo-formulario={m.id}>
            <span className="flex items-center gap-2 text-sm font-medium text-ink"><ListChecks className="w-4 h-4 text-ink-muted" aria-hidden /> {m.nome}</span>
            <span className="block text-xs text-ink-muted mt-0.5">{m.descricao} · {m.campos.length} perguntas</span>
          </button>
        ))}
      </div>
    </div>
  );
}

/** Veio da biblioteca de climatização (a cópia é da empresa; o modelo não muda mais nada nela) */
const SeloBiblioteca = () => (
  <span title="Importado da biblioteca" data-da-biblioteca className="inline-flex items-center shrink-0 text-[11px] font-medium px-2 py-0.5 rounded-full bg-surface-linha text-ink-muted">Biblioteca</span>
);

/** Os marcados da página e o que fazer com eles (só aparece com alguma linha marcada) */
function BarraMarcados({ arquivados, onArquivar }: { arquivados: boolean; onArquivar: (ids: string[]) => Promise<void> }): ReactNode {
  const { selecionados, limpar } = useSelecaoLinhas();
  const [enviando, setEnviando] = useState(false);
  if (!selecionados.size) return null;
  return (
    <div className="flex flex-wrap items-center gap-3 rounded-lg border border-surface-border bg-surface-page px-3 py-2 text-sm" data-marcados>
      <span className="text-ink font-medium tabular-nums">{selecionados.size === 1 ? "1 selecionado" : `${selecionados.size} selecionados`}</span>
      <Button type="button" variant="outline" size="sm" loading={enviando} data-arquivar-marcados
        onClick={async () => { setEnviando(true); try { await onArquivar([...selecionados]); } finally { setEnviando(false); } }}>
        {arquivados ? <ArchiveRestore className="w-4 h-4" aria-hidden /> : <Archive className="w-4 h-4" aria-hidden />} {arquivados ? "Desarquivar" : "Arquivar"}
      </Button>
      <button type="button" onClick={limpar} className="text-ink-muted hover:text-ink" data-limpar-marcados>Limpar seleção</button>
    </div>
  );
}

/** Público ou Interno (o formulário antigo, sem a coluna preenchida, é Público) */
function SeloVisibilidade({ v }: { v?: Visibilidade }) {
  const valor = v ?? "PUBLICO";
  return (
    <span data-visibilidade={valor} className={valor === "INTERNO"
      ? "inline-flex items-center text-[11px] font-medium px-2 py-0.5 rounded-full bg-surface-linha text-ink-muted"
      : "inline-flex items-center text-[11px] font-medium px-2 py-0.5 rounded-full bg-primary-50 text-primary-700"}>
      {ROTULO_VISIBILIDADE[valor]}
    </span>
  );
}
