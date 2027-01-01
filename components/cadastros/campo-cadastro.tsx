"use client";

/**
 * CADASTRO ÚNICO, FASE 2 (22/12): o campo de escolher cliente ou fornecedor, um componente só para o sistema todo.
 *  - busca em todos os cadastros da empresa (GET /api/escolha-cadastro?papel=), com o tipo ao lado do nome
 *    ("Cliente", "Fornecedor" ou "Cliente e fornecedor"), em cinza, sem chip;
 *  - quem ainda não tem o tipo do campo aparece também; ao escolher, o aviso de sempre ("… é só Cliente. Ao salvar,
 *    … ganha também a etiqueta Fornecedor") e, abaixo do campo, a linha que lembra. Quem marca é a rota, ao salvar
 *    (lib/clientes/escolha-server.ts), com a permissão conferida no servidor;
 *  - busca sem acento, por palavras em qualquer ordem e pelo CPF/CNPJ, como o seletor de cliente de sempre;
 *  - no papel cliente, o celular e o telefone ao lado do documento e na busca: com o cliente na ligação, o fim do
 *    número já acha. A rota só manda o número para o escritório, nunca para o técnico;
 *  - "Novo cliente" / "Novo fornecedor" no fim, para quem pode criar.
 */
import { subirAcimaDoTeclado } from "@/lib/ui/acima-do-teclado";
import { flushSync } from "react-dom";
import { createContext, useCallback, useContext, useEffect, useId, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { ChevronDown, Plus, Search, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { cursorNoFim, ehDigitacao, focarOCampo, seguirParaOProximo, voltarAoCampo } from "@/components/ui/proximo-campo";
import { cpfValido } from "@/lib/documento";
import { useCampo } from "@/components/ui/campo-contexto";
import { useCaberNaTela } from "@/components/ui/caber-na-tela";
import { confirmar } from "@/components/ui/avisos";
import { CadastroRapidoModal, EditarNoContexto, usePodeCriar, type EdicaoDoSelecionado } from "@/components/ui/select-cadastro-rapido";
import { idDoAvulso } from "@/lib/clientes/perfis";
import { CLIENTE } from "@/components/cadastro-rapido/definicoes";
import { CADASTROS } from "@/lib/cadastros/registro";
import { alvoDoCadastro, camposRapidos, permissaoCriarCadastro, permissaoEditarCadastro, valoresDoItem } from "@/components/cadastros/seletor-cadastro";
import type { ItemCadastro } from "@/lib/cadastros/opcoes";
import { avisoMarcarTipo, lembreteMarcarTipo, telefonesDoCadastro, type OpcaoEscolha, type PapelEscolha } from "@/lib/clientes/escolha";
import { nomeExibido } from "@/lib/clientes/nome-exibido";

/** Busca sem acento e sem caixa: "clinica" acha "Clínica", "hotel ipe" acha "Hotel Ipê" (anotação do Edione, 16/12) */
export const semAcento = (t: string) => t.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

/** Sem nada digitado, a lista mostra os primeiros; com a busca, até este tanto */
export const CLIENTES_SEM_BUSCA = 8;
export const CLIENTES_NA_BUSCA = 30;

/** A busca inteira é um telefone ("(62) 98888-0001", "+55 62 98888 0001")? Os dígitos dele, sem o 55 do país; senão "" */
export function numeroDeTelefone(busca: string): string {
  if (/[^\d\s().+-]/.test(busca)) return "";
  const d = busca.replace(/\D/g, "").replace(/^55(?=\d{10,11}$)/, "");
  return d.length >= 4 ? d : "";
}

/** O mínimo que a busca precisa de cada opção */
export interface OpcaoBuscavel { nome: string; nomeFantasia?: string | null; cpfCnpj?: string | null; telefones?: string[] }

/** O nome sem acento e os números de cada opção, feitos uma vez só: a letra digitada não refaz milhares de cadastros */
const TEXTOS = new WeakMap<OpcaoBuscavel, { rotulo: string; nome: string; fantasia: string; doc: string; fones: string[] }>();
function textosDe(c: OpcaoBuscavel) {
  let t = TEXTOS.get(c);
  if (!t) {
    const nome = semAcento(c.nome), fantasia = semAcento(c.nomeFantasia ?? "");
    t = { nome, fantasia, rotulo: semAcento(nomeExibido(c)), doc: (c.cpfCnpj ?? "").replace(/\D/g, ""), fones: (c.telefones ?? []).map((f) => f.replace(/\D/g, "")) };
    TEXTOS.set(c, t);
  }
  return t;
}

/**
 * O filtro da busca (anotação do Edione em Nova receita, "o filtro de busca não funciona"; 17/12):
 *  - filtra já da primeira letra;
 *  - cada palavra em qualquer ordem, no fantasia ou na razão social: "vitta clinica" acha "Clínica Vitta";
 *  - número procura também no CPF/CNPJ, com ou sem pontuação ("88.712" acha 88.712.044/0001-96);
 *  - número com 4 dígitos ou mais procura também no telefone e no celular ("1040" acha (62) 90000-1040);
 *  - quem começa com o que foi digitado vem primeiro; `restantes` = quantos ficaram de fora da lista.
 */
export function filtrarClientes<T extends OpcaoBuscavel>(clientes: readonly T[], busca: string): { lista: T[]; restantes: number } {
  const palavras = semAcento(busca.trim()).split(/\s+/).filter(Boolean);
  if (!palavras.length) return { lista: clientes.slice(0, CLIENTES_SEM_BUSCA), restantes: Math.max(0, clientes.length - CLIENTES_SEM_BUSCA) };
  const numero = numeroDeTelefone(busca);
  const achados = clientes.filter((c) => {
    const { nome, fantasia, doc, fones } = textosDe(c);
    if (numero && fones.some((f) => f.includes(numero))) return true;
    const texto = `${fantasia} ${nome}`;
    return palavras.every((p) => {
      if (texto.includes(p)) return true;
      const digitos = p.replace(/\D/g, "");
      // Só compara o documento quando a palavra tem número (sem número, "contém vazio" acharia todo cadastro com CNPJ)
      if (!digitos || digitos.length !== p.replace(/[.\-/]/g, "").length) return false;
      return doc.includes(digitos) || (digitos.length >= 4 && fones.some((f) => f.includes(digitos)));
    });
  });
  const inicio = palavras.join(" ");
  const comeca = (c: T) => { const t = textosDe(c); return t.rotulo.startsWith(inicio) || t.nome.startsWith(inicio); };
  const ordenados = [...achados.filter(comeca), ...achados.filter((c) => !comeca(c))];
  return { lista: ordenados.slice(0, CLIENTES_NA_BUSCA), restantes: Math.max(0, ordenados.length - CLIENTES_NA_BUSCA) };
}

const CORES = ["bg-acento", "bg-ok", "bg-acento", "bg-atencao", "bg-atrasado", "bg-acento", "bg-ok", "bg-atencao"];
const iniciais = (nome: string) => nome.trim().split(/\s+/).map((p) => p[0]).slice(0, 2).join("").toUpperCase();
function corDe(nome: string) {
  let h = 0;
  for (let i = 0; i < nome.length; i++) h = (h * 31 + nome.charCodeAt(i)) % CORES.length;
  return CORES[h];
}
function formatarDoc(doc?: string | null) {
  if (!doc) return "";
  const d = doc.replace(/\D/g, "");
  if (d.length === 14) return d.replace(/(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})/, "$1.$2.$3/$4-$5");
  if (d.length === 11) return d.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, "$1.$2.$3-$4");
  return doc;
}
const NENHUMA: OpcaoEscolha[] = [];
const rotuloDe = (o: OpcaoBuscavel) => o.nomeFantasia || o.nome;

/** Opção extra, fora dos cadastros (ex.: os colaboradores na despesa), num grupo próprio no fim da lista */
export interface OpcaoAdicional { valor: string; nome: string; detalhe?: string; grupo: string }

/** A opção escolhida, para quem precisa do nome ou do documento (ex.: preencher o contratante) */
export interface CadastroEscolhido { id: string; nome: string; nomeFantasia?: string | null; cpfCnpj?: string | null; tipo?: string; falta?: boolean }

export interface CampoCadastroProps {
  papel: PapelEscolha;
  value: string;
  onChange: (valor: string, escolhido?: CadastroEscolhido) => void;
  initialLabel?: string;
  error?: boolean;
  disabled?: boolean;
  /** Um cadastro que não entra na lista (ex.: o próprio cliente, ao escolher o contratante do orçamento) */
  excluirId?: string;
  /** Sem o "Novo …" no fim da lista */
  semCriar?: boolean;
  /** Só quem já tem o tipo do campo (telas cuja gravação ainda não marca o tipo que falta) */
  soDoTipo?: boolean;
  /** Texto do campo vazio */
  placeholder?: string;
  adicionais?: OpcaoAdicional[];
  /** O cadastro sugerido (ex.: o fornecedor lido da nota): botão embaixo do campo vazio e valores do "Novo …" */
  sugestaoCriar?: { rotulo: string; valores: Record<string, string>; contexto?: string } | null;
  /** Lápis ao lado do campo para editar o fornecedor escolhido sem sair da tela (quem pode editar) */
  editavel?: boolean;
  /** Atributo de teste/QA no contêiner */
  nome?: string;
}

/** O que o campo lê de /api/escolha-cadastro: a lista toda, uma vez por papel e por tela */
function useBuscaDeOpcoes(papel: PapelEscolha, atual: string, ligada: boolean) {
  const [opcoes, setOpcoes] = useState<OpcaoEscolha[]>([]);
  const [carregando, setCarregando] = useState(true);
  // O valor de quando a tela abriu (a conta editada pode ter um cadastro inativo: a rota manda ele junto)
  const inicial = useRef(atual);
  useEffect(() => {
    if (!ligada) return;
    let vivo = true;
    const extra = inicial.current && !inicial.current.includes(":") ? `&atual=${encodeURIComponent(inicial.current)}` : "";
    fetch(`/api/escolha-cadastro?papel=${papel}${extra}`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : []))
      .then((l) => { if (vivo && Array.isArray(l)) setOpcoes(l); })
      .catch(() => {})
      .finally(() => { if (vivo) setCarregando(false); });
    return () => { vivo = false; };
  }, [papel, ligada]);
  return { opcoes, setOpcoes, carregando };
}

type Lista = ReturnType<typeof useBuscaDeOpcoes>;
const Compartilhados = createContext<(Record<PapelEscolha, Lista> & { pedir: (papel: PapelEscolha) => void }) | null>(null);

/**
 * Tela com muitos campos de cadastro ao mesmo tempo (a Conciliação tem um por lançamento do banco): a lista de cada
 * papel é buscada uma vez, quando o primeiro campo dele aparece, e vale para todos. O criado num campo aparece nos outros.
 */
export function CadastrosCompartilhados({ children }: { children: ReactNode }) {
  const [pedidos, setPedidos] = useState<Partial<Record<PapelEscolha, boolean>>>({});
  const cliente = useBuscaDeOpcoes("cliente", "", !!pedidos.cliente);
  const fornecedor = useBuscaDeOpcoes("fornecedor", "", !!pedidos.fornecedor);
  const pedir = useCallback((p: PapelEscolha) => setPedidos((a) => (a[p] ? a : { ...a, [p]: true })), []);
  const valor = useMemo(() => ({ cliente, fornecedor, pedir }), [cliente.opcoes, cliente.carregando, fornecedor.opcoes, fornecedor.carregando, pedir]); // eslint-disable-line react-hooks/exhaustive-deps
  return <Compartilhados.Provider value={valor}>{children}</Compartilhados.Provider>;
}

function useOpcoes(papel: PapelEscolha, atual: string): Lista {
  const tela = useContext(Compartilhados);
  const daTela = tela?.[papel];
  const pedir = tela?.pedir;
  useEffect(() => { pedir?.(papel); }, [pedir, papel]);
  // O campo que abriu com um cadastro inativo não o acha na lista da tela: busca a dele, que vem com esse cadastro
  const inicial = useRef(atual).current;
  const faltaOAtual = !!daTela && !daTela.carregando && !!inicial && !inicial.includes(":") && !daTela.opcoes.some((o) => o.valor === inicial);
  const propria = useBuscaDeOpcoes(papel, atual, !daTela || faltaOAtual);
  return daTela && !faltaOAtual ? daTela : propria;
}

export function CampoCadastro({ papel, value, onChange, initialLabel, error, disabled, excluirId, semCriar, soDoTipo, placeholder, adicionais, sugestaoCriar, editavel, nome }: CampoCadastroProps) {
  const { opcoes, setOpcoes, carregando } = useOpcoes(papel, value);
  const [busca, setBusca] = useState("");
  const [ativo, setAtivo] = useState(0);
  const [aberto, setAberto] = useState(false);
  const caixaRef = useRef<HTMLDivElement>(null);
  useCaberNaTela(caixaRef, aberto);
  const [rotuloEscolhido, setRotuloEscolhido] = useState(initialLabel ?? "");
  const ref = useRef<HTMLDivElement>(null);
  const idLista = `cadastros-${useId()}`;
  const ehCliente = papel === "cliente";
  const sing = ehCliente ? "cliente" : "fornecedor";

  // Criar sem sair da tela (Princípio 1): o cliente pelo cadastro rápido de cliente; o fornecedor pelo do registro
  const defForn = CADASTROS.fornecedores;
  const podeCriar = usePodeCriar(ehCliente ? CLIENTE.permissao : permissaoCriarCadastro(defForn)) && !semCriar && !disabled;
  const [cadastrando, setCadastrando] = useState<Record<string, string> | null>(null);
  const [comSugestao, setComSugestao] = useState(false);
  const criado = useRef<CadastroEscolhido | null>(null);

  // Fechado, o campo não mostra lista nenhuma: não varre os milhares de cadastros (a Conciliação tem um campo por linha)
  const doTipo = useMemo(() => (aberto ? opcoes.filter((o) => (!soDoTipo || !o.falta) && o.valor !== excluirId) : NENHUMA), [aberto, opcoes, soDoTipo, excluirId]);
  const extras: (OpcaoBuscavel & { valor: string; grupo: string; detalhe?: string })[] = useMemo(
    () => (adicionais ?? []).map((a) => ({ valor: a.valor, nome: a.nome, grupo: a.grupo, detalhe: a.detalhe })), [adicionais]);
  const escolhida = useMemo(() => (value ? opcoes.find((o) => o.valor === value) : undefined), [opcoes, value]);
  const extraEscolhido = extras.find((o) => o.valor === value);

  // O rótulo do escolhido, quando a lista chega (ou o valor muda por fora)
  useEffect(() => {
    if (!value) return;
    const o = escolhida ?? extraEscolhido;
    if (o) setRotuloEscolhido(rotuloDe(o));
  }, [value, escolhida, extraEscolhido]);

  useEffect(() => {
    function fora(e: MouseEvent) { if (ref.current && !ref.current.contains(e.target as Node)) setAberto(false); }
    document.addEventListener("mousedown", fora);
    return () => document.removeEventListener("mousedown", fora);
  }, []);

  const termo = busca.trim();
  const { lista: achados, restantes } = filtrarClientes(doTipo, busca);
  const extrasAchados = filtrarClientes(extras, busca).lista;
  const linhas: ({ k: "cad"; o: OpcaoEscolha } | { k: "extra"; o: (typeof extras)[number] })[] = [
    ...achados.map((o) => ({ k: "cad" as const, o })),
    ...extrasAchados.map((o) => ({ k: "extra" as const, o })),
  ];
  // A última posição do teclado: o "Novo cliente" no pé, para quem pode criar; senão a última opção
  const comNovo = podeCriar && !carregando;
  const paradas = linhas.length + (comNovo ? 1 : 0);
  const destacado = Math.min(ativo, Math.max(0, paradas - 1));
  const noNovo = comNovo && destacado === linhas.length;
  const idOpcao = (i: number) => `${idLista}-op-${i}`;

  useEffect(() => {
    if (aberto) document.getElementById(idOpcao(destacado))?.scrollIntoView?.({ block: "nearest" });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [destacado, aberto]);

  /** `peloTeclado`: escolhido com Enter, o foco segue para o próximo campo; pelo mouse e pelo toque, nada muda */
  async function escolher(l: (typeof linhas)[number], peloTeclado = false) {
    if (await escolherLinha(l) && peloTeclado) seguirParaOProximo(ref.current);
  }
  async function escolherLinha(l: (typeof linhas)[number]): Promise<boolean> {
    setAberto(false);
    setBusca("");
    if (l.k === "extra") { setRotuloEscolhido(l.o.nome); onChange(l.o.valor); return true; }
    const o = l.o;
    // Quem ainda não tem o tipo do campo: o aviso de sempre antes de escolher (marca ao salvar)
    if (o.falta && !(await confirmar(avisoMarcarTipo(rotuloDe(o), papel)))) return false;
    setRotuloEscolhido(rotuloDe(o));
    onChange(o.valor, { id: o.valor, nome: o.nome, nomeFantasia: o.nomeFantasia, cpfCnpj: o.cpfCnpj, tipo: o.tipo, falta: o.falta });
    return true;
  }

  function teclado(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === "Escape") {
      // Fecha só a lista: sem isso o Esc chegava à janela em volta e fechava o formulário
      if (aberto) { e.preventDefault(); e.stopPropagation(); setAberto(false); if (value) { setBusca(""); voltarAoCampo(ref); } }
      return;
    }
    // Saiu de Tab: a lista fecha antes (aberta, ela cobria os campos de baixo e ficava com o Esc da tela)
    if (e.key === "Tab" && aberto) {
      flushSync(() => { setAberto(false); if (value) setBusca(""); });
      if (value) focarOCampo(ref.current);
      return;
    }
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      setAberto(true);
      if (!paradas) return;
      setAtivo((a) => {
        const atual = Math.min(a, paradas - 1);
        return e.key === "ArrowDown" ? (atual + 1) % paradas : (atual - 1 + paradas) % paradas;
      });
      return;
    }
    // Enter escolhe a destacada; nunca envia o formulário em volta
    if (e.key === "Enter" && !e.ctrlKey && !e.metaKey) {
      e.preventDefault();
      // Quem digita mais rápido do que a lista chega: a escolha espera por ela
      if (carregando && termo) enterAntes.current = termo;
      else if (aberto && linhas[destacado]) void escolher(linhas[destacado], true);
      else if (aberto && noNovo) abrirCadastro();
    }
  }

  const enterAntes = useRef("");
  useEffect(() => {
    const pedido = enterAntes.current;
    if (carregando || !pedido) return;
    enterAntes.current = "";
    if (value || pedido !== termo) return;
    const [o] = filtrarClientes(opcoes.filter((x) => (!soDoTipo || !x.falta) && x.valor !== excluirId), pedido).lista;
    if (o && !o.falta) void escolher({ k: "cad", o }, true);
  // Só quando a lista chega
  }, [carregando]); // eslint-disable-line react-hooks/exhaustive-deps

  /** O que foi pesquisado já vai no cadastro: o nome, ou o CPF/CNPJ quando são só números (ou o telefone do cliente) */
  function abrirCadastro() {
    const numero = termo.replace(/[.\-/\s]/g, "");
    const documento = /^\d+$/.test(numero);
    const fone = numeroDeTelefone(termo);
    if (ehCliente && (fone.length === 10 || (fone.length === 11 && !cpfValido(fone)))) {
      setCadastrando({ ...CLIENTE.valoresIniciais, telefone: termo });
    } else if (ehCliente) {
      setCadastrando({ ...CLIENTE.valoresIniciais, ...(termo ? (documento ? { cpfCnpj: numero, tipoPessoa: numero.length === 11 ? "FISICA" : "JURIDICA" } : { nome: termo }) : {}) });
    } else {
      setCadastrando({ ...(sugestaoCriar?.valores ?? {}), ...(termo ? (documento ? { documento: numero } : { nome: termo }) : {}) });
    }
    setComSugestao(false);
    setAberto(false);
  }
  function limpar() { setRotuloEscolhido(""); setBusca(""); onChange(""); }

  const vazio = placeholder ?? (ehCliente ? (opcoes.some((o) => o.telefones?.length) ? "Nome, CNPJ ou telefone do cliente" : "Nome ou CNPJ do cliente") : "Nome ou CNPJ do fornecedor");
  const tipoEscolhido = escolhida?.tipo;
  let grupoAnterior = "";

  // Editar no contexto: o fornecedor já escolhido (id direto, não o colaborador nem quem ainda vai ganhar a etiqueta)
  // Dentro de um FormField com erro: borda vermelha + aria-invalid + aria-describedby (como os outros seletores)
  const ctx = useCampo();
  const invalido = !!error || !!ctx?.invalido;
  const aria = { "aria-invalid": invalido || undefined, "aria-describedby": ctx?.descricaoId };

  const comEditar = !!editavel && !ehCliente && !disabled && !!escolhida && !escolhida.falta && !value.includes(":");

  const campo = (
    <div ref={ref} className={cn("relative", comEditar && "flex-1 min-w-0")} data-campo-cadastro={papel} {...(nome ? { "data-nome-campo": nome } : {})}>
      {value && rotuloEscolhido && !aberto ? (
        <button
          type="button" aria-haspopup="listbox" aria-expanded={false} aria-label={`${ehCliente ? "Cliente" : "Fornecedor"}: ${rotuloEscolhido}. Trocar`} {...aria}
          disabled={disabled}
          onClick={() => { setAberto(true); setBusca(""); }}
          // Já escolhido, a primeira letra pesquisa outro e o Delete limpa (o × é só do mouse)
          onKeyDown={(e) => {
            if (e.key === "ArrowDown" || ehDigitacao(e)) { e.preventDefault(); setBusca(e.key === "ArrowDown" ? "" : e.key); setAtivo(0); setAberto(true); }
            else if (e.key === "Delete") { e.preventDefault(); limpar(); voltarAoCampo(ref); }
          }}
          // w-0 min-w-full: o nome escolhido nunca alarga quem está em volta (coluna, cartão); não cabendo, corta com reticências
          className={cn(
            "w-0 min-w-full flex items-center justify-between gap-2 min-h-[42px] bg-white border rounded-lg px-3 py-1.5 text-sm text-left transition-all disabled:bg-surface-linha disabled:cursor-not-allowed",
            invalido ? "border-atrasado" : "border-surface-border hover:border-primary-400",
          )}
        >
          <span className="flex items-center gap-2.5 min-w-0">
            <span className={cn("w-7 h-7 rounded-full flex items-center justify-center text-white text-[11px] font-bold shrink-0", corDe(rotuloEscolhido))}>
              {iniciais(rotuloEscolhido)}
            </span>
            <span className="truncate text-ink">{rotuloEscolhido}</span>
            {tipoEscolhido && <span className="shrink-0 text-xs text-ink-muted" data-tipo-escolhido>{tipoEscolhido}</span>}
          </span>
          {!disabled && (
            <span className="flex items-center gap-1 shrink-0">
              <span role="button" tabIndex={-1} aria-label={`Limpar ${sing}`} onClick={(e) => { e.stopPropagation(); limpar(); }} className="p-0.5 text-ink-muted hover:text-atrasado"><X className="w-4 h-4" /></span>
              <ChevronDown className="w-4 h-4 text-ink-muted" />
            </span>
          )}
        </button>
      ) : (
        <div className={cn("flex items-center gap-2 bg-white border rounded-lg px-3 py-2.5 max-lg:min-h-11 max-lg:py-0 max-lg:[&>input]:-my-px transition-all", invalido ? "border-atrasado" : "border-surface-border focus-within:border-primary-500 focus-within:ring-4 focus-within:ring-primary-500/10", disabled && "bg-surface-linha")}>
          <Search className="w-4 h-4 text-ink-subtle shrink-0" />
          <input
            autoFocus={aberto}
            value={busca}
            disabled={disabled}
            onChange={(e) => { setBusca(e.target.value); setAtivo(0); setAberto(true); }}
            // O foco que a tela cheia põe no 1º campo ao abrir (data-foco-inicial) não abre a lista: só o da pessoa
            onFocus={(e) => { if (!e.currentTarget.hasAttribute("data-foco-inicial")) setAberto(true); cursorNoFim(e); subirAcimaDoTeclado(ref.current); }}
            // O campo que já está com o foco (tela recém-aberta, Esc) não recebe outro focus: o clique também abre a lista
            onClick={() => setAberto(true)}
            onKeyDown={teclado}
            role="combobox" aria-label={`Pesquisar ${sing}`} aria-autocomplete="list" {...aria} aria-expanded={aberto} aria-controls={aberto ? idLista : undefined}
            aria-activedescendant={aberto && linhas.length && !noNovo ? idOpcao(destacado) : undefined}
            placeholder={vazio}
            className="w-full text-sm text-ink placeholder:text-ink-subtle focus:outline-none bg-transparent"
          />
        </div>
      )}
      {escolhida?.falta && <p className="mt-1 text-xs text-ink-muted" data-lembrete-tipo>{lembreteMarcarTipo(papel)}</p>}

      {aberto && (
        <div ref={caixaRef} className="absolute z-30 mt-1 w-full bg-white border border-surface-border rounded-lg shadow-lg overflow-hidden">
          <div className="max-h-72 overflow-y-auto" role="listbox" id={idLista} aria-label={ehCliente ? "Clientes" : "Fornecedores"}>
            {linhas.length === 0 ? (
              <p className="px-3 py-3 text-sm text-ink-subtle" data-clientes-vazio>
                {carregando ? "Carregando cadastros…" : termo ? "Nenhum cadastro encontrado." : "Nenhum cadastro."}
              </p>
            ) : linhas.map((l, i) => {
              const label = rotuloDe(l.o);
              const grupo = l.k === "extra" ? l.o.grupo : "";
              const cabecalho: ReactNode = grupo && grupo !== grupoAnterior
                ? <p className="px-3 pt-2 pb-1 text-[11px] font-semibold uppercase tracking-wider text-ink-subtle border-t border-surface-border">{grupo}</p> : null;
              grupoAnterior = grupo;
              return (
                <div key={`${l.k}:${l.o.valor}`}>
                  {cabecalho}
                  <button
                    id={idOpcao(i)} tabIndex={-1} type="button" role="option" aria-selected={i === destacado}
                    onClick={() => void escolher(l)} onMouseEnter={() => setAtivo(i)}
                    {...(l.k === "cad" ? { "data-cliente-opcao": l.o.valor, "data-opcao-cadastro": l.o.valor, "data-falta": l.o.falta ? "1" : "0" } : { "data-opcao-adicional": l.o.valor })}
                    className={cn("w-full flex items-center gap-2.5 px-3 py-2 text-left hover:bg-surface-alt transition-colors", i === destacado && "bg-surface-alt")}
                  >
                    <span className={cn("w-8 h-8 rounded-full flex items-center justify-center text-white text-xs font-bold shrink-0", corDe(label))}>{iniciais(label)}</span>
                    <span className="min-w-0 flex-1">
                      <span className="flex items-baseline gap-2 min-w-0">
                        <span className="text-sm text-ink truncate">{label}</span>
                        {l.k === "cad" && <span className="shrink-0 text-xs text-ink-muted" data-tipo-opcao>{l.o.tipo}</span>}
                      </span>
                      {l.k === "cad" && (l.o.cpfCnpj || !!l.o.telefones?.length) && (
                        <span className="block text-xs text-ink-muted" data-detalhe-opcao>{[formatarDoc(l.o.cpfCnpj), ...(l.o.telefones ?? [])].filter(Boolean).join(" · ")}</span>
                      )}
                      {l.k === "extra" && l.o.detalhe && <span className="block text-xs text-ink-muted">{l.o.detalhe}</span>}
                    </span>
                  </button>
                </div>
              );
            })}
            {restantes > 0 && (
              <p className="px-3 py-2 text-xs text-ink-subtle border-t border-surface-border" data-clientes-restantes>
                {termo ? `Mais ${restantes}. Continue digitando para achar.` : `Mais ${restantes} cadastros. Digite o nome ou o CNPJ para achar.`}
              </p>
            )}
          </div>
          {comNovo && (
            <button type="button" tabIndex={-1} onClick={abrirCadastro} data-opcao-ativa={noNovo || undefined} {...(ehCliente ? { "data-novo-cliente": "" } : { "data-novo-fornecedor": "" })}
              className={cn("w-full flex items-center gap-2 px-3 py-2.5 text-sm font-semibold text-primary-600 hover:bg-primary-50 border-t border-surface-border", noNovo ? "bg-primary-50" : "bg-surface-page")}>
              <Plus className="w-4 h-4 shrink-0" aria-hidden />
              <span className="truncate">{termo && linhas.length === 0 ? `Criar “${termo}”` : ehCliente ? "Novo cliente" : "Novo fornecedor"}</span>
            </button>
          )}
        </div>
      )}
      {podeCriar && (
        <CadastroRapidoModal
          aberto={!!cadastrando} onFechar={() => setCadastrando(null)} titulo={ehCliente ? "Novo cliente" : "Novo fornecedor"}
          campos={ehCliente ? CLIENTE.campos : camposRapidos(defForn).map((c, i) => (i ? c : { ...c, avisoParecidos: true }))} valoresIniciais={cadastrando ?? undefined}
          linkCadastroCompleto={ehCliente ? CLIENTE.link : "/clientes/novo?perfil=fornecedor"}
          criar={async (v) => {
            let c: { id: string; nome: string; nomeFantasia?: string | null; cpfCnpj?: string | null; documento?: string | null; telefone?: string | null; celular?: string | null };
            if (ehCliente) c = await CLIENTE.criar(v) as typeof c;
            else {
              const r = await fetch("/api/cadastros/fornecedores", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(v) });
              const d = await r.json().catch(() => null);
              if (!r.ok || !d?.id) throw new Error(d?.erro ?? "Não foi possível criar o fornecedor. Tente de novo.");
              c = d;
            }
            const novo: OpcaoEscolha = { valor: c.id, nome: c.nome, nomeFantasia: c.nomeFantasia ?? null, cpfCnpj: c.cpfCnpj ?? c.documento ?? null, tipo: ehCliente ? "Cliente" : "Fornecedor", falta: false, ...(ehCliente ? { telefones: telefonesDoCadastro(c) } : {}) };
            criado.current = { id: novo.valor, nome: novo.nome, nomeFantasia: novo.nomeFantasia, cpfCnpj: novo.cpfCnpj, tipo: novo.tipo, falta: false };
            setOpcoes((l) => [...l, novo]);
            return { value: novo.valor, label: rotuloDe(novo) };
          }}
          contexto={comSugestao ? sugestaoCriar?.contexto : undefined}
          existente={{ pode: (chave) => opcoes.some((o) => o.valor === (idDoAvulso(chave) ?? chave)), usar: (chave) => {
            const o = opcoes.find((x) => x.valor === (idDoAvulso(chave) ?? chave));
            setCadastrando(null);
            if (o) void escolher({ k: "cad", o });
          } }}
          onCriado={() => {
            setCadastrando(null);
            const c = criado.current;
            if (c) { setRotuloEscolhido(c.nomeFantasia || c.nome); onChange(c.id, c); }
            voltarAoCampo(ref);
          }}
        />
      )}
    </div>
  );

  return (
    <div>
      {comEditar ? (
        <div className="flex items-center gap-1.5" data-seletor-com-edicao>
          {campo}
          <EditarNoContexto comMoldura id={value} rotulo="Editar o fornecedor selecionado" edicao={edicaoFornecedor((item) => {
            setOpcoes((l) => l.map((o) => (o.valor === item.id ? { ...o, nome: item.nome, cpfCnpj: item.documento ?? o.cpfCnpj } : o)));
            setRotuloEscolhido(item.nome);
          })} />
        </div>
      ) : campo}
      {podeCriar && sugestaoCriar && !value && !carregando && (
        <button type="button" className="mt-1.5 inline-flex items-center gap-1 text-sm font-medium text-acento hover:underline" data-cadastro-sugerido
          onClick={() => { setComSugestao(true); setCadastrando({ ...sugestaoCriar.valores }); }}>
          <Plus className="w-4 h-4" aria-hidden />{sugestaoCriar.rotulo}
        </button>
      )}
    </div>
  );
}

/** A edição no contexto do fornecedor: os campos do cadastro rápido do registro, lidos e gravados na rota do registro */
function edicaoFornecedor(aoSalvar: (f: { id: string; nome: string; documento?: string | null }) => void): EdicaoDoSelecionado {
  const def = CADASTROS.fornecedores;
  return {
    escopo: "referencia", alvo: alvoDoCadastro(def), campos: camposRapidos(def), permissao: permissaoEditarCadastro(def),
    linkCadastroCompleto: (id) => `/clientes/fornecedor/${id}`, mensagemSucesso: "Fornecedor atualizado.",
    valores: async (id) => {
      const r = await fetch(`/api/cadastros/fornecedores/${id}`, { cache: "no-store" });
      const d = await r.json().catch(() => null);
      if (!r.ok || !d?.id) throw new Error(d?.erro ?? "Não foi possível carregar o fornecedor. Tente de novo.");
      return valoresDoItem(def, d as ItemCadastro);
    },
    async salvar(id, v, alterados) {
      const r = await fetch(`/api/cadastros/fornecedores/${id}`, {
        method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(Object.fromEntries(alterados.map((k) => [k, v[k]]))),
      });
      const d = await r.json().catch(() => null);
      if (!r.ok || !d?.id) throw new Error(d?.erro ?? "Não foi possível salvar o fornecedor. Tente de novo.");
      aoSalvar(d);
      return { value: d.id, label: d.nome };
    },
  };
}
