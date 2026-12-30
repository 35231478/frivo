"use client";

import type { CodigoVisto } from "@/lib/produtos/codigo";
import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, Check, FileSpreadsheet, RotateCcw, UserRoundCog, X } from "lucide-react";
import { cn, formatarData, formatarMoeda } from "@/lib/utils";
import { formatarDelta, formatarQtd } from "@/lib/estoque/regras";
import { PASSOS_INVENTARIO, PASSOS_PLANILHA, ROTULO_SITUACAO_CONTAGEM, situacaoDoAjuste, type SituacaoContagem } from "@/lib/estoque/contagem";
import { Button } from "@/components/ui/button";
import { Dica } from "@/components/ui/dica";
import { ItemMenu } from "@/components/ui/menu-acoes";
import { OutrasAcoes, RodapeAcoes } from "@/components/ui/rodape-acoes";
import { Bloco, Campo } from "@/components/financeiro/detalhe/painel-detalhe";
import { PainelDaLista } from "@/components/listagem/painel-lista";
import { Stepper } from "@/components/ui/stepper";
import { StatusPill } from "@/components/ui/status-pill";
import { RodapeTelaCheia, useTelaCheia } from "@/components/ui/tela-cheia";
import { FaixaQuantidade } from "@/components/listagem/faixa-quantidade";
import { useAosPoucos } from "@/components/listagem/mostrar-mais";
import { confirmar, toast } from "@/components/ui/avisos";
import { JanelaCancelar, JanelaTrocarQuemConta } from "@/components/estoque/contagem/acoes-contagem";
import { PrimeiraVez } from "@/components/ui/sem-dado";

interface Linha {
  id: string; nome: string; codigo: CodigoVisto; unidade: string; quantidade: number | null; saldoSistema: number | null;
  diferenca: number | null; valor: number | null; situacao: "PENDENTE" | "RECONTAR" | "APROVADO"; incluido: boolean; recontagens: number;
  aprovadoEm: string | null; aprovadoPor?: string | null;
  /** Almoxarifado com o estoque do veículo ligado: empresa − veículos = o que se espera achar */
  conta?: { empresa: number; veiculos: number; locais?: number; porVeiculo: { placa: string; quantidade: number }[] } | null;
}
interface Dados {
  nome?: string; dataInventario?: string; comAprovacao?: boolean;
  descontaVeiculos?: boolean; veiculosSemContagem?: string[];
  id: string; numero: string; planilha?: boolean; local: string; categoria: string | null; responsavelId: string; responsavel: string; situacao: SituacaoContagem; observacao: string | null;
  criadoEm: string; concluidaEm: string | null; aprovadaEm: string | null; canceladaEm: string | null; cancelamentoMotivo: string | null;
  abertaPor: string | null; aprovadaPor: string | null; canceladaPor: string | null;
  resumo: { contados: number; naoContados: number; iguais: number; sobras: number; faltas: number; semCusto: number; valorSobra: number; valorFalta: number; valorLiquido: number };
  linhas: Linha[];
}

type Vista = "todos" | "diferencas" | "naoContados";
const GRADE = "lg:grid lg:grid-cols-[1.25rem_minmax(0,1fr)_9rem_9rem_8rem_8rem_8rem] lg:gap-3 lg:items-center";
const CELULA = "tabular-nums lg:text-right";
const comDiferenca = (l: Linha) => l.diferenca != null && l.diferenca !== 0;
const q1 = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;

/**
 * O RESUMO do inventário (a última etapa): todos os produtos, com a quantidade inicial, a inventariada e o ajuste, com o
 * valor pelo custo médio (CT-3). Quem conta e aprova conclui daqui. Com a aprovação de outra pessoa ligada: aprovar
 * tudo, aprovar ou recontar os marcados.
 */
export function Conferencia({ dados, souQuemConta, pessoas = [] }: { dados: Dados; souQuemConta: boolean; pessoas?: { id: string; nome: string }[] }) {
  const router = useRouter();
  const tela = useTelaCheia();
  const [marcados, setMarcados] = useState<Set<string>>(new Set());
  const [enviando, setEnviando] = useState(false);
  const r = dados.resumo;
  const emConferencia = dados.situacao === "CONFERENCIA";
  const aberta = dados.situacao === "ABERTA";
  const linhas = dados.linhas;
  const pendentes = linhas.filter((l) => comDiferenca(l) && l.situacao === "PENDENTE");
  const partes = { todos: linhas, diferencas: linhas.filter(comDiferenca), naoContados: linhas.filter((l) => l.quantidade == null) };
  const [vista, setVista] = useState<Vista>("todos");
  const daVista = useMemo(() => (vista === "todos" ? linhas : linhas.filter(vista === "diferencas" ? comDiferenca : (l) => l.quantidade == null)), [linhas, vista]);
  const { visiveis, rodape } = useAosPoucos(daVista, vista);
  /** Marca quem decide depois: a diferença a aprovar ou o não contado a recontar */
  const podeMarcar = (l: Linha) => emConferencia && (comDiferenca(l) ? l.situacao === "PENDENTE" : l.quantidade == null && !dados.planilha);
  const marcar = (id: string) => setMarcados((m) => { const n = new Set(m); if (n.has(id)) n.delete(id); else n.add(id); return n; });

  async function decidir(corpo: { aprovar?: "todos" | string[]; recontar?: string[] }, pergunta: string) {
    if (!(await confirmar({ mensagem: pergunta, confirmarTexto: "Confirmar" }))) return;
    setEnviando(true);
    try {
      const res = await fetch(`/api/estoque/contagens/${dados.id}/decidir`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) { toast(j.erro ?? "Não foi possível concluir. Tente de novo.", "erro"); return; }
      toast(j.situacao === "APROVADA" ? "Inventário concluído. Saldo ajustado." : j.situacao === "ABERTA" ? "Recontagem pedida." : `${j.aprovados} ${j.aprovados === 1 ? "item aprovado" : "itens aprovados"}.`);
      setMarcados(new Set());
      router.refresh();
    } catch { toast("Sem conexão. Tente de novo.", "erro"); } finally { setEnviando(false); }
  }


  /** Quem contou conclui daqui; sem a aprovação de outra pessoa, o saldo é ajustado na hora */
  async function concluir() {
    const fora = r.naoContados ? `${q1(r.naoContados, "produto não contado fica", "produtos não contados ficam")} fora do ajuste. ` : "";
    if (!(await confirmar({ titulo: "Concluir o inventário?", mensagem: `${fora}${dados.comAprovacao ? "Concluir?" : "Concluir e ajustar o saldo?"}`, confirmarTexto: "Concluir" }))) return;
    setEnviando(true);
    try {
      const res = await fetch(`/api/estoque/contagens/${dados.id}/concluir`, { method: "POST" });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) { toast(j.erro ?? "Não foi possível concluir. Tente de novo.", "erro"); return; }
      toast(j.situacao === "CONFERENCIA" ? "Inventário concluído. Aguarda a aprovação." : "Inventário concluído. Saldo ajustado.");
      router.refresh();
    } catch { toast("Sem conexão. Tente de novo.", "erro"); } finally { setEnviando(false); }
  }

  const sel = [...marcados];
  const concluirAgora = emConferencia && !dados.comAprovacao;
  const marcadasSaoDiferencas = sel.every((id) => pendentes.some((p) => p.id === id));
  const verbo = concluirAgora ? "Concluir e ajustar" : "Aprovar";
  const aprovarTudo = () => decidir({ aprovar: "todos" }, pendentes.length
    ? `${verbo} ${q1(pendentes.length, "diferença", "diferenças")}? O saldo é ajustado.`
    : "Concluir sem ajuste? Não há diferença a lançar.");
  const [janela, setJanela] = useState<"cancelar" | "trocar" | null>(null);
  const botoes = () => (
    <>
      <OutrasAcoes>
        {(fechar) => (
          <>
            <ItemMenu id="exportar" icone={FileSpreadsheet} href={`/api/estoque/contagens/${dados.id}/exportar`} download onClick={fechar} dados={{ "data-exportar-resumo": "" }}>Exportar planilha</ItemMenu>
            {aberta && <ItemMenu id="trocar" icone={UserRoundCog} onClick={() => { fechar(); setJanela("trocar"); }} dados={{ "data-trocar-quem-conta": dados.id }}>Trocar quem conta</ItemMenu>}
            {(aberta || emConferencia) && <ItemMenu id="cancelar" icone={X} onClick={() => { fechar(); setJanela("cancelar"); }} dados={{ "data-cancelar": dados.id }}>Cancelar inventário</ItemMenu>}
          </>
        )}
      </OutrasAcoes>
      {aberta && souQuemConta && <Button type="button" variant="secondary" onClick={() => router.replace(`/estoque/contagens/${dados.id}/contar`)} data-voltar-quantidades><ArrowLeft className="w-4 h-4" aria-hidden /> Quantidades</Button>}
      {aberta && souQuemConta && <Button type="button" loading={enviando} disabled={!r.contados} onClick={() => void concluir()} data-concluir><Check className="w-4 h-4" aria-hidden /> Concluir inventário</Button>}
      {emConferencia && sel.length > 0 && !dados.planilha && <Button type="button" variant="secondary" disabled={enviando} onClick={() => decidir({ recontar: sel }, `Pedir recontagem de ${q1(sel.length, "item", "itens")}?`)} data-recontar><RotateCcw className="w-4 h-4" aria-hidden /> Recontar ({sel.length})</Button>}
      {emConferencia && sel.length > 0 && marcadasSaoDiferencas && <Button type="button" disabled={enviando} onClick={() => decidir({ aprovar: sel }, `Aprovar ${q1(sel.length, "diferença", "diferenças")}? O saldo é ajustado.`)} data-aprovar-marcados><Check className="w-4 h-4" aria-hidden /> Aprovar ({sel.length})</Button>}
      {emConferencia && sel.length === 0 && <Button type="button" loading={enviando} onClick={() => void aprovarTudo()} data-aprovar-tudo><Check className="w-4 h-4" aria-hidden /> {concluirAgora ? "Concluir inventário" : "Aprovar tudo"}</Button>}
    </>
  );
  return (
    <div className="space-y-4 pb-4" data-conferencia data-situacao={dados.situacao}>
      {!tela && <Link href="/estoque/contagens" className="inline-flex items-center gap-1 text-sm text-ink-muted hover:text-ink"><ArrowLeft className="w-4 h-4" /> Inventários</Link>}
      {(aberta || emConferencia) && <Stepper passos={dados.planilha ? PASSOS_PLANILHA : PASSOS_INVENTARIO} atual={dados.planilha ? 2 : aberta && !r.contados ? 2 : 3} rotulo="Etapas do inventário" className="max-w-xl" />}
      {!tela && <h1 className="page-title">{dados.nome ?? dados.numero}</h1>}
      <Bloco titulo="Informações do inventário">
        <dl className="grid grid-cols-2 lg:grid-cols-4 gap-x-6 gap-y-4" data-dados-inventario>
          <Campo rotulo="Situação"><StatusPill tom={dados.situacao === "APROVADA" ? "ok" : dados.situacao === "CANCELADA" ? "previsto" : aberta ? "atencao" : "acento"} tamanho="sm">{ROTULO_SITUACAO_CONTAGEM[dados.situacao]}</StatusPill></Campo>
          <Campo rotulo="Número">{dados.numero}</Campo>
          <Campo rotulo="Local">{dados.local}{dados.categoria ? ` · ${dados.categoria}` : ""}</Campo>
          <Campo rotulo="Data do inventário">{dados.dataInventario ? formatarData(dados.dataInventario) : "—"}</Campo>
          <Campo rotulo={dados.planilha ? "Importado por planilha" : "Quem conta"}>{dados.responsavel}</Campo>
          {dados.abertaPor && <Campo rotulo="Criado por">{dados.abertaPor} em {formatarData(dados.criadoEm)}</Campo>}
          {dados.aprovadaEm && <Campo rotulo="Concluído por">{dados.aprovadaPor ?? "—"} em {formatarData(dados.aprovadaEm, "dd/MM/yyyy HH:mm")}</Campo>}
          {dados.observacao && <Campo rotulo="Observação" className="col-span-2">{dados.observacao}</Campo>}
        </dl>
        {dados.canceladaEm && <p className="text-sm text-atrasado-texto" data-cancelada>Cancelado por {dados.canceladaPor ?? "—"} em {formatarData(dados.canceladaEm)}: {dados.cancelamentoMotivo}</p>}
      </Bloco>

      {aberta && !souQuemConta && <p className="rounded-card bg-atencao-claro text-atencao-texto px-3 py-2 text-sm" data-contando>Em contagem por {dados.responsavel}. O resumo fecha quando o inventário for concluído.</p>}

      <div id="resumo" className="scroll-mt-20 grid grid-cols-2 sm:grid-cols-4 rounded-card border border-surface-border bg-surface-border gap-px overflow-hidden" data-resumo>
        <Numero rotulo="Contados" valor={`${r.contados}`} detalhe={r.naoContados ? `${r.naoContados} ${r.naoContados === 1 ? "não contado" : "não contados"}` : undefined} />
        <Numero rotulo="Sem diferença" valor={`${r.iguais}`} />
        <Numero rotulo="Sobras" valor={`${r.sobras}`} detalhe={formatarMoeda(r.valorSobra)} tom="ok" />
        <Numero rotulo="Faltas" valor={`${r.faltas}`} detalhe={formatarMoeda(r.valorFalta)} tom="atrasado" />
      </div>
      {(r.sobras + r.faltas > 0) && (
        <p className="text-sm text-ink" data-liquido>Diferença líquida pelo custo médio: <strong className={cn(r.valorLiquido < 0 ? "text-atrasado" : "text-ok-texto")}>{formatarMoeda(r.valorLiquido)}</strong>{r.semCusto ? <span className="text-ink-muted"> · {r.semCusto} sem custo</span> : null}</p>
      )}

      {dados.descontaVeiculos && (
        <p className="flex items-center gap-1 text-sm text-ink-muted" data-desconta-veiculos>
          Esperado em {dados.local}: saldo da empresa menos o que está nos veículos e nos outros locais.
          <Dica rotulo={`Esperado em ${dados.local}`} texto="O saldo de cada veículo parte do último inventário concluído dele, mais o carregado e menos o usado em campo. Vale o saldo da hora em que o produto foi contado." />
        </p>
      )}
      {!!dados.veiculosSemContagem?.length && (
        <p className="rounded-card bg-atencao-claro text-atencao-texto px-3 py-2 text-sm" data-veiculos-sem-contagem>
          Sem inventário concluído: {dados.veiculosSemContagem.join(", ")}. O desconto usa só o que foi carregado e usado. Contar o veículo antes de concluir.
        </p>
      )}

      <PainelDaLista>
      <FaixaQuantidade rotuloAcessivel="Produtos do inventário" ativa={vista} onEscolher={(id) => setVista(id === vista ? "todos" : id as Vista)}
        partes={[
          { id: "todos", rotulo: "Todos", cor: "text-acento", q: partes.todos.length },
          { id: "diferencas", rotulo: "Com diferença", cor: "text-atrasado-texto", q: partes.diferencas.length },
          { id: "naoContados", rotulo: "Não contados", cor: "text-atencao-texto", q: partes.naoContados.length },
        ]} />
      <div className="card overflow-hidden" role="table" aria-label="Produtos do inventário" data-produtos-resumo>
        <div role="row" className={cn("hidden px-4 py-2 border-b border-surface-border bg-surface-alt text-xs font-semibold text-ink-muted", GRADE)}>
          <span role="columnheader" aria-label="Marcar" /><span role="columnheader">Produto</span>
          {["Quantidade inicial", "Inventariada", "Ajuste", "Valor"].map((t) => <span key={t} role="columnheader" className="text-right">{t}</span>)}
          <span role="columnheader">Situação</span>
        </div>
        {visiveis.map((l) => (
          <div role="row" key={l.id} className={cn("px-4 py-2.5 border-b border-surface-border last:border-0 text-sm flex flex-wrap gap-x-4 gap-y-1", GRADE)} data-linha={l.id} data-situacao-item={l.situacao}
            {...(comDiferenca(l) && { "data-diferenca": l.id })}>
            <span role="cell" className="w-5">{podeMarcar(l) && <input type="checkbox" checked={marcados.has(l.id)} onChange={() => marcar(l.id)} aria-label={`Marcar ${l.nome}`} className="w-5 h-5" />}</span>
            <div role="cell" className="min-w-0 flex-1 basis-[calc(100%-2.25rem)] lg:basis-auto">
              <p className="font-medium text-ink truncate" title={l.nome}>{l.codigo ? <span className="text-ink-muted font-normal">{l.codigo} · </span> : null}{l.nome}{l.incluido && <span className="text-xs text-ink-muted font-normal"> · incluído</span>}</p>
              {l.conta && <p className="text-xs text-ink-muted" data-conta>Empresa {formatarQtd(l.conta.empresa)}{l.conta.veiculos || !l.conta.locais ? <> − veículos {formatarQtd(l.conta.veiculos)}</> : null}{l.conta.locais ? <> − outros locais {formatarQtd(l.conta.locais)}</> : null} = almoxarifado {formatarQtd(l.saldoSistema ?? 0)}</p>}
              {!!l.conta?.porVeiculo.length && <p className="text-xs text-ink-muted" data-por-veiculo>Nos veículos: {l.conta.porVeiculo.map((v) => `${v.placa} ${formatarQtd(v.quantidade)}`).join(" · ")}</p>}
              {!!l.recontagens && <p className="text-xs text-ink-muted">Recontado {l.recontagens}×</p>}
            </div>
            <Celula rotulo="Inicial" valor={l.quantidade == null ? "—" : `${formatarQtd(l.saldoSistema ?? 0)} ${l.unidade}`} dado="inicial" />
            <Celula rotulo="Inventariada" valor={l.quantidade == null ? "—" : `${formatarQtd(l.quantidade)} ${l.unidade}`} dado="inventariada" />
            <Celula rotulo="Ajuste" valor={l.diferenca == null ? "—" : l.diferenca === 0 ? "0" : formatarDelta(l.diferenca)} dado="ajuste" className={cn("font-semibold", comDiferenca(l) && ((l.diferenca ?? 0) < 0 ? "text-atrasado" : "text-ok-texto"))} />
            <Celula rotulo="Valor" valor={l.diferenca == null ? "—" : l.valor == null ? "sem custo" : formatarMoeda(l.valor)} dado="valor" />
            <span role="cell" className="text-xs text-ink-muted" title={l.aprovadoEm ? `${l.aprovadoPor ?? "—"} em ${formatarData(l.aprovadoEm, "dd/MM/yyyy HH:mm")}` : undefined} data-situacao-ajuste>{situacaoDoAjuste(l)}</span>
          </div>
        ))}
        {!visiveis.length && <PrimeiraVez frase={vista === "diferencas" ? "Nenhuma diferença." : "Nenhum produto nesta aba."} data-vazio />}
        {rodape}
      </div>
      </PainelDaLista>

      <RodapeTelaCheia fora={<div className="flex flex-wrap gap-2 justify-end">{botoes()}</div>}><RodapeAcoes>{botoes()}</RodapeAcoes></RodapeTelaCheia>
      {janela === "cancelar" && <JanelaCancelar id={dados.id} numero={dados.numero} onFechar={() => setJanela(null)} />}
      {janela === "trocar" && <JanelaTrocarQuemConta id={dados.id} numero={dados.numero} responsavelId={dados.responsavelId} pessoas={pessoas} onFechar={() => setJanela(null)} />}
    </div>
  );
}

function Numero({ rotulo, valor, detalhe, tom }: { rotulo: string; valor: string; detalhe?: string; tom?: "ok" | "atrasado" }) {
  return (
    <div className="bg-white px-3 py-2 text-center">
      <p className="text-xs text-ink-muted">{rotulo}</p>
      <p className={cn("text-lg font-semibold tabular-nums", tom === "ok" && "text-ok-texto", tom === "atrasado" && "text-atrasado")}>{valor}</p>
      {detalhe && <p className="text-xs text-ink-muted tabular-nums">{detalhe}</p>}
    </div>
  );
}

function Celula({ rotulo, valor, dado, className }: { rotulo: string; valor: string; dado: string; className?: string }) {
  return <span role="cell" className={cn(CELULA, className)} data-celula={dado}><span className="lg:hidden text-xs text-ink-muted font-normal">{rotulo} </span>{valor}</span>;
}
