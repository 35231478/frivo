"use client";

/**
 * Lançar a folha no financeiro (docs/folha-no-financeiro.md): a prévia de cada conta que vai nascer do mês fechado, no
 * desenho do Faturar o mês. Tudo o que tem valor vem marcado e pode ser editado; o Lançar cria todas de uma vez.
 */
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertTriangle, ChevronLeft, ChevronRight, FileCheck2, Info, LockOpen, Pencil, Settings2, Wallet } from "lucide-react";
import { cn, formatarData, formatarMoeda } from "@/lib/utils";
import { plural } from "@/lib/texto/plural";
import { PainelDaLista } from "@/components/listagem/painel-lista";
import { Button } from "@/components/ui/button";
import { Dica } from "@/components/ui/dica";
import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { InputData } from "@/components/ui/input-data";
import { InputDinheiro } from "@/components/ui/input-dinheiro";
import { Modal } from "@/components/ui/modal";
import { StatusPill } from "@/components/ui/status-pill";
import { confirmar, toast } from "@/components/ui/avisos";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import { SeletorCadastro, useCadastro } from "@/components/cadastros/seletor-cadastro";
import { SeletorCategoria } from "@/components/financeiro/seletor-categoria";
import { AvisoMesFechado } from "@/components/financeiro/detalhe/aviso-mes-fechado";
import { ReabrirFolha } from "@/components/folha/reabrir-folha";
import { competenciaAnterior, rotuloCompetencia } from "@/lib/folha/calculo";
import { DEMITIDO_NO_MES } from "@/lib/folha/quem-entra";
import { DEFINICAO, MSG_LANCAR_SEM_PERMISSAO, msgFolhaAberta, podeLancar, vemMarcada, type GrupoFolha, type LinhaDaFolha } from "@/lib/folha/financeiro";
import type { TelaDaFolha } from "@/lib/folha/financeiro-server";

type Edicao = Partial<Pick<LinhaDaFolha, "descricao" | "valor" | "vencimento" | "competencia" | "categoriaId" | "centroCustoId" | "fornecedorId" | "favorecido">>;
const TITULO: Record<GrupoFolha, string> = { PESSOAS: "Colaboradores", ENCARGOS: "Encargos", BENEFICIOS: "Benefícios" };
const GRUPOS: GrupoFolha[] = ["PESSOAS", "ENCARGOS", "BENEFICIOS"];
const cent = (v: number) => Math.round(v * 100);
const soma = (xs: readonly number[]) => xs.reduce((s, x) => s + cent(x), 0) / 100;
const href = (c: string) => `/financeiro/custo-pessoal/lancar?competencia=${c}`;
const AJUDA = "Cada conta entra em Contas a pagar com a competência do mês trabalhado. "
  + "Os valores são os da folha do Frivo: ajuste pelo holerite e pelas guias do contador. "
  + "O INSS e o IRRF descontados do colaborador saem do salário e somam na guia.";

function JanelaEditar({ linha, onSalvar, onFechar }: { linha: LinhaDaFolha; onSalvar: (e: Edicao) => void; onFechar: () => void }) {
  const [f, setF] = useState({
    descricao: linha.descricao, valor: linha.valor as number | null, vencimento: linha.vencimento, competencia: linha.competencia,
    categoriaId: linha.categoriaId ?? "", centroCustoId: linha.centroCustoId ?? "", fornecedorId: linha.fornecedorId ?? "", favorecido: linha.favorecido,
  });
  const upd = (p: Partial<typeof f>) => setF((s) => ({ ...s, ...p }));
  const falta = !f.descricao.trim() || !f.valor || f.valor <= 0 || !f.vencimento || !f.competencia;
  return (
    <Modal aberto onFechar={onFechar} titulo="Editar conta" tamanho="lg">
      <div className="space-y-4" data-editar-conta-folha={linha.chave}>
        {linha.colaboradorId
          ? <FormField label="Colaborador"><Input value={linha.favorecido} disabled readOnly /></FormField>
          : (
            <FormField label="Fornecedor" name="fornecedorId">
              <SeletorCadastro entidade="fornecedores" valor={f.fornecedorId} vazio={DEFINICAO[linha.item].favorecido || "Opcional"} nome="fornecedorId"
                onChange={(v, item) => upd({ fornecedorId: v, favorecido: v ? item?.nome ?? "" : DEFINICAO[linha.item].favorecido })} />
            </FormField>
          )}
        <div className="grid grid-cols-2 lg:grid-cols-[210px_minmax(0,1fr)_200px] gap-4">
          <FormField label="Data de competência" name="competencia" required><InputData value={f.competencia} onChange={(v) => upd({ competencia: v })} aria-label="Data de competência" /></FormField>
          <FormField label="Descrição" name="descricao" required className="col-span-2 lg:col-span-1 max-lg:row-start-2">
            <Input value={f.descricao} maxLength={200} onChange={(e) => upd({ descricao: e.target.value })} />
          </FormField>
          <FormField label="Valor" name="valor" required><InputDinheiro valor={f.valor} onChange={(v) => upd({ valor: v })} /></FormField>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <FormField label="Categoria" name="categoriaId"
            dica={linha.horasExtras || linha.bonus ? "Horas extras e bônus vão na mesma conta, nas categorias da configuração." : undefined}>
            <SeletorCategoria tipo="DESPESA" valor={f.categoriaId} placeholder="Selecione…" onChange={(v) => upd({ categoriaId: v })} nome="categoriaId" />
          </FormField>
          <FormField label="Centro de custo"><SeletorCadastro entidade="centros-custo" valor={f.centroCustoId} vazio="Opcional" onChange={(v) => upd({ centroCustoId: v })} nome="centroCustoId" /></FormField>
          <FormField label="Vencimento" name="vencimento" required><InputData value={f.vencimento} onChange={(v) => upd({ vencimento: v })} aria-label="Vencimento" /></FormField>
        </div>
        <div className="flex justify-end gap-2 pt-2 border-t border-surface-border">
          <Button type="button" variant="secondary" onClick={onFechar}>Cancelar</Button>
          <Button type="button" disabled={falta} data-salvar-conta-folha
            onClick={() => onSalvar({ ...f, valor: f.valor!, descricao: f.descricao.trim(), categoriaId: f.categoriaId || null, centroCustoId: f.centroCustoId || null, fornecedorId: f.fornecedorId || null })}>
            Salvar
          </Button>
        </div>
      </div>
    </Modal>
  );
}

const Aviso = ({ children, tom = "atencao", ...dados }: { children: React.ReactNode; tom?: "atencao" | "neutro" } & Record<`data-${string}`, string | boolean | undefined>) => (
  <div className="flex items-start gap-2 rounded-lg border border-surface-border bg-white px-3 py-2.5 text-sm text-ink" {...dados}>
    {tom === "atencao" ? <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-atencao-texto" aria-hidden /> : <Info className="w-4 h-4 shrink-0 mt-0.5 text-ink-muted" aria-hidden />}
    <div className="min-w-0">{children}</div>
  </div>
);

function LinhaConta({ l, marcada, travada, categoria, alternar, editar }: {
  l: LinhaDaFolha; marcada: boolean; travada: boolean; categoria: string; alternar: () => void; editar: () => void;
}) {
  const livre = podeLancar(l) && !travada;
  const nome = l.favorecido || DEFINICAO[l.item].rotulo;
  const partes = [l.pessoas > 1 && `${l.pessoas} colaboradores`, !l.colaboradorId && l.demitidos > 0 && `${plural(l.demitidos, "demitido", "demitidos")} neste mês`, l.horasExtras > 0 && `horas extras ${formatarMoeda(l.horasExtras)}`, l.bonus > 0 && `bônus ${formatarMoeda(l.bonus)}`].filter(Boolean);
  return (
    <tr className={cn("border-t border-surface-border align-top", !marcada && "text-ink-muted")} data-conta-folha={l.chave} data-marcada={marcada ? "1" : "0"}>
      <td className="py-2.5 pl-4 pr-3 w-10">
        {podeLancar(l) && <input type="checkbox" aria-label={`${nome}: lançar`} checked={marcada} disabled={!livre || !(l.valor > 0)} onChange={alternar}
          className="mt-0.5 w-4 h-4 rounded border-surface-border text-primary-600 focus:ring-primary-500 disabled:opacity-40" />}
      </td>
      <td className="py-2.5 pr-3 min-w-0">
        <p className="font-medium text-ink">{nome}</p>
        <p className="text-xs text-ink-muted">{l.descricao}{partes.length > 0 && ` · ${partes.join(" · ")}`}</p>
        {l.colaboradorId && l.demitidos > 0 && <p className="mt-1 text-xs text-atencao-texto" data-demitido-no-mes><span className="first-letter:uppercase inline-block">{DEMITIDO_NO_MES}</span>. O acerto é pago na rescisão.</p>}
        {l.admissao && podeLancar(l) && <p className="mt-1 text-xs text-atencao-texto" data-admitido-no-mes>Admissão em {formatarData(l.admissao.em)}: o salário proporcional é {formatarMoeda(l.admissao.valor)} ({l.admissao.dias} de 30 dias). Ajuste o valor antes de lançar.</p>}
        <p className="md:hidden text-xs text-ink-muted">{categoria} · vence {formatarData(l.vencimento)}</p>
        {l.lancada && (
          <p className="mt-1 text-xs" data-ja-lancada>
            <StatusPill tom={l.lancada.paga ? "ok" : "acento"} tamanho="sm">{l.lancada.paga ? "Lançada, com pagamento" : "Lançada"}</StatusPill>{" "}
            <Link prefetch={false} href={`/financeiro/contas-pagar/${l.lancada.id}`} className="text-primary-600 hover:underline">{l.lancada.numero}</Link> · {formatarMoeda(l.lancada.valor)}
          </p>
        )}
        {l.valorAntes !== null && <p className="mt-1 text-xs text-atencao-texto" data-folha-mudou>A folha mudou de {formatarMoeda(l.valorAntes)} para {formatarMoeda(l.valorFolha)}. Confira a conta.</p>}
        {!!l.ferias?.length && (
          <p className="mt-1 text-xs text-atencao-texto" data-ferias-no-mes>
            Férias lançadas neste mês: {l.ferias.map((m, i) => (
              <span key={m.id}>{i > 0 && ", "}<Link prefetch={false} href={`/financeiro/contas-pagar/${m.id}`} className="underline">{m.numero}</Link> ({formatarMoeda(m.valor)})</span>
            ))}. A folha traz o mês inteiro: ajuste o valor antes de lançar.
          </p>
        )}
        {l.manuais.length > 0 && (
          <p className="mt-1 text-xs text-atencao-texto" data-lancada-a-mao>
            Lançado à mão neste mês: {l.manuais.map((m, i) => (
              <span key={m.id}>{i > 0 && ", "}<Link prefetch={false} href={`/financeiro/contas-pagar/${m.id}`} className="underline">{m.numero}</Link> ({formatarMoeda(m.valor)})</span>
            ))}. {l.valor > 0 ? "O valor é a diferença: marque para lançar." : `Na folha: ${formatarMoeda(l.valorFolha)}. Nada a completar.`}
          </p>
        )}
      </td>
      <td className="py-2.5 pr-3 max-md:hidden">{categoria}</td>
      <td className="py-2.5 pr-3 max-md:hidden whitespace-nowrap tabular-nums">{formatarData(l.vencimento)}</td>
      <td className="py-2.5 pr-2 text-right tabular-nums font-medium whitespace-nowrap">{formatarMoeda(l.lancada ? l.lancada.valor : l.valor)}</td>
      <td className="py-2 pr-3 w-10 text-right">
        {livre && <button type="button" onClick={editar} aria-label={`Editar a conta de ${nome}`} className="p-1.5 rounded-lg text-ink-muted hover:text-ink hover:bg-surface-alt" data-editar><Pencil className="w-4 h-4" /></button>}
      </td>
    </tr>
  );
}

export function LancarFolhaView({ dados, atual }: { dados: TelaDaFolha; /** O mês em andamento (AAAA-MM) */ atual: string }) {
  const router = useRouter();
  const { pode } = usePermissoes();
  const podeCriar = pode("financeiro", "fluxoCaixa");
  const { competencia, previa } = dados;
  const rotulo = rotuloCompetencia(competencia, true);
  const categorias = useCadastro("categorias-financeiras");
  const nomeDaCategoria = (id: string | null) => (id ? categorias.itens.find((c) => c.id === id)?.nome ?? "…" : "Sem categoria");
  const [edicoes, setEdicoes] = useState<Record<string, Edicao>>({});
  const [marcadas, setMarcadas] = useState<Set<string>>(() => new Set(previa.linhas.filter(vemMarcada).map((l) => l.chave)));
  // Depois de lançar (ou em outro mês) a prévia é outra
  useEffect(() => { setMarcadas(new Set(previa.linhas.filter(vemMarcada).map((l) => l.chave))); setEdicoes({}); }, [previa]);
  const [editando, setEditando] = useState<string | null>(null);
  const [lancando, setLancando] = useState(false);
  const [reabrindo, setReabrindo] = useState(false);

  const linhas = useMemo(() => previa.linhas.map((l) => ({ ...l, ...edicoes[l.chave] })), [previa, edicoes]);
  const escolhidas = linhas.filter((l) => podeLancar(l) && marcadas.has(l.chave) && l.valor > 0);
  const total = soma(escolhidas.map((l) => l.valor));
  const jaLancado = soma(linhas.filter((l) => l.lancada).map((l) => l.lancada!.valor));
  const travada = !podeCriar || dados.mesFechado;
  const semCategoria = escolhidas.filter((l) => !l.categoriaId).length;
  const proximo = competenciaAnterior(competencia, -1);

  const alternar = (chaves: string[], ligar: boolean) => setMarcadas((s) => { const n = new Set(s); for (const c of chaves) (ligar ? n.add(c) : n.delete(c)); return n; });

  async function lancar() {
    if (!escolhidas.length || lancando) return;
    if (!(await confirmar({
      titulo: "Lançar no financeiro",
      mensagem: `${plural(escolhidas.length, "conta a pagar", "contas a pagar")} da folha de ${rotulo}, total de ${formatarMoeda(total)}.${semCategoria ? ` ${plural(semCategoria, "conta está", "contas estão")} sem categoria.` : ""}`,
      confirmarTexto: "Lançar no financeiro",
    }))) return;
    setLancando(true);
    try {
      const r = await fetch("/api/folha/financeiro", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ competencia, linhas: escolhidas.map(({ chave, descricao, valor, vencimento, competencia: dia, categoriaId, centroCustoId, fornecedorId }) => ({ chave, descricao, valor, vencimento, competencia: dia, categoriaId, centroCustoId, fornecedorId })) }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { toast(d.erro ?? "Não foi possível lançar. Tente de novo.", "erro"); if (r.status === 409) router.refresh(); return; }
      toast(`${plural(d.contas.length, "conta lançada", "contas lançadas")}: ${formatarMoeda(d.total)}.`);
      router.refresh();
    } catch { toast("Sem conexão. Tente de novo.", "erro"); } finally { setLancando(false); }
  }

  const emEdicao = editando ? linhas.find((l) => l.chave === editando) : null;
  return (
    <>
    <div className="space-y-4 pb-24" data-tela-lancar-folha>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <h1 className="page-title">Lançar a folha no financeiro</h1>
          <Dica rotulo="Lançar a folha no financeiro" texto={AJUDA} />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link href="/financeiro/custo-pessoal/configurar-lancamento" className="btn-secondary inline-flex items-center gap-1.5 text-sm" data-configurar><Settings2 className="w-4 h-4" /> Configurar</Link>
          {dados.fechada && <button type="button" className="btn-secondary inline-flex items-center gap-1.5 text-sm" onClick={() => setReabrindo(true)} data-reabrir-folha><LockOpen className="w-4 h-4" /> Reabrir mês</button>}
        </div>
      </div>

      {dados.mesFechado && <AvisoMesFechado mes={competencia} />}
      {!podeCriar && <Aviso data-sem-permissao>{MSG_LANCAR_SEM_PERMISSAO}</Aviso>}
      {dados.fechada && !dados.configGravada && !previa.linhas.some((l) => l.lancada) && (
        <Aviso tom="neutro" data-config-padrao>
          Categorias, guias e vencimentos no padrão do Frivo. Confira com o contador antes do primeiro lançamento.{" "}
          <Link href="/financeiro/custo-pessoal/configurar-lancamento" className="text-primary-600 font-medium hover:underline">Configurar</Link>
        </Aviso>
      )}

      <PainelDaLista>
      <div className="p-3 space-y-1" data-competencia={competencia}>
        <p className="text-xs font-medium text-ink-muted">Competência</p>
        <div className="inline-flex items-center rounded-lg border border-surface-border bg-white">
          <Link href={href(competenciaAnterior(competencia))} className="p-2 text-ink-muted hover:text-ink" aria-label="Mês anterior"><ChevronLeft className="w-4 h-4" /></Link>
          <span className="px-2 text-sm font-medium text-ink min-w-40 text-center first-letter:uppercase">{rotulo}</span>
          {proximo <= atual
            ? <Link href={href(proximo)} className="p-2 text-ink-muted hover:text-ink" aria-label="Próximo mês"><ChevronRight className="w-4 h-4" /></Link>
            : <span className="p-2 text-ink-subtle" aria-hidden><ChevronRight className="w-4 h-4" /></span>}
        </div>
      </div>

      {!dados.fechada ? (
        <div className="flex flex-col items-center gap-3 py-12 px-4 text-center" data-folha-aberta>
          <FileCheck2 className="w-6 h-6 text-ink-subtle" aria-hidden />
          <p className="text-sm font-medium text-ink">{msgFolhaAberta(competencia)}</p>
          <Link href="/financeiro/custo-pessoal" className="btn-primary text-sm">Abrir Custo de pessoal</Link>
        </div>
      ) : (
        <>
          {GRUPOS.map((g) => {
            const doGrupo = linhas.filter((l) => l.grupo === g);
            if (!doGrupo.length) return null;
            const livres = doGrupo.filter((l) => podeLancar(l) && l.valor > 0).map((l) => l.chave);
            const quantas = livres.filter((c) => marcadas.has(c)).length;
            return (
              <section key={g} className="overflow-hidden" data-grupo-folha={g}>
                <table className="w-full text-sm">
                  <thead>
                    <tr className="bg-surface-alt text-xs text-ink-muted">
                      <th className="py-3 pl-4 pr-3 w-10 text-left">
                        {livres.length > 0 && <input type="checkbox" aria-label={`${TITULO[g]}: marcar tudo`} checked={quantas === livres.length} disabled={travada}
                          ref={(el) => { if (el) el.indeterminate = quantas > 0 && quantas < livres.length; }} onChange={() => alternar(livres, quantas < livres.length)}
                          className="w-4 h-4 rounded border-surface-border text-primary-600 focus:ring-primary-500 disabled:opacity-40" />}
                      </th>
                      <th className="py-3 pr-3 text-left text-sm font-semibold text-ink">{TITULO[g]}</th>
                      <th className="py-3 pr-3 md:w-60 text-left font-medium max-md:hidden">Categoria</th>
                      <th className="py-3 pr-3 md:w-28 text-left font-medium max-md:hidden">Vencimento</th>
                      <th className="py-3 pr-2 md:w-32 text-right font-medium">Valor</th>
                      <th className="w-10"><span className="sr-only">Editar</span></th>
                    </tr>
                  </thead>
                  <tbody>
                    {doGrupo.map((l) => (
                      <LinhaConta key={l.chave} l={l} marcada={!l.lancada && marcadas.has(l.chave) && l.valor > 0} travada={travada} categoria={nomeDaCategoria(l.categoriaId)}
                        alternar={() => alternar([l.chave], !marcadas.has(l.chave))} editar={() => setEditando(l.chave)} />
                    ))}
                  </tbody>
                </table>
              </section>
            );
          })}

          {previa.informacoes.length > 0 && (
            <section className="p-4" data-so-informacao>
              <h2 className="text-sm font-semibold text-ink mb-2">Só informação</h2>
              <ul className="text-sm divide-y divide-surface-border">
                {previa.informacoes.map((i) => (
                  <li key={`${i.nome}|${i.motivo}`} className="flex items-baseline justify-between gap-3 py-1.5">
                    <span className="min-w-0 text-ink">{i.nome} <span className="text-xs text-ink-muted">· {i.motivo}</span></span>
                    <span className="tabular-nums text-ink-muted whitespace-nowrap">{formatarMoeda(i.valor)}</span>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </>
      )}
      </PainelDaLista>

      {dados.fechada && (
        <div className="sticky bottom-0 z-10 -mx-1 px-1" data-rodape-folha>
          <div className="card flex items-center justify-between gap-6 px-5 py-3 shadow-lg max-md:flex-wrap max-md:gap-3 max-md:px-4">
            <div className="flex items-center gap-4">
              <Link href="/financeiro/custo-pessoal" className="btn-secondary">Voltar</Link>
              <p className="text-sm text-ink-muted" data-contagem>{escolhidas.length ? plural(escolhidas.length, "conta marcada", "contas marcadas") : "Nada marcado"}</p>
            </div>
            <div className="flex items-center gap-8 max-md:w-full max-md:flex-wrap max-md:gap-x-4 max-md:gap-y-2 max-md:justify-between">
              <Total rotulo="Custo da folha" valor={previa.totais.custo} id="custo" />
              <Total rotulo="Só informação" valor={previa.totais.informacao} id="informacao" />
              {jaLancado > 0 && <Total rotulo="Já lançado" valor={jaLancado} id="lancado" />}
              <Total rotulo="A lançar" valor={total} id="lancar" forte />
              <button type="button" className="btn-primary inline-flex items-center gap-2 max-md:w-full max-md:justify-center" onClick={lancar} disabled={!escolhidas.length || lancando || travada} data-lancar-folha>
                <Wallet className="w-4 h-4" /> {lancando ? "Lançando…" : "Lançar no financeiro"}
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
      {emEdicao && (
        <JanelaEditar key={emEdicao.chave} linha={emEdicao} onFechar={() => setEditando(null)}
          onSalvar={(e) => { setEdicoes((s) => ({ ...s, [emEdicao.chave]: e })); alternar([emEdicao.chave], true); setEditando(null); }} />
      )}
      {reabrindo && <ReabrirFolha competencia={competencia} rotulo={rotulo} podeCancelar={podeCriar} aoFechar={() => setReabrindo(false)} aoFeito={() => { setReabrindo(false); router.refresh(); }} />}
    </>
  );
}

const Total = ({ rotulo, valor, id, forte }: { rotulo: string; valor: number; id: string; forte?: boolean }) => (
  <div className="text-right">
    <p className="text-xs text-ink-muted">{rotulo}</p>
    <p className={cn("tabular-nums text-ink", forte ? "text-base font-bold" : "text-sm font-semibold")} data-total={id}>{formatarMoeda(valor)}</p>
  </div>
);
