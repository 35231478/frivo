"use client";

import Link from "next/link";
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { CampoCadastroForm, dinheiroParaForm, type GrupoFormProps } from "@/components/cadastros/cadastro-padrao";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PLANILHA, valorSemMoeda } from "@/lib/planilha";
import { toast } from "@/components/ui/avisos";
import { Dica } from "@/components/ui/dica";
import { ErroAoCarregar } from "@/components/ui/sem-dado";
import type { MaterialEfetivo } from "@/lib/estoque/composicao";
import { podeVerCustoDeCompra } from "@/lib/estoque/custo-acesso";
import { numeroDigitado } from "@/lib/forms/erros";
import type { ConfigPreco } from "@/lib/ia/orcamento/preco";
import { formarPreco, margemDoPreco, type FaltaDoPreco, type OndeFalta } from "@/lib/servicos/formacao-preco";
import { cn, formatarMoeda } from "@/lib/utils";

/**
 * Formação de preço no cadastro do serviço: tempo, equipe e visitas em cima; embaixo, a conta aberta (hora da equipe,
 * materiais inclusos, deslocamento, impostos e margem) e o preço sugerido. Acompanha o que está na tela, sem salvar.
 * O Valor de venda só muda quando a pessoa usa o preço sugerido. Sem ver custo de compra, só os três campos.
 */

/** O que a seção Materiais padrão tem na tela: o preço usa as mesmas linhas, mesmo antes de salvar */
export interface MateriaisNaTela { materiais: readonly MaterialEfetivo[]; custos: ReadonlyMap<string, number> | null; pronto: boolean; erro: boolean; recarregarCustos: () => void }
const Contexto = createContext<{ dados: MateriaisNaTela | null; publicar: (d: MateriaisNaTela | null) => void }>({ dados: null, publicar: () => {} });

export function MateriaisDoServico({ children }: { children: ReactNode }) {
  const [dados, publicar] = useState<MateriaisNaTela | null>(null);
  const valor = useMemo(() => ({ dados, publicar }), [dados]);
  return <Contexto.Provider value={valor}>{children}</Contexto.Provider>;
}

/** A seção Materiais padrão avisa o que tem; ao fechar o cadastro, limpa */
export function usePublicarMateriais(materiais: readonly MaterialEfetivo[], custos: ReadonlyMap<string, number> | null, pronto: boolean, erro: boolean, recarregarCustos: () => void) {
  const { publicar } = useContext(Contexto);
  useEffect(() => { publicar({ materiais, custos, pronto, erro, recarregarCustos }); }, [publicar, materiais, custos, pronto, erro, recarregarCustos]);
  useEffect(() => () => publicar(null), [publicar]);
}

const ROTA_CUSTOS = "/configuracoes/orcamento#formacao-de-preco";
const DICA = "Preço = custo ÷ (1 − margem − impostos). O Valor de venda só muda ao usar o preço sugerido e salvar.";
/** O título das colunas como nas listas do comercial: letra normal */
const TH = cn(PLANILHA.th, "text-xs normal-case tracking-normal py-1.5");
const TITULO_FALTA: Record<Exclude<OndeFalta, "PRODUTO">, string> = { SERVICO: "Neste serviço", EMPRESA: "Custos da empresa" };
const pct = (n: number) => `${n.toLocaleString("pt-BR", { maximumFractionDigits: 2 })}%`;
const ler = (t: string | undefined) => numeroDigitado(t ?? "") ?? null;

interface CustosDaEmpresa { config: ConfigPreco; equipe: { custoHora: number | null; pessoas: number } }

export function SecaoFormacaoPreco({ campos, valores, mudar, bloqueado }: GrupoFormProps) {
  const { pode } = usePermissoes();
  return (
    <div className="space-y-4" data-formacao-preco>
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-x-4 gap-y-3">
        {campos.map((c) => <CampoCadastroForm key={c.key} campo={c} valores={valores} mudar={mudar} bloqueado={bloqueado(c)} />)}
      </div>
      {podeVerCustoDeCompra(pode) && <ContaDoPreco valores={valores} mudar={mudar} />}
    </div>
  );
}

function ContaDoPreco({ valores, mudar }: Pick<GrupoFormProps, "valores" | "mudar">) {
  const { dados } = useContext(Contexto);
  const [empresa, setEmpresa] = useState<CustosDaEmpresa | null>(null);
  const [erro, setErro] = useState(false);
  const [negado, setNegado] = useState(false);
  const [tentativa, setTentativa] = useState(0);
  useEffect(() => {
    let vivo = true;
    fetch("/api/configuracoes/preco-custo", { cache: "no-store" })
      .then(async (r) => {
        const d = await r.json().catch(() => null);
        if (!vivo) return;
        if (r.status === 403) setNegado(true); else if (r.ok && d?.config) { setEmpresa(d); setErro(false); } else setErro(true);
      })
      .catch(() => { if (vivo) setErro(true); });
    return () => { vivo = false; };
  }, [tentativa]);

  // Os custos da empresa se informam em outra aba: ao voltar, a conta relê
  useEffect(() => {
    const voltou = () => { if (document.visibilityState === "visible") setTentativa((n) => n + 1); };
    document.addEventListener("visibilitychange", voltou);
    return () => document.removeEventListener("visibilitychange", voltou);
  }, []);

  if (negado || (dados?.pronto && !dados.custos)) return null;
  if (erro || dados?.erro) return <ErroAoCarregar compacto oque="os custos" onTentar={() => { setErro(false); setTentativa((n) => n + 1); dados?.recarregarCustos(); }} />;
  if (!empresa || !dados?.pronto) return <p className="text-sm text-ink-subtle">Carregando a conta do preço…</p>;

  const r = formarPreco({
    horas: ler(valores.horasPrevistas), pessoas: ler(valores.equipePessoas), visitas: ler(valores.visitasPrevistas),
    materiais: dados.materiais, custos: dados.custos!, config: empresa.config, custoHora: empresa.config.custoHora ?? empresa.equipe.custoHora,
  });
  const atual = ler(valores.valorPadrao);
  const margemAtual = margemDoPreco(atual, r.custo, empresa.config.impostosPct);
  const igual = r.preco != null && atual === r.preco;
  return (
    <div className="rounded-lg border border-surface-border bg-white" data-conta-preco data-preco-sugerido={r.preco ?? ""}>
      <table className={cn(PLANILHA.tabela, "max-sm:text-sm")}>
        <caption className="sr-only">Conta do preço de uma unidade do serviço</caption>
        <thead>
          <tr className="border-b border-ink/15 bg-surface-alt">
            <th scope="col" className={cn(TH, "px-3 text-left rounded-tl-lg sm:w-56")}>Composição</th>
            <th scope="col" className={cn(TH, "max-sm:hidden text-left")}>Conta</th>
            <th scope="col" className={cn(TH, "px-3 text-right rounded-tr-lg w-32")}>Valor (R$)</th>
          </tr>
        </thead>
        <tbody>
          {r.linhas.map((l) => <Linha key={l.chave} chave={l.chave} rotulo={l.rotulo} conta={l.conta} valor={l.valor} />)}
          <Linha chave="CUSTO" rotulo="Custo" conta="" valor={r.custo} forte />
          <Linha chave="IMPOSTOS" rotulo="Impostos" conta={empresa.config.impostosPct > 0 ? `${pct(empresa.config.impostosPct)} do preço` : "Não informados: fora do preço"} valor={r.impostos} />
          <Linha chave="MARGEM" rotulo="Margem" conta={empresa.config.margemPct > 0 ? `${pct(empresa.config.margemPct)} do preço` : "Falta a margem padrão"} valor={r.margem} />
        </tbody>
      </table>
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-surface-border bg-surface-page px-3 py-3 rounded-b-lg">
        <div className="min-w-0">
          <div className="flex items-center gap-1 text-sm text-ink-muted">Preço sugerido <Dica rotulo="Preço sugerido" texto={DICA} /></div>
          <div className="text-xl font-semibold tabular-nums text-ink" data-valor-sugerido>{r.preco != null ? formatarMoeda(r.preco) : "Em branco"}</div>
          {atual != null && atual > 0 && margemAtual != null && (
            <div className={cn("text-xs", margemAtual < 0 ? "text-atrasado-texto" : "text-ink-muted")} data-margem-atual>
              Valor de venda atual: {formatarMoeda(atual)}, margem de {pct(margemAtual)}
            </div>
          )}
        </div>
        {r.preco != null && (igual
          ? <span className="text-sm text-ok-texto" data-preco-igual>Igual ao Valor de venda</span>
          : <Button type="button" variant="outline" size="sm" onClick={() => mudar("valorPadrao", dinheiroParaForm(r.preco))} data-usar-preco>Usar preço sugerido</Button>)}
      </div>
      {r.faltas.length > 0 && <Faltas faltas={r.faltas} semCusto={r.semCusto} aoGravar={dados.recarregarCustos} />}
      {r.aParte > 0 && (
        <p className="border-t border-surface-linha px-3 py-2 text-xs text-ink-muted" data-fora-do-preco>
          {r.aParte === 1 ? "1 peça cobrada à parte fica fora." : `${r.aParte} peças cobradas à parte ficam fora.`}
        </p>
      )}
    </div>
  );
}

/** No computador, três colunas como nas listas (o "R$" fica no título); no celular a conta desce para baixo do nome */
function Linha({ chave, rotulo, conta, valor, forte }: { chave: string; rotulo: string; conta: string; valor: number | null; forte?: boolean }) {
  return (
    <tr className={PLANILHA.linha} data-linha-preco={chave}>
      <th scope="row" className={cn(PLANILHA.td, "px-3 py-2 text-left font-normal text-ink", forte && "font-semibold")}>
        {rotulo}
        {conta && <span className="sm:hidden block text-xs text-ink-muted">{conta}</span>}
      </th>
      <td className={cn(PLANILHA.td, "max-sm:hidden text-ink-muted")}>{conta}</td>
      <td className={cn(PLANILHA.td, PLANILHA.numero, "px-3 py-2 max-sm:align-top", forte && "font-semibold", valor == null && "text-ink-subtle")}>{valor != null ? valorSemMoeda(valor) : "—"}</td>
    </tr>
  );
}

/** O que falta para o preço sair, separado pelo lugar onde se resolve; o custo dos produtos se informa aqui mesmo */
function Faltas({ faltas, semCusto, aoGravar }: { faltas: FaltaDoPreco[]; semCusto: { id: string; nome: string; unidade: string }[]; aoGravar: () => void }) {
  const [aberto, setAberto] = useState(false);
  const { pode } = usePermissoes();
  const n = semCusto.length;
  return (
    <div className="border-t border-atencao/20 rounded-b-lg" data-faltas-preco={faltas.length}>
      <div className="bg-atencao-claro px-3 py-2 text-sm text-atencao-texto" role="status">
        <p className="font-medium">Falta para calcular o preço:</p>
        <ul className="mt-1 space-y-1">
          {(["SERVICO", "EMPRESA"] as const).map((onde) => {
            const itens = faltas.filter((f) => f.onde === onde);
            return itens.length > 0 && (
              <li key={onde} data-falta={onde}>
                {TITULO_FALTA[onde]}: {itens.map((i) => i.texto).join(", ")}.{" "}
                {onde === "EMPRESA" && <Link href={ROTA_CUSTOS} target="_blank" className="underline whitespace-nowrap">Informar custos da empresa</Link>}
              </li>
            );
          })}
          {n > 0 && (
            <li data-falta="PRODUTO">
              {n === 1 ? "Custo de 1 produto" : `Custo de ${n} produtos`}.{" "}
              {pode("configuracoes", "gerenciar") && (
                <button type="button" onClick={() => setAberto((v) => !v)} aria-expanded={aberto} className="underline whitespace-nowrap" data-abrir-custos>{aberto ? "Fechar custos" : "Informar custo dos produtos"}</button>
              )}
            </li>
          )}
        </ul>
      </div>
      {aberto && n > 0 && <CustoDosProdutos produtos={semCusto} aoGravar={aoGravar} />}
    </div>
  );
}

/** Grava o Custo informado no cadastro de cada produto: vale para todos os serviços que o usam */
function CustoDosProdutos({ produtos, aoGravar }: { produtos: { id: string; nome: string; unidade: string }[]; aoGravar: () => void }) {
  const [valores, setValores] = useState<Record<string, string>>({});
  const [erros, setErros] = useState<Record<string, string>>({});
  const [gravando, setGravando] = useState(false);
  const preenchidos = produtos.filter((p) => valores[p.id]?.trim());
  async function gravar() {
    const invalidos = Object.fromEntries(preenchidos.filter((p) => !((numeroDigitado(valores[p.id]) ?? 0) > 0)).map((p) => [p.id, "Informe um valor maior que zero."]));
    setErros(invalidos);
    if (Object.keys(invalidos).length) return;
    setGravando(true);
    const respostas = await Promise.all(preenchidos.map(async (p) => {
      try {
        const r = await fetch(`/api/cadastros/produtos/${p.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ custoInformado: valores[p.id] }) });
        const d = await r.json().catch(() => null);
        return [p.id, r.ok ? null : typeof d?.erro === "string" ? d.erro : "Não foi possível salvar. Tente de novo."] as const;
      } catch { return [p.id, "Sem conexão. Tente de novo."] as const; }
    }));
    setGravando(false);
    const falhas = respostas.filter(([, e]) => e);
    setErros(Object.fromEntries(falhas) as Record<string, string>);
    const ok = respostas.length - falhas.length;
    if (ok) { toast(ok === 1 ? "Custo de 1 produto salvo." : `Custo de ${ok} produtos salvo.`); aoGravar(); }
  }
  return (
    <div className="border-t border-surface-border" data-custos-produtos>
      <table className={cn(PLANILHA.tabela, "max-sm:text-sm")}>
        <caption className="sr-only">Custo dos produtos</caption>
        <thead>
          <tr className="border-b border-ink/15 bg-surface-alt">
            <th scope="col" className={cn(TH, "px-3 text-left")}>Produto</th>
            <th scope="col" className={cn(TH, "max-sm:hidden w-28 text-left")}>Unidade</th>
            <th scope="col" className={cn(TH, "px-3 w-36 text-right")}>Custo (R$)</th>
          </tr>
        </thead>
        <tbody>
          {produtos.map((p) => (
            <tr key={p.id} className={PLANILHA.linha} data-custo-produto={p.id}>
              <th scope="row" className={cn(PLANILHA.td, "px-3 text-left font-normal text-ink")}>
                <label htmlFor={`custo-${p.id}`}>{p.nome}</label>
                <span className="sm:hidden block text-xs text-ink-muted">por {p.unidade}</span>
                {erros[p.id] && <span role="alert" className="block text-xs text-atrasado-texto">{erros[p.id]}</span>}
              </th>
              <td className={cn(PLANILHA.td, "max-sm:hidden text-ink-muted")}>{p.unidade}</td>
              <td className={cn(PLANILHA.td, "px-3")}>
                <Input id={`custo-${p.id}`} inputMode="decimal" placeholder="0,00" className="sm:h-8 text-right tabular-nums" value={valores[p.id] ?? ""} disabled={gravando}
                  aria-invalid={!!erros[p.id]} onChange={(e) => setValores((v) => ({ ...v, [p.id]: e.target.value }))} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="flex justify-end px-3 py-3">
        <Button type="button" size="sm" loading={gravando} disabled={!preenchidos.length} onClick={() => void gravar()} data-salvar-custos>Salvar custos</Button>
      </div>
    </div>
  );
}
