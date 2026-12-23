"use client";

import { createContext, useCallback, useContext, useEffect, useId, useMemo, useRef, useState, type Dispatch, type KeyboardEvent, type ReactNode, type SetStateAction } from "react";
import { cn } from "@/lib/utils";
import { Plus, Search, ChevronDown, X } from "lucide-react";
import { CadastroRapidoModal, usePodeCriar } from "@/components/ui/select-cadastro-rapido";
import { CLIENTE } from "@/components/cadastro-rapido/definicoes";

export type ClienteOpcao = {
  id: string;
  nome: string;
  nomeFantasia?: string | null;
  cpfCnpj?: string | null;
};

const CORES = ["bg-acento", "bg-ok", "bg-acento", "bg-atencao", "bg-atrasado", "bg-acento", "bg-ok", "bg-atencao"];

function iniciais(nome: string) {
  return nome.trim().split(/\s+/).map((p) => p[0]).slice(0, 2).join("").toUpperCase();
}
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

interface Props {
  value: string;
  onChange: (clienteId: string, cliente?: ClienteOpcao) => void;
  initialLabel?: string;
  error?: boolean;
  /** Um cliente que não entra na lista (ex.: o próprio cliente, ao escolher o contratante do orçamento) */
  excluirId?: string;
  /** Sem o "Novo cliente" no fim da lista (onde só faz sentido escolher quem já existe) */
  semCriar?: boolean;
}

/** Busca sem acento e sem caixa: "clinica" acha "Clínica", "hotel ipe" acha "Hotel Ipê" (anotação do Edione, 16/12) */
export const semAcento = (t: string) => t.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

/** Sem nada digitado, a lista mostra os primeiros; com a busca, até este tanto */
export const CLIENTES_SEM_BUSCA = 8;
export const CLIENTES_NA_BUSCA = 30;

/** O nome sem acento de cada cliente, feito uma vez só: digitar numa lista de milhares não refaz tudo a cada letra */
const TEXTOS = new WeakMap<ClienteOpcao, { fantasia: string; nome: string; doc: string }>();
function textosDe(c: ClienteOpcao) {
  let t = TEXTOS.get(c);
  if (!t) TEXTOS.set(c, t = { fantasia: semAcento(c.nomeFantasia ?? ""), nome: semAcento(c.nome), doc: (c.cpfCnpj ?? "").replace(/\D/g, "") });
  return t;
}

/**
 * O filtro da busca de cliente (anotação do Edione em Nova receita, "o filtro de busca não funciona"; 17/12):
 *  - filtra já da primeira letra (antes, com uma letra a lista ficava igual e parecia não filtrar);
 *  - cada palavra em qualquer ordem, no fantasia ou na razão social: "vitta clinica" acha "Clínica Vitta";
 *  - número procura também no CPF/CNPJ, com ou sem pontuação ("88.712" acha 88.712.044/0001-96);
 *  - quem começa com o que foi digitado vem primeiro; `restantes` = quantos ficaram de fora da lista.
 */
export function filtrarClientes(clientes: readonly ClienteOpcao[], busca: string): { lista: ClienteOpcao[]; restantes: number } {
  const palavras = semAcento(busca.trim()).split(/\s+/).filter(Boolean);
  if (!palavras.length) return { lista: clientes.slice(0, CLIENTES_SEM_BUSCA), restantes: Math.max(0, clientes.length - CLIENTES_SEM_BUSCA) };
  const achados = clientes.filter((c) => {
    const { fantasia, nome, doc } = textosDe(c);
    const texto = `${fantasia} ${nome}`;
    return palavras.every((p) => {
      if (texto.includes(p)) return true;
      const digitos = p.replace(/\D/g, "");
      // Só compara o documento quando a palavra tem número (sem número, "contém vazio" acharia todo cliente com CNPJ)
      return !!digitos && digitos.length === p.replace(/[.\-/]/g, "").length && doc.includes(digitos);
    });
  });
  const inicio = palavras.join(" ");
  const comeca = (c: ClienteOpcao) => { const t = textosDe(c); return (c.nomeFantasia != null && t.fantasia.startsWith(inicio)) || t.nome.startsWith(inicio); };
  const ordenados = [...achados.filter(comeca), ...achados.filter((c) => !comeca(c))];
  return { lista: ordenados.slice(0, CLIENTES_NA_BUSCA), restantes: Math.max(0, ordenados.length - CLIENTES_NA_BUSCA) };
}

type ListaDeClientes = { clientes: ClienteOpcao[]; setClientes: Dispatch<SetStateAction<ClienteOpcao[]>>; carregando: boolean };

/** A lista de clientes; `ligada` = já é hora de buscar */
function useListaDeClientes(ligada: boolean): ListaDeClientes {
  const [clientes, setClientes] = useState<ClienteOpcao[]>([]);
  const [carregando, setCarregando] = useState(true);
  useEffect(() => {
    if (!ligada) return;
    fetch("/api/clientes").then((r) => r.json())
      .then((l) => { if (Array.isArray(l)) setClientes(l); })
      .catch(() => {})
      .finally(() => setCarregando(false));
  }, [ligada]);
  return { clientes, setClientes, carregando };
}

const Compartilhada = createContext<(ListaDeClientes & { pedir: () => void }) | null>(null);

/**
 * Tela com muitos campos de cliente ao mesmo tempo (a Conciliação tem um por recebimento do banco): a lista é buscada
 * uma vez, quando o primeiro campo aparece, e vale para todos. O cliente criado num campo já aparece nos outros.
 */
export function ClientesCompartilhados({ children }: { children: ReactNode }) {
  const [ligada, setLigada] = useState(false);
  const { clientes, setClientes, carregando } = useListaDeClientes(ligada);
  const pedir = useCallback(() => setLigada(true), []);
  const valor = useMemo(() => ({ clientes, setClientes, carregando, pedir }), [clientes, setClientes, carregando, pedir]);
  return <Compartilhada.Provider value={valor}>{children}</Compartilhada.Provider>;
}

export function ClienteCombobox({ value, onChange, initialLabel, error, excluirId, semCriar }: Props) {
  const compartilhada = useContext(Compartilhada);
  const propria = useListaDeClientes(!compartilhada);
  const { clientes, setClientes, carregando } = compartilhada ?? propria;
  const pedir = compartilhada?.pedir;
  useEffect(() => { pedir?.(); }, [pedir]);
  const [busca, setBusca] = useState("");
  // A opção destacada pelo teclado (setas); Enter escolhe ela
  const [ativo, setAtivo] = useState(0);
  const [aberto, setAberto] = useState(false);
  const [selecionadoLabel, setSelecionadoLabel] = useState(initialLabel ?? "");
  const ref = useRef<HTMLDivElement>(null);
  // Princípio 1 (cadastro inline): o cliente que ainda não existe nasce aqui, sem perder o que já foi digitado
  const podeCriar = usePodeCriar(CLIENTE.permissao) && !semCriar;
  const [cadastrando, setCadastrando] = useState<Record<string, string> | null>(null);
  const criado = useRef<ClienteOpcao | null>(null);
  // QA-20: papéis de combobox/listbox/option e rótulo na busca, para teclado e leitor de tela
  const idLista = `clientes-${useId()}`;

  // Atualiza o rótulo selecionado quando a lista chega e já há um value
  useEffect(() => {
    if (value && !selecionadoLabel) {
      const c = clientes.find((c) => c.id === value);
      if (c) setSelecionadoLabel(c.nomeFantasia ?? c.nome);
    }
  }, [clientes, value, selecionadoLabel]);

  useEffect(() => {
    function onDoc(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) setAberto(false);
    }
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, []);

  const termo = busca.trim();
  const visiveis = excluirId ? clientes.filter((c) => c.id !== excluirId) : clientes;
  const { lista: filtrados, restantes } = filtrarClientes(visiveis, busca);
  const destacado = Math.min(ativo, Math.max(0, filtrados.length - 1));
  const idOpcao = (i: number) => `${idLista}-op-${i}`;

  // A opção destacada fica à vista quando as setas descem além do que a lista mostra
  useEffect(() => {
    if (aberto) document.getElementById(idOpcao(destacado))?.scrollIntoView?.({ block: "nearest" });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [destacado, aberto]);

  function teclado(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === "Escape") { setAberto(false); return; }
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      setAberto(true);
      if (!filtrados.length) return;
      setAtivo((a) => {
        const atual = Math.min(a, filtrados.length - 1);
        return e.key === "ArrowDown" ? (atual + 1) % filtrados.length : (atual - 1 + filtrados.length) % filtrados.length;
      });
      return;
    }
    // Enter escolhe a destacada; nunca envia o formulário em volta
    if (e.key === "Enter") {
      e.preventDefault();
      if (aberto && filtrados[destacado]) selecionar(filtrados[destacado]);
    }
  }

  function selecionar(c: ClienteOpcao) {
    setSelecionadoLabel(c.nomeFantasia ?? c.nome);
    setBusca("");
    setAberto(false);
    onChange(c.id, c);
  }
  /** O que foi pesquisado já vai no cadastro: o nome, ou o CPF/CNPJ quando são só números */
  function abrirCadastro() {
    const numero = termo.replace(/[.\-/\s]/g, "");
    const documento = /^\d+$/.test(numero);
    setCadastrando({ ...CLIENTE.valoresIniciais, ...(termo ? (documento ? { cpfCnpj: numero, tipoPessoa: numero.length === 11 ? "FISICA" : "JURIDICA" } : { nome: termo }) : {}) });
    setAberto(false);
  }
  function limpar() {
    setSelecionadoLabel("");
    setBusca("");
    onChange("");
  }

  return (
    <div ref={ref} className="relative">
      {value && selecionadoLabel && !aberto ? (
        <button
          type="button" aria-haspopup="listbox" aria-expanded={false} aria-label={`Cliente: ${selecionadoLabel}. Trocar`}
          onClick={() => { setAberto(true); setBusca(""); }}
          className={cn(
            "w-full flex items-center justify-between gap-2 bg-white border rounded-lg px-3 py-2.5 text-sm text-left transition-all",
            error ? "border-atrasado" : "border-surface-border hover:border-primary-400",
          )}
        >
          <span className="flex items-center gap-2.5 min-w-0">
            <span className={cn("w-7 h-7 rounded-full flex items-center justify-center text-white text-[11px] font-bold shrink-0", corDe(selecionadoLabel))}>
              {iniciais(selecionadoLabel)}
            </span>
            <span className="truncate text-ink">{selecionadoLabel}</span>
          </span>
          <span className="flex items-center gap-1 shrink-0">
            <span role="button" tabIndex={-1} aria-label="Limpar cliente" onClick={(e) => { e.stopPropagation(); limpar(); }} className="p-0.5 text-ink-muted hover:text-atrasado"><X className="w-4 h-4" /></span>
            <ChevronDown className="w-4 h-4 text-ink-muted" />
          </span>
        </button>
      ) : (
        <div className={cn("flex items-center gap-2 bg-white border rounded-lg px-3 py-2.5 transition-all", error ? "border-atrasado" : "border-surface-border focus-within:border-primary-500 focus-within:ring-4 focus-within:ring-primary-500/10")}>
          <Search className="w-4 h-4 text-ink-subtle shrink-0" />
          <input
            autoFocus={aberto}
            value={busca}
            onChange={(e) => { setBusca(e.target.value); setAtivo(0); setAberto(true); }}
            // O foco que a tela cheia põe no 1º campo ao abrir (data-foco-inicial) não abre a lista: só o da pessoa
            onFocus={(e) => { if (!e.currentTarget.hasAttribute("data-foco-inicial")) setAberto(true); }}
            onKeyDown={teclado}
            role="combobox" aria-label="Pesquisar cliente" aria-autocomplete="list" aria-expanded={aberto} aria-controls={aberto ? idLista : undefined}
            aria-activedescendant={aberto && filtrados.length ? idOpcao(destacado) : undefined}
            placeholder="Nome ou CNPJ do cliente"
            className="w-full text-sm text-ink placeholder:text-ink-subtle focus:outline-none"
          />
        </div>
      )}

      {aberto && (
        <div className="absolute z-30 mt-1 w-full bg-white border border-surface-border rounded-lg shadow-lg overflow-hidden">
        <div className="max-h-72 overflow-y-auto" role="listbox" id={idLista} aria-label="Clientes">
          {filtrados.length === 0 ? (
            <p className="px-3 py-3 text-sm text-ink-subtle" data-clientes-vazio>
              {carregando ? "Carregando clientes…" : termo ? "Nenhum cliente encontrado." : "Nenhum cliente cadastrado."}
            </p>
          ) : (
            filtrados.map((c, i) => {
              const label = c.nomeFantasia ?? c.nome;
              return (
                <button
                  key={c.id} id={idOpcao(i)} tabIndex={-1}
                  type="button" role="option" aria-selected={i === destacado}
                  onClick={() => selecionar(c)}
                  onMouseEnter={() => setAtivo(i)}
                  data-cliente-opcao={c.id}
                  className={cn("w-full flex items-center gap-2.5 px-3 py-2 text-left hover:bg-surface-alt transition-colors", i === destacado && "bg-surface-alt")}
                >
                  <span className={cn("w-8 h-8 rounded-full flex items-center justify-center text-white text-xs font-bold shrink-0", corDe(label))}>
                    {iniciais(label)}
                  </span>
                  <span className="min-w-0">
                    <span className="block text-sm text-ink truncate">{label}</span>
                    {c.cpfCnpj && <span className="block text-xs text-ink-muted">{formatarDoc(c.cpfCnpj)}</span>}
                  </span>
                </button>
              );
            })
          )}
          {restantes > 0 && (
            <p className="px-3 py-2 text-xs text-ink-subtle border-t border-surface-border" data-clientes-restantes>
              {termo ? `Mais ${restantes}. Continue digitando para achar.` : `Mais ${restantes} clientes. Digite o nome ou o CNPJ para achar.`}
            </p>
          )}
        </div>
          {podeCriar && !carregando && (
            <button type="button" onClick={abrirCadastro} data-novo-cliente
              className="w-full flex items-center gap-2 px-3 py-2.5 text-sm font-semibold text-primary-600 hover:bg-primary-50 border-t border-surface-border bg-surface-page">
              <Plus className="w-4 h-4 shrink-0" aria-hidden />
              <span className="truncate">{termo && filtrados.length === 0 ? `Criar “${termo}”` : "Novo cliente"}</span>
            </button>
          )}
        </div>
      )}
      {podeCriar && (
        <CadastroRapidoModal
          aberto={!!cadastrando} onFechar={() => setCadastrando(null)} titulo="Novo cliente"
          campos={CLIENTE.campos} valoresIniciais={cadastrando ?? undefined} linkCadastroCompleto={CLIENTE.link}
          criar={async (v) => {
            const c = await CLIENTE.criar(v) as ClienteOpcao;
            criado.current = c;
            setClientes((l) => [...l, c]);
            return CLIENTE.opcao(c);
          }}
          onCriado={() => { setCadastrando(null); if (criado.current) selecionar(criado.current); }}
        />
      )}
    </div>
  );
}
