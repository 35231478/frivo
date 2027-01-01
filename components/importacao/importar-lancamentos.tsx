"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertCircle, CheckCircle2, ChevronDown, Download, FileSpreadsheet, FileUp, Link2, Loader2, Upload } from "lucide-react";
import { ACEITA_PLANILHA } from "@/lib/folha/aceita";
import { cn, formatarMoeda } from "@/lib/utils";
import { formatarDocumento } from "@/lib/documento";
import { plural } from "@/lib/texto/plural";
import { Button } from "@/components/ui/button";
import { CompetenciaDaPlanilha } from "@/components/importacao/competencia-da-planilha";
import { ItemMenu, MenuAcoes } from "@/components/ui/menu-acoes";
import { Modal, RodapeJanela } from "@/components/ui/modal";
import { DesfazerImportacao } from "@/components/implantacao/importacoes-lotes";
import { avisoSemSaldo } from "@/lib/importacao/ja-lancada";
import { LigarColunas, textoErros } from "@/components/importacao/importar-planilha";
import { CorrigirLinha, ResumoAjustes } from "@/components/importacao/corrigir-linha";
import { mensagemDaLinha } from "@/lib/importacao/nome-coluna";
import { comLinhas, type Ajustes } from "@/lib/importacao/ajustes";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import type { LigacaoColunas, Ligacoes } from "@/lib/importacao/motor";
import {
  COLUNAS_LANCAMENTOS, COLUNAS_LIDAS_LANCAMENTOS, erroDaPessoa, LEITURAS, ROTULO_LEITURA, type Criar, type Leitura, type LinhaPreviaLancamento, type NovaPessoa, type PreviaLancamentos, type TipoLancamento,
} from "@/lib/importacao/lancamentos";
import { LOTE_LANCAMENTOS } from "@/lib/importacao/lotes-regras";
import { AvisoLancarMesFechado } from "@/components/financeiro/lancamento/aviso-lancar-mes-fechado";
import type { ResultadoLancamentos } from "@/lib/importacao/lancamentos-server";

type Etapa = "arquivo" | "cadastros" | "pessoas" | "conferencia" | "feito";
const TITULO: Record<Exclude<Etapa, "feito">, string> = { arquivo: "Arquivo", cadastros: "Categorias e centros", pessoas: "Clientes e fornecedores", conferencia: "Conferência" };
const API = "/api/importacao/lancamentos";
/** Tempo sem clicar, depois do "Continuar", para o "Importar" valer */
const CLIQUE_REPETIDO_MS = 1000;
/** O nome e o documento que faltam na planilha, digitados na tela */
type Digitados = Record<string, { nome: string; documento: string }>;

type Voltar = { href: string; rotulo: string; acao: string };
/** Aberta fora das listas (Implantação): o resultado leva à lista do que entrou */
const listaDoResultado = (r: ResultadoLancamentos): Voltar => r.receitas
  ? { href: "/financeiro/contas-receber", rotulo: "Ver contas a receber", acao: "ver-contas-receber" }
  : { href: "/financeiro/contas-pagar", rotulo: "Ver contas a pagar", acao: "ver-contas-pagar" };

/** O botão que abre a janela da importação, em tela cheia e em etapas, como no Conta Azul */
export function ImportarLancamentos({ voltar, abrir = false, rotulo = "Importar planilha", variante }: { voltar?: Voltar; abrir?: boolean; rotulo?: string; variante?: "primary" | "secondary" }) {
  const [aberto, setAberto] = useState(abrir);
  const router = useRouter();
  const fechar = () => { setAberto(false); router.refresh(); };
  return (
    <>
      <Button type="button" variant={variante} onClick={() => setAberto(true)} data-acao="importar-planilha" data-importar={LOTE_LANCAMENTOS}><FileUp className="w-4 h-4" /> {rotulo}</Button>
      <Modal aberto={aberto} onFechar={fechar} titulo="Importar receitas e despesas" telaCheia>
        {aberto && <Assistente voltar={voltar} onFechar={fechar} />}
      </Modal>
    </>
  );
}

/** `inicial`: arquivo já escolhido em outra tela (vários de uma vez) */
export function Assistente({ voltar, onFechar, inicial, onImportado }: { voltar?: Voltar; onFechar: () => void; inicial?: File; onImportado?: (r: ResultadoLancamentos) => void }) {
  const [etapa, setEtapa] = useState<Etapa>("arquivo");
  const [arquivo, setArquivo] = useState<File | null>(null);
  const [previa, setPrevia] = useState<PreviaLancamentos | null>(null);
  const [leitura, setLeitura] = useState<Leitura | null>(null);
  const [conta, setConta] = useState("");
  const [marcados, setMarcados] = useState<Set<string>>(new Set());
  const [digitados, setDigitados] = useState<Digitados>({});
  const [ligacoes, setLigacoes] = useState<Ligacoes | undefined>();
  const [ligar, setLigar] = useState<LigacaoColunas | null>(null);
  const [ajustes, setAjustes] = useState<Ajustes>({});
  const [ocupado, setOcupado] = useState<"" | "lendo" | "gravando" | "baixando">("");
  const [erro, setErro] = useState("");
  const [resultado, setResultado] = useState<ResultadoLancamentos | null>(null);
  const { pode } = usePermissoes();
  const inputRef = useRef<HTMLInputElement>(null);

  const faltam = previa?.faltam;
  const etapas = (["arquivo", ...(faltam && (faltam.categorias.length || faltam.centros.length) ? ["cadastros"] : []), ...(faltam?.pessoas.length ? ["pessoas"] : []), "conferencia"]) as Exclude<Etapa, "feito">[];

  function criar(m = marcados): Criar {
    if (!faltam) return { categorias: [], centros: [], pessoas: [] };
    return {
      categorias: faltam.categorias.filter((c) => m.has(`cat:${c.chave}`)).map((c) => c.chave),
      centros: faltam.centros.filter((c) => m.has(`cen:${c.chave}`)).map((c) => c.chave),
      pessoas: faltam.pessoas.filter((p) => m.has(`pes:${p.chave}`)).map((p) => ({ chave: p.chave, ...digitados[p.chave] })),
    };
  }

  /** Confere de novo com o que está na tela. `inicio`: arquivo, colunas ou leitura mudou, e as listas recomeçam marcadas */
  async function conferir(o: { arq?: File; leitura?: Leitura | null; ligacoes?: Ligacoes | null; conta?: string; inicio?: boolean; ajustes?: Ajustes } = {}): Promise<boolean> {
    const arq = o.arq ?? arquivo;
    if (!arq) return false;
    setErro(""); setOcupado("lendo");
    const fd = new FormData();
    fd.append("arquivo", arq); fd.append("etapa", "previa");
    const lei = o.leitura === undefined ? leitura : o.leitura, lig = o.ligacoes === undefined ? ligacoes : o.ligacoes, con = o.conta ?? conta;
    if (lei) fd.append("leitura", lei);
    if (lig) fd.append("ligacoes", JSON.stringify(lig));
    if (con) fd.append("conta", con);
    anexarAjustes(fd, o.ajustes ?? ajustes);
    if (!o.inicio) fd.append("criar", JSON.stringify(criar()));
    try {
      const r = await fetch(API, { method: "POST", body: fd });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) {
        if (d.ligar) { setLigar(d.ligar); setPrevia(null); return false; }
        setErro(d.erro ?? "Não foi possível ler a planilha. Tente de novo."); return false;
      }
      const p = d as PreviaLancamentos;
      setPrevia(p); setLigar(null); setLeitura(p.leitura);
      if (!con) setConta(p.contas.find((c) => c.padrao)?.id ?? "");
      if (o.inicio) {
        // Tudo o que dá para criar já vem marcado; a pessoa desmarca o que não quer
        setMarcados(new Set([
          ...(p.semCriar.categorias ? [] : p.faltam.categorias.map((c) => `cat:${c.chave}`)), ...(p.semCriar.centros ? [] : p.faltam.centros.map((c) => `cen:${c.chave}`)),
          ...p.faltam.pessoas.filter((x) => !motivoSemCriar(p, x) && !erroDaPessoa(x.tipo, x.nome, x.documento)).map((x) => `pes:${x.chave}`),
        ]));
        setDigitados({});
      }
      return true;
    } catch { setErro("Sem conexão. Tente de novo."); return false; } finally { setOcupado(""); }
  }

  const comecou = useRef(false);
  useEffect(() => {
    if (!inicial || comecou.current) return;
    comecou.current = true;
    escolher(inicial);
  });
  function escolher(f: File | undefined) {
    if (inputRef.current) inputRef.current.value = "";
    if (!f) return;
    setArquivo(f); setPrevia(null); setLigar(null); setLigacoes(undefined); setLeitura(null); setConta(""); setAjustes({});
    void conferir({ arq: f, leitura: null, ligacoes: null, conta: "", inicio: true, ajustes: {} });
  }
  async function continuar() {
    const seguinte = etapas[etapas.indexOf(etapa as Exclude<Etapa, "feito">) + 1];
    // A conferência já conta o que foi marcado para criar
    if (seguinte === "conferencia" && !(await conferir())) return;
    ultimoContinuar.current = Date.now();
    setEtapa(seguinte);
  }
  /** "Importar" aparece no lugar do "Continuar": o clique repetido não pode gravar sem a pessoa ver a conferência */
  const ultimoContinuar = useRef(0);
  async function importar() {
    if (!arquivo) return;
    if (Date.now() - ultimoContinuar.current < CLIQUE_REPETIDO_MS) { ultimoContinuar.current = Date.now(); return; }
    setErro(""); setOcupado("gravando");
    const fd = new FormData();
    fd.append("arquivo", arquivo); fd.append("etapa", "confirmar"); fd.append("criar", JSON.stringify(criar()));
    if (leitura) fd.append("leitura", leitura);
    if (ligacoes) fd.append("ligacoes", JSON.stringify(ligacoes));
    if (conta) fd.append("conta", conta);
    anexarAjustes(fd, ajustes);
    try {
      const r = await fetch(API, { method: "POST", body: fd });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { setErro(d.erro ?? "Não foi possível importar. Tente de novo."); return; }
      setResultado(d); setEtapa("feito"); onImportado?.(d);
    } catch { setErro("Sem conexão. Veja nos arquivos importados se ela entrou antes de tentar de novo."); } finally { setOcupado(""); }
  }
  /** A planilha inteira, com o motivo nas linhas erradas: só com elas, a pessoa corrigiria e perderia as outras */
  async function baixarErros(erros: Pick<LinhaPreviaLancamento, "linha" | "erros" | "valores">[]) {
    setOcupado("baixando"); setErro("");
    try {
      const r = await fetch(`${API}/erros`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ erros: erros.map(({ linha, erros: e, valores }) => ({ linha, erros: e, valores })) }) });
      if (!r.ok) throw new Error();
      const url = URL.createObjectURL(await r.blob());
      const a = document.createElement("a");
      a.href = url; a.download = "erros-receitas-e-despesas.xlsx"; document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch { setErro("Não foi possível gerar a planilha de erros. Tente de novo."); } finally { setOcupado(""); }
  }
  function recomecar() {
    setEtapa("arquivo"); setArquivo(null); setPrevia(null); setLeitura(null); setConta(""); setMarcados(new Set()); setDigitados({}); setLigacoes(undefined); setLigar(null); setResultado(null); setErro(""); setAjustes({});
  }
  const alternar = (chaves: string[], v: boolean) => setMarcados((m) => { const n = new Set(m); for (const c of chaves) { if (v) n.add(c); else n.delete(c); } return n; });

  const avisoErro = erro && <p className="flex items-start gap-2 text-sm text-atrasado" role="alert"><AlertCircle className="w-4 h-4 mt-0.5 shrink-0" /> {erro}</p>;

  const lista = voltar ?? (resultado && listaDoResultado(resultado));
  if (etapa === "feito" && resultado && lista) return (
    <div className="flex-1 flex flex-col gap-5" data-importar-lancamentos="feito">
      <Resultado r={resultado} />
      {resultado.loteId && pode("configuracoes", "gerenciar") && (
        <DesfazerImportacao lote={{ id: resultado.loteId, entidade: LOTE_LANCAMENTOS, arquivo: arquivo?.name ?? "", criadoEm: new Date().toISOString() }} onDesfeito={(terminou) => { if (terminou) recomecar(); }} />
      )}
      {avisoErro}
      <RodapeJanela className="mt-auto flex-wrap">
        <Button type="button" variant="outline" onClick={onFechar} data-cancelar-janela="" data-acao="fechar-importacao">Fechar</Button>
        <Button type="button" variant="outline" onClick={recomecar} data-acao="recomecar">Importar outra</Button>
        <Link href={lista.href} className="btn-primary inline-flex items-center text-sm" data-acao={lista.acao}>{lista.rotulo}</Link>
      </RodapeJanela>
    </div>
  );

  const indice = etapas.indexOf(etapa as Exclude<Etapa, "feito">);
  const pendencia = etapa === "pessoas" && faltam ? faltam.pessoas.find((p) => marcados.has(`pes:${p.chave}`) && erroDaPessoa(p.tipo, p.nome ?? digitados[p.chave]?.nome, p.documento ?? digitados[p.chave]?.documento)) : undefined;
  return (
    <div className="flex-1 flex flex-col gap-5" data-importar-lancamentos={etapa}>
      <Passos etapas={etapas} atual={indice} />
      {etapa === "arquivo" && (
        <div className="space-y-5">
          <section className="space-y-3">
            <div>
              <h2 className="card-title">Uma planilha para tudo</h2>
              <p className="text-sm text-ink-muted mt-1">Entrada com valor positivo, saída com o sinal de menos.</p>
            </div>
            <MenuAcoes rotulo="Baixar modelo" largura="min-w-48" classeGatilho="btn-secondary inline-flex items-center gap-1.5 text-sm" dadosGatilho={{ "data-baixar-modelo": "" }}
              gatilho={<><Download className="w-4 h-4" /> Baixar modelo <ChevronDown className="w-3.5 h-3.5" /></>}>
              {(f) => (
                <>
                  <ItemMenu id="modelo-xlsx" icone={FileSpreadsheet} href={`${API}/modelo?formato=xlsx`} onClick={f}>Excel (.xlsx)</ItemMenu>
                  <ItemMenu id="modelo-csv" icone={FileSpreadsheet} href={`${API}/modelo?formato=csv`} onClick={f}>CSV</ItemMenu>
                </>
              )}
            </MenuAcoes>
          </section>
          <section className="rounded-card border border-dashed border-surface-border px-4 py-6 flex flex-col items-center gap-2 text-center"
            onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); if (!ocupado) escolher(e.dataTransfer.files?.[0]); }} data-solte-aqui>
            <input ref={inputRef} type="file" accept={ACEITA_PLANILHA} className="hidden" onChange={(e) => escolher(e.target.files?.[0])} data-campo="arquivo" />
            {arquivo
              ? <p className="flex items-center gap-1.5 text-sm font-medium text-ink min-w-0 max-w-full" /* largura-propria: diálogo: o nome do arquivo não passa da caixa */><FileSpreadsheet className="w-4 h-4 text-ink-muted shrink-0" /><span className="truncate" data-arquivo>{arquivo.name}</span></p>
              : <p className="text-sm text-ink">Arraste a planilha para cá ou escolha no aparelho.</p>}
            <Button type="button" variant="secondary" onClick={() => inputRef.current?.click()} disabled={!!ocupado}><Upload className="w-4 h-4" /> {arquivo ? "Trocar arquivo" : "Escolher arquivo"}</Button>
            <p className="text-xs text-ink-muted">Excel (.xlsx ou .xls) ou CSV, até 5 MB e 5.000 linhas.</p>
            {ocupado === "lendo" && <p className="flex items-center gap-1.5 text-sm text-ink-muted"><Loader2 className="w-4 h-4 animate-spin" /> Lendo a planilha…</p>}
          </section>
          {ligar && (
            <LigarColunas key={JSON.stringify(ligar.ligadas)} colunas={COLUNAS_LIDAS_LANCAMENTOS} ligar={ligar} ocupado={ocupado === "lendo"}
              fixos={ajustes.fixos ?? {}}
              onAplicar={(l, fixos) => { const aj = { ...ajustes, fixos }; setLigacoes(l); setAjustes(aj); void conferir({ ligacoes: l, inicio: true, ajustes: aj }); }} onCancelar={previa ? () => setLigar(null) : undefined} />
          )}
          {previa && !ligar && (
            <section className="space-y-3" data-lida>
              <label className="block text-sm text-ink">
                <span className="font-medium">O que há na planilha</span>
                <select value={previa.leitura} onChange={(e) => { const v = e.target.value as Leitura; setLeitura(v); void conferir({ leitura: v, inicio: true }); }} disabled={!!ocupado} className="input-base text-sm mt-1 sm:w-96" data-campo="leitura">
                  {LEITURAS.map((l) => <option key={l} value={l}>{ROTULO_LEITURA[l]}</option>)}
                </select>
              </label>
              <p className="text-sm text-ink" data-contagem-lida>{contagem(previa.linhas)}</p>
              {previa.colunasIgnoradas.length > 0 && <p className="text-xs text-ink-muted">Colunas não reconhecidas: {previa.colunasIgnoradas.join(", ")}</p>}
              <button type="button" onClick={() => setLigar(previa.colunas)} className="text-xs font-medium text-primary-700 hover:underline inline-flex items-center gap-1" data-acao="abrir-ligacao"><Link2 className="w-3.5 h-3.5" /> Conferir as colunas</button>
            </section>
          )}
        </div>
      )}
      {etapa === "cadastros" && previa && (
        <div className="space-y-6">
          {(["RECEITA", "DESPESA"] as const).map((t) => {
            const cs = previa.faltam.categorias.filter((c) => c.tipo === t);
            return cs.length > 0 && <Lista key={t} titulo={t === "RECEITA" ? "Categorias de receita novas" : "Categorias de despesa novas"} id={`categorias-${t.toLowerCase()}`} motivo={previa.semCriar.categorias}
              itens={cs.map((c) => ({ chave: `cat:${c.chave}`, nome: c.nome, linhas: c.linhas }))} marcados={marcados} alternar={alternar} />;
          })}
          {previa.faltam.centros.length > 0 && <Lista titulo="Centros de custo novos" id="centros" motivo={previa.semCriar.centros}
            itens={previa.faltam.centros.map((c) => ({ chave: `cen:${c.chave}`, nome: c.nome, linhas: c.linhas }))} marcados={marcados} alternar={alternar} />}
          <p className="text-xs text-ink-muted">O que ficar desmarcado não é criado, e as linhas que usam ficam com erro.</p>
        </div>
      )}
      {etapa === "pessoas" && previa && (
        <div className="space-y-6">
          {(["RECEITA", "DESPESA"] as const).map((t) => {
            const ps = previa.faltam.pessoas.filter((p) => p.tipo === t);
            return ps.length > 0 && <Lista key={t} titulo={t === "RECEITA" ? "Clientes novos" : "Fornecedores novos"} id={t === "RECEITA" ? "clientes" : "fornecedores"} motivo={t === "RECEITA" ? previa.semCriar.clientes : previa.semCriar.fornecedores}
              itens={ps.map((p) => ({ chave: `pes:${p.chave}`, nome: p.nome ?? digitados[p.chave]?.nome ?? "", linhas: p.linhas, pessoa: p }))} marcados={marcados} alternar={alternar}
              digitados={digitados} digitar={(chave, d) => setDigitados((x) => ({ ...x, [chave]: { ...(x[chave] ?? { nome: "", documento: "" }), ...d } }))} />;
          })}
          <p className="text-xs text-ink-muted">Cada um entra com o nome e o documento. Complete o resto na ficha.</p>
        </div>
      )}
      {etapa === "conferencia" && previa && <CompetenciaDaPlanilha ligar={previa.colunas} colunas={COLUNAS_LANCAMENTOS} linhas={previa.linhas} ocupado={!!ocupado} onTrocar={(l) => { setLigacoes(l); void conferir({ ligacoes: l }); }} />}
      {etapa === "conferencia" && previa && (
        <Conferencia p={previa} conta={conta} ocupado={!!ocupado} onConta={(v) => { setConta(v); void conferir({ conta: v }); }}
          ajustes={ajustes} onAjustes={(aj) => { setAjustes(aj); void conferir({ ajustes: aj }); }}
          onErros={() => baixarErros(previa.linhas)} baixando={ocupado === "baixando"} />
      )}
      {avisoErro}
      {pendencia && <p className="text-sm text-atrasado text-right" data-pendencia>{erroDaPessoa(pendencia.tipo, pendencia.nome ?? digitados[pendencia.chave]?.nome, pendencia.documento ?? digitados[pendencia.chave]?.documento)}</p>}
      <RodapeJanela className="mt-auto">
        <Button type="button" variant="outline" onClick={onFechar} disabled={ocupado === "gravando"} data-cancelar-janela="" data-acao="fechar-importacao">Fechar</Button>
        {indice > 0 && <Button type="button" variant="outline" onClick={() => { setErro(""); setEtapa(etapas[indice - 1]); }} disabled={!!ocupado} data-acao="voltar-etapa">Voltar</Button>}
        {etapa === "conferencia"
          ? <Button type="button" onClick={importar} disabled={!previa?.resumo.criar || previa.resumo.erros > 0 || ocupado === "lendo" || (previa.precisaDeConta && previa.contas.length > 0 && !conta)} loading={ocupado === "gravando"} data-acao="confirmar-importacao">Importar {previa?.resumo.criar ? plural(previa.resumo.criar, "lançamento", "lançamentos") : ""}</Button>
          : <Button type="button" onClick={continuar} disabled={!previa || !!ligar || !!pendencia} loading={ocupado === "lendo" && !!previa} data-acao="continuar">Continuar</Button>}
      </RodapeJanela>
    </div>
  );
}

const TITULOS = COLUNAS_LIDAS_LANCAMENTOS.map((c) => c.titulo);
const anexarAjustes = (fd: FormData, a: Ajustes) => { if (a.fixos || a.linhas) fd.append("ajustes", JSON.stringify(a)); };
const motivoSemCriar = (p: PreviaLancamentos, x: NovaPessoa) => (x.tipo === "RECEITA" ? p.semCriar.clientes : p.semCriar.fornecedores);
function contagem(linhas: LinhaPreviaLancamento[]) {
  const lidas = linhas.filter((l) => l.status !== "fora");
  const r = lidas.filter((l) => l.tipo === "RECEITA").length, d = lidas.length - r;
  return [r && plural(r, "receita", "receitas"), d && plural(d, "despesa", "despesas")].filter(Boolean).join(" e ") || "Nenhuma linha preenchida.";
}

function Passos({ etapas, atual }: { etapas: Exclude<Etapa, "feito">[]; atual: number }) {
  return (
    <>
      <p className="sm:hidden text-sm text-ink-muted" data-passo-celular>Passo {atual + 1} de {etapas.length}: <span className="font-medium text-ink">{TITULO[etapas[atual]]}</span></p>
      <ol className="hidden sm:flex flex-wrap items-center gap-x-6 gap-y-2" data-passos>
        {etapas.map((e, i) => (
          <li key={e} aria-current={i === atual ? "step" : undefined} data-passo={e} className={cn("flex items-center gap-2 text-sm", i === atual ? "font-semibold text-ink" : "text-ink-muted")}>
            <span className={cn("inline-flex h-6 w-6 items-center justify-center rounded-full border text-xs tabular-nums", i === atual ? "bg-primary-600 border-primary-600 text-white" : i < atual ? "border-primary-600 text-primary-700" : "border-surface-border")}>{i + 1}</span>
            {TITULO[e]}
          </li>
        ))}
      </ol>
    </>
  );
}

/** Uma lista do que não existe, com a caixa de cada um e a de todos; na pessoa, os campos que a planilha não trouxe */
function Lista({ titulo, id, motivo, itens, marcados, alternar, digitados, digitar }: {
  titulo: string; id: string; motivo: string | null; itens: { chave: string; nome: string; linhas: number; pessoa?: NovaPessoa }[];
  marcados: Set<string>; alternar: (chaves: string[], v: boolean) => void; digitados?: Digitados; digitar?: (chave: string, d: { nome?: string; documento?: string }) => void;
}) {
  const n = itens.filter((i) => marcados.has(i.chave)).length;
  return (
    <section className="space-y-2" data-novos={id}>
      <h2 className="card-title">{titulo}</h2>
      {motivo && <p className="text-sm text-atencao-texto" data-sem-criar>{motivo}</p>}
      <div className="rounded-card border border-surface-border divide-y divide-surface-border">
        <label className="flex items-center gap-3 bg-surface-alt px-4 py-2 text-xs font-medium text-ink-muted">
          <input type="checkbox" className="h-4 w-4 accent-primary-600" checked={n === itens.length} disabled={!!motivo} ref={(el) => { if (el) el.indeterminate = n > 0 && n < itens.length; }} onChange={(e) => alternar(itens.map((i) => i.chave), e.target.checked)} data-marcar-todos />
          <span>{n} de {itens.length} para criar</span>
        </label>
        {itens.map((i) => {
          const p = i.pessoa, d = p && digitados?.[p.chave];
          const marcado = marcados.has(i.chave);
          return (
            <div key={i.chave} className="flex items-start gap-3 px-4 py-2.5" data-novo={i.chave}>
              <input type="checkbox" className="h-4 w-4 mt-0.5 accent-primary-600" checked={marcado} disabled={!!motivo} onChange={(e) => alternar([i.chave], e.target.checked)} aria-label={`Criar ${i.nome || (p?.documento ? formatarDocumento(p.documento) : "este cadastro")}`} />
              <div className="min-w-0 flex-1 grid gap-2 sm:grid-cols-2 sm:items-center">
                {p && !p.nome
                  ? <input value={d?.nome ?? ""} onChange={(e) => { digitar!(p.chave, { nome: e.target.value }); alternar([i.chave], true); }} disabled={!!motivo} placeholder="Nome" aria-label="Nome" className="input-base text-sm" data-campo="nome-novo" />
                  : <span className="text-sm text-ink break-words">{i.nome}</span>}
                {p && (p.documento
                  ? <span className="text-sm text-ink-muted tabular-nums">{formatarDocumento(p.documento)}</span>
                  : <input value={d?.documento ?? ""} onChange={(e) => { digitar!(p.chave, { documento: e.target.value }); alternar([i.chave], true); }} disabled={!!motivo} inputMode="numeric"
                      placeholder={p.tipo === "RECEITA" ? "CNPJ ou CPF" : "CNPJ ou CPF (opcional)"} aria-label={`CNPJ ou CPF de ${i.nome}`} className="input-base text-sm" data-campo="documento-novo" />)}
              </div>
              <span className="text-xs text-ink-muted whitespace-nowrap pt-0.5 tabular-nums">{plural(i.linhas, "linha", "linhas")}</span>
            </div>
          );
        })}
      </div>
    </section>
  );
}

function Conferencia({ p, conta, ocupado, onConta, onErros, baixando, ajustes, onAjustes }: { ajustes: Ajustes; onAjustes: (a: Ajustes) => void; p: PreviaLancamentos; conta: string; ocupado: boolean; onConta: (v: string) => void; onErros: () => void; baixando: boolean }) {
  const [filtro, setFiltro] = useState<TipoLancamento | "todos" | "erro" | "fora" | "aviso">("todos");
  const vazio = (filtro === "erro" && !p.resumo.erros) || (filtro === "aviso" && !p.resumo.avisos);
  // Corrigida a última linha do filtro, a lista volta para todas
  useEffect(() => { if (vazio) setFiltro("todos"); }, [vazio]);
  const linhas = p.linhas.filter((l) => filtro === "todos" || (filtro === "erro" || filtro === "fora" ? l.status === filtro : filtro === "aviso" ? !!l.avisos?.length : l.status === "criar" && l.tipo === filtro));
  const abas = [["todos", `Todas (${p.resumo.total})`, p.resumo.total], ["RECEITA", `Receitas (${p.totais.RECEITA.quantidade})`, p.totais.RECEITA.quantidade], ["DESPESA", `Despesas (${p.totais.DESPESA.quantidade})`, p.totais.DESPESA.quantidade], ["erro", `Com erro (${p.resumo.erros})`, p.resumo.erros], ["aviso", `Com aviso (${p.resumo.avisos})`, p.resumo.avisos], ["fora", `De fora (${p.resumo.fora ?? 0})`, p.resumo.fora ?? 0]] as const;
  return (
    <div className="space-y-4">
      {p.precisaDeConta && (
        <label className="block text-sm text-ink">
          <span className="block font-medium">Conta financeira</span>
          <select value={conta} onChange={(e) => onConta(e.target.value)} disabled={ocupado} className="input-base text-sm mt-1 sm:w-96" data-campo="conta">
            <option value="" disabled>Escolha a conta</option>
            {p.contas.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
          </select>
          <span className="block text-xs text-ink-muted mt-1">Vale para a planilha inteira. A linha que traz a própria conta fica com a dela.</span>
        </label>
      )}
      <div className="grid gap-2 sm:grid-cols-3" data-totais>
        <Total rotulo="Receitas" t={p.totais.RECEITA} baixa="recebidas" dado="receitas" cls="text-success-700" />
        <Total rotulo="Despesas" t={p.totais.DESPESA} baixa="pagas" dado="despesas" cls="text-atrasado-texto" />
        <div className="rounded-lg border border-surface-border px-3 py-2" data-total="erro">
          <p className="text-xs text-ink-muted">Com erro</p>
          <p className="text-lg font-semibold tabular-nums text-ink">{plural(p.resumo.erros, "linha", "linhas")}</p>
          {p.resumo.erros > 0 && <button type="button" onClick={onErros} disabled={baixando} className="text-xs font-medium text-primary-700 hover:underline inline-flex items-center gap-1" data-acao="baixar-erros"><Download className="w-3.5 h-3.5" /> Planilha com os erros</button>}
        </div>
      </div>
      <AvisoLancarMesFechado meses={p.mesesFechados} />
      {p.semSaldo.map((b) => <p key={b.conta} className="text-sm text-atencao-texto" data-sem-saldo>{avisoSemSaldo(b)}</p>)}
      {p.resumo.erros > 0 && <p className="text-sm text-atrasado-texto" data-bloqueada>{textoErros(p.resumo.erros)}</p>}
      <ResumoAjustes ajustes={ajustes} ocupado={ocupado} onDesfazer={() => onAjustes({ fixos: ajustes.fixos })} />
      <section className="rounded-card border border-surface-border" data-previa>
        <div className="flex flex-wrap gap-2 px-4 py-3 border-b border-surface-border">
          {abas.filter(([, , n]) => n > 0).map(([k, r]) => (
            <button key={k} type="button" onClick={() => setFiltro(k)} aria-pressed={filtro === k} data-filtro={k} className={cn("px-3 py-1 rounded-full border text-xs font-medium", filtro === k ? "bg-ink text-white border-ink" : "bg-white text-ink-muted border-surface-border hover:text-ink")}>{r}</button>
          ))}
        </div>
        <ul className="divide-y divide-surface-border">
          {linhas.slice(0, 300).map((l) => (
            <li key={l.linha} className="px-4 py-2.5 flex items-start gap-3" data-linha-status={l.status}>
              <span className="text-xs text-ink-subtle tabular-nums w-14 shrink-0 pt-0.5">linha {l.linha}</span>
              <div className="min-w-0 flex-1">
                <p className="text-sm text-ink break-words">{l.rotulo || "(sem descrição)"}</p>
                {l.erros.map((e) => <p key={e} className={cn("text-xs break-words", l.status === "fora" ? "text-ink-muted" : "text-atrasado")}>{mensagemDaLinha(e, TITULOS)}</p>)}
                {l.avisos?.map((a) => <p key={a} className="text-xs text-atencao-texto break-words" data-linha-aviso>{a}</p>)}
                <CorrigirLinha l={l} colunas={COLUNAS_LIDAS_LANCAMENTOS} linhas={p.linhas} ocupado={ocupado} onCorrigir={(c) => onAjustes(comLinhas(ajustes, c))} />
              </div>
              <span className={cn("text-xs font-medium whitespace-nowrap", l.status === "erro" ? "text-atrasado" : l.status === "criar" && l.tipo === "RECEITA" ? "text-success-700" : "text-ink-muted")}>{l.status === "erro" ? "Erro" : l.status === "fora" ? "De fora" : l.tipo === "RECEITA" ? "Receita" : "Despesa"}</span>
            </li>
          ))}
        </ul>
        {linhas.length > 300 && <p className="px-4 py-2.5 text-xs text-ink-muted border-t border-surface-border">Aparecem as 300 primeiras de {linhas.length}. Todas entram.</p>}
      </section>
    </div>
  );
}
function Total({ rotulo, t, baixa, dado, cls }: { rotulo: string; t: PreviaLancamentos["totais"]["RECEITA"]; baixa: string; dado: string; cls: string }) {
  return (
    <div className="rounded-lg border border-surface-border px-3 py-2" data-total={dado}>
      <p className="text-xs text-ink-muted">{rotulo} ({t.quantidade})</p>
      <p className={cn("text-lg font-semibold tabular-nums", cls)}>{formatarMoeda(t.valor)}</p>
      {t.baixados > 0 && <p className="text-xs text-ink-muted">{t.baixados} já {baixa}</p>}
    </div>
  );
}

function lancadas(r: ResultadoLancamentos) {
  const partes = [r.receitas && plural(r.receitas, "receita", "receitas"), r.despesas && plural(r.despesas, "despesa", "despesas")].filter(Boolean);
  if (!partes.length) return "Nenhum lançamento entrou";
  return `${partes.join(" e ")} ${r.receitas + r.despesas === 1 ? "lançada" : "lançadas"}`;
}
function Resultado({ r }: { r: ResultadoLancamentos }) {
  const c = r.criados;
  const nascidos = [c.categorias && plural(c.categorias, "categoria", "categorias"), c.centros && plural(c.centros, "centro de custo", "centros de custo"), c.clientes && plural(c.clientes, "cliente", "clientes"), c.fornecedores && plural(c.fornecedores, "fornecedor", "fornecedores")].filter(Boolean);
  return (
    <section className="space-y-3" data-resultado>
      <p className="flex items-center gap-2 text-base font-semibold text-ink"><CheckCircle2 className="w-5 h-5 text-success-600" /> Importação concluída</p>
      <p className="text-sm text-ink" data-resumo-final>{lancadas(r)}{r.baixados > 0 && <>, {r.baixados} já {r.baixados === 1 ? "baixada" : "baixadas"}</>}.</p>
      {nascidos.length > 0 && <p className="text-sm text-ink-muted" data-nascidos>Criados junto: {nascidos.join(", ")}.</p>}
    </section>
  );
}
