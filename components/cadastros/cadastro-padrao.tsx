"use client";

import { fraseVazia } from "@/lib/listagem/frase-vazia";
import { LugarBarraCartoes } from "@/components/listagem/barra-cartoes";
import { useEnderecoNaHora } from "@/components/listagem/use-endereco-na-hora";
import { SecaoRecolhivel } from "@/components/ui/secao-recolhivel";
import { useFiltrosLembrados } from "@/components/listagem/use-filtros-lembrados";
import { Fragment, Suspense, useCallback, useEffect, useMemo, useRef, useState, type ComponentType, type ReactNode } from "react";
import { corDado } from "@/lib/ui/tokens";
import { usePathname, useRouter } from "next/navigation";
import { Ban, Check, ChevronDown, Copy, Download, FileUp, Pencil, Plus, Printer, RefreshCw, RotateCcw, TableProperties, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { InputData, isoParaBr } from "@/components/ui/input-data";
import { Textarea } from "@/components/ui/textarea";
import { FormField } from "@/components/ui/form-field";
import { ErrosDoFormulario, ResumoDeErros, useErrosDoFormulario } from "@/components/ui/formulario-erros";
import { useCampo } from "@/components/ui/campo-contexto";
import type { Formato } from "@/lib/forms/erros";
import { Dica } from "@/components/ui/dica";
import { ComboboxCodigo } from "@/components/ui/combobox-codigo";
import { Drawer } from "@/components/ui/drawer";
import { useFecharComPergunta } from "@/components/ui/fechar-com-pergunta";
import { InativarRegistro } from "@/components/ui/inativar-registro";
import { AcoesLinha, BOTAO_NOME } from "@/components/ui/acoes-linha";
import { confirmar, toast } from "@/components/ui/avisos";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import { BarraAcoesMassa, type ItemLote } from "@/components/acoes-massa/barra";
import { CheckboxLinha, CheckboxPagina, SelecaoMassaProvider } from "@/components/acoes-massa/selecao";
import { ENTIDADE, podeAcao, podeExportar, type AcaoItem, type Entidade } from "@/lib/acoes-massa/acoes";
import { rotuloPermissao } from "@/lib/permissoes";
import { cn, formatarMoeda } from "@/lib/utils";
import { lerTamanho, proximaOrdem, type Ordem } from "@/lib/listagem";
import { AcaoVazio } from "@/components/listagem/acao-vazio";
import { CampoBusca, Paginacao, SkeletonLista, sugerirPorUrl } from "@/components/listagem/listagem-ui";
import { TabelaPro } from "@/components/listagem/tabela-pro";
import { ToggleSwitch } from "@/components/ui/toggle-switch";
import { PLANILHA, valorSemMoeda } from "@/lib/planilha";
import { DEBOUNCE_BUSCA_MS } from "@/components/listagem/use-listagem-url";
import { gravarConferindoMudanca } from "@/lib/ao-mesmo-tempo/gravar";
import { comoAbriu, salvarCadastro, type ItemCadastroTela } from "@/components/cadastros/salvar-cadastro";
import { motivoParaExcluir } from "@/lib/cadastros/texto-excluir";
import { ImportarNoVazio } from "@/components/importacao/importar-no-vazio";
import { GavetaImportacao, ImportarPlanilha } from "@/components/importacao/importar-planilha";
import { BaixarPlanilha } from "@/components/importacao/baixar-planilha";
import { ehEntidadeImportacao, PERMISSOES_EXPORTACAO, type EntidadeImportacao } from "@/lib/importacao/entidades";
import { CADASTROS, padraoAoCriar, type AcaoCadastro, type CampoCadastro, type ColunaCadastro, type DefCadastro, type EntidadeCadastro, type FiltroCadastro } from "@/lib/cadastros/registro";
import { SeletorCadastro, useCadastro } from "@/components/cadastros/seletor-cadastro";
import { AbasSituacao } from "@/components/listagem/abas-situacao";
import { AbasEmBloco } from "@/components/listagem/abas-em-bloco";
import { FaixaQuantidade } from "@/components/listagem/faixa-quantidade";
import { PainelDaLista } from "@/components/listagem/painel-lista";
import { AcoesComBotao, ItemMenu, MenuAcoes } from "@/components/ui/menu-acoes";
import { SalvarENovo } from "@/components/ui/salvar-e-novo";
import { voltarAoInicio } from "@/components/ui/padrao-janela";
import { Modal, RodapeJanela } from "@/components/ui/modal";
import { excluirSemUso } from "@/components/cadastros/excluir-sem-uso";
import { BotaoNovo, CabecalhoLista, MaisAcoes, type AcaoLista } from "@/components/listagem/cabecalho-lista";
import { FiltrosAplicados } from "@/components/listagem/filtros-lista";
import type { FiltroDef } from "@/components/listagem/barra-filtros";
import { MaisFiltros } from "@/components/listagem/mais-filtros";
import { CaixaPesquisa, LinhaPesquisa } from "@/components/listagem/linha-pesquisa";
import { opcoesCadastro } from "@/lib/cadastros/opcoes";
import { opcoesDeUnidade } from "@/lib/estoque/unidades-medida";
import { PrimeiraVez, SemResultado, ErroAoCarregar } from "@/components/ui/sem-dado";

/**
 * Tela padrão de um cadastro (lib/cadastros/registro.ts): abas Ativos / Inativos / Todos com busca
 * que vale nas três; criar/editar num painel lateral (edição manda só o que mudou); inativar com
 * o impacto ("em uso: 12 orçamentos e 3 medições"); reativar; seleção em massa (PR #31).
 * Botões aparecem conforme a permissão; toda gravação que falha mostra o motivo (nada silencioso).
 * Lista paginada NO SERVIDOR (25/50/100 por página, lembrado), busca ao vivo com sugestões,
 * ordenação pelo cabeçalho e cartões no celular. Tudo na URL (?aba=&q=&pagina=&por=&ordem=&dir=):
 * o "selecionar todos do filtro" usa o mesmo filtro no servidor (paginação/ordem não contam).
 */
export { salvarCadastro, type ItemCadastroTela };
type Item = ItemCadastroTela;

/** Editor próprio (perfis, modelos de encargos, usuários): abre/fecha e grava pela rota genérica. */
export interface EditorCadastroProps {
  item: Item | null; aberto: boolean; onFechar: () => void; onSalvo: (item: Item) => void;
  /** Clonar: registro NOVO que começa com os dados deste */
  copiaDe?: Item | null;
}
/** A tela de detalhes de um registro (clique na linha): só leitura, com Voltar, Outras ações e Editar */
export interface DetalheCadastroProps { item: Item | null; onFechar: () => void; onEditar: ((item: Item) => void) | null; acoes: ReactNode }

export interface CadastroPadraoProps {
  entidade: EntidadeCadastro;
  /** Formulário próprio (registro com `editorProprio`) */
  Editor?: ComponentType<EditorCadastroProps>;
  /** Detalhes do registro, abertos pelo clique na linha (sem ela, o clique abre o de sempre) */
  Detalhe?: ComponentType<DetalheCadastroProps>;
  /** Célula personalizada (undefined = padrão do registro) */
  celula?: (coluna: string, item: Item) => ReactNode | undefined;
  /** Botões extras na linha (ex.: reenviar convite) */
  acoesLinha?: (item: Item, recarregar: () => void) => ReactNode;
  /** Explicação do cadastro: vai para o ⓘ ao lado das abas (Princípio 7) */
  ajuda?: ReactNode;
  /** Mensagem que precisa ficar VISÍVEL acima da lista (erro, alerta). Como função, recebe o "recarregar a lista" */
  aviso?: ReactNode | ((recarregar: () => void) => ReactNode);
  /** Seções do formulário com desenho próprio, pelo nome do grupo (ex.: "Dados fiscais (NFS-e)" do serviço) */
  grupos?: Partial<Record<string, ComponentType<GrupoFormProps>>>;
  /** Botão Atualizar na barra (relê a lista sem recarregar a página), como nos Grupos de permissão do Field */
  atualizar?: boolean;
  /**
   * A lista em página inteira (ex.: Equipes › Perfis de acesso): o alto vira o cabeçalho padrão das listas (título com
   * o ⓘ, total, busca; Filtros, Mais opções e Novo à direita). Sem título (a gaveta de Configurações), a barra de sempre.
   */
  titulo?: string;
  /** Com o título: a página de onde esta tela é aberta (a seta de voltar) */
  voltar?: string;
  /**
   * Uma seção a mais, no fim da visualização e da edição de um registro JÁ GRAVADO (ex.: os anexos do fornecedor, que
   * gravam sozinhos, cada um na hora). `modo` diz onde ela está: na visualização, só consulta.
   */
  secaoRegistro?: (item: Item, modo: "visualizar" | "editar") => ReactNode;
  /**
   * Lista no padrão do Conta Azul (`padraoContaAzul` no registro): os itens próprios do menu Ações da linha. `antes` vem no
   * alto (Ver saldo, Lançar entrada) e `depois` logo após o Clonar (Gerar etiqueta).
   */
  menuLinha?: (item: Item, fechar: () => void, recarregar: () => void) => { antes?: ReactNode; depois?: ReactNode };
  /** As ações próprias da lista no menu Ações em lote da barra fixa */
  itensLote?: ItemLote[];
  /** Itens próprios no menu Mais opções do topo (ex.: Reajustes de preço) */
  maisOpcoes?: AcaoLista[];
  /** O nome do que esta tela lista, quando é um recorte do cadastro (ex.: Kits de produtos) */
  chamar?: { singular: string; plural: string };
  /** Outros jeitos de criar, na setinha do Novo (ex.: Novo kit de produtos), com o que o formulário já traz preenchido */
  outrosNovos?: { id: string; rotulo: string; icone: AcaoLista["icone"]; valores: Record<string, string> }[];
  /** Mais itens na setinha do Novo, com a própria janela (ex.: Adicionar perfil pronto) */
  opcoesDoNovo?: (recarregar: () => void) => AcaoLista[];
  /** Mais um caminho na lista ainda sem nenhum registro, ao lado de Criar e Importar (ex.: Biblioteca de climatização) */
  acaoNoVazio?: ReactNode;
  /** O que o formulário de um novo registro já traz, além dos campos (ex.: ao clonar um kit, os itens dele) */
  valoresDoNovo?: (origem: Item) => Record<string, string>;
  /** Seção ou campo que não vale para o que está sendo preenchido (ex.: Estoque, num kit) */
  esconder?: (parte: { secao?: string; campo?: string }, valores: Record<string, string>, item: Item | null) => boolean;
  /** Filtro que esta tela já aplica e não mostra (ex.: Kits de produtos = os produtos do formato Kit) */
  filtroFixo?: Record<string, string>;
  /** Uma mudança de fora (ex.: entrada lançada pelo menu) pede para reler a lista: o número muda, a lista relê */
  recarregarQuando?: number;
  /**
   * O desenho do Conta Azul (centros de custo): Ativos / Inativos / Todos em três blocos colados na tabela, o botão
   * "Ações ▾" na linha (Editar, Excluir e Inativar) e o formulário em tela cheia, com um cartão por grupo de campos.
   */
  padraoCa?: boolean;
  /**
   * A lista em cartões agrupados, no computador e no celular, no lugar da tabela (ex.: Usuários por perfil). `ordem` é a
   * coluna que o servidor usa para os grupos virem inteiros de página em página; `conteudo` é o miolo do cartão.
   */
  cartoesEmGrupos?: { ordem: string; grupo: (item: Item) => { id: string; titulo: string; cor?: string; /** Depois dos outros */ porUltimo?: boolean }; conteudo: (item: Item, editar: (() => void) | null) => ReactNode };
}

/** O que uma seção de desenho próprio recebe: os campos do grupo e o estado do formulário genérico. */
export interface GrupoFormProps {
  campos: CampoCadastro[];
  valores: Record<string, string>;
  mudar: (key: string, valor: string) => void;
  /** Campo sem a permissão própria: só leitura (e não é enviado) */
  bloqueado: (c: CampoCadastro) => boolean;
  item: ItemCadastroTela | null;
  /** Clonar: o registro de onde vêm os dados (a lista dele entra no novo) */
  copiaDe?: ItemCadastroTela | null;
  /**
   * No registro novo: o que só dá para gravar com o id (ex.: as fotos). Roda logo depois de criar; devolve o aviso do que
   * não entrou, ou null. O registro já está salvo.
   */
  aposCriar?: (chave: string, fazer: ((id: string) => Promise<string | null>) | null) => void;
}

type AbaPadrao = "ativos" | "inativos" | "todos";
/** "ativos", "inativos", "todos" ou o id de uma faixa própria do cadastro (`faixas` no registro) */
type Aba = string;
const ABAS: { id: AbaPadrao; label: string }[] = [{ id: "ativos", label: "Ativos" }, { id: "inativos", label: "Inativos" }, { id: "todos", label: "Todos" }];
const ABAS_FEMININO: typeof ABAS = [{ id: "ativos", label: "Ativas" }, { id: "inativos", label: "Inativas" }, { id: "todos", label: "Todas" }];
const abasDe = (def: DefCadastro) => (def.feminino ? ABAS_FEMININO : ABAS);

export function CadastroPadrao(props: CadastroPadraoProps) {
  // useSearchParams exige Suspense nas páginas client
  return <Suspense fallback={<p className="text-sm text-ink-subtle text-center py-8">Carregando…</p>}><Conteudo {...props} /></Suspense>;
}

/** O perfil pode esta ação do cadastro? (requisito null = basta estar logado) */
function usePodeCadastro(def: DefCadastro) {
  const { pode } = usePermissoes();
  return (acao: AcaoCadastro) => { const req = def.permissoes[acao]; return !req || req.some(([m, a]) => pode(m, a)); };
}

// Booleano novo: o mesmo padrão que o servidor grava quando ninguém escolhe (auditoria 05/12, C5)
const vazioParaForm = (def: DefCadastro, c: CampoCadastro) => (c.tipo === "cor" ? corDado.cinza : c.tipo === "select" ? c.opcoes?.[0]?.value ?? ""
  : c.tipo === "booleano" ? String(padraoAoCriar(def, c.key) === true) : "");
// Campo estruturado (lista editada por uma seção própria): começa vazio no formulário e só é enviado se a seção mexer
// Número com vírgula, como se digita: com ponto, o fator gravado 1.234 voltaria do formulário como mil duzentos e trinta e quatro
const NUMERICOS: readonly CampoCadastro["tipo"][] = ["moeda", "numero", "inteiro"];
/** Dinheiro sempre com os centavos (107,80), como na lista; mais de duas casas ficam como foram gravadas */
export const dinheiroParaForm = (v: unknown) => {
  const texto = v == null ? "" : String(v).replace(".", ",");
  return /^-?\d+(,\d)?$/.test(texto) ? Number(texto.replace(",", ".")).toFixed(2).replace(".", ",") : texto;
};
export const valorParaForm = (c: CampoCadastro, v: unknown) => (v == null || c.tipo === "estruturado" ? (c.tipo === "cor" ? corDado.cinza : "")
  : c.tipo === "data" ? String(v).slice(0, 10) : c.formatar ? c.formatar(String(v)) : c.tipo === "moeda" ? dinheiroParaForm(v) : NUMERICOS.includes(c.tipo) ? String(v).replace(".", ",") : String(v));

/** Seleção em massa: só cadastros registrados nas ações em massa e com alguma ação permitida. */
function useMassa(def: DefCadastro) {
  const { permissoes, role } = usePermissoes();
  if (!def.massa) return false;
  const e = def.entidade as Entidade;
  return podeExportar(permissoes, role, e) || (Object.keys(ENTIDADE[e].acoes) as AcaoItem[]).some((a) => podeAcao(permissoes, role, e, a));
}

function ComSelecao({ ativo, entidade, ids, total, filtroFixo, children }: { ativo: boolean; entidade: EntidadeCadastro; ids: string[]; total: number; filtroFixo?: Record<string, string>; children: ReactNode }) {
  if (!ativo) return <>{children}</>;
  return <SelecaoMassaProvider entidade={entidade as Entidade} idsPagina={ids} total={total} filtroFixo={filtroFixo}>{children}</SelecaoMassaProvider>;
}

/** Resposta paginada da rota genérica (?pagina=&por=) */
interface PaginaLista { itens: Item[]; total: number; pagina: number; porPagina: number; contagens: Record<string, number> }
const FILTRO_ABA: Record<string, string> = { ativos: "sim", inativos: "nao", todos: "todos" };

/** Cadastros do financeiro e do comercial sem o desenho próprio do Conta Azul: a escolha das colunas também fica no cabeçalho */
const DO_FINANCEIRO = new Set<string>(["fornecedores", "tabelas-preco", "categorias-produto", "naturezas-operacao", "regras-fiscais", "series-nfe"]);

function Conteudo({ entidade, Editor, Detalhe, celula, acoesLinha, ajuda, aviso, grupos, atualizar, titulo, voltar, secaoRegistro, menuLinha, itensLote, maisOpcoes, outrosNovos, opcoesDoNovo, acaoNoVazio, valoresDoNovo, esconder, filtroFixo, chamar, recarregarQuando, padraoCa, cartoesEmGrupos }: CadastroPadraoProps) {
  const contaAzul = !!CADASTROS[entidade].padraoContaAzul;
  const base = CADASTROS[entidade];
  const def = useMemo(() => (chamar ? { ...base, ...chamar } : base), [base, chamar]);
  const colunasDef = def.colunas.filter((col) => col.key !== def.detalhe && !esconder?.({ campo: col.key }, {}, null));
  const podeCad = usePodeCadastro(def);
  const massa = useMassa(def);
  const router = useRouter();
  const pathname = usePathname();
  const { sp, mudar } = useEnderecoNaHora(pathname);
  // As faixas próprias (Todas, Ativas, Agendadas…) ou Ativos / Inativos / Todos; a primeira é a padrão e fica fora da URL
  const abas = def.faixas ? def.faixas.map((x) => ({ id: x.id, label: x.rotulo })) : abasDe(def);
  const aba: Aba = abas.find((x) => x.id === sp.get("aba"))?.id ?? abas[0].id;
  const abaPadrao = abas[0].id;
  const qUrl = sp.get("q") ?? "";
  const pagina = Math.max(1, Number(sp.get("pagina")) || 1);
  const porPagina = lerTamanho(sp.get("por"));
  const ordem: Ordem = { campo: sp.get("ordem"), dir: sp.get("dir") === "desc" ? "desc" : "asc" };

  const [dados, setDados] = useState<PaginaLista | null>(null);
  const [carregando, setCarregando] = useState(true);
  const [erroLista, setErroLista] = useState("");
  const [editando, setEditando] = useState<Item | "novo" | null>(null);
  // Frente F (item 4): o registro de onde vem o "Clonar" (o formulário abre como novo, com os campos dele)
  const [origemClone, setOrigemClone] = useState<Item | null>(null);
  // O que o formulário novo já traz (Novo kit de produtos, "?novo=1&formato=KIT")
  const [valoresNovo, setValoresNovo] = useState<Record<string, string>>({});
  const abrirNovo = (valores: Record<string, string> = {}) => { setValoresNovo(valores); setOrigemClone(null); setEditando("novo"); };
  // Anotações 02/12: o registro aberto em VISUALIZAÇÃO (só nos cadastros com `visualizarAoAbrir`)
  const [vendo, setVendo] = useState<Item | null>(null);
  // Inativar / Reativar pedido pelo Mais opções do registro aberto (o modal de sempre, sem botão próprio)
  const [inativando, setInativando] = useState<Item | null>(null);
  const [busca, setBusca] = useState(qUrl);
  // As variações abertas embaixo do principal (`agrupar`) e as células em edição na lista (`editarNaLista`)
  const [abertos, setAbertos] = useState<Record<string, Item[]>>({});
  const [edicao, setEdicao] = useState<Record<string, Record<string, string>> | null>(null);
  const [errosEdicao, setErrosEdicao] = useState<Record<string, string>>({});
  const [salvandoEdicao, setSalvandoEdicao] = useState(false);

  const mudarUrl = (m: Record<string, string | null>, manterPagina = false) => mudar(m, { manterPagina });

  // Atalho "?novo=1" (ex.: "Cadastrar produto" no Estoque vazio): abre o formulário novo uma vez e tira o parâmetro
  const abriuNovoDaUrl = useRef(false);
  useEffect(() => {
    if (abriuNovoDaUrl.current || sp.get("novo") !== "1") return;
    abriuNovoDaUrl.current = true;
    const doLink = outrosNovos?.find((o) => Object.entries(o.valores).every(([k, v]) => sp.get(k) === v));
    if (podeCad("criar")) abrirNovo(doLink?.valores);
    mudarUrl({ novo: null, ...Object.fromEntries(Object.keys(doLink?.valores ?? {}).map((k) => [k, null])) }, true);
  });

  // Atalho "?editar=<id>&campo=<campo>" (o botão do motivo da falha de uma nota): abre o registro uma vez, já no campo
  const [campoDoLink, setCampoDoLink] = useState<string | null>(null);
  const abriuEditarDaUrl = useRef(false);
  useEffect(() => {
    const id = sp.get("editar");
    if (abriuEditarDaUrl.current || !id) return;
    abriuEditarDaUrl.current = true;
    const campo = sp.get("campo");
    mudarUrl({ editar: null, campo: null }, true);
    if (!podeCad("editar")) return;
    void fetch(`/api/cadastros/${entidade}/${encodeURIComponent(id)}`, { cache: "no-store" })
      .then(async (r) => {
        const item = r.ok ? await r.json() : null;
        if (!item?.id) { toast(`${Titulo} não encontrad${def.feminino ? "a" : "o"}.`, "erro"); return; }
        setCampoDoLink(def.campos.some((c) => c.key === campo) ? campo : null); setEditando(item);
      })
      .catch(() => toast("Sem conexão. Tente de novo.", "erro"));
  });

  // Itens por página: a preferência lembrada vale ao abrir (se a URL não disser outro)
  // Filtros lembrados (aba, busca, ordem, itens por página): o mesmo hook de todas as listas — sair e voltar no mesmo
  // dia mantém o que foi escolhido; a preferência de itens por página vem junto
  useFiltrosLembrados(`cadastro-${entidade}`);

  // Busca ao vivo: filtra conforme digita (debounce), sem Enter; volta para a página 1
  useEffect(() => {
    if (busca.trim() === qUrl.trim()) return;
    const t = setTimeout(() => mudarUrl({ q: busca.trim() || null }), DEBOUNCE_BUSCA_MS);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [busca]);
  useEffect(() => { setBusca((b) => (b.trim() === qUrl.trim() ? b : qUrl)); }, [qUrl]);

  const consulta = new URLSearchParams({ ...(def.faixas ? { ativo: "todos", aba } : { ativo: FILTRO_ABA[aba] }), pagina: String(pagina), por: String(porPagina) });
  if (qUrl.trim()) consulta.set("q", qUrl.trim());
  for (const fl of def.filtros ?? []) { const v = filtroFixo?.[fl.param] ?? sp.get(fl.param); if (v) consulta.set(fl.param, v); }
  if (cartoesEmGrupos) consulta.set("ordem", cartoesEmGrupos.ordem);
  else if (ordem.campo) { consulta.set("ordem", ordem.campo); consulta.set("dir", ordem.dir); }
  const chaveConsulta = consulta.toString();

  const pedido = useRef(0);
  const carregar = useCallback(async () => {
    const meu = ++pedido.current;
    setCarregando(true); setErroLista("");
    try {
      const r = await fetch(`/api/cadastros/${entidade}?${chaveConsulta}`, { cache: "no-store" });
      const d = await r.json().catch(() => null);
      if (meu !== pedido.current) return; // chegou uma resposta antiga: ignora
      if (!r.ok || !Array.isArray(d?.itens)) { setErroLista(d?.erro ?? `Não foi possível carregar ${def.plural}.`); return; }
      setDados(d); setAbertos({});
    } catch { if (meu === pedido.current) setErroLista("Sem conexão para carregar a lista. Tente de novo."); }
    finally { if (meu === pedido.current) setCarregando(false); }
  }, [entidade, def.plural, chaveConsulta]);
  useEffect(() => { void carregar(); }, [carregar, recarregarQuando]);

  const sugerir = useMemo(() => sugerirPorUrl(`/api/cadastros/${entidade}?sugestoes=1&ativo=${FILTRO_ABA[aba] ?? "todos"}`), [entidade, aba]);
  // As variações abertas entram logo depois do produto principal, na tabela e nos cartões
  const itens = (dados?.itens ?? []).flatMap((i) => [i, ...(abertos[i.id] ?? [])]);
  const filhos = new Set(Object.values(abertos).flat().map((i) => i.id));
  const contagem = dados?.contagens;
  const Titulo = def.singular[0].toUpperCase() + def.singular.slice(1);
  // Toda gravação que dá certo avisa (o painel fecha e a lista recarrega: sem o aviso, parece que nada aconteceu)
  const avisarSalvo = () => toast(`${Titulo} ${editando === "novo" ? "criad" : "atualizad"}${def.feminino ? "a" : "o"}.`);
  const ordenar = (campo: string) => { const o = proximaOrdem(ordem, campo); mudarUrl({ ordem: o.campo, dir: o.dir === "desc" ? "desc" : null }, true); };
  const vazio = def.faixas && aba !== abaPadrao ? `Nenhum${def.feminino ? "a" : ""} ${def.singular} nesta situação.`
    : aba === "inativos" ? `Nenhum${def.feminino ? "a" : ""} ${def.singular} inativ${def.feminino ? "a" : "o"}.` : fraseVazia(def.singular, { feminino: def.feminino, inativos: def.faixas ? 0 : contagem?.inativos });
  // Lista vazia por causa de um filtro da tela (Tipo, Categoria…): o vazio é do filtro, não do cadastro
  const filtrosDaUrl = (def.filtros ?? []).map((fl) => fl.param).filter((q) => !filtroFixo?.[q] && sp.get(q));
  // Mais de três ícones na linha (ex.: produtos: Etiqueta, Editar, Clonar, Inativar): a coluna cresce, senão o último sumia
  const nIcones = 2 + (def.excluivel ? 1 : 0) + (def.clonavel ? 1 : 0) + (acoesLinha ? 1 : 0);
  // Com o Excluir, a coluna tem pelo menos 128 (caçada de cadastros). Cada ícone ocupa 32 px (28 do botão e o espaço) e
  // a célula tem 16 de respiro: com três ícones, 96 deixava a tabela 4 px mais larga que a área (rolava para o lado)
  const larguraAcoes = Math.max(16 + nIcones * 32, def.excluivel || acoesLinha ? 128 : 96);
  // QA-62: no celular as ações viram um ⋮ só (AcoesLinha), com 44 px por ação
  // Padrão do Conta Azul: "Ações ▾" na linha (⋮ no cartão do celular), com o nome de cada ação
  const [alternando, setAlternando] = useState<Item | null>(null);
  const menuDaLinha = (item: Item) => {
    const editar = podeCad("editar"), inativar = podeCad(item.ativo ? "inativar" : "reativar"), excluirItem = podeCad("inativar");
    if (!editar && !inativar && !excluirItem) return null;
    return (
      <MenuAcoes rotulo={`Ações de ${item.nome}`} largura="min-w-40">
        {(fechar) => (
          <>
            {editar && <ItemMenu id="editar" icone={Pencil} onClick={() => { fechar(); setEditando(item); }}>Editar</ItemMenu>}
            {excluirItem && <ItemMenu id="excluir" icone={Trash2} perigo onClick={() => { fechar(); void excluirSemUso(entidade, item, () => void carregar()); }}>Excluir</ItemMenu>}
            {inativar && <ItemMenu id={item.ativo ? "inativar" : "reativar"} icone={item.ativo ? Ban : RotateCcw} onClick={() => { fechar(); setAlternando(item); }}>{item.ativo ? "Inativar" : "Reativar"}</ItemMenu>}
          </>
        )}
      </MenuAcoes>
    );
  };
  // No cabeçalho de lista (titulo), a linha do computador tem o Editar e o botão Ações (Clonar, Inativar ou Reativar e
  // Excluir), o mesmo menu do registro aberto; sem título, os ícones na linha
  const situacaoForaDaLinha = !!titulo;
  // O cartão do celular não repete a situação que já é coluna do cadastro (tabela de preços, centro de custo)
  const temColunaSituacao = colunasDef.some((c) => c.label === "Situação" && !c.oculta);
  const clonar = (item: Item) => { setVendo(null); setValoresNovo(valoresDoNovo?.(item) ?? {}); setOrigemClone(item); setEditando("novo"); };
  const fecharEditor = () => { setEditando(null); setOrigemClone(null); };
  const fecharRegistro = () => { setVendo(null); setEditando(null); setOrigemClone(null); };
  const situacao = (item: Item) => (
    <>
      {podeCad(item.ativo ? "inativar" : "reativar") && (
        <InativarRegistro
          url={`/api/cadastros/${entidade}/${item.id}`} modulo={def.permissoes.inativar?.[0]?.[0] ?? def.modulo}
          acaoInativar={def.permissoes.inativar?.[0]?.[1] ?? "gerenciar"} acaoReativar={def.permissoes.reativar?.[0]?.[1] ?? "gerenciar"}
          ativo={item.ativo} nome={item.nome} entidade={def.singular} feminino={def.feminino} comMotivo={false}
          // O aviso ("Tipo de OS inativado.") é do próprio botão — o mesmo em todo cadastro
          aoConcluir={() => void carregar()}
        />
      )}
      {def.excluivel && podeCad("inativar") && (
        <button type="button" onClick={() => void excluir(item)} data-excluir-cadastro={item.id}
          className="p-1.5 text-ink-muted hover:text-atrasado hover:bg-atrasado-claro rounded" title={`Excluir ${item.nome} (só quando não está em uso)`} aria-label={`Excluir ${item.nome}`}>
          <Trash2 className="w-4 h-4" />
        </button>
      )}
    </>
  );
  // O Mais ações do registro aberto (cabeçalho de lista): Clonar, Inativar ou Reativar e Excluir; sem nenhuma, nada
  const maisAcoes = (item: Item, daLinha = false, nome?: string, noCartao = false, excluirAVista = false) => {
    const podeEditarAqui = noCartao && podeCad("editar");
    const podeClonar = !!def.clonavel && podeCad("criar");
    const podeSituacao = podeCad(item.ativo ? "inativar" : "reativar");
    const podeExcluir = !excluirAVista && !!def.excluivel && podeCad("inativar");
    if (!podeEditarAqui && !podeClonar && !podeSituacao && !podeExcluir && !(daLinha && menuLinha)) return null;
    return (
      <MenuAcoes rotulo={daLinha ? `Ações de ${item.nome}` : nome ?? "Mais opções"} dadosGatilho={{ "data-mais-acoes-registro": item.id }}
        {...(nome && { gatilho: <>{nome}<ChevronDown className="w-4 h-4" aria-hidden /></>, classeGatilho: "btn-secondary h-9 py-0" })}>
        {(fecharMenu) => (
          <>
            {podeEditarAqui && (
              <ItemMenu id="editar-registro" icone={Pencil} onClick={() => { fecharMenu(); setEditando(item); }} dados={{ "data-editar-cadastro": item.id }}>Editar</ItemMenu>
            )}
            {daLinha && menuLinha?.(item, fecharMenu, () => void carregar()).antes}
            {podeClonar && (
              <ItemMenu id="clonar-registro" icone={Copy} onClick={() => { fecharMenu(); clonar(item); }} dados={{ "data-clonar-cadastro": item.id }}>Clonar</ItemMenu>
            )}
            {daLinha && menuLinha?.(item, fecharMenu, () => void carregar()).depois}
            {podeSituacao && (
              <ItemMenu id="situacao-registro" icone={RefreshCw} onClick={() => { fecharMenu(); setInativando(item); }} dados={{ "data-situacao-registro": item.id }}>
                {item.ativo ? "Inativar" : "Reativar"}
              </ItemMenu>
            )}
            {podeExcluir && (
              <ItemMenu id="excluir-registro" icone={Trash2} perigo onClick={() => { fecharMenu(); void excluir(item).then((ok) => { if (ok) fecharRegistro(); }); }} dados={{ "data-excluir-cadastro": item.id }}>
                Excluir
              </ItemMenu>
            )}
          </>
        )}
      </MenuAcoes>
    );
  };
  // Como no Conta Azul: o Editar e o botão Ações com o menu; no cartão do celular, só o ⋮, com o Editar dentro
  const acoesContaAzul = (item: Item, cartao: boolean) => (
    <div className="flex items-center justify-end gap-1">
      {!cartao && podeCad("editar") && (
        <button type="button" onClick={() => setEditando(item)} className="p-1.5 text-ink-muted hover:text-primary-600 hover:bg-primary-50 rounded" title={`Editar ${item.nome}`} aria-label={`Editar ${item.nome}`}>
          <Pencil className="w-4 h-4" />
        </button>
      )}
      {cartao ? maisAcoes(item, true, undefined, true) : <AcoesComBotao>{maisAcoes(item, true)}</AcoesComBotao>}
    </div>
  );
  // Cadastros curtos (Categorias, Marcas) e listas de Configurações: Editar e Excluir com o nome à vista; o resto, no menu
  const acoesComNome = (item: Item) => (
    <div className="flex items-center justify-end gap-1.5">
      {podeCad("editar") && <button type="button" onClick={() => setEditando(item)} aria-label={`Editar ${item.nome}`} title={`Editar ${item.nome}`} className={cn(BOTAO_NOME, "text-primary-700 hover:border-primary-300 hover:bg-primary-50")}>Editar</button>}
      {def.excluivel && podeCad("inativar") && <button type="button" onClick={() => void excluir(item)} data-excluir-cadastro={item.id} aria-label={`Excluir ${item.nome}`} title={`Excluir ${item.nome}`} className={cn(BOTAO_NOME, "text-atrasado-texto hover:border-atrasado/40 hover:bg-atrasado-claro")}>Excluir</button>}
      {maisAcoes(item, true, undefined, false, true)}
    </div>
  );
  /** Cabeçalho de lista: o Editar à vista e o resto no botão Ações, como em Produtos; no cartão do celular, no ⋮ */
  const acoesComMenu = (item: Item, cartao: boolean) => (
    <div className="flex items-center justify-end gap-1">
      {acoesLinha?.(item, () => void carregar())}
      {podeCad("editar") && (
        <button type="button" onClick={() => setEditando(item)} className="p-1.5 text-ink-muted hover:text-primary-600 hover:bg-primary-50 rounded" title={`Editar ${item.nome}`} aria-label={`Editar ${item.nome}`}>
          <Pencil className="w-4 h-4" />
        </button>
      )}
      {cartao ? maisAcoes(item, true) : <AcoesComBotao>{maisAcoes(item, true)}</AcoesComBotao>}
    </div>
  );
  const acoes = (item: Item, cartao = false) => padraoCa ? menuDaLinha(item) : def.acoesComNome && !cartao ? acoesComNome(item) : contaAzul ? acoesContaAzul(item, cartao) : situacaoForaDaLinha ? acoesComMenu(item, cartao) : (
    <AcoesLinha rotulo={item.nome}>
      {acoesLinha?.(item, () => void carregar())}
      {podeCad("editar") && (
        <button type="button" onClick={() => setEditando(item)} className="p-1.5 text-ink-muted hover:text-primary-600 hover:bg-primary-50 rounded" title={`Editar ${item.nome}`} aria-label={`Editar ${item.nome}`}>
          <Pencil className="w-4 h-4" />
        </button>
      )}
      {def.clonavel && podeCad("criar") && (
        <button type="button" onClick={() => clonar(item)} data-clonar-cadastro={item.id}
          className="p-1.5 text-ink-muted hover:text-primary-600 hover:bg-primary-50 rounded" title="Clonar" aria-label={`Clonar ${item.nome}`}>
          <Copy className="w-4 h-4" />
        </button>
      )}
      {situacao(item)}
    </AcoesLinha>
  );
  // Excluir de vez (cadastros `excluivel`): primeiro o impacto; em uso, diz onde e que o caminho é inativar
  async function excluir(item: Item) {
    const o = def.feminino ? "a" : "o";
    const imp = await fetch(`/api/cadastros/${entidade}/${item.id}/impacto`, { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).catch(() => null) as { bloqueio?: string | null; bloqueioExcluir?: string | null; usos?: { rotulo: string }[]; vinculos?: { rotulo: string }[] } | null;
    if (!imp) { toast("Não foi possível conferir o uso. Tente de novo.", "erro"); return; }
    // O que não se pode inativar (perfil padrão, modelo padrão) também não se exclui: a mesma frase do servidor
    if (imp.bloqueio) { toast(motivoParaExcluir(imp.bloqueio), "erro"); return; }
    if (imp.bloqueioExcluir) { toast(imp.bloqueioExcluir, "erro"); return; }
    const ligados = imp.vinculos ?? imp.usos;
    if (ligados?.length) {
      const usos = ligados.map((u) => u.rotulo).join(", ");
      toast(`Exclusão bloqueada: em uso (${usos}). Inative para tirar das novas escolhas.`, "erro");
      return;
    }
    const ok = await confirmar({ titulo: `Excluir ${o} ${def.singular}?`, mensagem: `“${item.nome}” não está em uso e sai de vez da lista. Esta ação não pode ser desfeita.`, confirmarTexto: "Excluir", perigo: true });
    if (!ok) return;
    const r = await fetch(`/api/cadastros/${entidade}/${item.id}/excluir`, { method: "POST" }).catch(() => null);
    const j = await r?.json().catch(() => null) as { erro?: string } | null;
    if (!r?.ok) { toast(j?.erro ?? "Não foi possível excluir. Tente de novo.", "erro"); return false; }
    toast(`${Titulo} excluíd${o}.`);
    void carregar();
    return true;
  }
  // Clique na linha: VISUALIZAÇÃO (cadastros com `visualizarAoAbrir`, para todos que veem a lista) ou o mesmo editor do
  // lápis (quem não pode editar não recebe: a linha fica só leitura)
  const visualiza = !!Detalhe || (!!def.visualizarAoAbrir && !def.editorProprio);
  // No padrão do Conta Azul, o clique já abre para editar; quem não pode editar vê a leitura
  const abrirLinha = Detalhe || (visualiza && !(contaAzul && podeCad("editar"))) ? (item: Item) => setVendo(item) : podeCad("editar") ? (item: Item) => setEditando(item) : null;
  // Título (em destaque) = 1ª coluna — ou código + nome, quando a 1ª é o código (produto/serviço)
  const abrirFilhos = async (item: Item) => {
    if (abertos[item.id]) { setAbertos(({ [item.id]: _sai, ...resto }) => resto); return; }
    const r = await fetch(`/api/cadastros/${entidade}?ativo=${item.ativo ? "sim" : "nao"}&pagina=1&por=100&filhosDe=${item.id}`, { cache: "no-store" }).catch(() => null);
    const d = await r?.json().catch(() => null) as PaginaLista | null;
    if (!r?.ok || !Array.isArray(d?.itens)) { toast("Não foi possível carregar as variações. Tente de novo.", "erro"); return; }
    setAbertos((a) => ({ ...a, [item.id]: d.itens }));
  };
  const nFilhos = (item: Item) => (def.agrupar && !item[def.agrupar.campo] ? Number(item._count?.[def.agrupar.contagem] ?? 0) : 0);

  // Edição em lote na lista: só as linhas que mudaram são gravadas, uma a uma, com as regras de sempre
  const campoNaLista = (col: string) => def.campos.find((k) => k.key === def.editarNaLista?.[col]);
  const podeEditarNaLista = contaAzul && !!def.editarNaLista && podeCad("editar");
  const mudadas = Object.entries(edicao ?? {}).flatMap(([id, campos]) => {
    const item = itens.find((x) => x.id === id);
    const novos = Object.entries(campos).filter(([k, v]) => item && v !== valorParaForm(def.campos.find((x) => x.key === k)!, item[k]));
    return item && novos.length ? [{ id, corpo: Object.fromEntries(novos), item }] : [];
  });
  const sairDaEdicao = () => { setEdicao(null); setErrosEdicao({}); };
  async function salvarEdicao() {
    setSalvandoEdicao(true);
    const erros: Record<string, string> = {};
    for (const m of mudadas) {
      const r = await gravarConferindoMudanca(`/api/cadastros/${entidade}/${m.id}`, { ...m.corpo, antes: comoAbriu(m.item, m.corpo) }, "PATCH").catch(() => null);
      if (!r?.ok) erros[m.id] = ((await r?.json().catch(() => null)) as { erro?: string } | null)?.erro ?? "Sem conexão: não foi salvo. Tente de novo.";
    }
    setSalvandoEdicao(false);
    const salvas = mudadas.length - Object.keys(erros).length;
    if (salvas) { toast(`${salvas} ${salvas === 1 ? `${def.singular} atualizad${def.feminino ? "a" : "o"}` : `${def.plural} atualizad${def.feminino ? "as" : "os"}`}.`); void carregar(); }
    // A linha recusada continua em edição, com o motivo
    if (Object.keys(erros).length) { setErrosEdicao(erros); setEdicao((e) => Object.fromEntries(Object.entries(e ?? {}).filter(([id]) => id in erros))); } else sairDaEdicao();
  }

  // O cartão do produto e o do serviço têm dois dados por linha (SKU e Formato, Valor e Estoque disponível; Código e Tipo,
  // Custo e Venda). O que não couber desce inteiro
  const emPares = entidade === "produtos" || entidade === "servicos";
  const nTitulo = colunasDef[0]?.formato === "codigo" ? 2 : 1;
  const lido = (col: ColunaCadastro, item: Item, i: number) => celula?.(col.key, item) ?? <Celula col={col} item={item} primeira={i === nTitulo - 1} />;
  /** O detalhe do cadastro (`detalhe`) embaixo do nome, na mesma célula */
  const valorLido = (col: ColunaCadastro, item: Item, i: number) => {
    const detalhe = i === nTitulo - 1 && def.detalhe ? String(item[def.detalhe] ?? "").trim() : "";
    if (!detalhe) return lido(col, item, i);
    return (
      <span className="block min-w-0">
        <span className="block truncate">{lido(col, item, i)}</span>
        <span className="block truncate text-xs font-normal text-ink-muted" title={detalhe} data-detalhe-cadastro={item.id}>{detalhe}</span>
      </span>
    );
  };
  const valor = (col: ColunaCadastro, item: Item, i: number) => {
    const n = i === 0 ? nFilhos(item) : 0;
    if (!n) return valorLido(col, item, i);
    const aberto = !!abertos[item.id];
    return (
      <span className="inline-flex items-center gap-1.5 max-w-full">
        <button type="button" onClick={(e) => { e.stopPropagation(); void abrirFilhos(item); }} aria-expanded={aberto} data-abrir-variacoes={item.id}
          aria-label={`${aberto ? "Recolher" : "Mostrar"} as variações de ${item.nome}`} title={aberto ? "Recolher variações" : "Mostrar variações"} className="p-0.5 -ml-1 rounded text-ink-muted hover:text-ink hover:bg-surface-alt">
          <ChevronDown className={cn("w-4 h-4 transition-transform", !aberto && "-rotate-90")} aria-hidden />
        </button>
        <span className="truncate">{valorLido(col, item, i)}</span>
        <span className="shrink-0 text-[11px] font-semibold px-1.5 py-0.5 rounded-full bg-surface-alt text-ink-muted" data-selo-variacoes={n}>{n} {n === 1 ? "variação" : "variações"}</span>
      </span>
    );
  };
  /** A célula da tabela: em edição, o campo; senão, o valor */
  const celulaDaTabela = (col: ColunaCadastro, item: Item, i: number) => {
    const campo = edicao ? campoNaLista(col.key) : undefined;
    if (!campo) return filhos.has(item.id) && i === 0 ? <span className="pl-7">{valorLido(col, item, i)}</span> : valor(col, item, i);
    return (
      <span className="block">
        <Input value={edicao![item.id]?.[campo.key] ?? valorParaForm(campo, item[campo.key])} disabled={salvandoEdicao} aria-label={`${campo.label} de ${item.nome}`} data-editar-celula={`${item.id}:${campo.key}`}
          inputMode={campo.tipo === "moeda" ? "decimal" : undefined} placeholder={col.formato === "codigo" && item[col.key] != null ? String(item[col.key]) : campo.tipo === "moeda" ? "0,00" : undefined}
          className={cn("h-8 px-2 text-sm", campo.tipo === "moeda" && "text-right")}
          onChange={(e) => setEdicao((x) => ({ ...x, [item.id]: { ...x?.[item.id], [campo.key]: e.target.value } }))} />
        {i === 0 && errosEdicao[item.id] && <span className="block whitespace-normal text-xs text-atrasado mt-0.5" role="alert" data-erro-linha={item.id}>{errosEdicao[item.id]}</span>}
      </span>
    );
  };

  // Produtos e Serviços: os três quadros de Clientes, com o número grande (auditoria do Conta Azul, linha 704)
  const abasDoAlto = contaAzul && !def.faixas ? (
    <FaixaQuantidade semRolar rotuloAcessivel={`Situação: ${def.plural}`} ativa={aba} onEscolher={(id) => mudarUrl({ aba: id === abaPadrao ? null : id })}
      partes={abas.map((a) => ({ id: a.id, rotulo: a.label, q: contagem ? contagem[a.id] ?? 0 : 0, cor: a.id === "ativos" ? "text-ok-texto" : a.id === "inativos" ? "text-ink-muted" : "text-acento" }))} />
  ) : <AbasSituacao abas={abas} valor={aba} contagem={contagem ?? null} onChange={(id) => mudarUrl({ aba: id === abaPadrao ? null : id })} className={def.faixas && "overflow-x-auto"} />;
  // Página no padrão do Conta Azul: filtros, quadros, barra de seleção e tabela num painel só (auditoria, linha 682)
  const noPainel = !!titulo && (contaAzul || padraoCa);
  const Caixa = noPainel ? PainelDaLista : Fragment;
  // Com os três blocos em cima (padraoCa), a lista encosta neles; no painel, a moldura é a dele
  const moldura = noPainel ? "" : cn("border border-surface-border", padraoCa ? "border-t-0 rounded-b-lg" : "rounded-lg");

  // Nas telas como as do Conta Azul o rótulo Pesquisar fica em cima e o campo só diz Pesquisar
  const campoBusca = (
    <CampoBusca
      valor={busca} onChange={setBusca} placeholder={padraoCa || (contaAzul && titulo) ? "Pesquisar" : `Pesquisar ${def.plural}…`} rotulo={`Pesquisar ${def.plural}`}
      sugerir={sugerir} carregando={carregando && !!dados}
    />
  );

  return (
    <ComSelecao ativo={!!def.massa} entidade={entidade} ids={itens.map((i) => i.id)} total={dados?.total ?? 0} filtroFixo={filtroFixo}>
      <div className="space-y-4" data-cadastro={entidade}>
        {typeof aviso === "function" ? aviso(() => void carregar()) : aviso}
        {titulo ? (
          <AltoPaginaCadastro
            titulo={titulo} voltar={voltar} def={def} entidade={entidade} ajuda={ajuda} total={dados?.total} carregando={carregando && !!dados}
            busca={noPainel ? null : campoBusca} semFiltros={noPainel}
            navegar={mudarUrl} sp={sp} maisOpcoes={maisOpcoes} semFiltro={filtroFixo}
            atualizar={atualizar ? () => void carregar() : undefined}
            // Baixar e Importar planilha ficam no Mais opções (o topo cabe numa linha, como nas listas do operacional)
            planilhas={podeCad("criar") && ehEntidadeImportacao(entidade) ? { entidade, onConcluido: () => void carregar() } : undefined}
            editarEmPlanilha={podeEditarNaLista && itens.length > 0 && !edicao ? () => setEdicao({}) : undefined}
            novo={podeCad("criar") && (
              // Um botão cheio só no alto: os outros jeitos de criar ficam na setinha dele
              filtroFixo && outrosNovos?.length
                ? outrosNovos.map((o) => <BotaoNovo key={o.id} rotulo={o.rotulo} onClick={() => abrirNovo(o.valores)} dados={{ "data-acao": `novo-${o.id}` }} />)
                : <BotaoNovo rotulo={`Nov${def.feminino ? "a" : "o"} ${def.singular}`} onClick={() => abrirNovo()} dados={{ "data-acao": "novo-cadastro" }}
                    opcoes={[...(outrosNovos ?? []).map((o): AcaoLista => ({ id: `novo-${o.id}`, rotulo: o.rotulo, icone: o.icone, onClick: () => abrirNovo(o.valores), dados: { "data-acao": `novo-${o.id}` } })), ...(opcoesDoNovo?.(() => void carregar()) ?? [])]} />
            )}
            // Nos centros de custo a situação fica nos três blocos colados na tabela
            abas={!padraoCa && abasDoAlto}
          />
        ) : (
        /* Abas + busca + Novo */
        <div className={cn("flex flex-col sm:flex-row sm:flex-wrap gap-3", padraoCa ? "sm:items-end" : "sm:items-center")}>
          {!padraoCa && (
            <div className="flex items-center gap-1.5 w-full sm:w-auto">
            <AbasSituacao abas={abas} valor={aba} contagem={contagem ?? null} onChange={(id) => mudarUrl({ aba: id === abaPadrao ? null : id })} className={def.faixas && "overflow-x-auto"} />
            {ajuda && <Dica texto={ajuda} rotulo={`Sobre ${def.plural}`} lado="direita" />}
            </div>
          )}
          {/* A busca não fica espremida: com pouco espaço, os botões descem para a linha de baixo */}
          {padraoCa ? <CaixaPesquisa>{campoBusca}</CaixaPesquisa> : <div className="flex-1 sm:min-w-[240px] sm:max-w-sm">{campoBusca}</div>}
          {/* Filtros por vínculo (ex.: produtos por categoria): na URL, valem também no "selecionar todos do filtro" */}
          {(def.filtros ?? []).map((fl) => (
            <FiltroVinculo key={fl.param} filtro={fl} valor={sp.get(fl.param) ?? ""} onChange={(v) => mudarUrl({ [fl.param]: v || null })} />
          ))}
          {/* No celular: Baixar | Importar numa linha e "Novo" embaixo, na largura toda (os três não cabem lado a lado) */}
          <div className="flex flex-wrap sm:flex-nowrap gap-2 sm:ml-auto shrink-0 empty:hidden">
            {/* Baixar a planilha (mesmo formato da importação): quem vê o módulo; o servidor confere de novo */}
            {ehEntidadeImportacao(entidade) && <BaixarPlanilha entidade={entidade} className="flex-1 sm:flex-none" />}
            {atualizar && (
              <Button type="button" variant="secondary" onClick={() => void carregar()} disabled={carregando} className="flex-1 sm:flex-none" data-atualizar-cadastro>
                <RefreshCw className={cn("w-4 h-4", carregando && "animate-spin")} aria-hidden /> Atualizar
              </Button>
            )}
            {podeCad("criar") && (
              <>
                {/* Importação em massa: mesma permissão de criar (o servidor confere de novo) */}
                {ehEntidadeImportacao(entidade) && <ImportarPlanilha entidade={entidade} onConcluido={() => void carregar()} className="flex-1 sm:flex-none" />}
                <Button type="button" onClick={() => abrirNovo()} className="basis-full sm:basis-auto sm:flex-none shrink-0" data-acao="novo-cadastro">
                  <Plus className="w-4 h-4" /> Nov{def.feminino ? "a" : "o"} {def.singular}
                </Button>
              </>
            )}
          </div>
        </div>
        )}

        <Caixa>
        {noPainel && <FiltrosNoPainel def={def} sp={sp} navegar={mudarUrl} semFiltro={filtroFixo} busca={campoBusca} />}
        {noPainel && !padraoCa && <div className={cn("print:hidden", def.faixas && "px-3 py-2")}>{abasDoAlto}</div>}
        {contaAzul && (edicao ? (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2 px-3 py-2 text-sm print:hidden" data-barra-edicao>
            <span className="tabular-nums text-ink" aria-live="polite">{mudadas.length} {mudadas.length === 1 ? "registro alterado" : "registros alterados"}</span>
            <Button type="button" variant="secondary" size="sm" onClick={sairDaEdicao} disabled={salvandoEdicao} data-cancelar-edicao>Cancelar</Button>
            <Button type="button" size="sm" onClick={() => void salvarEdicao()} loading={salvandoEdicao} disabled={!mudadas.length} data-salvar-edicao>Salvar</Button>
          </div>
        ) : (
          // No celular, só com algo marcado: sem isso ela tem apenas o botão apagado, e Selecionar a página já está embaixo
          def.massa && massa && <div className="px-3 py-2 print:hidden max-sm:has-[[data-sem-marcados]]:hidden"><BarraAcoesMassa fixa itensLote={itensLote} aoConcluir={() => void carregar()} /></div>
        ))}
        <div>
        {padraoCa && (
          <AbasEmBloco rotulo={`Situação: ${def.plural}`} valor={aba} onChange={(id) => mudarUrl({ aba: id === "ativos" ? null : id })}
            abas={abasDe(def).map((a) => ({ ...a, numero: contagem ? contagem[a.id] : null, tom: a.id === "ativos" ? "verde" as const : a.id === "inativos" ? "vermelho" as const : "azul" as const }))} />
        )}
        {erroLista ? (
          <ErroAoCarregar oque={def.plural.toLowerCase()} motivo={erroLista} onTentar={() => void carregar()} />
        ) : !dados ? (
          <div className={moldura}><SkeletonLista /></div>
        ) : itens.length === 0 ? (
          <div className={moldura}>
            {qUrl.trim()
              ? <SemResultado busca={qUrl.trim()} onLimpar={() => setBusca("")} />
              : filtrosDaUrl.length ? <SemResultado onLimpar={() => mudarUrl(Object.fromEntries(filtrosDaUrl.map((q) => [q, null])))} />
              : <PrimeiraVez frase={vazio} acao={podeCad("criar") && contaAzul && !filtroFixo && (def.faixas ? contagem?.[abaPadrao] : contagem?.todos) === 0 ? (
                <div className="flex flex-wrap justify-center gap-2">
                  <AcaoVazio rotulo={`Nov${def.feminino ? "a" : "o"} ${def.singular}`} onClick={() => abrirNovo()} />
                  {ehEntidadeImportacao(entidade) && <ImportarNoVazio entidade={entidade} plural={def.plural} onConcluido={() => void carregar()} />}
                  {acaoNoVazio}
                </div>
              ) : podeCad("criar") && aba !== "inativos" && <AcaoVazio rotulo={`Nov${def.feminino ? "a" : "o"} ${def.singular}`} onClick={() => abrirNovo(filtroFixo ? outrosNovos?.[0]?.valores : undefined)} />} />}
          </div>
        ) : (
          <div className={cn("transition-opacity", !noPainel && "space-y-3", carregando && "opacity-60")} aria-busy={carregando}>
            {cartoesEmGrupos ? <CartoesEmGrupos itens={itens} def={cartoesEmGrupos} editar={podeCad("editar") ? setEditando : null} acoes={(i) => acoes(i, true)} /> : (<>
            {/* Celular: cada registro vira um cartão */}
            <LugarBarraCartoes tela={`cadastro-${entidade}`} className="sm:hidden [&>div]:border-0 [&>div]:px-3" />
            <ul className={cn("sm:hidden space-y-2", padraoCa && !noPainel && "pt-3", noPainel && "p-3")} data-cartoes>
              {itens.map((item) => (
                <li key={item.id} data-cartao={item.id} className={cn("relative border border-surface-border rounded-lg bg-white p-3", !item.ativo && "text-ink-muted")}>
                  <div className="flex items-start gap-2">
                    {massa && <span className="pt-0.5"><CheckboxLinha id={item.id} rotulo={item.nome} /></span>}
                    {/* O espaço dos botões do canto fica só ao lado do título (um, dois ou três botões); os dados usam a largura toda */}
                    <div className={cn("min-w-0 flex-1", !situacaoForaDaLinha || contaAzul || padraoCa ? "[&>:first-child]:pr-10"
                      : cn("[&>:first-child]:min-h-9", acoesLinha ? "[&>:first-child]:pr-32" : "[&>:first-child]:pr-20"))}>
                      {/* Coluna de código (produto/serviço): vai junto do nome no título do cartão; com visualização, o
                          título abre a gaveta de leitura (o lápis, ao lado, edita) */}
                      {visualiza && abrirLinha ? (
                        <button type="button" onClick={() => abrirLinha(item)} data-ver-cadastro={item.id} aria-label={contaAzul && !Detalhe && podeCad("editar") ? `Editar ${item.nome}` : `Ver ${item.nome}`}
                          className="text-sm flex items-baseline gap-1.5 min-w-0 text-left hover:text-primary-600">
                          {colunasDef.slice(0, nTitulo).map((col, i) => <span key={col.key} className="min-w-0">{valor(col, item, i)}</span>)}
                        </button>
                      ) : (
                        <div className="text-sm flex items-baseline gap-1.5 min-w-0">
                          {colunasDef.slice(0, nTitulo).map((col, i) => <span key={col.key} className="min-w-0">{valor(col, item, i)}</span>)}
                        </div>
                      )}
                      {!item.ativo && !temColunaSituacao && !def.situacaoSempre && <span className="mt-1 inline-block text-[11px] font-semibold px-2 py-0.5 rounded-full bg-surface-alt text-ink-muted">{def.feminino ? "Inativa" : "Inativo"}</span>}
                      <dl className={cn("mt-1.5 gap-y-0.5 text-xs", emPares ? EM_PARES : "grid grid-cols-[auto,1fr] gap-x-2")}>
                        {colunasDef.slice(nTitulo).map((col, i) => !col.oculta && (
                          <div key={col.key} className={emPares ? "flex gap-1.5 max-w-full whitespace-nowrap" : "contents"}>
                            <dt className="text-ink-subtle">{col.rotuloNoCartao ?? col.label}</dt>
                            {/* CNPJ / CPF inteiro, como na tabela (em 390 o cartão cortava "11.222.333/0001…"); só quebra se não couber */}
                            <dd className={cn("text-ink min-w-0", col.key === "documento" ? "[overflow-wrap:anywhere]" : "truncate")} data-cartao-valor={col.key}>{valor(col, item, i + nTitulo)}</dd>
                          </div>
                        ))}
                        {/* A Situação que no computador é coluna sempre (locais de estoque) */}
                        {def.situacaoSempre && !temColunaSituacao && (
                          <div className="contents">
                            <dt className="text-ink-subtle">{def.tituloSituacao ?? "Situação"}</dt>
                            <dd className="text-ink min-w-0" data-cartao-valor="situacao">{`${item.ativo ? "Ativ" : "Inativ"}${def.feminino ? "a" : "o"}`}</dd>
                          </div>
                        )}
                      </dl>
                    </div>
                    <div className="absolute top-2 right-2">{acoes(item, true)}</div>
                  </div>
                </li>
              ))}
            </ul>
            {/* Desktop: a tabela profissional (components/listagem/tabela-pro — colunas redimensionáveis, menu "Colunas", preferência por usuário) */}
            <TabelaPro
              tela={`cadastro-${entidade}`} quebra="sm" className={cn(moldura, "overflow-hidden")}
              colunasNoCabecalho={padraoCa || contaAzul || DO_FINANCEIRO.has(entidade)} // o ⊕ no fim do cabeçalho, sem a faixa do Colunas no meio
              ordenacao={{ ativa: ordem.campo, dir: ordem.dir, onOrdenar: ordenar }}
              colunas={[
                ...(massa ? [{ id: "sel", titulo: "Selecionar a página", fixa: true, largura: 36, cabecalho: <CheckboxPagina />, classe: "pl-3" }] : []),
                ...colunasDef.map((col, i) => ({
                  id: col.key, titulo: col.label, ordenar: col.ordenar ? col.key : undefined,
                  // A 1ª coluna (ou código + nome) identifica o registro: fica sempre; valores em R$ à direita
                  obrigatoria: i < nTitulo, alinhar: col.formato === "moeda" || col.aDireita ? "direita" as const : undefined, oculta: col.oculta,
                  // CNPJ / CPF formatado (18 caracteres) cabe inteiro: em 140 saía "11.222.333/000…"
                  largura: col.largura ?? (col.formato === "codigo" ? 80 : col.formato === "moeda" ? 120 : col.key === "documento" ? 168 : i >= nTitulo && !col.larga ? 140 : undefined),
                  classe: "truncate",
                })),
                // Cadastro com a própria coluna Situação (ex.: tabela de preços, que já diz "Inativa") não ganha a segunda
                ...((aba === "todos" || contaAzul || def.situacaoSempre) && !colunasDef.some((c) => c.label === "Situação") ? [{ id: "situacao", titulo: def.tituloSituacao ?? "Situação", largura: 96 }] : []),
                // Presa à direita: numa gaveta estreita (Configurações › Produtos) a tabela rola e as ações sumiam depois da última coluna
                contaAzul || (situacaoForaDaLinha && !def.acoesComNome && !padraoCa)
                  ? { id: "acoes", titulo: "Ações", fixa: true, grudada: true, largura: def.acoesComNome ? 184 : contaAzul || !acoesLinha ? 124 : 156, alinhar: "direita" as const, classe: "py-0.5" }
                  : { id: "acoes", titulo: "Ações", fixa: true, grudada: true, largura: def.acoesComNome ? 184 : larguraAcoes, semTitulo: true, alinhar: "direita" as const, classe: "py-0.5" },
              ]}
              linhas={itens.map((item) => ({
                id: item.id,
                atributos: { "data-linha": item.id, "data-variacao-da-linha": filhos.has(item.id) ? "" : undefined },
                aoAbrir: abrirLinha && !edicao ? () => abrirLinha(item) : undefined,
                classe: cn(!item.ativo && "text-ink-muted", filhos.has(item.id) && "bg-surface-page") || undefined,
                celulas: {
                  sel: massa ? <CheckboxLinha id={item.id} rotulo={item.nome} /> : null,
                  ...Object.fromEntries(colunasDef.map((col, i) => [col.key, celulaDaTabela(col, item, i)])),
                  situacao: (
                    <span className={cn("text-[11px] font-semibold px-2 py-0.5 rounded-full", item.ativo ? "bg-ok-claro text-ok-texto" : "bg-surface-alt text-ink-muted")}>
                      {`${item.ativo ? "Ativ" : "Inativ"}${def.feminino ? "a" : "o"}`}
                    </span>
                  ),
                  acoes: padraoCa ? <AcoesComBotao>{acoes(item)}</AcoesComBotao> : acoes(item),
                },
              }))}
            />
            </>)}
            <div className={noPainel ? "px-4 py-3" : undefined}>
              <Paginacao total={dados.total} pagina={dados.pagina} porPagina={dados.porPagina} rotulo={def.plural} onNavegar={mudarUrl} estilo={titulo ? "field" : undefined} />
            </div>
          </div>
        )}
        </div>
        </Caixa>
      </div>

      {def.editorProprio && Editor ? (
        // Editor próprio: depois de salvar recarrega (contagens e vínculos vêm do servidor)
        <Editor
          item={editando && editando !== "novo" ? editando : null} aberto={!!editando}
          copiaDe={editando === "novo" ? origemClone : null} onFechar={fecharEditor} onSalvo={() => { avisarSalvo(); fecharEditor(); void carregar(); }}
        />
      ) : (
        <FormularioCadastro
          def={def} titulo={Titulo} editando={editando} emJanela={padraoCa} origem={origemClone} campoInicial={campoDoLink} onFechar={() => { setEditando(null); setOrigemClone(null); setCampoDoLink(null); }} grupos={grupos} secaoRegistro={secaoRegistro}
          maisAcoes={situacaoForaDaLinha ? (i) => maisAcoes(i) : undefined} valoresNovo={valoresNovo} esconder={esconder}
          podeSituacao={(i) => podeCad(i.ativo ? "inativar" : "reativar")}
          onSalvo={() => { avisarSalvo(); setEditando(null); setOrigemClone(null); void carregar(); }}
          // "Salvar e criar outro": grava, avisa, recarrega a lista e o formulário fica aberto e limpo
          onSalvoContinuar={def.criarOutro ? () => { toast(`${Titulo} criad${def.feminino ? "a" : "o"}.`); setOrigemClone(null); void carregar(); } : undefined}
        />
      )}
      {inativando && (
        <InativarRegistro
          url={`/api/cadastros/${entidade}/${inativando.id}`} modulo={def.permissoes.inativar?.[0]?.[0] ?? def.modulo}
          acaoInativar={def.permissoes.inativar?.[0]?.[1] ?? "gerenciar"} acaoReativar={def.permissoes.reativar?.[0]?.[1] ?? "gerenciar"}
          ativo={inativando.ativo} nome={inativando.nome} entidade={def.singular} feminino={def.feminino} comMotivo={false}
          variante="oculto" abrirAoMontar onFechar={() => setInativando(null)}
          aoConcluir={() => { fecharRegistro(); void carregar(); }}
        />
      )}
      {Detalhe && (
        <Detalhe item={vendo} onFechar={() => setVendo(null)} onEditar={podeCad("editar") ? (item) => { setVendo(null); setEditando(item); } : null}
          acoes={vendo && maisAcoes(vendo, false, "Outras ações")} />
      )}
      {visualiza && !Detalhe && (
        <VisualizacaoCadastro
          def={def} titulo={Titulo} item={vendo} celula={celula} onFechar={() => setVendo(null)} secaoRegistro={secaoRegistro}
          onEditar={podeCad("editar") ? (item) => { setVendo(null); setEditando(item); } : null}
          maisAcoes={situacaoForaDaLinha ? (i) => maisAcoes(i) : undefined}
        />
      )}
      {alternando && (
        <InativarRegistro
          key={alternando.id} variante="oculto" abrirAoMontar onFechar={() => setAlternando(null)}
          url={`/api/cadastros/${entidade}/${alternando.id}`} modulo={def.permissoes.inativar?.[0]?.[0] ?? def.modulo}
          acaoInativar={def.permissoes.inativar?.[0]?.[1] ?? "gerenciar"} acaoReativar={def.permissoes.reativar?.[0]?.[1] ?? "gerenciar"}
          ativo={alternando.ativo} nome={alternando.nome} entidade={def.singular} feminino={def.feminino} comMotivo={false}
          aoConcluir={() => void carregar()}
        />
      )}
      {def.massa && !contaAzul && <BarraAcoesMassa aoConcluir={() => void carregar()} />}
    </ComSelecao>
  );
}

/** Os cartões agrupados (`cartoesEmGrupos`): o título do grupo com o total da página e um cartão por registro */
function CartoesEmGrupos({ itens, def, editar, acoes }: { itens: Item[]; def: NonNullable<CadastroPadraoProps["cartoesEmGrupos"]>; editar: ((i: Item) => void) | null; acoes: (i: Item) => ReactNode }) {
  const grupos = new Map<string, { titulo: string; cor?: string; porUltimo?: boolean; itens: Item[] }>();
  for (const i of itens) {
    const { id, ...g } = def.grupo(i);
    grupos.set(id, { ...g, itens: [...(grupos.get(id)?.itens ?? []), i] });
  }
  return (
    <div className="space-y-6" data-cartoes>
      {[...grupos].sort(([, a], [, b]) => Number(!!a.porUltimo) - Number(!!b.porUltimo)).map(([id, g]) => (
        <section key={id} data-grupo-cartoes={id}>
          <h3 className="flex items-center gap-2 mb-2 text-sm font-semibold text-ink">
            {g.cor && <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: g.cor }} aria-hidden />}
            {g.titulo} <span className="font-normal text-ink-muted tabular-nums">{g.itens.length}</span>
          </h3>
          <ul className="grid grid-cols-[repeat(auto-fill,minmax(min(18rem,100%),1fr))] gap-3">
            {g.itens.map((i) => (
              <li key={i.id} data-cartao={i.id} className={cn("relative border border-surface-border rounded-lg bg-white p-4", !i.ativo && "text-ink-muted")}>
                {def.conteudo(i, editar && (() => editar(i)))}
                <div className="absolute top-2.5 right-2">{acoes(i)}</div>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

/** Falha ao carregar, separada do vazio (auditoria 05/12, C4): o componente único, em components/ui/sem-dado.tsx */
export { ErroAoCarregar };

function Celula({ col, item, primeira }: { col: ColunaCadastro; item: Item; primeira: boolean }) {
  const v = item[col.key];
  if (col.formato === "moeda") return <span className="tabular-nums whitespace-nowrap">{v != null && v !== "" ? (col.label.includes("(R$)") ? valorSemMoeda(Number(v)) : formatarMoeda(Number(v))) : "—"}</span>; // o R$ já está no título
  if (col.formato === "data") return <span className="tabular-nums whitespace-nowrap">{isoParaBr(v ? String(v) : null) || "—"}</span>;
  if (col.formato === "codigo") return <span className={cn(PLANILHA.codigo, "text-ink-muted")} data-codigo>{v != null && v !== "" ? String(v) : "—"}</span>;
  if (col.formato === "cor-nome") {
    return (
      <span className="flex items-center gap-2">
        <span className="w-3 h-3 rounded-full shrink-0" style={{ backgroundColor: item.cor }} />
        <span className="font-medium">{String(v ?? "—")}</span>
      </span>
    );
  }
  const texto = v != null && v !== "" ? (col.rotulos?.[String(v)] ?? String(v)) : "—";
  return <span className={cn(primeira && "font-medium")}>{texto}</span>;
}


/** Os filtros por vínculo do cadastro no menu Mais filtros, com etiqueta */
function filtrosDoCadastro(def: DefCadastro, sp: { get: (k: string) => string | null }, navegar: (m: Record<string, string | null>) => void, semFiltro?: Record<string, string>): FiltroDef[] {
  return (def.filtros ?? []).filter((fl) => !(semFiltro && fl.param in semFiltro)).map((fl) => ({
    id: fl.param, label: fl.rotulo, params: [fl.param],
    etiqueta: () => {
      const v = sp.get(fl.param) ?? "";
      const nome = v === "sem" ? fl.semValor : fl.opcoes?.find((o) => o.valor === v)?.rotulo;
      return nome ? `${fl.rotulo}: ${nome}` : fl.rotulo;
    },
    render: () => <FiltroVinculo filtro={fl} valor={sp.get(fl.param) ?? ""} onChange={(v) => navegar({ [fl.param]: v || null })} noPainel />,
  }));
}

const EM_PARES = cn("flex flex-wrap gap-x-3", "[&>div:nth-child(odd)]:min-w-[7rem]", "[&>div:nth-child(even)]:grow [&>div:nth-child(even)]:basis-32");

/** Produtos, Serviços e Tabelas de preços: a pesquisa e o Mais filtros dentro do painel da lista, em cima dos quadros */
function FiltrosNoPainel({ def, sp, navegar, semFiltro, busca }: {
  def: DefCadastro; sp: { get: (k: string) => string | null }; navegar: (m: Record<string, string | null>) => void; semFiltro?: Record<string, string>; busca: ReactNode;
}) {
  const filtros = filtrosDoCadastro(def, sp, navegar, semFiltro);
  return (
    <div>
      <div className="p-3 print:hidden" data-faixa-filtros>
        <LinhaPesquisa busca={busca} maisFiltros={filtros.length > 0 && <MaisFiltros filtros={filtros} navegar={navegar} />} />
      </div>
      <div className="px-3 pb-3 empty:hidden print:hidden"><FiltrosAplicados comMenu filtros={filtros} navegar={navegar} /></div>
    </div>
  );
}

/**
 * O alto do cadastro em página inteira, no cabeçalho padrão das listas: os filtros por vínculo vão para o menu
 * Mais filtros (com etiqueta), o Atualizar para o Mais opções e as abas Ativos / Inativos / Todos logo abaixo.
 */
function AltoPaginaCadastro({ titulo, voltar, def, entidade, ajuda, total, carregando, busca, navegar, sp, atualizar, novo, abas, planilhas, semFiltro, semFiltros, editarEmPlanilha, maisOpcoes = [] }: {
  titulo: string; voltar?: string; def: DefCadastro; entidade: EntidadeCadastro; ajuda?: ReactNode; total?: number; carregando: boolean;
  busca: ReactNode; navegar: (m: Record<string, string | null>) => void; sp: URLSearchParams | { get: (k: string) => string | null };
  atualizar?: () => void; novo: ReactNode; abas: ReactNode; maisOpcoes?: AcaoLista[];
  /** Filtros que a tela já aplica sozinha */
  semFiltro?: Record<string, string>;
  /** A pesquisa e os filtros ficam no painel da lista (FiltrosNoPainel) */
  semFiltros?: boolean;
  /** Padrão Conta Azul: troca a tabela pelas células editáveis (só na tabela do computador) */
  editarEmPlanilha?: () => void;
  /** Baixar e Importar planilha, no Mais opções */
  planilhas?: { entidade: EntidadeImportacao; onConcluido: () => void };
}) {
  const { pode } = usePermissoes();
  const [importando, setImportando] = useState(false);
  const filtros = filtrosDoCadastro(def, sp, navegar, semFiltro);
  const reqBaixar = planilhas && PERMISSOES_EXPORTACAO[planilhas.entidade];
  const podeBaixar = !!planilhas && (!reqBaixar || reqBaixar.some(([m, a]) => pode(m, a)));
  const acoes: AcaoLista[] = [
    ...(atualizar ? [{ id: "atualizar", rotulo: "Atualizar", icone: RefreshCw, onClick: atualizar, dados: { "data-atualizar-cadastro": "" } } as AcaoLista] : []),
    ...(planilhas && podeBaixar ? [{
      id: "baixar-planilha", rotulo: "Baixar planilha", icone: Download, href: `/api/importacao/${planilhas.entidade}/exportar`, download: true,
      separar: !!atualizar, dados: { "data-acao": "baixar-planilha" },
    } as AcaoLista] : []),
    ...(planilhas ? [{
      id: "importar-planilha", rotulo: "Importar planilha", icone: FileUp, onClick: () => setImportando(true),
      separar: !!atualizar && !podeBaixar, dados: { "data-acao": "importar-planilha", "data-importar": planilhas.entidade },
    } as AcaoLista] : []),
  ];
  const opcoes: AcaoLista[] = [
    ...(planilhas ? [{ id: "importar-planilha", rotulo: "Importar", icone: FileUp, onClick: () => setImportando(true), dados: { "data-acao": "importar-planilha", "data-importar": planilhas.entidade } } as AcaoLista] : []),
    ...(planilhas && podeBaixar ? [{ id: "baixar-planilha", rotulo: "Exportar", icone: Download, href: `/api/importacao/${planilhas.entidade}/exportar`, download: true, dados: { "data-acao": "baixar-planilha" } } as AcaoLista] : []),
    ...(editarEmPlanilha ? [{ id: "editar-planilha", rotulo: "Editar em planilha", icone: TableProperties, onClick: editarEmPlanilha, dados: { "data-editar-na-lista": "" } } as AcaoLista] : []),
    ...maisOpcoes,
    // O menu fecha antes de a janela de impressão abrir
    { id: "imprimir-lista", rotulo: "Imprimir", icone: Printer, separar: true, onClick: () => setTimeout(() => window.print(), 0), dados: { "data-acao": "imprimir-lista" } },
  ];
  if (def.padraoContaAzul) return (
    <div className="space-y-3" data-topo-conta-azul>
      <CabecalhoLista
        titulo={titulo} voltar={voltar} total={total} carregando={carregando} atualizarSozinha={false}
        ajuda={ajuda && <Dica texto={ajuda} rotulo={`Sobre ${def.plural}`} lado="direita" />}
        // Só o Novo é botão cheio; Importar, Exportar, Editar em planilha e Imprimir ficam em Mais opções
        maisAcoes={opcoes.length === 1 ? (
          // Só Imprimir (cadastro sem planilha): sem menu para um item
          <Button type="button" variant="secondary" onClick={() => window.print()} className="h-9 print:hidden" data-acao="imprimir-lista"><Printer className="w-4 h-4" aria-hidden /> <span className="max-sm:sr-only">Imprimir</span></Button>
        ) : <>
          <span className="hidden sm:inline-flex print:hidden"><MaisAcoes rotulo="Mais opções" acoes={opcoes} /></span>
          {/* O celular mostra cartões, sem células para editar */}
          <span className="sm:hidden print:hidden"><MaisAcoes rotulo="Mais opções" acoes={opcoes.filter((o) => o.id !== "editar-planilha")} /></span>
        </>}
        novo={<span className="flex items-center gap-2 print:hidden">{novo}</span>}
      />
      {planilhas && <GavetaImportacao entidade={planilhas.entidade} aberto={importando} onFechar={() => setImportando(false)} onConcluido={planilhas.onConcluido} />}
    </div>
  );
  const so = !acoes.length && maisOpcoes.length === 1 ? maisOpcoes[0] : null;
  return (
    <div className="space-y-2">
      <CabecalhoLista
        titulo={titulo} voltar={voltar} total={total} carregando={carregando} atualizarSozinha={false}
        larguraBusca="sm:w-56"
        ajuda={ajuda && <Dica texto={ajuda} rotulo={`Sobre ${def.plural}`} lado="direita" />}
        busca={busca}
        maisFiltros={!semFiltros && filtros.length > 0 && <MaisFiltros filtros={filtros} navegar={navegar} />}
        // A ação própria da tela, quando é a única, fica à vista como botão (sem menu para um item)
        maisAcoes={so ? (
          <Button type="button" variant="secondary" onClick={so.onClick} title={so.rotulo} className="shrink-0" {...so.dados}><so.icone className="w-4 h-4" aria-hidden /> <span className="max-sm:sr-only">{so.rotulo}</span></Button>
        ) : <MaisAcoes acoes={[...acoes, ...maisOpcoes]} />}
        novo={novo}
      />
      {!semFiltros && filtros.length > 0 && <FiltrosAplicados comMenu filtros={filtros} navegar={navegar} />}
      {abas}
      {planilhas && <GavetaImportacao entidade={planilhas.entidade} aberto={importando} onFechar={() => setImportando(false)} onConcluido={planilhas.onConcluido} />}
    </div>
  );
}

/** Select de um filtro por vínculo: "Todas", a opção "sem" e os registros do outro cadastro (os inativos marcados) */
function FiltroVinculo({ filtro: fl, valor, onChange, noPainel }: { filtro: FiltroCadastro; valor: string; onChange: (v: string) => void; noPainel?: boolean }) {
  // Opções fixas (ex.: tipo do perfil) ou os itens de outro cadastro (o vínculo)
  if (fl.opcoes) return <FiltroSelect filtro={fl} valor={valor} onChange={onChange} opcoes={fl.opcoes} todos="Todos" noPainel={noPainel} />;
  return <FiltroVinculoCadastro filtro={fl} entidade={fl.opcoesDe!} valor={valor} onChange={onChange} noPainel={noPainel} />;
}

function FiltroVinculoCadastro({ filtro: fl, entidade, valor, onChange, noPainel }: { filtro: FiltroCadastro; entidade: EntidadeCadastro; valor: string; onChange: (v: string) => void; noPainel?: boolean }) {
  const outro = CADASTROS[entidade];
  const { itens } = useCadastro(entidade);
  const opcoes = opcoesCadastro(itens, [valor === "sem" ? null : valor], "id", { feminino: outro.feminino });
  return <FiltroSelect filtro={fl} valor={valor} onChange={onChange} opcoes={opcoes} todos={outro.feminino ? "Todas" : "Todos"} noPainel={noPainel} />;
}

function FiltroSelect({ filtro: fl, valor, onChange, opcoes, todos, noPainel }: {
  filtro: FiltroCadastro; valor: string; onChange: (v: string) => void; opcoes: readonly { valor: string; rotulo: string }[]; todos: string;
  /** No cartão do painel de Filtros o título já diz o nome: o rótulo fica só para leitor de tela e o select ocupa a linha */
  noPainel?: boolean;
}) {
  return (
    <label className="flex items-center gap-2 text-sm text-ink-muted">
      <span className={noPainel ? "sr-only" : "sr-only sm:not-sr-only"}>{fl.rotulo}</span>
      <select value={valor} onChange={(e) => onChange(e.target.value)} aria-label={fl.rotulo} data-filtro-vinculo={fl.param}
        className={cn("bg-white border rounded-lg px-2.5 py-2 text-sm text-ink focus:outline-none focus:border-primary-500", noPainel && "w-full", valor ? "border-primary-300 text-primary-700 bg-primary-50/50" : "border-surface-border")}>
        <option value="">{todos}</option>
        {fl.semValor && <option value="sem">{fl.semValor}</option>}
        {opcoes.map((o) => <option key={o.valor} value={o.valor}>{o.rotulo}</option>)}
      </select>
    </label>
  );
}

/* ───────── Gaveta de visualização (clique = ver, botão = editar) ───────── */

/** O valor gravado como texto de leitura: o rótulo da opção, Sim/Não do booleano, R$, o nome do vínculo; vazio = "—" */
export function textoDoCampoCadastro(c: CampoCadastro, item: Item): ReactNode {
  const v = item[c.key];
  if (c.tipo === "booleano") return v === true || v === "true" ? c.rotulosBooleano?.sim ?? "Sim" : c.rotulosBooleano?.nao ?? "Não";
  if (c.tipo === "cadastro") return (c.relacao ? item[c.relacao]?.nome : null) ?? (v ? String(v) : c.vazio ?? "—");
  if (c.tipo === "select" && (v == null || v === "")) return c.opcoes?.find((o) => o.value === "")?.label ?? "—";
  if (v == null || v === "") return "—";
  if (c.tipo === "select") return c.opcoes?.find((o) => o.value === String(v))?.label ?? String(v);
  if (c.tipo === "moeda") return formatarMoeda(Number(v));
  if (c.tipo === "data") return isoParaBr(String(v));
  if (c.tipo === "cor") return <span className="inline-flex items-center gap-2"><span className="w-3 h-3 rounded-full" style={{ backgroundColor: String(v) }} />{String(v)}</span>;
  return c.formatar ? c.formatar(String(v)) : String(v);
}

/**
 * Anotações 02/12 — a VISUALIZAÇÃO de um registro (`visualizarAoAbrir` no registro): os campos como texto, nas mesmas
 * seções do formulário; "Editar" só para quem pode editar (abre a gaveta de edição de sempre). Nada grava daqui.
 */
function VisualizacaoCadastro({ def, titulo, item, celula, onFechar, onEditar, secaoRegistro, maisAcoes }: {
  def: DefCadastro; titulo: string; item: Item | null; celula?: CadastroPadraoProps["celula"];
  onFechar: () => void; onEditar: ((item: Item) => void) | null; secaoRegistro?: CadastroPadraoProps["secaoRegistro"];
  /** Mais opções do registro (cabeçalho de lista: Clonar, Inativar ou Reativar e Excluir; a linha só tem o Editar) */
  maisAcoes?: (item: Item) => ReactNode;
}) {
  // O registro continua na gaveta durante a animação de saída (sem "piscar" vazia ao fechar)
  const [mostrado, setMostrado] = useState<Item | null>(item);
  useEffect(() => { if (item) setMostrado(item); }, [item]);
  let grupoAnterior: string | undefined;
  return (
    <Drawer
      aberto={!!item} onFechar={onFechar} titulo={mostrado?.nome ?? titulo}
      acoes={maisAcoes && item ? maisAcoes(item) : undefined}
      rodape={<>
        {/* Fechar à esquerda, a ação principal à direita */}
        <Button type="button" variant="secondary" onClick={onFechar} className="mr-auto" data-fechar-visualizacao>Fechar</Button>
        {onEditar && item && (
          <Button type="button" onClick={() => onEditar(item)} data-editar-da-visualizacao><Pencil className="w-4 h-4" /> Editar</Button>
        )}
      </>}
    >
      {mostrado && (
        <div data-visualizacao-cadastro={mostrado.id}>
          {!mostrado.ativo && (
            <div className="bg-atencao-claro border border-atencao/20 text-atencao-texto text-sm rounded-lg px-3 py-2 mb-4">
              {titulo} inativ{def.feminino ? "a" : "o"}: não aparece para novas escolhas até ser reativad{def.feminino ? "a" : "o"}.
            </div>
          )}
          <dl className="space-y-3">
            {def.campos.filter((c) => c.tipo !== "estruturado").map((c) => {
              const daSecao = secaoDoCampo(c);
              const cabecalho = daSecao && daSecao !== grupoAnterior ? daSecao : null;
              grupoAnterior = daSecao;
              return (
                <div key={c.key}>
                  {cabecalho && <h4 className="text-xs font-semibold uppercase tracking-wider text-ink-muted pt-2 pb-1 border-b border-surface-border mb-3">{cabecalho}</h4>}
                  <dt className="text-xs text-ink-muted">{c.label}</dt>
                  <dd className="text-sm text-ink break-words whitespace-pre-wrap" data-valor-campo={c.key}>{celula?.(c.key, mostrado) ?? textoDoCampoCadastro(c, mostrado)}</dd>
                </div>
              );
            })}
          </dl>
          {secaoRegistro && <div className="mt-4" key={mostrado.id}>{secaoRegistro(mostrado, "visualizar")}</div>}
        </div>
      )}
    </Drawer>
  );
}

/** A seção em que o campo aparece: a do desenho ou a do grupo */
const secaoDoCampo = (c: CampoCadastro) => c.secao ?? c.grupo;
/** Os campos juntos por seção, na ordem do registro (campos seguidos sem seção formam um bloco sem título) */
export function secoesDoFormulario(campos: readonly CampoCadastro[]): { titulo: string | undefined; campos: CampoCadastro[] }[] {
  const blocos: { titulo: string | undefined; campos: CampoCadastro[] }[] = [];
  for (const c of campos) {
    const titulo = secaoDoCampo(c);
    const ultimo = blocos.at(-1);
    const bloco = titulo ? blocos.find((b) => b.titulo === titulo) : ultimo && !ultimo.titulo ? ultimo : undefined;
    if (bloco) bloco.campos.push(c); else blocos.push({ titulo, campos: [c] });
  }
  return blocos;
}

/* ───────── Painel de criar/editar ───────── */
export function FormularioCadastro({
  def, titulo, editando, onFechar, onSalvo, grupos = {}, secaoRegistro, origem = null, onSalvoContinuar, maisAcoes, valoresNovo = {}, esconder, podeSituacao, emJanela, campoInicial,
}: {
  def: DefCadastro; titulo: string; editando: Item | "novo" | null; onFechar: () => void; onSalvo: (i: Item) => void;
  grupos?: CadastroPadraoProps["grupos"]; secaoRegistro?: CadastroPadraoProps["secaoRegistro"];
  /** Clonar: o registro de onde vêm os valores do novo */
  origem?: Item | null;
  /** "Salvar e criar outro" (só no novo): a seta do Salvar */
  onSalvoContinuar?: (i: Item) => void;
  /** Janela em tela cheia com um cartão de campos, no lugar da gaveta (padraoCa) */
  emJanela?: boolean;
  /** Mais opções do registro (cabeçalho de lista: Clonar, Inativar ou Reativar e Excluir; a linha só tem o Editar) */
  maisAcoes?: (item: Item) => ReactNode;
  /** O que o novo já traz além do vazio (formato do kit, itens do kit clonado) */
  valoresNovo?: Record<string, string>;
  esconder?: CadastroPadraoProps["esconder"];
  /** Quem pode inativar ou reativar vê o interruptor de situação no formulário em tela cheia */
  podeSituacao?: (item: Item) => boolean;
  /** O campo que recebe o foco ao abrir (o link do motivo da falha de uma nota) */
  campoInicial?: string | null;
}) {
  const [form, setForm] = useState<Record<string, string>>({});
  // Cada abertura remonta as seções próprias (estado local delas começa do registro aberto)
  const [abertura, setAbertura] = useState(0);
  const [salvando, setSalvando] = useState(false);
  const pendentes = useRef(new Map<string, (id: string) => Promise<string | null>>());
  const aposCriar = useCallback((chave: string, fazer: ((id: string) => Promise<string | null>) | null) => { if (fazer) pendentes.current.set(chave, fazer); else pendentes.current.delete(chave); }, []);
  const item = editando && editando !== "novo" ? editando : null;
  // ERRO NO CAMPO: o erro mora no campo da gaveta (obrigatório, formato, servidor); a faixa do topo é o resumo e o
  // salvar rola e foca o primeiro campo com erro (o campo errado pode estar lá embaixo)
  const erros = useErrosDoFormulario();

  useEffect(() => {
    if (!editando) return;
    erros.limparTudo();
    setAbertura((n) => n + 1);
    setForm({ ...Object.fromEntries(def.campos.map((c) => [c.key, item ? valorParaForm(c, item[c.key]) : origem ? valorDoClone(c) : vazioParaForm(def, c)])), ...(!item && valoresNovo) });
    if (item && campoInicial) erros.focar(campoInicial);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editando]);

  // Clonar: os campos do registro de origem, menos os que identificam um só (`naoClonar`) e os que a pessoa não pode
  // gravar (permissão própria: ficariam travados e a criação recusaria); o nome ganha "(cópia)"
  function valorDoClone(c: CampoCadastro) {
    if (def.naoClonar?.includes(c.key) || (c.permissao && !pode(...c.permissao))) return vazioParaForm(def, c);
    const v = valorParaForm(c, origem![c.key]);
    return c.key === "nome" && v ? `${v} (cópia)` : v;
  }

  async function salvar(continuar = false) {
    // Todos os obrigatórios vazios de uma vez, cada um no seu campo
    const faltando = Object.fromEntries(def.campos.filter((c) => c.obrigatorio && !bloqueado(c) && !escondido(c) && !form[c.key]?.trim()).map((c) => [c.key, `${c.label} é obrigatório.`]));
    if (!erros.validar(faltando)) return;
    // Edição manda SÓ o que mudou (o servidor também é parcial: nada que não veio é zerado)
    const corpo = Object.fromEntries(def.campos
      .filter((c) => !escondido(c) && (!item || form[c.key] !== valorParaForm(c, item[c.key])))
      .map((c) => [c.key, form[c.key]]));
    // O que as seções próprias põem no formulário fora dos campos (formato, quantidade inicial, metros do kit). Com "_",
    // só conta como mudança na tela: a seção grava por conta própria (aposCriar)
    for (const [k, v] of Object.entries(form)) if (!chaves.has(k) && !k.startsWith("_") && (item || v !== "")) corpo[k] = v;
    // O interruptor de situação: só vai quando mudou, e como a rota espera
    if ("ativo" in corpo) { if (item && corpo.ativo !== String(item.ativo)) (corpo as Record<string, unknown>).ativo = corpo.ativo === "true"; else delete corpo.ativo; }
    if (item && !Object.keys(corpo).length) { onFechar(); return; }
    setSalvando(true);
    try {
      const res = item
        ? await gravarConferindoMudanca(`/api/cadastros/${def.entidade}/${item.id}`, { ...corpo, antes: comoAbriu(item, corpo) }, "PATCH")
        : await fetch(`/api/cadastros/${def.entidade}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) });
      const d = await res.json().catch(() => null);
      // O erro do servidor cai no campo certo ({ erro, campos }: nome/código repetido, validação…)
      if (!res.ok || !d?.id) { erros.erroDaApi(d ?? {}, "Não foi possível salvar. Tente de novo."); return; }
      if (!item) for (const fazer of [...pendentes.current.values()]) { const aviso = await fazer(String(d.id)); if (aviso) toast(aviso, "erro"); }
      if (continuar && onSalvoContinuar) {
        onSalvoContinuar(d);
        erros.limparTudo();
        setAbertura((n) => n + 1);
        setForm({ ...Object.fromEntries(def.campos.map((c) => [c.key, vazioParaForm(def, c)])), ...(form.formato && { formato: form.formato }) });
        document.querySelector("[data-form-cadastro]")?.scrollIntoView?.({ block: "start" });
        voltarAoInicio("[data-form-cadastro]");
        return;
      }
      onSalvo(d);
    } catch { erros.definirGeral("Sem conexão: nada foi salvo. Tente de novo."); erros.focar(); } finally { setSalvando(false); }
  }

  // Campo com permissão própria (ex.: dados fiscais da NFS-e): sem ela fica só leitura e não é enviado
  const { pode } = usePermissoes();
  const bloqueado = (c: CampoCadastro) => !!c.permissao && !pode(...c.permissao);
  const mudar = (key: string, v: string) => setForm((f) => ({ ...f, [key]: v }));
  const chaves = new Set(def.campos.map((c) => c.key));
  const escondido = (c: CampoCadastro) => !!esconder?.({ campo: c.key, secao: secaoDoCampo(c) }, form, item);
  // PJ4.2 (decisão 16): só nas gavetas que guardam rascunho, e só com mudança não salva
  const mudou = !!editando && def.campos.some((c) => (form[c.key] ?? "") !== (item ? valorParaForm(c, item[c.key]) : vazioParaForm(def, c)))
    || (!!editando && Object.entries(form).some(([k, v]) => !chaves.has(k) && k !== "formato" && (item || v !== "")));
  // Cadastro curto (Categorias, Marcas, Unidades, Locais): a gaveta, sem tela cheia para dois campos
  const telaCheia = !!def.padraoContaAzul && !def.acoesComNome;
  const secoes = secoesDoFormulario(def.campos.filter((c) => !escondido(c)));
  // Como no Conta Azul, o índice ao lado leva à seção (e a abre, se estiver recolhida)
  const indice = telaCheia ? secoes.flatMap((x) => (x.titulo ? [x.titulo] : [])) : [];
  const corpoRef = useRef<HTMLDivElement>(null);
  const irParaSecao = (t: string) => {
    const alvo = [...(corpoRef.current?.querySelectorAll<HTMLDetailsElement>("[data-secao-formulario]") ?? [])].find((d) => d.dataset.secaoFormulario === t);
    if (!alvo) return;
    alvo.open = true;
    alvo.scrollIntoView?.({ block: "start", behavior: "smooth" });
  };
  const fechar = useFecharComPergunta(!!def.perguntarAoFechar && mudou, onFechar);
  const tituloForm = item ? `Editar ${item.nome}` : origem ? `Clonar ${origem.nome}` : `Nov${def.feminino ? "a" : "o"} ${def.singular}`;
  // Na tela cheia, com o "Salvar e criar outro", no celular o Cancelar fica no X do topo (os três não cabem numa linha)
  const cancelar = <Button type="button" variant="secondary" onClick={() => void fechar()} className={!item && onSalvoContinuar ? "hidden sm:inline-flex" : undefined} data-cancelar-janela>Cancelar</Button>;
  const gravar = <Button type="button" loading={salvando} onClick={() => void salvar()}><Check className="w-4 h-4" /> Salvar</Button>;
  // "Salvar e criar outro" na seta do Salvar (só no novo)
  const salvarTudo = !item && onSalvoContinuar ? (
    <div className="inline-flex" data-salvar-dividido>
      <Button type="button" loading={salvando} onClick={() => void salvar()} className="rounded-r-none"><Check className="w-4 h-4" /> Salvar</Button>
      <MenuAcoes rotulo="Mais opções de salvar" largura="min-w-56" ocupado={false}
        gatilho={<ChevronDown className="w-4 h-4" />} dadosGatilho={{ "data-salvar-mais": "" }}
        classeGatilho="inline-flex items-center px-2.5 rounded-r-lg rounded-l-none border-l border-white/30 bg-acento text-white hover:bg-acento-hover disabled:opacity-60">
        {(fecharMenu) => (
          <ItemMenu id="salvar-criar-outro" icone={Plus} onClick={() => { fecharMenu(); void salvar(true); }} dados={{ "data-salvar-criar-outro": "" }}>
            Salvar e criar outro
          </ItemMenu>
        )}
      </MenuAcoes>
    </div>
  ) : gravar;
  const corpo = (
    <ErrosDoFormulario valor={erros}>
    <div ref={erros.ref} data-form-cadastro>
    {!item && onSalvoContinuar && <SalvarENovo onSalvar={() => void salvar(true)} desabilitado={salvando} />}
    <ResumoDeErros className="mb-4" />
    {item && telaCheia && podeSituacao?.(item) && (
      <div className="max-w-xs mb-2" data-situacao-no-formulario>
        <ToggleSwitch label={`${titulo} ativ${def.feminino ? "a" : "o"}`} checked={(form.ativo ?? String(item.ativo)) === "true"} onChange={(v) => mudar("ativo", String(v))} />
      </div>
    )}
    {item && !item.ativo && (
      <div className="bg-atencao-claro border border-atencao/20 text-atencao-texto text-sm rounded-lg px-3 py-2 mb-4">
        {titulo} inativ{def.feminino ? "a" : "o"}: não aparece para novas escolhas até ser reativad{def.feminino ? "a" : "o"}.
      </div>
    )}
    <div ref={corpoRef} className={cn(indice.length > 2 && "lg:grid lg:grid-cols-[176px_minmax(0,1fr)] lg:gap-8")}>
    {indice.length > 2 && (
      <nav aria-label="Seções do cadastro" className="hidden lg:block" data-indice-secoes>
        <ul className="sticky top-0 space-y-0.5 pt-1">
          {indice.map((t) => (
            <li key={t}><button type="button" onClick={() => irParaSecao(t)} className="w-full text-left rounded-lg px-3 py-2 text-sm text-ink-muted hover:text-ink hover:bg-surface-alt" data-ir-para={t}>{t}</button></li>
          ))}
        </ul>
      </nav>
    )}
    <div className={cn("space-y-4 min-w-0", emJanela && "rounded-card border border-surface-border p-4 sm:p-6")}>
      {secoes.map(({ titulo: secao, campos }) => {
        const travado = secao ? campos.find(bloqueado) : undefined;
        const Grupo = secao ? grupos[secao] : undefined;
        const conteudo = (
          <>
            {travado && (
              <p data-somente-leitura className="text-xs text-ink-muted bg-surface-page border border-surface-border rounded-lg px-3 py-2 mb-3">
                Somente leitura: alterar estes dados exige a permissão {rotuloPermissao(travado.permissao!)}.
              </p>
            )}
            {Grupo ? (
              <Grupo key={abertura} campos={campos} valores={form} mudar={mudar} bloqueado={bloqueado} item={item} copiaDe={origem} aposCriar={aposCriar} />
            ) : (
              <div className="space-y-4">
                {campos.map((c) => <CampoCadastroForm key={c.key} campo={c} valores={form} mudar={mudar} bloqueado={bloqueado(c)} />)}
              </div>
            )}
          </>
        );
        // Como no Conta Azul, a seção com título abre e fecha; sem título (cadastro curto), os campos ficam soltos
        return secao ? <SecaoRecolhivel key={secao} titulo={secao}>{conteudo}</SecaoRecolhivel> : <div key={campos[0].key}>{conteudo}</div>;
      })}
      {item && secaoRegistro && <div key={`${item.id}-${abertura}`}>{secaoRegistro(item, "editar")}</div>}
    </div>
    </div>
    </div>
    </ErrosDoFormulario>
  );
  if (emJanela) {
    return (
      <Modal aberto={!!editando} onFechar={() => void fechar()} titulo={tituloForm} telaCheia>
        <div className="pb-5">{corpo}</div>
        <RodapeJanela>{cancelar}{salvarTudo}</RodapeJanela>
      </Modal>
    );
  }
  return (
    <Drawer
      aberto={!!editando} onFechar={onFechar} alteracoesNaoSalvas={def.perguntarAoFechar ? mudou : undefined}
      telaCheia={telaCheia}
      titulo={tituloForm}
      acoes={maisAcoes && item ? maisAcoes(item) : undefined}
      rodape={<>
        {/* Fechar à esquerda, a ação principal à direita; "Salvar e criar outro" na seta do Salvar (só no novo) */}
        <Button type="button" variant="secondary" onClick={() => void fechar()} className="mr-auto" data-cancelar-gaveta>{telaCheia ? "Cancelar" : "Fechar"}</Button>
        {!item && onSalvoContinuar && telaCheia ? (
          <>
            <Button type="button" variant="secondary" disabled={salvando} onClick={() => void salvar(true)} data-salvar-criar-outro>Salvar e criar outro</Button>
            <Button type="button" loading={salvando} onClick={() => void salvar()}><Check className="w-4 h-4" /> Salvar</Button>
          </>
        ) : salvarTudo}
      </>}
    >
      {corpo}
    </Drawer>
  );
}

/** Seção compacta: campos curtos em duas colunas (uma no celular, quatro na tela cheia: app/globals.css); textos longos na largura toda. */
export function GrupoDuasColunas({ campos, valores, mudar, bloqueado }: GrupoFormProps) {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-3" data-grupo-colunas>
      {campos.map((c) => (
        <CampoCadastroForm key={c.key} campo={c} valores={valores} mudar={mudar} bloqueado={bloqueado(c)} className={c.tipo === "textarea" || c.tipo === "booleano" || c.key === "nome" ? "sm:col-span-2" : undefined} />
      ))}
    </div>
  );
}

/** Um campo do registro com rótulo, ajuda (fixa ou que descreve o valor) e o controle do tipo. */
export function CampoCadastroForm({ campo: c, valores, mudar, bloqueado, className }: {
  campo: CampoCadastro; valores: Record<string, string>; mudar: (key: string, v: string) => void; bloqueado: boolean; className?: string;
}) {
  return (
    // O que o valor significa (ex.: a descrição do código LC 116) fica visível; a explicação do campo vai para o ⓘ
    // ERRO NO CAMPO: o nome é a chave do registro (a mesma dos `campos` da API); controle sem digitação limpa pelo valor
    <FormField label={c.label} required={c.obrigatorio} hint={c.descrever?.(valores[c.key] ?? "") ?? undefined} dica={c.ajuda} className={className}
      name={c.key} formato={formatoDoCampo(c)} valor={SEM_DIGITACAO.has(c.tipo ?? "") || c.opcoesCodigo ? valores[c.key] ?? "" : undefined}>
      <CampoForm campo={c} valor={valores[c.key] ?? ""} disabled={bloqueado} onChange={(v) => mudar(c.key, v)} />
    </FormField>
  );
}

/** Controles que mudam sem evento de digitação: o erro some pelo valor */
const SEM_DIGITACAO = new Set(["select", "cadastro", "booleano", "cor", "data"]);

/** O formato óbvio conferido ao sair do campo (e-mail, valor, CNPJ/CPF, telefone) */
function formatoDoCampo(c: CampoCadastro): Formato | undefined {
  if (c.tipo === "email") return "email";
  if (c.tipo === "moeda" || c.tipo === "numero" || c.tipo === "inteiro") return "valor";
  if (c.key === "documento") return "cpfCnpj";
  if (c.key === "telefone") return "telefone";
  return undefined;
}

function CampoForm({ campo: c, valor, disabled, id, onChange }: {
  // `id` vem do FormField (rótulo ligado ao campo)
  campo: CampoCadastro; valor: string; disabled?: boolean; id?: string; onChange: (v: string) => void;
}) {
  // Códigos com lista (ex.: LC 116): busca-e-seleção; o digitado também vale
  if (c.opcoesCodigo) return <ComboboxCodigo id={id} value={valor} onChange={onChange} opcoes={c.opcoesCodigo} placeholder={c.placeholder} disabled={disabled} />;
  if (c.tipo === "textarea") return <Textarea id={id} value={valor} onChange={(e) => onChange(e.target.value)} placeholder={c.placeholder} rows={3} disabled={disabled} />;
  if (c.tipo === "cadastro" && c.cadastro) {
    // Vínculo com outro cadastro: seletor da casa (ativos para escolher; o atual fica mesmo inativo; "+ Novo…" inline)
    const outro = CADASTROS[c.cadastro];
    // `editavel`: o lápis edita o cadastro escolhido aqui mesmo (ex.: a categoria, de dentro do produto)
    return <SeletorCadastro entidade={c.cadastro} valor={valor} onChange={(v) => onChange(v)} id={id} nome={c.key} disabled={disabled} vazio={c.vazio ?? `Sem ${outro.singular.split(" ")[0]}`} editavel />;
  }
  if (c.tipo === "estruturado") return null; // só existe dentro da seção própria do grupo
  if (c.tipo === "booleano") {
    return (
      <label className="inline-flex items-center gap-2 py-2.5 text-sm text-ink cursor-pointer">
        <input id={id} type="checkbox" checked={valor === "true"} disabled={disabled} onChange={(e) => onChange(e.target.checked ? "true" : "false")}
          className="w-4 h-4 rounded border-surface-border accent-acento" data-campo-booleano={c.key} />
        {valor === "true" ? c.rotulosBooleano?.sim ?? "Sim" : c.rotulosBooleano?.nao ?? "Não"}
      </label>
    );
  }
  if (c.tipo === "data") return <InputData id={id} value={valor} onChange={onChange} disabled={disabled} />;
  if (c.tipo === "cor") {
    return (
      <div className="flex items-center gap-2">
        <input id={id} type="color" value={valor || corDado.cinza} onChange={(e) => onChange(e.target.value)} className="w-10 h-10 rounded border border-surface-border cursor-pointer" aria-label={c.label} />
        <Input value={valor} onChange={(e) => onChange(e.target.value)} className="flex-1 font-mono text-xs" />
      </div>
    );
  }
  if (c.tipo === "select" && c.unidadeDaEmpresa) return <CampoUnidade campo={c} valor={valor} disabled={disabled} id={id} onChange={onChange} />;
  if (c.tipo === "select") {
    // Valor antigo fora da lista continua aparecendo (não some ao editar)
    const opcoes = c.opcoes ?? [];
    const naLista = opcoes.some((o) => o.value === valor) || !valor ? valor : opcoes.find((o) => o.value.toLowerCase() === valor.toLowerCase())?.value;
    const extra = valor && naLista === undefined ? [{ value: valor, label: `${valor} (valor antigo)` }] : [];
    return (
      <SelectDoCadastro id={id} value={naLista ?? valor} disabled={disabled} onChange={(e) => onChange(e.target.value)}>
        {[...opcoes, ...extra].map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </SelectDoCadastro>
    );
  }
  const numerico = c.tipo === "moeda" || c.tipo === "numero" || c.tipo === "inteiro";
  return (
    <Input
      id={id} type="text" inputMode={numerico ? (c.tipo === "inteiro" ? "numeric" : "decimal") : undefined}
      value={valor} onChange={(e) => onChange(e.target.value)} placeholder={c.placeholder} disabled={disabled}
      caixa={numerico ? undefined : c.caixa}
    />
  );
}

/** Unidade do produto: as unidades de medida da empresa. Enquanto carregam (ou sem conexão), valem as padrão do registro. */
function CampoUnidade({ campo: c, valor, disabled, id, onChange }: { campo: CampoCadastro; valor: string; disabled?: boolean; id?: string; onChange: (v: string) => void }) {
  const { itens } = useCadastro<{ id: string; nome: string; sigla: string; ativo?: boolean | null }>("unidades-medida");
  const vazia = (c.opcoes ?? []).filter((o) => o.value === "");
  const opcoes = itens.length ? [...vazia, ...opcoesDeUnidade(itens, valor || null)] : opcoesDeUnidade([], valor || null).filter((o) => !c.opcoes?.some((x) => x.value === o.value)).concat(c.opcoes ?? []);
  return (
    <SelectDoCadastro id={id} value={valor} disabled={disabled} onChange={(e) => onChange(e.target.value)}>
      {opcoes.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
    </SelectDoCadastro>
  );
}

/** O <select> da gaveta: com erro no FormField, borda vermelha + aria-invalid/aria-describedby (ERRO NO CAMPO) */
function SelectDoCadastro(props: React.SelectHTMLAttributes<HTMLSelectElement>) {
  const campo = useCampo();
  return (
    <select {...props} aria-invalid={campo?.invalido || undefined} aria-describedby={campo?.descricaoId}
      className={cn("disabled:bg-surface-page disabled:text-ink-muted disabled:cursor-not-allowed w-full bg-white border rounded-lg px-3 py-2.5 text-sm text-ink focus:outline-none focus:ring-4",
        campo?.invalido ? "border-atrasado focus:border-atrasado focus:ring-atrasado/15" : "border-surface-border focus:border-primary-500 focus:ring-primary-500/10")} />
  );
}
