"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, ArrowDown, ArrowUp, ChevronDown, Copy, Download, FileUp, Layers, ListPlus, MoreHorizontal, Package, Plus, Save, Trash2, FileInput } from "lucide-react";
import { ACEITA_PLANILHA } from "@/lib/folha/aceita";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { Select } from "@/components/ui/select";
import { FormField } from "@/components/ui/form-field";
import { MenuAcoes, ItemMenu } from "@/components/ui/menu-acoes";
import { confirmar, toast } from "@/components/ui/avisos";
import { LigarColunas } from "@/components/importacao/importar-planilha";
import { useAvisoSairSemSalvar } from "@/components/ui/proteger-saida";
import { marcarFormularioSalvo } from "@/lib/ui/sair-sem-salvar";
import { cn } from "@/lib/utils";
import {
  COLUNAS_GRADE, COLUNAS_LIGAR, divergenciaContrato, GRUPOS_CUSTO, LABEL_GRUPO, LABEL_PLANILHA, lerColagem, lerNumero, MSG_DESCRICAO, MSG_NOME_CAPITULO,
  MSG_QUANTIDADE, MSG_VALOR, reais, textoDivergencia, textoNumero, totalItem, type CapituloGrade, type ColunaGrade, type Planilha,
} from "@/lib/projetos/planilha";
import { grupoDe, resultadoPrevisto, type OrigemReceita } from "@/lib/projetos/custo";
import type { PlanilhaTela } from "@/lib/projetos/planilha-server";
import { ResultadoPrevistoCartao } from "@/components/projetos/resultado-previsto";
import {
  AdicionarDoCatalogo, AplicarModelo, ModelosDeComposicao, SalvarCapituloComoModelo, useApoioCusto, type ApoioCusto,
} from "@/components/projetos/planilha-custo";
import { TrazerDoOrcamento } from "@/components/projetos/planilha-orcamento";
import { CadastroRapidoModal, usePodeCriar } from "@/components/ui/select-cadastro-rapido";
import { camposRapidos, permissaoCriarCadastro } from "@/components/cadastros/seletor-cadastro";
import { CADASTROS } from "@/lib/cadastros/registro";
import { capituloDoGrupo, comoCapitulo, type GrupoTrazido } from "@/lib/projetos/planilha-orcamento";
import { ErroAoCarregar, PrimeiraVez } from "@/components/ui/sem-dado";

/* ───────── o estado da grade (texto do jeito que a pessoa digita) ───────── */

interface ItemEd {
  chave: string; id: string | null; codigo: string; descricao: string; unidade: string; quantidade: string; valorUnitario: string; etapaId: string; origem: string;
  /** Custo: o produto do catálogo; a mão de obra (função, pessoas, dias — vazio = o prazo da obra — e de onde veio o custo/dia) */
  produtoId: string | null; cargoId: string; pessoas: string; dias: string; custoDiaOrigem: "MEDIA" | "DIGITADO" | null;
}
interface CapEd { chave: string; id: string | null; codigo: string; nome: string; grupo: string | null; itens: ItemEd[] }
let seq = 0;
const nova = () => `n${++seq}`;
const itemVazio = (): ItemEd => ({
  chave: nova(), id: null, codigo: "", descricao: "", unidade: "", quantidade: "", valorUnitario: "", etapaId: "", origem: "CONTRATO",
  produtoId: null, cargoId: "", pessoas: "", dias: "", custoDiaOrigem: null,
});
/** O preço com 2 casas (até 4 quando tem): "185,50", "2.890,00", "0,1234" */
const textoPreco = (n: number) => n.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 4 });
const doServidor = (caps: (PlanilhaTela["capitulos"][number] | CapituloGrade)[]): CapEd[] => caps.map((c) => ({
  chave: nova(), id: c.id ?? null, codigo: c.codigo ?? "", nome: c.nome, grupo: c.grupo ?? null,
  itens: c.itens.map((i) => ({
    chave: nova(), id: i.id ?? null, codigo: i.codigo ?? "", descricao: i.descricao, unidade: i.unidade ?? "", quantidade: textoNumero(i.quantidade),
    valorUnitario: textoPreco(i.valorUnitario), etapaId: i.etapaId ?? "", origem: "origem" in i ? String(i.origem) : "CONTRATO",
    produtoId: i.produtoId ?? null, cargoId: i.cargoId ?? "", pessoas: textoNumero(i.pessoas ?? null), dias: textoNumero(i.dias ?? null), custoDiaOrigem: i.custoDiaOrigem ?? null,
  })),
}));
const numDe = (t: string) => (t.trim() ? lerNumero(t) : 0);
/** O capítulo de mão de obra (grupo do resultado): as linhas são função, pessoas, dias e custo por dia */
const ehMaoDeObra = (c: CapEd, planilha: Planilha) => planilha === "CUSTO" && grupoDe(c.grupo) === "MAO_DE_OBRA";
const vazioItem = (i: ItemEd) => !i.codigo.trim() && !i.descricao.trim() && !i.unidade.trim() && !i.quantidade.trim() && !i.valorUnitario.trim() && !i.cargoId && !i.pessoas.trim() && !i.dias.trim();
/** A quantidade da linha: na mão de obra, pessoas × dias (sem dias, o prazo da obra) */
function quantidadeDe(i: ItemEd, mo: boolean, diasPrazo: number | null): number {
  if (!mo) return numDe(i.quantidade) ?? 0;
  const p = numDe(i.pessoas) ?? 0, d = i.dias.trim() ? numDe(i.dias) ?? 0 : diasPrazo ?? 0;
  return Math.round(p * d * 10000) / 10000;
}

type Erros = Record<string, string>;
const chaveErro = (ci: number, ii: number | null, campo: string) => (ii === null ? `capitulos.${ci}.${campo}` : `capitulos.${ci}.itens.${ii}.${campo}`);
const MSG_FUNCAO = "Escolha a função.";
const NOVO_CARGO = "+novo";
const MSG_PESSOAS = "Informe as pessoas.";
const MSG_DIAS = "Informe os dias: a obra não tem início e fim previstos.";

/** Confere a grade antes de mandar (as linhas totalmente vazias saem): o erro mora na célula (o índice é o da tela) */
function validar(caps: CapEd[], planilha: Planilha, diasPrazo: number | null): Erros {
  const e: Erros = {};
  caps.forEach((c, ci) => {
    if (!c.nome.trim()) e[chaveErro(ci, null, "nome")] = MSG_NOME_CAPITULO;
    const mo = ehMaoDeObra(c, planilha);
    c.itens.forEach((i, ii) => {
      if (vazioItem(i)) return;
      const v = numDe(i.valorUnitario);
      if (v === null || v < 0) e[chaveErro(ci, ii, "valorUnitario")] = MSG_VALOR;
      if (mo) {
        if (!i.cargoId) e[chaveErro(ci, ii, "cargoId")] = MSG_FUNCAO;
        const p = numDe(i.pessoas);
        if (p === null || p <= 0) e[chaveErro(ci, ii, "pessoas")] = MSG_PESSOAS;
        const d = i.dias.trim() ? numDe(i.dias) : null;
        if (i.dias.trim() && (d === null || d <= 0)) e[chaveErro(ci, ii, "dias")] = MSG_QUANTIDADE;
        else if (!i.dias.trim() && diasPrazo === null) e[chaveErro(ci, ii, "dias")] = MSG_DIAS;
        return;
      }
      if (!i.descricao.trim()) e[chaveErro(ci, ii, "descricao")] = MSG_DESCRICAO;
      const q = numDe(i.quantidade);
      if (q === null || q < 0) e[chaveErro(ci, ii, "quantidade")] = MSG_QUANTIDADE;
    });
  });
  return e;
}
function paraEnviar(caps: CapEd[], planilha: Planilha, funcoes: ApoioCusto["funcoes"]) {
  return caps.map((c) => {
    const mo = ehMaoDeObra(c, planilha);
    return {
      id: c.id, codigo: c.codigo || null, nome: c.nome.trim(), grupo: planilha === "CUSTO" ? grupoDe(c.grupo) : c.grupo,
      itens: c.itens.filter((i) => !vazioItem(i)).map((i) => {
        const base = { id: i.id, codigo: i.codigo || null, unidade: i.unidade || null, valorUnitario: i.valorUnitario };
        if (planilha === "CONTRATO") return { ...base, descricao: i.descricao.trim(), quantidade: i.quantidade, etapaId: i.etapaId || null };
        if (mo) {
          const nome = funcoes.find((f) => f.cargoId === i.cargoId)?.nome ?? i.descricao.trim();
          return { ...base, unidade: "dia", descricao: nome || "Mão de obra", quantidade: 0, cargoId: i.cargoId || null, pessoas: i.pessoas, dias: i.dias.trim() ? i.dias : null, custoDiaOrigem: i.custoDiaOrigem ?? "DIGITADO" };
        }
        return { ...base, descricao: i.descricao.trim(), quantidade: i.quantidade, produtoId: i.produtoId, etapaId: i.etapaId || null };
      }),
    };
  });
}

/** O erro do servidor aponta o item na lista enviada (sem as linhas vazias): volta para a linha da tela */
function errosNaTela(caps: CapEd[], campos: Erros): Erros {
  const e: Erros = {};
  for (const [k, m] of Object.entries(campos)) {
    const r = /^capitulos\.(\d+)\.itens\.(\d+)\.(\w+)$/.exec(k);
    const cheios = r ? (caps[Number(r[1])]?.itens ?? []).map((i, ii) => (vazioItem(i) ? -1 : ii)).filter((ii) => ii >= 0) : [];
    e[r && cheios[Number(r[2])] !== undefined ? chaveErro(Number(r[1]), cheios[Number(r[2])], r[3]) : k] = m;
  }
  return e;
}

const ROTULO_COL: Record<string, string> = {
  codigo: "Código", descricao: "Descrição", unidade: "Unidade", quantidade: "Quantidade", valorUnitario: "Valor unitário", etapaId: "Etapa",
  cargoId: "Função", pessoas: "Pessoas", dias: "Dias",
};

/**
 * A planilha da obra em grade rápida — a do contrato e a de custo. No computador: célula a célula, Enter e setas para
 * descer e subir, colar várias linhas de uma planilha, Alt+setas para mover a linha, subtotal por capítulo e total. O
 * contrato avisa a divergência com o valor fechado. O custo tem o grupo do resultado em cada capítulo, a mão de obra por
 * função (pessoas × dias × custo por dia), os itens do catálogo, os modelos de composição e o resultado previsto ao vivo.
 * No celular: só leitura com os totais.
 */
export function PlanilhaGrade({ projetoId, planilha, podeEditar, etapas, valorFechado, totalEtapas, receita = null, rotuloValor = "valor fechado" }: {
  projetoId: string; planilha: Planilha; podeEditar: boolean; etapas: { id: string; nome: string }[]; valorFechado: number | null; totalEtapas: number | null;
  /** O-6: com aditivo aprovado, a planilha do contrato confere com o valor vigente */
  rotuloValor?: string;
  /** Custo: a receita da obra (para o resultado previsto ao vivo) */
  receita?: { receita: number | null; origem: OrigemReceita | null } | null;
}) {
  const router = useRouter();
  const custo = planilha === "CUSTO";
  const base = `/api/projetos/${projetoId}/planilhas/${planilha.toLowerCase()}`;
  const [caps, setCaps] = useState<CapEd[] | null>(null);
  const [versao, setVersao] = useState<string | null>(null);
  const [diasPrazo, setDiasPrazo] = useState<number | null>(null);
  /** O-4 (PR C): o acumulado medido de cada item da planilha do contrato (null = nenhuma medição) */
  const [medido, setMedido] = useState<Record<string, number> | null>(null);
  /** O-6: os itens que um aditivo aprovado trouxe ou alterou (quantidade e preço travados, não saem) */
  const [aditivos, setAditivos] = useState<{ origem: Record<string, string>; alterados: Record<string, string> } | null>(null);
  const [sujo, setSujo] = useState(false);
  const [erros, setErros] = useState<Erros>({});
  const [erroGeral, setErroGeral] = useState("");
  const [mudouFora, setMudouFora] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const [dialogo, setDialogo] = useState<null | "importar" | "copiar" | "modelos" | "orcamento">(null);
  /** D-52: o orçamento de origem (de onde trazer os itens); null = a obra não tem, ou a pessoa não vê orçamentos */
  const [orcamento, setOrcamento] = useState<{ id: string; codigo: string } | null>(null);
  const [noCapitulo, setNoCapitulo] = useState<null | { ci: number; o: "catalogo" | "aplicar" | "salvarModelo" }>(null);
  const apoio = useApoioCusto(custo ? base : null);
  const raiz = useRef<HTMLDivElement>(null);
  useAvisoSairSemSalvar(raiz);

  const carregar = useCallback(async () => {
    const r = await fetch(base, { cache: "no-store" }).catch(() => null);
    const d = await r?.json().catch(() => null);
    if (!r?.ok) { setErroGeral(d?.erro ?? "Não foi possível abrir a planilha. Tente de novo."); return; }
    setCaps(doServidor(d.capitulos)); setVersao(d.versao); setDiasPrazo(d.diasPrazo ?? null); setMedido(d.medido ?? null); setAditivos(d.aditivos ?? null); setOrcamento(d.orcamento ?? null); setSujo(false); setErros({}); setErroGeral(""); setMudouFora(false);
  }, [base]);
  useEffect(() => { void carregar(); }, [carregar]);

  const mudar = (f: (c: CapEd[]) => CapEd[]) => { setCaps((c) => (c ? f(c) : c)); setSujo(true); };
  const totalLinha = (i: ItemEd, c: CapEd) => totalItem({ quantidade: quantidadeDe(i, ehMaoDeObra(c, planilha), diasPrazo), valorUnitario: numDe(i.valorUnitario) ?? 0 });
  const subtotal = (c: CapEd) => c.itens.reduce((t, i) => t + totalLinha(i, c), 0);
  const total = useMemo(() => (caps ?? []).reduce((s, c) => s + subtotal(c), 0), [caps, diasPrazo]); // eslint-disable-line react-hooks/exhaustive-deps
  const temItens = !!caps?.some((c) => c.itens.some((i) => !vazioItem(i)));
  const div = planilha === "CONTRATO" && temItens ? textoDivergencia(divergenciaContrato(Math.round(total * 100) / 100, valorFechado), rotuloValor) : null;
  const resultado = useMemo(() => (custo && receita && caps
    ? resultadoPrevisto(receita, caps.map((c) => ({ grupo: c.grupo, itens: c.itens.filter((i) => !vazioItem(i)).map((i) => ({ quantidade: quantidadeDe(i, ehMaoDeObra(c, planilha), diasPrazo), valorUnitario: numDe(i.valorUnitario) ?? 0 })) })))
    : null), [custo, receita, caps, diasPrazo, planilha]);
  // A função cadastrada aqui mesmo (+ Novo cargo) entra na lista na hora; sem colaborador nela, o custo por dia é digitado
  const [criadas, setCriadas] = useState<ApoioCusto["funcoes"]>([]);
  const [novoCargo, setNovoCargo] = useState<{ ci: number; ii: number } | null>(null);
  const podeCriarCargo = usePodeCriar(permissaoCriarCadastro(CADASTROS.cargos));
  const lidas = apoio.dados?.funcoes ?? [];
  const funcoes = [...lidas, ...criadas.filter((c) => !lidas.some((f) => f.cargoId === c.cargoId))].sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));

  /* ───────── navegação e colagem ───────── */

  const focar = (ci: number, ii: number, col: string) => setTimeout(() => raiz.current?.querySelector<HTMLElement>(`[data-cel="${ci}-${ii}-${col}"]`)?.focus(), 0);
  function aoTeclar(e: React.KeyboardEvent<HTMLElement>, ci: number, ii: number, col: string) {
    if (!caps) return;
    const n = caps[ci].itens.length;
    if (e.altKey && (e.key === "ArrowUp" || e.key === "ArrowDown")) { e.preventDefault(); moverItem(ci, ii, e.key === "ArrowUp" ? -1 : 1); focar(ci, Math.max(0, Math.min(n - 1, ii + (e.key === "ArrowUp" ? -1 : 1))), col); return; }
    if (e.key === "ArrowDown" || (e.key === "Enter" && !e.shiftKey)) {
      e.preventDefault();
      if (ii + 1 < n) focar(ci, ii + 1, col);
      else if (ci + 1 < caps.length && caps[ci + 1].itens.length && e.key === "ArrowDown") focar(ci + 1, 0, col);
      else if (e.key === "Enter") { mudar((c) => c.map((x, k) => (k === ci ? { ...x, itens: [...x.itens, itemVazio()] } : x))); focar(ci, ii + 1, col); }
    } else if (e.key === "ArrowUp" || (e.key === "Enter" && e.shiftKey)) {
      e.preventDefault();
      if (ii > 0) focar(ci, ii - 1, col);
      else if (ci > 0 && caps[ci - 1].itens.length) focar(ci - 1, caps[ci - 1].itens.length - 1, col);
    }
  }
  function aoColar(e: React.ClipboardEvent<HTMLInputElement>, ci: number, ii: number, col: ColunaGrade) {
    const texto = e.clipboardData.getData("text/plain");
    if (!texto.includes("\t") && !texto.includes("\n")) return;
    e.preventDefault();
    const linhas = lerColagem(texto, col);
    mudar((c) => c.map((x, k) => {
      if (k !== ci) return x;
      const itens = [...x.itens];
      linhas.forEach((l, j) => {
        const alvo = itens[ii + j] ?? itemVazio();
        itens[ii + j] = { ...alvo, ...Object.fromEntries(Object.entries(l).map(([kk, v]) => [kk, v ?? ""])) };
      });
      return { ...x, itens };
    }));
    toast(`${linhas.length} ${linhas.length === 1 ? "linha colada" : "linhas coladas"}.`, "info");
  }
  function moverItem(ci: number, ii: number, d: -1 | 1) {
    mudar((c) => c.map((x, k) => {
      if (k !== ci) return x;
      const j = ii + d;
      if (j < 0 || j >= x.itens.length) return x;
      const itens = [...x.itens]; [itens[ii], itens[j]] = [itens[j], itens[ii]];
      return { ...x, itens };
    }));
  }
  function moverCapitulo(ci: number, d: -1 | 1) {
    mudar((c) => { const j = ci + d; if (j < 0 || j >= c.length) return c; const n = [...c]; [n[ci], n[j]] = [n[j], n[ci]]; return n; });
  }
  async function excluirCapitulo(ci: number) {
    const c = caps![ci];
    if (c.itens.some((i) => !vazioItem(i)) && !(await confirmar({ titulo: `Excluir o capítulo ${c.nome || "sem nome"}?`, mensagem: `Os ${c.itens.length} itens dele saem da planilha ao salvar.`, confirmarTexto: "Excluir", perigo: true }))) return;
    mudar((x) => x.filter((_, k) => k !== ci));
  }
  const limparErro = (k: string) => setErros((e) => { if (!e[k]) return e; const n = { ...e }; delete n[k]; return n; });
  const setItem = (ci: number, ii: number, campos: Partial<ItemEd>) => {
    mudar((c) => c.map((x, k) => (k === ci ? { ...x, itens: x.itens.map((i, j) => (j === ii ? { ...i, ...campos } : i)) } : x)));
    for (const campo of Object.keys(campos)) limparErro(chaveErro(ci, ii, campo));
  };
  const setCap = (ci: number, campo: "nome" | "codigo" | "grupo", v: string) => {
    mudar((c) => c.map((x, k) => (k === ci ? { ...x, [campo]: v } : x)));
    limparErro(chaveErro(ci, null, campo));
  };
  /** A função escolhida: a média dela vira o custo por dia (congelado na obra); sem média, a pessoa digita */
  function escolherFuncao(ci: number, ii: number, cargoId: string) {
    if (cargoId === NOVO_CARGO) { setNovoCargo({ ci, ii }); return; }
    const f = funcoes.find((x) => x.cargoId === cargoId);
    setItem(ci, ii, { cargoId, descricao: f?.nome ?? "", ...(f?.custoDia != null ? { valorUnitario: textoPreco(f.custoDia), custoDiaOrigem: "MEDIA" as const } : { custoDiaOrigem: "DIGITADO" as const }) });
  }
  async function criarCargo(valores: Record<string, string>) {
    const r = await fetch("/api/cadastros/cargos", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(valores) });
    const d = await r.json().catch(() => null);
    if (!r.ok || !d?.id) throw new Error(d?.erro ?? "Não foi possível criar o cargo.");
    return { value: d.id as string, label: d.nome as string };
  }
  function usarCargoNovo(o: { value: string; label: string }) {
    const { ci, ii } = novoCargo!;
    setCriadas((l) => [...l, { cargoId: o.value, nome: o.label, colaboradores: 0, custoDia: null }]);
    setItem(ci, ii, { cargoId: o.value, descricao: o.label, custoDiaOrigem: "DIGITADO" });
    setNovoCargo(null);
    focar(ci, ii, "pessoas");
  }
  function inserirItens(ci: number, novos: CapituloGrade["itens"]) {
    const eds = doServidor([{ id: null, codigo: null, nome: "", grupo: null, itens: novos }])[0].itens;
    mudar((c) => c.map((x, k) => (k === ci ? { ...x, itens: [...x.itens.filter((i) => !vazioItem(i)), ...eds] } : x)));
  }

  /** D-52: cada grupo do orçamento entra no capítulo de mesmo nome (sem as linhas vazias dele) ou num capítulo novo */
  function porDoOrcamento(grupos: GrupoTrazido[]) {
    mudar((c) => grupos.reduce((lista, g) => {
      const alvo = capituloDoGrupo(g, lista), cap = doServidor([comoCapitulo(g)])[0];
      return alvo === null ? [...lista, cap] : lista.map((x, k) => (k === alvo ? { ...x, itens: [...x.itens.filter((i) => !vazioItem(i)), ...cap.itens] } : x));
    }, c));
    setDialogo(null);
    toast("Itens na planilha. Confira e salve.", "info");
  }

  async function salvar() {
    if (!caps) return;
    const e = validar(caps, planilha, diasPrazo);
    setErros(e); setErroGeral("");
    if (Object.keys(e).length) { focarErro(Object.keys(e)[0]); return; }
    setSalvando(true);
    try {
      const res = await fetch(base, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ base: versao, capitulos: paraEnviar(caps, planilha, funcoes) }) });
      const d = await res.json().catch(() => null);
      if (res.status === 409 && !d?.campos) { setMudouFora(true); setErroGeral(d?.erro ?? "A planilha mudou."); return; }
      if (!res.ok) {
        if (d?.campos) { const e2 = errosNaTela(caps, d.campos); setErros(e2); focarErro(Object.keys(e2)[0]); }
        setErroGeral(d?.erro ?? "Não foi possível salvar a planilha. Tente de novo.");
        return;
      }
      marcarFormularioSalvo();
      toast(d.mudou ? "Planilha salva." : "Nada mudou.");
      await carregar();
      router.refresh();
    } catch { setErroGeral("Sem conexão. Tente de novo."); } finally { setSalvando(false); }
  }
  function focarErro(k: string) {
    const m = /^capitulos\.(\d+)(?:\.itens\.(\d+))?\.(\w+)$/.exec(k);
    if (!m) return;
    if (m[2] === undefined) setTimeout(() => raiz.current?.querySelector<HTMLElement>(`[data-cap="${m[1]}-${m[3]}"]`)?.focus(), 0);
    else focar(Number(m[1]), Number(m[2]), m[3]);
  }
  const rotuloErro = (k: string) => {
    const m = /^capitulos\.(\d+)(?:\.itens\.(\d+))?\.(\w+)$/.exec(k);
    if (!m || !caps) return k;
    const c = caps[Number(m[1])];
    return m[2] === undefined ? `Capítulo ${Number(m[1]) + 1}` : `${c?.nome || `Capítulo ${Number(m[1]) + 1}`}, linha ${Number(m[2]) + 1} (${ROTULO_COL[m[3]] ?? m[3]})`;
  };
  function comecarComPadrao() {
    const padrao = apoio.dados?.capitulosPadrao.capitulos ?? [];
    mudar(() => padrao.map((p) => ({ chave: nova(), id: null, codigo: "", nome: p.nome, grupo: p.grupo, itens: [itemVazio()] })));
  }
  async function salvarComoPadrao() {
    if (!caps?.length) return;
    if (!(await confirmar({ titulo: "Salvar os capítulos como padrão da empresa?", mensagem: "As próximas planilhas de custo começam com estes capítulos e grupos. As obras que já começaram não mudam.", confirmarTexto: "Salvar" }))) return;
    const res = await fetch("/api/projetos/capitulos-padrao", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ capitulos: caps.filter((c) => c.nome.trim()).map((c) => ({ nome: c.nome.trim(), grupo: grupoDe(c.grupo) })) }) }).catch(() => null);
    if (!res?.ok) { toast("Não foi possível salvar os capítulos padrão. Tente de novo.", "erro"); return; }
    toast("Capítulos padrão da empresa salvos."); void apoio.recarregar();
  }

  if (!caps && erroGeral) return <ErroAoCarregar oque="a planilha" motivo={erroGeral} onTentar={() => { setErroGeral(""); void carregar(); }} />;
  if (!caps) return <p className="text-sm text-ink-muted py-8 text-center" data-planilha-carregando>Carregando…</p>;

  const celula = "w-full bg-transparent px-2 py-1.5 text-sm text-ink outline-none focus:bg-white focus:ring-2 focus:ring-primary-500/40 rounded";
  const comErro = (k: string) => (erros[k] ? "ring-2 ring-atrasado/60 bg-atrasado-claro/40" : "");
  const editavel = podeEditar;
  const comMedido = planilha === "CONTRATO" && medido !== null;
  const colunas = (editavel ? 8 : 7) + (comMedido ? 2 : 0);
  const invalido = (k: string) => ({ "aria-invalid": !!erros[k] || undefined, title: erros[k] });
  const capituloAlvo = noCapitulo ? caps[noCapitulo.ci] : null;
  /** O-6: o aditivo que definiu o item ("Aditivo N" para o item novo; "Alterado pelo Aditivo N") */
  const doAditivo = (i: ItemEd) => (!i.id || !aditivos ? null : aditivos.origem[i.id] ?? (aditivos.alterados[i.id] ? `Alterado pelo ${aditivos.alterados[i.id]}` : null));

  return (
    <div ref={raiz} className="space-y-3" data-planilha={planilha}>
      {custo && resultado && <ResultadoPrevistoCartao resultado={resultado} />}
      {/* A barra: ações e totais */}
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="text-sm text-ink-muted" data-planilha-resumo>
          {temItens ? <>Total <strong className="text-ink tabular-nums" data-planilha-total>{reais(total)}</strong>{valorFechado !== null && planilha === "CONTRATO" && <> · {rotuloValor} <span className="tabular-nums">{reais(valorFechado)}</span></>}</> : null}
        </div>
        <div className="hidden md:flex items-center gap-2">
          {editavel && orcamento && <Button variant="secondary" onClick={() => setDialogo("orcamento")} data-trazer-do-orcamento><FileInput className="w-4 h-4" aria-hidden /> Trazer do orçamento</Button>}
          {editavel && <Button variant="secondary" onClick={() => setDialogo("importar")} data-importar-planilha><FileUp className="w-4 h-4" aria-hidden /> Importar planilha</Button>}
          <MenuAcoes rotulo="Mais opções da planilha" largura="min-w-72" dadosGatilho={{ "data-menu-planilha": "" }}
            classeGatilho="inline-flex items-center gap-1.5 text-sm border border-surface-border rounded-lg px-3 py-2 bg-white text-ink hover:bg-surface-alt font-medium"
            gatilho={<>Mais <ChevronDown className="w-4 h-4" aria-hidden /></>}>
            {(fechar) => (
              <>
                <ItemMenu id="exportar" icone={Download} href={`${base}/exportar`} novaAba>Exportar planilha</ItemMenu>
                {editavel && <ItemMenu id="copiar" icone={Copy} onClick={() => { fechar(); setDialogo("copiar"); }}>Copiar de outra obra</ItemMenu>}
                {custo && <ItemMenu id="modelos" icone={Layers} onClick={() => { fechar(); setDialogo("modelos"); }}>Modelos de composição</ItemMenu>}
                {custo && editavel && caps.length > 0 && <ItemMenu id="padrao" icone={Save} onClick={() => { fechar(); void salvarComoPadrao(); }}>Salvar capítulos como padrão</ItemMenu>}
              </>
            )}
          </MenuAcoes>
        </div>
      </div>

      {div && <p className="flex items-start gap-2 text-sm text-atencao-texto bg-atencao-claro border border-atencao/20 rounded-lg px-3 py-2" data-divergencia><AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden /> {div}</p>}
      {(erroGeral || Object.keys(erros).length > 0) && (
        <div className="text-sm text-atrasado-texto bg-atrasado-claro border border-atrasado/20 rounded-lg px-3 py-2 space-y-1" role="alert" data-erros-planilha>
          <p className="font-semibold">{Object.keys(erros).length > 1 ? `${Object.keys(erros).length} campos para corrigir` : erroGeral || Object.values(erros)[0]}</p>
          {Object.keys(erros).length > 1 && (
            <ul className="space-y-0.5">{Object.entries(erros).slice(0, 12).map(([k, m]) => <li key={k}><button type="button" className="underline text-left" onClick={() => focarErro(k)}>{rotuloErro(k)}: {m}</button></li>)}{Object.keys(erros).length > 12 && <li>e mais {Object.keys(erros).length - 12}.</li>}</ul>
          )}
          {mudouFora && <Button variant="secondary" size="sm" onClick={() => void carregar()} data-recarregar-planilha>Recarregar</Button>}
        </div>
      )}

      {!caps.length && (
        <div className="card py-10 text-center space-y-2" data-planilha-vazia>
          <p className="text-sm font-medium text-ink">{planilha === "CONTRATO" ? "Sem planilha do contrato" : "Sem planilha de custo"}</p>
          {planilha === "CONTRATO" && totalEtapas !== null && <p className="text-xs text-ink-muted" data-total-etapas>A obra usa as etapas com valor: {reais(totalEtapas)}</p>}
          {custo && editavel && apoio.dados && (
            <Button variant="secondary" size="sm" onClick={comecarComPadrao} data-comecar-padrao>
              <ListPlus className="w-4 h-4" aria-hidden /> Começar com os capítulos padrão{apoio.dados.capitulosPadrao.daEmpresa ? " da empresa" : ""}
            </Button>
          )}
        </div>
      )}

      {/* Computador: a grade */}
      {caps.length > 0 && (
        <div className="hidden md:block card overflow-auto max-h-[70vh]" data-grade>
          <table className="w-full text-sm border-collapse min-w-[980px]">
            <thead className="sticky top-0 z-10 bg-surface-alt text-xs text-ink-muted uppercase tracking-wide">
              <tr>
                <th className="text-left px-2 py-2 w-20">Código</th>
                <th className="text-left px-2 py-2">Descrição</th>
                <th className="text-left px-2 py-2 w-16">Unid.</th>
                <th className="text-right px-2 py-2 w-24">Quantidade</th>
                <th className="text-right px-2 py-2 w-28">{custo ? "Custo unit." : "Preço unit."}</th>
                <th className="text-right px-2 py-2 w-32">Total</th>
                {comMedido && <><th className="text-right px-2 py-2 w-24">Medido</th><th className="text-right px-2 py-2 w-24">Saldo</th></>}
                <th className={cn("text-left px-2 py-2", custo && etapas.length ? "w-44 xl:w-56 2xl:w-64" : "w-36 xl:w-52 2xl:w-64")}>{custo ? (etapas.length ? "Etapa / origem" : "Grupo / origem") : "Etapa"}</th>
                {editavel && <th className="w-[5.5rem]" aria-label="Ações" />}
              </tr>
            </thead>
            {caps.map((c, ci) => {
              const mo = ehMaoDeObra(c, planilha);
              return (
                <tbody key={c.chave} data-capitulo={ci} data-grupo-capitulo={custo ? grupoDe(c.grupo) : undefined}>
                  <tr className="bg-surface-alt/60 border-t border-surface-border">
                    <td className="px-1 py-1"><input value={c.codigo} onChange={(e) => setCap(ci, "codigo", e.target.value)} readOnly={!editavel} aria-label={`Código do capítulo ${ci + 1}`} className={cn(celula, "font-semibold")} data-cap={`${ci}-codigo`} /></td>
                    <td className="px-1 py-1" colSpan={4}>
                      <input value={c.nome} onChange={(e) => setCap(ci, "nome", e.target.value)} readOnly={!editavel} placeholder="Nome do capítulo" aria-label={`Nome do capítulo ${ci + 1}`}
                        {...invalido(chaveErro(ci, null, "nome"))} className={cn(celula, "font-semibold", comErro(chaveErro(ci, null, "nome")))} data-cap={`${ci}-nome`} />
                    </td>
                    <td className="px-2 py-1 text-right font-semibold tabular-nums" data-subtotal={ci}>{reais(subtotal(c))}</td>
                    <td className="px-1 py-1">
                      {custo && (
                        <select value={grupoDe(c.grupo)} onChange={(e) => setCap(ci, "grupo", e.target.value)} disabled={!editavel} aria-label={`Grupo do capítulo ${ci + 1}`} className={cn(celula, "pr-6")} data-cap={`${ci}-grupo`}>
                          {GRUPOS_CUSTO.map((g) => <option key={g} value={g}>{LABEL_GRUPO[g]}</option>)}
                        </select>
                      )}
                    </td>
                    {editavel && (
                      <td className="px-1 whitespace-nowrap text-right">
                        {custo && !mo && (
                          <MenuAcoes rotulo={`Mais opções do capítulo ${ci + 1}`} largura="min-w-64" dadosGatilho={{ "data-menu-capitulo": String(ci) }}
                            classeGatilho="p-1 rounded text-ink-muted hover:bg-surface-alt" gatilho={<MoreHorizontal className="w-4 h-4" aria-hidden />}>
                            {(fechar) => (
                              <>
                                <ItemMenu id="catalogo" icone={Package} onClick={() => { fechar(); setNoCapitulo({ ci, o: "catalogo" }); }}>Adicionar do catálogo</ItemMenu>
                                <ItemMenu id="aplicar" icone={Layers} onClick={() => { fechar(); setNoCapitulo({ ci, o: "aplicar" }); }}>Aplicar modelo de composição</ItemMenu>
                                <ItemMenu id="salvar-modelo" icone={Save} onClick={() => {
                                  fechar();
                                  if (!c.id || sujo) { toast("Salve a planilha antes de transformar o capítulo em modelo.", "info"); return; }
                                  setNoCapitulo({ ci, o: "salvarModelo" });
                                }}>Salvar capítulo como modelo</ItemMenu>
                              </>
                            )}
                          </MenuAcoes>
                        )}
                        <button type="button" onClick={() => moverCapitulo(ci, -1)} disabled={ci === 0} aria-label="Subir capítulo" className="p-1 rounded text-ink-muted hover:bg-surface-alt disabled:opacity-30"><ArrowUp className="w-4 h-4" aria-hidden /></button>
                        <button type="button" onClick={() => moverCapitulo(ci, 1)} disabled={ci === caps.length - 1} aria-label="Descer capítulo" className="p-1 rounded text-ink-muted hover:bg-surface-alt disabled:opacity-30"><ArrowDown className="w-4 h-4" aria-hidden /></button>
                        <button type="button" onClick={() => excluirCapitulo(ci)} aria-label="Excluir capítulo" className="p-1 rounded text-ink-muted hover:text-atrasado hover:bg-surface-alt" data-excluir-capitulo><Trash2 className="w-4 h-4" aria-hidden /></button>
                      </td>
                    )}
                  </tr>
                  {mo && (
                    <tr className="text-xs text-ink-muted" data-cabecalho-mao-de-obra>
                      <td /><td className="px-2 py-1">Função</td><td className="px-2 py-1">Pessoas</td><td className="px-2 py-1 text-right">Dias</td>
                      <td className="px-2 py-1 text-right">Custo / dia</td><td /><td className="px-2 py-1">Origem</td>{editavel && <td />}
                    </tr>
                  )}
                  {c.itens.map((i, ii) => {
                    const travado = planilha === "CONTRATO" ? doAditivo(i) : null;
                    const acoes = editavel && (
                      <td className="px-1 whitespace-nowrap text-right">
                        <button type="button" onClick={() => moverItem(ci, ii, -1)} disabled={ii === 0} aria-label="Subir item" tabIndex={-1} className="p-1 rounded text-ink-muted hover:bg-surface-alt disabled:opacity-30"><ArrowUp className="w-4 h-4" aria-hidden /></button>
                        <button type="button" onClick={() => moverItem(ci, ii, 1)} disabled={ii === c.itens.length - 1} aria-label="Descer item" tabIndex={-1} className="p-1 rounded text-ink-muted hover:bg-surface-alt disabled:opacity-30"><ArrowDown className="w-4 h-4" aria-hidden /></button>
                        {!travado && <button type="button" onClick={() => mudar((x) => x.map((cc, k) => (k === ci ? { ...cc, itens: cc.itens.filter((_, j) => j !== ii) } : cc)))} aria-label="Excluir item" tabIndex={-1}
                          className="p-1 rounded text-ink-muted hover:text-atrasado hover:bg-surface-alt" data-excluir-item><Trash2 className="w-4 h-4" aria-hidden /></button>}
                      </td>
                    );
                    if (mo) {
                      const f = funcoes.find((x) => x.cargoId === i.cargoId);
                      const ok = (campo: string) => chaveErro(ci, ii, campo);
                      const num = (campo: "pessoas" | "dias" | "valorUnitario", rotulo: string, extra: Partial<ItemEd> = {}, placeholder?: string, dica?: string) => (
                        <input value={i[campo]} onChange={(e) => setItem(ci, ii, { [campo]: e.target.value, ...extra })} readOnly={!editavel} inputMode="decimal" placeholder={placeholder}
                          onKeyDown={(e) => aoTeclar(e, ci, ii, campo)} aria-label={`${rotulo}, linha ${ii + 1} de ${c.nome || `capítulo ${ci + 1}`}`}
                          {...invalido(ok(campo))} {...(!erros[ok(campo)] && dica && { title: dica })} className={cn(celula, campo !== "pessoas" && "text-right", "tabular-nums", comErro(ok(campo)))} data-cel={`${ci}-${ii}-${campo}`} />
                      );
                      return (
                        <tr key={i.chave} className="border-t border-surface-border/60 hover:bg-surface-alt/30" data-item={`${ci}-${ii}`} data-mao-de-obra>
                          <td className="px-1 py-0.5"><input value={i.codigo} onChange={(e) => setItem(ci, ii, { codigo: e.target.value })} readOnly={!editavel} onKeyDown={(e) => aoTeclar(e, ci, ii, "codigo")} aria-label={`Código, linha ${ii + 1}`} className={celula} data-cel={`${ci}-${ii}-codigo`} /></td>
                          <td className="px-1 py-0.5">
                            <select value={i.cargoId} onChange={(e) => escolherFuncao(ci, ii, e.target.value)} disabled={!editavel} aria-label={`Função, linha ${ii + 1}`}
                              onKeyDown={(e) => { if (e.key === "Enter") aoTeclar(e, ci, ii, "cargoId"); }} {...invalido(ok("cargoId"))} className={cn(celula, "pr-6", comErro(ok("cargoId")))} data-cel={`${ci}-${ii}-cargoId`}>
                              <option value="">{i.cargoId ? i.descricao : "Escolha a função"}</option>
                              {funcoes.map((x) => <option key={x.cargoId} value={x.cargoId}>{x.nome}</option>)}
                              {podeCriarCargo && <option value={NOVO_CARGO}>+ Novo cargo</option>}
                            </select>
                          </td>
                          <td className="px-1 py-0.5">{num("pessoas", "Pessoas")}</td>
                          <td className="px-1 py-0.5">{num("dias", "Dias", {}, diasPrazo !== null ? String(diasPrazo) : undefined, diasPrazo !== null ? `Vazio: ${diasPrazo} dias, o prazo da obra` : undefined)}</td>
                          <td className="px-1 py-0.5">{num("valorUnitario", "Custo por dia", { custoDiaOrigem: "DIGITADO" })}</td>
                          <td className="px-2 text-right tabular-nums text-ink-muted" data-total-item>{reais(totalLinha(i, c))}</td>
                          <td className="px-2 text-xs text-ink-muted" data-origem-custo-dia>
                            {i.custoDiaOrigem === "MEDIA" ? "Média da função" : i.cargoId ? "Digitado" : ""}
                            {apoio.dados?.podeVerOrigem && f && f.colaboradores > 0 && <span className="block" data-origem-detalhe>Hoje: {f.custoDia !== null ? reais(f.custoDia) : "—"} · {f.colaboradores} {f.colaboradores === 1 ? "pessoa" : "pessoas"}</span>}
                            {editavel && i.custoDiaOrigem !== "MEDIA" && f?.custoDia != null && (
                              <button type="button" className="block text-acento hover:underline" onClick={() => setItem(ci, ii, { valorUnitario: textoPreco(f.custoDia!), custoDiaOrigem: "MEDIA" })} data-usar-media>Usar a média</button>
                            )}
                          </td>
                          {acoes}
                        </tr>
                      );
                    }
                    return (
                      <tr key={i.chave} className="border-t border-surface-border/60 hover:bg-surface-alt/30" data-item={`${ci}-${ii}`}>
                        {COLUNAS_GRADE.map((col) => {
                          const k = chaveErro(ci, ii, col);
                          const numerica = col === "quantidade" || col === "valorUnitario";
                          const fixo = !!travado && numerica;
                          return (
                            <td key={col} className="px-1 py-0.5">
                              <input value={i[col]} onChange={(e) => setItem(ci, ii, { [col]: e.target.value })} readOnly={!editavel || fixo} {...(fixo && { title: `Definido pelo aditivo. Altere por um novo aditivo.` })}
                                onKeyDown={(e) => aoTeclar(e, ci, ii, col)} onPaste={(e) => editavel && aoColar(e, ci, ii, col)}
                                inputMode={numerica ? "decimal" : undefined} aria-label={`${ROTULO_COL[col]}, linha ${ii + 1} de ${c.nome || `capítulo ${ci + 1}`}`}
                                {...invalido(k)} className={cn(celula, numerica && "text-right tabular-nums", comErro(k))} data-cel={`${ci}-${ii}-${col}`} />
                            </td>
                          );
                        })}
                        <td className="px-2 text-right tabular-nums text-ink-muted" data-total-item>{reais(totalLinha(i, c))}</td>
                        {comMedido && (() => {
                          const med = (i.id && medido![i.id]) || 0;
                          const saldo = Math.round(((numDe(i.quantidade) ?? 0) - med) * 10000) / 10000;
                          return <>
                            <td className="px-2 text-right tabular-nums text-ink-muted" data-medido-item={i.id ?? ""}>{med ? textoNumero(med) : "—"}</td>
                            <td className={cn("px-2 text-right tabular-nums", saldo < 0 ? "text-atrasado-texto font-semibold" : "text-ink-muted")} data-saldo-item={i.id ?? ""}>{textoNumero(saldo)}</td>
                          </>;
                        })()}
                        <td className="px-1 py-0.5">
                          {planilha === "CONTRATO" ? (
                            <select value={i.etapaId} onChange={(e) => setItem(ci, ii, { etapaId: e.target.value })} disabled={!editavel} aria-label={`Etapa, linha ${ii + 1}`}
                              onKeyDown={(e) => { if (e.key === "Enter") aoTeclar(e, ci, ii, "etapaId"); }} {...invalido(chaveErro(ci, ii, "etapaId"))}
                              className={cn(celula, "pr-6", comErro(chaveErro(ci, ii, "etapaId")))} data-cel={`${ci}-${ii}-etapaId`}>
                              <option value="">—</option>
                              {etapas.map((et) => <option key={et.id} value={et.id}>{et.nome}</option>)}
                            </select>
                          ) : null}
                          {travado && <span className="block px-2 text-[11px] text-acento font-medium" data-origem-aditivo={i.id ?? ""}>{travado}</span>}
                          {planilha === "CONTRATO" ? null : (
                            <>
                              {etapas.length > 0 && (
                                <select value={i.etapaId} onChange={(e) => setItem(ci, ii, { etapaId: e.target.value })} disabled={!editavel} aria-label={`Etapa, linha ${ii + 1}`}
                                  onKeyDown={(e) => { if (e.key === "Enter") aoTeclar(e, ci, ii, "etapaId"); }} {...invalido(chaveErro(ci, ii, "etapaId"))}
                                  className={cn(celula, "pr-6", comErro(chaveErro(ci, ii, "etapaId")))} data-cel={`${ci}-${ii}-etapaId`}>
                                  <option value="">—</option>
                                  {etapas.map((et) => <option key={et.id} value={et.id}>{et.nome}</option>)}
                                </select>
                              )}
                              {i.produtoId ? <span className="px-2 text-xs text-ink-muted" data-do-catalogo>Catálogo</span> : null}
                            </>
                          )}
                        </td>
                        {acoes}
                      </tr>
                    );
                  })}
                  {editavel && (
                    <tr><td colSpan={colunas} className="px-2 py-1">
                      <button type="button" onClick={() => { mudar((x) => x.map((cc, k) => (k === ci ? { ...cc, itens: [...cc.itens, itemVazio()] } : cc))); focar(ci, c.itens.length, mo ? "cargoId" : "codigo"); }}
                        className="text-xs font-medium text-acento hover:underline" data-novo-item={ci}>{mo ? "Adicionar função" : "Adicionar item"}</button>
                    </td></tr>
                  )}
                </tbody>
              );
            })}
          </table>
        </div>
      )}

      {/* Celular: só leitura, com os totais */}
      {caps.length > 0 && (
        <div className="md:hidden space-y-3" data-planilha-leitura>
          {caps.map((c) => {
            const mo = ehMaoDeObra(c, planilha);
            return (
              <section key={c.chave} className="card p-3 space-y-2">
                <div className="flex items-baseline justify-between gap-2">
                  <h3 className="text-sm font-semibold text-ink break-words">{c.codigo ? `${c.codigo} ` : ""}{c.nome}</h3>
                  <span className="text-sm font-semibold tabular-nums shrink-0">{reais(subtotal(c))}</span>
                </div>
                {custo && <p className="text-xs text-ink-muted">{LABEL_GRUPO[grupoDe(c.grupo)]}</p>}
                <ul className="divide-y divide-surface-border">
                  {c.itens.filter((i) => !vazioItem(i)).map((i) => (
                    <li key={i.chave} className="py-1.5 text-sm">
                      <p className="text-ink break-words">{i.codigo ? <span className="text-ink-muted">{i.codigo} </span> : null}{mo ? (funcoes.find((f) => f.cargoId === i.cargoId)?.nome ?? i.descricao) : i.descricao}</p>
                      <p className="text-xs text-ink-muted tabular-nums">
                        {mo
                          ? <>{i.pessoas || "0"} × {i.dias || `${diasPrazo ?? 0}`} dias × {reais(numDe(i.valorUnitario) ?? 0)}</>
                          : <>{i.quantidade || "0"} {i.unidade} × {reais(numDe(i.valorUnitario) ?? 0)}</>}
                        {" = "}<strong className="text-ink">{reais(totalLinha(i, c))}</strong>
                      </p>
                      {custo && !mo && i.etapaId && <p className="text-xs text-ink-muted" data-etapa-cartao>{etapas.find((e) => e.id === i.etapaId)?.nome}</p>}
                      {!custo && doAditivo(i) && <p className="text-xs text-acento font-medium" data-origem-aditivo-cartao={i.id ?? ""}>{doAditivo(i)}</p>}
                      {comMedido && !mo && (() => {
                        const med = (i.id && medido![i.id]) || 0;
                        const saldo = Math.round(((numDe(i.quantidade) ?? 0) - med) * 10000) / 10000;
                        return <p className={cn("text-xs tabular-nums", saldo < 0 ? "text-atrasado-texto font-semibold" : "text-ink-muted")} data-medido-cartao={i.id ?? ""}>Medido {textoNumero(med)} · saldo {textoNumero(saldo)} {i.unidade}</p>;
                      })()}
                    </li>
                  ))}
                </ul>
              </section>
            );
          })}
          <p className="text-sm text-right">Total <strong className="tabular-nums">{reais(total)}</strong></p>
        </div>
      )}

      {editavel && (
        <div className="hidden md:flex items-center justify-between gap-2 sticky bottom-0 bg-surface-alt/90 backdrop-blur py-2" data-barra-salvar>
          <Button variant="secondary" onClick={() => { mudar((c) => [...c, { chave: nova(), id: null, codigo: "", nome: "", grupo: custo ? "MATERIAL" : null, itens: [itemVazio()] }]); setTimeout(() => raiz.current?.querySelector<HTMLElement>(`[data-cap="${caps.length}-nome"]`)?.focus(), 0); }} data-novo-capitulo>
            <Plus className="w-4 h-4" aria-hidden /> Novo capítulo
          </Button>
          <div className="flex items-center gap-2">
            {sujo && <Button variant="ghost" onClick={() => void carregar()} data-descartar-planilha>Descartar</Button>}
            <Button onClick={salvar} loading={salvando} disabled={!sujo} data-salvar-planilha>Salvar planilha</Button>
          </div>
        </div>
      )}

      {dialogo === "importar" && <ImportarPlanilhaObra base={base} temItens={temItens} onFechar={() => setDialogo(null)}
        onAplicar={(novos, substituir) => { mudar((c) => (substituir ? doServidor(novos) : [...c, ...doServidor(novos)])); setDialogo(null); toast("Itens na planilha. Confira e salve.", "info"); }} />}
      {dialogo === "orcamento" && <TrazerDoOrcamento base={base} planilha={planilha} etapas={etapas} atuais={caps.flatMap((c) => c.itens.filter((i) => !vazioItem(i)).map((i) => ({ ...i, capitulo: c.nome })))} onFechar={() => setDialogo(null)} onAplicar={porDoOrcamento} />}
      {dialogo === "copiar" && <CopiarPlanilha base={base} planilha={planilha} temItens={temItens} onFechar={() => setDialogo(null)} onCopiado={() => { setDialogo(null); void carregar(); router.refresh(); }} />}
      {dialogo === "modelos" && <ModelosDeComposicao podeEditar={editavel} catalogo={apoio.dados?.catalogo ?? []} onFechar={() => { setDialogo(null); void apoio.recarregar(); }} />}
      {novoCargo && (
        <CadastroRapidoModal aberto onFechar={() => setNovoCargo(null)} titulo="Novo cargo" campos={camposRapidos(CADASTROS.cargos)} criar={criarCargo}
          linkCadastroCompleto={CADASTROS.cargos.rota} onCriado={usarCargoNovo} />
      )}
      {noCapitulo?.o === "catalogo" && capituloAlvo && (
        <AdicionarDoCatalogo base={base} catalogo={apoio.dados?.catalogo ?? []} capitulo={capituloAlvo.nome} onFechar={() => setNoCapitulo(null)}
          onAdicionar={(itens) => { inserirItens(noCapitulo.ci, itens); setNoCapitulo(null); }} />
      )}
      {noCapitulo?.o === "aplicar" && capituloAlvo && (
        <AplicarModelo composicoes={apoio.dados?.composicoes ?? []} capitulo={capituloAlvo.nome} onFechar={() => setNoCapitulo(null)}
          onAplicar={(itens) => { inserirItens(noCapitulo.ci, itens); setNoCapitulo(null); toast("Itens do modelo na planilha. Confira e salve.", "info"); }} />
      )}
      {noCapitulo?.o === "salvarModelo" && capituloAlvo?.id && (
        <SalvarCapituloComoModelo capituloId={capituloAlvo.id} nomeSugerido={capituloAlvo.nome} onFechar={() => setNoCapitulo(null)}
          onSalvo={() => { setNoCapitulo(null); void apoio.recarregar(); }} />
      )}
    </div>
  );
}

/* ───────── importar do Excel ───────── */

interface Previa { colunas: { cabecalho: string[]; ligadas: Record<string, string | null>; faltando: string[] }; capitulos: CapituloGrade[]; erros: { linha: number; campo: string; mensagem: string }[]; ignoradas: number; total: number; itens: number }

function ImportarPlanilhaObra({ base, temItens, onFechar, onAplicar }: { base: string; temItens: boolean; onFechar: () => void; onAplicar: (caps: CapituloGrade[], substituir: boolean) => void }) {
  const [arquivo, setArquivo] = useState<File | null>(null);
  const [previa, setPrevia] = useState<Previa | null>(null);
  const [ligando, setLigando] = useState(false);
  const [erro, setErro] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [modo, setModo] = useState<"ACRESCENTAR" | "SUBSTITUIR">("ACRESCENTAR");

  async function ler(ligadas?: Record<string, string | null>) {
    if (!arquivo) { setErro("Escolha o arquivo."); return; }
    setOcupado(true); setErro("");
    try {
      const fd = new FormData(); fd.append("arquivo", arquivo); if (ligadas) fd.append("ligadas", JSON.stringify(ligadas));
      const res = await fetch(`${base}/importar`, { method: "POST", body: fd });
      const d = await res.json().catch(() => null);
      if (!res.ok) { setErro(d?.erro ?? "Não foi possível ler o arquivo. Tente de novo."); return; }
      setPrevia(d); setLigando(d.colunas.faltando.length > 0);
    } catch { setErro("Sem conexão. Tente de novo."); } finally { setOcupado(false); }
  }

  return (
    <Modal aberto onFechar={onFechar} titulo="Importar planilha" tamanho="lg">
      <div className="space-y-4" data-importar-dialogo>
        <FormField label="Arquivo (xlsx, xls ou csv)" required name="arquivo" error={erro || undefined}>
          <input type="file" accept={ACEITA_PLANILHA} onChange={(e) => { setArquivo(e.target.files?.[0] ?? null); setPrevia(null); setErro(""); }}
            className="block w-full text-sm text-ink file:mr-3 file:rounded-lg file:border-0 file:bg-surface-alt file:px-3 file:py-2 file:text-sm file:font-medium file:text-ink" data-arquivo-planilha />
        </FormField>
        {!previa && <div className="flex justify-end gap-2"><Button variant="secondary" onClick={onFechar}>Cancelar</Button><Button onClick={() => ler()} loading={ocupado} disabled={!arquivo} data-ler-arquivo>Ler arquivo</Button></div>}
        {previa && ligando && (
          <LigarColunas colunas={COLUNAS_LIGAR} ligar={previa.colunas} ocupado={ocupado} onAplicar={(l) => ler(l)} onCancelar={() => setLigando(false)} />
        )}
        {previa && !ligando && (
          <div className="space-y-3" data-previa-importacao>
            <p className="text-sm text-ink" data-resumo-importacao>
              <strong>{previa.itens}</strong> {previa.itens === 1 ? "item" : "itens"} em <strong>{previa.capitulos.length}</strong> {previa.capitulos.length === 1 ? "capítulo" : "capítulos"} · total {reais(previa.total)}
              {previa.erros.length > 0 && <span className="text-atrasado-texto"> · {previa.erros.length} {previa.erros.length === 1 ? "linha com erro" : "linhas com erro"} (ficam de fora)</span>}
              {" · "}<button type="button" className="text-acento hover:underline" onClick={() => setLigando(true)} data-trocar-ligacao>Ligar colunas</button>
            </p>
            {previa.erros.length > 0 && (
              <ul className="text-sm text-atrasado-texto bg-atrasado-claro border border-atrasado/20 rounded-lg px-3 py-2 max-h-40 overflow-y-auto space-y-0.5" data-erros-importacao>
                {previa.erros.slice(0, 50).map((e) => <li key={`${e.linha}-${e.campo}`}>Linha {e.linha}: {e.mensagem}</li>)}
                {previa.erros.length > 50 && <li>e mais {previa.erros.length - 50}.</li>}
              </ul>
            )}
            <ul className="text-sm border border-surface-border rounded-lg divide-y divide-surface-border max-h-60 overflow-y-auto" data-capitulos-importados>
              {previa.capitulos.map((c, i) => (
                <li key={i} className="px-3 py-1.5 flex justify-between gap-2"><span className="text-ink break-words">{c.nome}</span><span className="text-ink-muted tabular-nums shrink-0">{c.itens.length} {c.itens.length === 1 ? "item" : "itens"}</span></li>
              ))}
            </ul>
            {temItens && (
              <fieldset className="flex flex-wrap gap-4 text-sm" data-modo-importacao>
                <label className="inline-flex items-center gap-2"><input type="radio" checked={modo === "ACRESCENTAR"} onChange={() => setModo("ACRESCENTAR")} /> Acrescentar ao que já existe</label>
                <label className="inline-flex items-center gap-2"><input type="radio" checked={modo === "SUBSTITUIR"} onChange={() => setModo("SUBSTITUIR")} data-substituir /> Substituir a planilha</label>
              </fieldset>
            )}
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={onFechar}>Cancelar</Button>
              <Button onClick={() => onAplicar(previa.capitulos, modo === "SUBSTITUIR")} disabled={!previa.itens} data-aplicar-importacao>Pôr na planilha</Button>
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
}

/* ───────── copiar de outra obra ───────── */

function CopiarPlanilha({ base, planilha, temItens, onFechar, onCopiado }: { base: string; planilha: Planilha; temItens: boolean; onFechar: () => void; onCopiado: () => void }) {
  const [obras, setObras] = useState<{ id: string; numero: string; titulo: string; itens: number }[] | null>(null);
  const [origem, setOrigem] = useState("");
  const [tentativa, setTentativa] = useState(0);
  const [erro, setErro] = useState("");
  const [ocupado, setOcupado] = useState(false);
  useEffect(() => {
    fetch(`${base}?origens=1`, { cache: "no-store" }).then((r) => r.json()).then((d) => setObras(d.obras ?? [])).catch(() => setErro("Sem conexão. Tente de novo."));
  }, [base, tentativa]);
  async function copiar() {
    if (!origem) { setErro("Escolha a obra."); return; }
    if (temItens && !(await confirmar({ titulo: "Substituir a planilha?", mensagem: `A ${LABEL_PLANILHA[planilha].toLowerCase()} atual sai e entra a da obra escolhida.`, confirmarTexto: "Substituir", perigo: true }))) return;
    setOcupado(true); setErro("");
    try {
      const res = await fetch(`${base}/copiar`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ origemId: origem }) });
      const d = await res.json().catch(() => null);
      if (!res.ok) { setErro(d?.erro ?? "Não foi possível copiar. Tente de novo."); return; }
      toast(`${d.itens} itens copiados.`); onCopiado();
    } catch { setErro("Sem conexão. Tente de novo."); } finally { setOcupado(false); }
  }
  return (
    <Modal aberto onFechar={onFechar} titulo="Copiar de outra obra" tamanho="sm">
      <div className="space-y-4" data-copiar-planilha>
        {erro && obras === null ? <ErroAoCarregar compacto oque="as outras obras" motivo={erro} onTentar={() => { setErro(""); setTentativa((n) => n + 1); }} /> : obras === null ? <p className="text-sm text-ink-muted">Carregando…</p> : !obras.length ? <PrimeiraVez compacto frase="Nenhuma outra obra tem esta planilha." data-sem-origens /> : (
          <FormField label="Obra" required name="origemId" error={erro || undefined}>
            <Select value={origem} onChange={(e) => { setOrigem(e.target.value); setErro(""); }} aria-label="Obra de onde copiar" data-origem-planilha>
              <option value="">Escolha a obra</option>
              {obras.map((o) => <option key={o.id} value={o.id}>{o.numero} {o.titulo} ({o.itens} itens)</option>)}
            </Select>
          </FormField>
        )}
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onFechar}>Cancelar</Button>
          {!!obras?.length && <Button onClick={copiar} loading={ocupado} data-confirmar-copiar>Copiar</Button>}
        </div>
      </div>
    </Modal>
  );
}
