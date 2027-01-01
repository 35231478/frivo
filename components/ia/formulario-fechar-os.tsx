"use client";

import Link from "next/link";
import { AlertTriangle, Check, X } from "lucide-react";
import { CobrancaFecharOs } from "@/components/ia/cobranca-fechar-os";
import { FormulariosFecharOs } from "@/components/ia/formularios-fechar-os";
import { InputNumero } from "@/components/ui/input-numero";
import { chaveHojeBR } from "@/lib/fuso";
import {
  alternarPasso, faltaNoPasso, liquidoDoBoleto, podeMarcar, TITULO_PASSO, travadoPor, valorDaFatura, valorDoMaterial,
  type FormularioFechar, type OsDoFechamento, type PassoDoFechamento, type ResultadoPasso,
} from "@/lib/ia/fechar-os";
import { formatarDiaCivil } from "@/lib/os/prazos";
import { cn, formatarMoeda } from "@/lib/utils";

/**
 * Frivo IA, "Fechar a OS falando": os passos do cartão, na ordem em que saem. Cada um se marca e desmarca; o que falta
 * aparece nele, com o link de onde se resolve. Nada é gravado aqui: quem grava é o Confirmar do cartão
 * (components/ia/cartao-proposta-ia), que manda só as escolhas. A regra das marcas é a de lib/ia/fechar-os.
 */
export function FormularioFecharOs({ valor, onChange, travado, aoAbrir }: {
  valor: FormularioFechar;
  onChange: (f: FormularioFechar) => void;
  travado: boolean;
  aoAbrir?: () => void;
}) {
  const hoje = chaveHojeBR();
  return (
    <fieldset disabled={travado} className="mt-2 min-w-0" data-formulario-fechar>
      <DadosDaOs os={valor.os} />
      {valor.os.id && <FormulariosFecharOs osId={valor.os.id} aoAbrir={aoAbrir} />}
      <ol className="mt-2 divide-y divide-surface-linha rounded-lg border border-surface-border bg-white">
        {valor.passos.map((p) => <Passo key={p.passo} p={p} f={valor} hoje={hoje} onChange={onChange} travado={travado} aoAbrir={aoAbrir} />)}
      </ol>
    </fieldset>
  );
}

/** Os dados da OS na ordem da ficha: o cliente e o local, o prazo, o tipo e a descrição */
function DadosDaOs({ os }: { os: OsDoFechamento }) {
  const campos: [string, string | undefined][] = [
    ["Cliente", os.cliente], ["Local", os.local], ["Prazo", os.prazo && formatarDiaCivil(os.prazo)], ["Tipo de OS", os.tipo], ["Descrição", os.descricao],
  ];
  return (
    <dl className="space-y-0.5" data-dados-os-fechar>
      {campos.map(([rotulo, valor]) => valor && (
        <div key={rotulo} className="flex gap-2">
          <dt className="w-20 shrink-0 text-ink-muted">{rotulo}</dt>
          <dd className="min-w-0 flex-1 whitespace-pre-line break-words text-ink">{valor}</dd>
        </div>
      ))}
    </dl>
  );
}

function Passo({ p, f, hoje, onChange, travado, aoAbrir }: {
  p: PassoDoFechamento; f: FormularioFechar; hoje: string; onChange: (f: FormularioFechar) => void; travado: boolean; aoAbrir?: () => void;
}) {
  const id = `passo-fechar-${f.os.numero}-${p.passo}`;
  const feito = p.situacao === "feito";
  const antes = feito ? null : travadoPor(f, p.passo);
  const marcavel = podeMarcar(p) && !antes;
  // O campo em branco só pede resposta no passo marcado; o que o servidor achou aparece sempre
  const falta = p.marcado ? faltaNoPasso(f, p, hoje) : p.falta;
  const cobra = p.passo === "faturar" && p.situacao === "pronto" && p.marcado;
  // Marcado, o valor aparece no campo Valor
  const total = p.passo === "faturar" && !feito && !cobra ? valorDaFatura(f) : null;
  // O líquido acompanha a quantidade de material escolhida no cartão
  const liquido = p.passo === "boleto" && p.situacao === "pronto" ? liquidoDoBoleto(f) : null;
  const avisos = [...(p.avisos ?? []), ...(liquido === null ? [] : [`${f.parcelas > 1 ? `Os ${f.parcelas} boletos somam o líquido` : "O boleto sai pelo líquido"}: ${formatarMoeda(liquido)}.`])];
  return (
    <li className="px-3 py-1" data-passo-fechar={p.passo} data-situacao={p.situacao}>
      <div className="flex min-h-10 items-center gap-2.5">
        {feito
          ? <Check className="h-4 w-4 shrink-0 text-ok-texto" aria-hidden />
          : <input id={id} type="checkbox" className="h-4 w-4 shrink-0 accent-frivo-600" checked={p.marcado} disabled={!marcavel} onChange={(e) => onChange(alternarPasso(f, p.passo, e.target.checked))} />}
        <label htmlFor={feito ? undefined : id} className={cn("min-w-0 flex-1 break-words font-medium", feito || marcavel ? "text-ink" : "text-ink-muted")}>{TITULO_PASSO[p.passo]}</label>
        {feito && <span className="shrink-0 text-xs text-ok-texto">Já feito</span>}
        {total !== null && <span className="shrink-0 font-semibold tabular-nums text-ink" data-valor-fatura>{formatarMoeda(total)}</span>}
      </div>
      <div className="-mt-1 space-y-1 pb-1.5 pl-[1.625rem] empty:hidden">
        {p.linhas.map((l) => <p key={l} className="break-words text-ink-muted">{l}</p>)}
        {avisos.map((x) => (
          <p key={x} className="flex items-start gap-1.5 text-atencao-texto" data-aviso-passo>
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
            <span className="min-w-0 break-words">{x}</span>
          </p>
        ))}
        {p.passo === "materiais" && !feito && f.materiais.length > 0 && <Materiais f={f} onChange={onChange} travado={travado || !p.marcado} />}
        {cobra && <CobrancaFecharOs f={f} onChange={onChange} travado={travado} />}
        {p.passo === "relatorio" && !feito && f.contatos.map((c) => (
          <label key={c.id} className="flex min-h-9 items-center gap-2 text-ink">
            <input type="checkbox" className="h-4 w-4 shrink-0 accent-frivo-600" checked={c.marcado} disabled={!p.marcado} data-contato-fechar={c.id}
              onChange={(e) => onChange({ ...f, contatos: f.contatos.map((x) => (x.id === c.id ? { ...x, marcado: e.target.checked } : x)) })} />
            <span className="min-w-0 break-words">{c.nome}{c.destino && <span className="text-ink-muted"> · {c.destino}</span>}</span>
          </label>
        ))}
        {falta.map((x) => (
          <p key={x} className="flex items-start gap-1.5 text-atencao-texto" data-falta-passo>
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden /><span className="min-w-0 break-words">{x}</span>
          </p>
        ))}
        {antes && <p className="text-ink-muted" data-depende>Depende do passo {TITULO_PASSO[antes.passo]}.</p>}
        {p.resolver && !feito && falta.length > 0 && <Link href={p.resolver.href} onClick={aoAbrir} className="inline-block text-acento hover:underline" data-resolver-passo>{p.resolver.rotulo}</Link>}
      </div>
    </li>
  );
}

function Materiais({ f, onChange, travado }: { f: FormularioFechar; onChange: (f: FormularioFechar) => void; travado: boolean }) {
  return (
    <ul className="space-y-2">
      {f.materiais.map((m) => (
        <li key={m.chave} className="flex flex-wrap items-center gap-x-3 gap-y-1" data-material-fechar={m.chave}>
          <span className="min-w-[10rem] flex-1">
            <span className="block break-words text-ink">{m.nome}</span>
            {m.detalhe && <span className="block break-words text-xs text-ink-muted">{m.detalhe}</span>}
          </span>
          <span className="flex items-center gap-1.5">
            <InputNumero aria-label={`Quantidade de ${m.nome}`} valor={m.quantidade} disabled={travado} className="w-20 text-right"
              onChange={(quantidade) => onChange({ ...f, materiais: f.materiais.map((x) => (x.chave === m.chave ? { ...x, quantidade } : x)) })} />
            <span className="text-ink-muted">{m.unidade}</span>
          </span>
          {m.valorUnitario !== undefined && <span className="w-24 text-right tabular-nums text-ink">{formatarMoeda(valorDoMaterial(m))}</span>}
        </li>
      ))}
    </ul>
  );
}

/** Depois do Confirmar: cada passo com o que aconteceu. O que não saiu diz o motivo e onde se continua */
export function PassosFeitos({ passos, aoAbrir }: { passos: ResultadoPasso[]; aoAbrir?: () => void }) {
  return (
    <ol className="mt-2 divide-y divide-surface-linha rounded-lg border border-surface-border bg-white" data-passos-feitos>
      {passos.map((p) => {
        const ok = p.situacao === "feito";
        return (
          <li key={p.passo} className="flex items-start gap-2.5 px-3 py-2" data-passo-feito={p.passo} data-situacao={p.situacao}>
            {ok ? <Check className="mt-0.5 h-4 w-4 shrink-0 text-ok-texto" aria-hidden /> : <X className="mt-0.5 h-4 w-4 shrink-0 text-atrasado-texto" aria-hidden />}
            <span className="min-w-0 flex-1">
              <span className="block break-words font-medium text-ink">{TITULO_PASSO[p.passo]}{!ok && <span className="font-normal text-atrasado-texto"> · Não saiu</span>}</span>
              <span className="block break-words text-ink-muted">{p.texto}</span>
            </span>
            {p.href && <Link href={p.href} onClick={aoAbrir} className="shrink-0 text-acento hover:underline">Abrir</Link>}
          </li>
        );
      })}
    </ol>
  );
}
