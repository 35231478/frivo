"use client";

import { Fragment, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertTriangle, Check, ChevronDown, FileSpreadsheet } from "lucide-react";
import { cn, formatarData, formatarDataHora, formatarMoeda } from "@/lib/utils";
import { Dica } from "@/components/ui/dica";
import { InputDinheiro } from "@/components/ui/input-dinheiro";
import { InputNumero } from "@/components/ui/input-numero";
import { toast } from "@/components/ui/avisos";
import { nomePlanilha } from "@/components/implantacao/importacoes-lotes";
import { resumo, type ContaIgual, type GrupoItem, type ItemFixo, type Situacao, type TipoItem } from "@/lib/conferencia-mudanca/regras";
import type { ArquivoImportado, Conferencia, LinhaConferencia, MesConferencia } from "@/lib/conferencia-mudanca/servidor";

const GRUPOS: GrupoItem[] = ["Cadastros", "Dinheiro", "Saldo das contas"];
const mostrar = (v: number, tipo: TipoItem) => (tipo === "valor" ? formatarMoeda(v) : v.toLocaleString("pt-BR"));
const plural = (n: number, um: string, varios: string) => `${n.toLocaleString("pt-BR")} ${n === 1 ? um : varios}`;

/**
 * Conferência da mudança: o total do sistema anterior, digitado por quem confere, ao lado do total do Frivo. A diferença
 * aparece na linha e "Onde procurar" abre o que explica: o mês, a conta repetida, o que ficou fora e o arquivo importado.
 */
export function ConferenciaMudancaClient({ linhas, arquivos, guarda, planilhas }: Conferencia & { planilhas: Partial<Record<ItemFixo, string[]>> }) {
  const r = resumo(linhas);
  const [abertas, setAbertas] = useState<ReadonlySet<string>>(new Set());
  const alternar = (id: string) => setAbertas((s) => { const n = new Set(s); if (!n.delete(id)) n.add(id); return n; });
  return (
    <div className="space-y-5" data-conferencia-mudanca>
      {!guarda && (
        <p role="alert" className="rounded-card border border-atencao/30 bg-atencao-claro px-4 py-3 text-sm text-atencao-texto" data-sem-tabela>
          Os totais do sistema anterior ainda não ficam salvos. Atualização do banco de dados pendente.
        </p>
      )}
      <dl className="grid grid-cols-3 rounded-card border border-surface-border bg-white divide-x divide-surface-border" data-resumo-conferencia>
        {([["Conferem", r.conferem, "text-ok-texto"], ["Com diferença", r.comDiferenca, r.comDiferenca ? "text-atrasado" : "text-ink"], ["A informar", r.aInformar, "text-ink"]] as const).map(([nome, n, cor]) => (
          <div key={nome} className="px-3 py-3 sm:px-4">
            <dt className="text-xs text-ink-muted">{nome}</dt>
            <dd className={cn("text-xl font-bold tabular-nums", cor)}>{n}</dd>
          </div>
        ))}
      </dl>
      {GRUPOS.map((g) => {
        const doGrupo = linhas.filter((l) => l.grupo === g);
        if (!doGrupo.length) return null;
        return (
          <section key={g} data-grupo-conferencia={g}>
            <h2 className="text-sm font-semibold text-ink mb-2">{g}</h2>
            <div className="bg-white rounded-card border border-surface-border divide-y divide-surface-linha">
              <div className="hidden sm:grid grid-cols-[minmax(0,1.3fr)_11rem_minmax(0,1fr)_minmax(0,1.1fr)_2.5rem] gap-3 px-4 py-2 text-xs font-medium text-ink-muted" aria-hidden>
                <span>Dado</span><span className="text-right">Sistema anterior</span><span className="text-right">Frivo</span><span className="text-right">Diferença</span><span />
              </div>
              {doGrupo.map((l) => (
                <Linha key={l.item} l={l} aberta={abertas.has(l.item)} aoAlternar={() => alternar(l.item)} guarda={guarda}
                  arquivos={arquivos.filter((a) => (planilhas[l.item as ItemFixo] ?? []).includes(a.entidade)).slice(0, 5)} />
              ))}
            </div>
          </section>
        );
      })}
    </div>
  );
}

function Linha({ l, aberta, aoAlternar, arquivos, guarda }: { l: LinhaConferencia; aberta: boolean; aoAlternar: () => void; arquivos: ArquivoImportado[]; guarda: boolean }) {
  const temOnde = l.fora.length + l.meses.length + l.repetidas.length + l.mesmoValor.length + arquivos.length > 0 || !!l.href;
  const painel = `onde-${l.item.replace(/[^\w-]/g, "-")}`;
  return (
    <div data-linha-conferencia={l.item} data-situacao={l.situacao}>
      <div className="grid grid-cols-2 sm:grid-cols-[minmax(0,1.3fr)_11rem_minmax(0,1fr)_minmax(0,1.1fr)_2.5rem] items-center gap-x-3 gap-y-2 px-4 py-3">
        <div className="col-span-2 sm:col-span-1 min-w-0">
          <p className="text-sm font-medium text-ink">{l.rotulo}</p>
          {l.informadoEm && <p className="text-xs text-ink-muted" data-informado-por>Informado {l.informadoPor ? `por ${l.informadoPor} ` : ""}em {formatarDataHora(l.informadoEm)}</p>}
        </div>
        <CampoAnterior item={l.item} rotulo={l.rotulo} tipo={l.tipo} valor={l.anterior} guarda={guarda} />
        <div className="text-right">
          <p className="sm:hidden text-xs text-ink-muted">Frivo</p>
          <p className="text-sm font-semibold text-ink tabular-nums" data-frivo>{l.frivo === null ? "Falta o saldo inicial" : mostrar(l.frivo, l.tipo)}</p>
          {l.quantidade !== undefined && <p className="text-xs text-ink-muted tabular-nums">{plural(l.quantidade, l.item === "mensalidades" ? "contrato" : "conta", l.item === "mensalidades" ? "contratos" : "contas")}</p>}
        </div>
        <Diferenca situacao={l.situacao} diferenca={l.diferenca} tipo={l.tipo} />
        {temOnde && (
          <button type="button" onClick={aoAlternar} aria-expanded={aberta} aria-controls={painel} data-onde-procurar={l.item}
            className="justify-self-end inline-flex items-center justify-center gap-1 rounded-lg px-1 py-1 text-sm font-medium text-primary-700 hover:bg-surface-alt min-h-[36px]">
            <span className="sm:sr-only">Onde procurar</span>
            <ChevronDown className={cn("w-4 h-4 transition-transform", aberta && "rotate-180")} aria-hidden />
          </button>
        )}
      </div>
      {aberta && <OndeProcurar id={painel} l={l} arquivos={arquivos} guarda={guarda} />}
    </div>
  );
}

/** O total do sistema anterior: grava ao sair do campo. Vazio apaga o que estava informado */
function CampoAnterior({ item, rotulo, tipo, valor, guarda, compacto }: { item: string; rotulo: string; tipo: TipoItem; valor: number | null; guarda: boolean; compacto?: boolean }) {
  const router = useRouter();
  const [v, setV] = useState(valor);
  const [salvo, setSalvo] = useState(valor);
  const [salvando, setSalvando] = useState(false);
  async function salvar() {
    if (v === salvo || salvando) return;
    setSalvando(true);
    try {
      const r = await fetch("/api/implantacao/conferencia", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ item, valor: v }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { toast(d.erro ?? "Não foi possível salvar. Tente de novo.", "erro"); return; }
      setSalvo(v);
      router.refresh();
    } catch {
      toast("Sem conexão. Tente de novo.", "erro");
    } finally {
      setSalvando(false);
    }
  }
  const props = { valor: v, onChange: setV, onBlur: () => void salvar(), disabled: !guarda, "aria-label": `${rotulo} no sistema anterior`, onKeyDown: (e: React.KeyboardEvent<HTMLInputElement>) => { if (e.key === "Enter") e.currentTarget.blur(); } };
  return (
    <div data-campo-anterior={item}>
      {!compacto && <p className="sm:hidden text-xs text-ink-muted mb-1">Sistema anterior</p>}
      {tipo === "valor" ? <InputDinheiro {...props} /> : <InputNumero {...props} className="text-right tabular-nums" />}
    </div>
  );
}

function Diferenca({ situacao, diferenca, tipo }: { situacao: Situacao; diferenca: number | null; tipo: TipoItem }) {
  if (situacao === "informar" || diferenca === null) return <p className="text-sm text-ink-subtle sm:text-right" data-diferenca>A informar</p>;
  if (situacao === "confere") return <p className="text-sm font-medium text-ok-texto inline-flex items-center gap-1 sm:justify-self-end" data-diferenca><Check className="w-4 h-4" aria-hidden /> Confere</p>;
  return (
    <p className="text-sm font-semibold text-atrasado tabular-nums inline-flex items-center gap-1 sm:justify-self-end" data-diferenca>
      <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden /> {situacao === "falta" ? "Falta" : "Sobra"} {mostrar(Math.abs(diferenca), tipo)}
    </p>
  );
}

const Titulo = ({ children, dica }: { children: string; dica?: string }) => (
  <h3 className="text-xs font-semibold text-ink-muted flex items-center gap-1">{children}{dica && <Dica rotulo={children} texto={dica} />}</h3>
);

function OndeProcurar({ id, l, arquivos, guarda }: { id: string; l: LinhaConferencia; arquivos: ArquivoImportado[]; guarda: boolean }) {
  return (
    <div id={id} className="border-t border-surface-linha bg-surface-page px-4 py-4 space-y-4" data-painel-onde={l.item}>
      {l.mesmoValor.length > 0 && <Contas titulo="Contas com o valor exato da diferença" contas={l.mesmoValor} base={l.href} dados="mesmo-valor" />}
      {l.repetidas.length > 0 && <Contas titulo="Possíveis repetidas" dica="Mesma pessoa, mesmo valor e mesmo vencimento de outra conta em aberto." contas={l.repetidas} base={l.href} dados="repetidas" />}
      {l.meses.length > 0 && (
        <section className="space-y-2" data-meses-conferencia>
          <Titulo dica="Informe o total de cada mês no sistema anterior. O mês com diferença mostra onde está o que falta.">Por mês de vencimento</Titulo>
          <ul className="rounded-card border border-surface-border bg-white divide-y divide-surface-linha">
            {l.meses.map((m) => <Mes key={m.item} m={m} rotulo={l.rotulo} guarda={guarda} />)}
          </ul>
        </section>
      )}
      {l.fora.length > 0 && (
        <section className="space-y-1" data-fora-conferencia>
          <Titulo>Situação do cadastro</Titulo>
          <ul className="text-sm text-ink space-y-1">
            {l.fora.map((f) => (
              <li key={f.rotulo}>
                {f.href ? <Link href={f.href} className="text-primary-700 hover:underline">{f.rotulo}</Link> : f.rotulo}
                {": "}<span className="tabular-nums font-medium">{f.quantidade.toLocaleString("pt-BR")}{f.valor !== undefined && ` · ${formatarMoeda(f.valor)}`}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
      {arquivos.length > 0 && (
        <section className="space-y-1" data-arquivos-conferencia>
          <Titulo dica="Compare o número de linhas do arquivo com o que entrou.">Arquivos importados</Titulo>
          <ul className="text-sm text-ink space-y-1">
            {arquivos.map((a) => (
              <li key={a.id} className="flex items-start gap-2">
                <FileSpreadsheet className="w-4 h-4 mt-0.5 shrink-0 text-ink-muted" aria-hidden />
                <span className="min-w-0 break-words">{nomePlanilha(a.entidade)}: {a.arquivo}
                  <span className="text-ink-muted tabular-nums"> · {plural(a.criados, "criado", "criados")}{a.atualizados > 0 && ` · ${plural(a.atualizados, "atualizado", "atualizados")}`}{a.apagados > 0 && ` · ${plural(a.apagados, "desfeito", "desfeitos")}`} · {formatarDataHora(a.criadoEm)}</span>
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
      {l.href && <Link href={l.href} className="btn-secondary inline-flex items-center text-sm" data-abrir-lista-conferencia>Abrir a lista</Link>}
    </div>
  );
}

function Mes({ m, rotulo, guarda }: { m: MesConferencia; rotulo: string; guarda: boolean }) {
  return (
    <li className="grid grid-cols-2 sm:grid-cols-[minmax(0,1.2fr)_11rem_minmax(0,1fr)_minmax(0,1.1fr)] items-center gap-x-3 gap-y-1.5 px-3 py-2" data-mes-conferencia={m.mes} data-situacao={m.situacao}>
      <span className="min-w-0 text-sm">
        <Link href={m.href} className="text-primary-700 hover:underline first-letter:uppercase inline-block">{m.rotulo}</Link>
        <span className="block text-xs text-ink-muted tabular-nums">{plural(m.quantidade, "conta", "contas")}</span>
      </span>
      <CampoAnterior item={m.item} rotulo={`${rotulo}, ${m.rotulo},`} tipo="valor" valor={m.anterior} guarda={guarda} compacto />
      <span className="text-sm tabular-nums sm:text-right text-ink"><span className="sm:hidden text-xs text-ink-muted">Frivo </span>{formatarMoeda(m.frivo)}</span>
      <Diferenca situacao={m.situacao} diferenca={m.diferenca} tipo="valor" />
    </li>
  );
}

function Contas({ titulo, dica, contas, base, dados }: { titulo: string; dica?: string; contas: ContaIgual[]; base?: string; dados: string }) {
  const lista = base?.split("?")[0];
  return (
    <section className="space-y-1" data-contas-conferencia={dados}>
      <Titulo dica={dica}>{titulo}</Titulo>
      <ul className="rounded-card border border-surface-border bg-white divide-y divide-surface-linha">
        {contas.map((c) => (
          <li key={c.id} className="flex flex-wrap items-baseline justify-between gap-x-3 px-3 py-2 text-sm">
            <span className="min-w-0">
              <Link href={`${lista}/${c.id}`} className="text-primary-700 hover:underline">{c.nome}</Link>
              <span className="text-ink-muted"> · {c.descricao}</span>
            </span>
            <span className="tabular-nums text-ink">{c.vencimento ? <Fragment>{formatarData(c.vencimento)} · </Fragment> : null}{formatarMoeda(c.falta)}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
