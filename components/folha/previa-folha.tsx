"use client";

/**
 * Gerar contas a pagar (docs/folha-no-financeiro.md): a prévia de cada conta que vai nascer da folha do mês, no painel da
 * Folha do mês. Tudo o que tem valor vem marcado e pode ser editado; a confirmação fecha o mês e gera tudo de uma vez.
 */
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertTriangle, Info, Pencil } from "lucide-react";
import { cn, formatarData, formatarMoeda } from "@/lib/utils";
import { plural } from "@/lib/texto/plural";
import { Button } from "@/components/ui/button";
import { Drawer } from "@/components/ui/drawer";
import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { InputData } from "@/components/ui/input-data";
import { InputDinheiro } from "@/components/ui/input-dinheiro";
import { Modal } from "@/components/ui/modal";
import { StatusPill } from "@/components/ui/status-pill";
import { toast } from "@/components/ui/avisos";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import { SeletorCadastro, useCadastro } from "@/components/cadastros/seletor-cadastro";
import { SeletorCategoria } from "@/components/financeiro/seletor-categoria";
import { AvisoMesFechado } from "@/components/financeiro/detalhe/aviso-mes-fechado";
import { rotuloCompetencia } from "@/lib/folha/calculo";
import { DEMITIDO_NO_MES } from "@/lib/folha/quem-entra";
import { cltSemContracheque, DEFINICAO, linhaDePessoa, MSG_LANCAR_SEM_PERMISSAO, podeLancar, vemMarcada, type GrupoFolha, type LinhaDaFolha } from "@/lib/folha/financeiro";
import type { TelaDaFolha } from "@/lib/folha/financeiro-server";
import { HREF_CONFIGURAR_FOLHA } from "@/lib/folha/mes";
import { sobraDosVales } from "@/lib/folha/vales";

type Edicao = Partial<Pick<LinhaDaFolha, "descricao" | "valor" | "vencimento" | "competencia" | "categoriaId" | "centroCustoId" | "fornecedorId" | "favorecido">>;
const TITULO: Record<GrupoFolha, string> = { PESSOAS: "Colaboradores", ENCARGOS: "Guias", BENEFICIOS: "Benefícios" };
const GRUPOS: GrupoFolha[] = ["PESSOAS", "ENCARGOS", "BENEFICIOS"];
const cent = (v: number) => Math.round(v * 100);
const soma = (xs: readonly number[]) => xs.reduce((s, x) => s + cent(x), 0) / 100;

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
        <div className="grid grid-cols-2 items-end lg:grid-cols-[210px_minmax(0,1fr)_200px] gap-4">
          <FormField label="Data de competência" name="competencia" required><InputData value={f.competencia} onChange={(v) => upd({ competencia: v })} aria-label="Data de competência" /></FormField>
          <FormField label="Descrição" name="descricao" required className="col-span-2 lg:col-span-1 max-lg:row-start-2">
            <Input value={f.descricao} maxLength={200} onChange={(e) => upd({ descricao: e.target.value })} />
          </FormField>
          <FormField label="Valor" name="valor" required><InputDinheiro valor={f.valor} onChange={(v) => upd({ valor: v })} /></FormField>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <FormField label="Categoria" name="categoriaId"
            dica={linha.horasExtras || linha.bonus || linha.fixos.length ? "Horas extras, bônus e itens fixos vão na mesma conta, cada um na categoria dele." : undefined}>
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

const Contas = ({ contas }: { contas: readonly { id: string; numero: string; valor: number }[] }) => contas.map((m, i) => (
  <span key={m.id}>{i > 0 && ", "}<Link prefetch={false} href={`/financeiro/contas-pagar/${m.id}`} className="underline">{m.numero}</Link> ({formatarMoeda(m.valor)})</span>
));

/** O que conferir na linha antes de gerar: demissão, admissão, férias, conta à mão, vale que não coube e folha que mudou */
export function AvisosDaLinha({ l }: { l: LinhaDaFolha }) {
  const sobra = sobraDosVales(l.vales), classe = "mt-1 text-xs text-atencao-texto";
  return (
    <>
      {l.colaboradorId && l.demitidos > 0 && <p className={classe} data-demitido-no-mes><span className="first-letter:uppercase inline-block">{DEMITIDO_NO_MES}</span>. O acerto é pago na rescisão.</p>}
      {l.admissao && podeLancar(l) && <p className={classe} data-admitido-no-mes>Admissão em {formatarData(l.admissao.em)}: o salário proporcional é {formatarMoeda(l.admissao.valor)} ({l.admissao.dias} de 30 dias). Ajuste o valor antes de gerar.</p>}
      {l.valorAntes !== null && <p className={classe} data-folha-mudou>A folha mudou de {formatarMoeda(l.valorAntes)} para {formatarMoeda(l.valorFolha)}. Confira a conta.</p>}
      {!!l.ferias?.length && <p className={classe} data-ferias-no-mes>Férias lançadas neste mês: <Contas contas={l.ferias} />. {l.contracheque ? "Confira se o contracheque já desconta os dias." : "A folha traz o mês inteiro: ajuste o valor antes de gerar."}</p>}
      {l.manuais.length > 0 && (
        <p className={classe} data-lancada-a-mao>
          Lançado à mão neste mês: <Contas contas={l.manuais} />. {l.valor > 0 ? "O valor é a diferença: marque para gerar." : `Na folha: ${formatarMoeda(l.valorFolha)}. Nada a completar.`}
        </p>
      )}
      {sobra > 0 && <p className={classe} data-vale-nao-coube>{l.contracheque?.adiantamento ? "O adiantamento passa do que o contracheque descontou" : "O adiantamento passa do valor a pagar"}: {formatarMoeda(sobra)} fica para o mês seguinte.</p>}
    </>
  );
}

/** No celular, a caixa de marcar responde em 44 px (app/globals.css), sem aumentar a linha */
const ALVO_CAIXA = "inline-flex max-md:p-3 max-md:-m-3";
const CAIXA = "w-4 h-4 rounded border-surface-border text-primary-600 focus:ring-primary-500 disabled:opacity-40";

function LinhaConta({ l, marcada, travada, categoria, alternar, editar }: {
  l: LinhaDaFolha; marcada: boolean; travada: boolean; categoria: string; alternar: () => void; editar: () => void;
}) {
  const livre = podeLancar(l) && !travada;
  const nome = l.favorecido || DEFINICAO[l.item].rotulo;
  const partes = [
    l.pessoas > 1 && `${l.pessoas} colaboradores`, !l.colaboradorId && l.demitidos > 0 && `${plural(l.demitidos, "demitido", "demitidos")} neste mês`,
    l.contracheque && `líquido do contracheque ${formatarMoeda(l.contracheque.liquido)}`, l.horasExtras > 0 && `horas extras ${formatarMoeda(l.horasExtras)}`, l.bonus > 0 && `bônus ${formatarMoeda(l.bonus)}`,
    ...l.fixos.filter((x) => !l.descricao.startsWith(x.nome)).map((x) => `${x.nome.toLocaleLowerCase("pt-BR")} ${formatarMoeda(x.valor)}`), l.vale > 0 && `${l.contracheque?.adiantamento ? "adiantamento já descontado no contracheque:" : "já com o adiantamento de"} ${formatarMoeda(l.vale)}`,
  ].filter(Boolean);
  return (
    <tr className={cn("border-t border-surface-border align-top", !marcada && "text-ink-muted")} data-conta-folha={l.chave} data-marcada={marcada ? "1" : "0"}>
      <td className="py-2.5 pl-4 pr-3 w-10">
        {podeLancar(l) && (
          <label className={ALVO_CAIXA}>
            <input type="checkbox" aria-label={`${nome}: gerar`} checked={marcada} disabled={!livre || !(l.valor > 0)} onChange={alternar}
              className={cn(CAIXA, "mt-0.5")} />
          </label>
        )}
      </td>
      <td className="py-2.5 pr-3 min-w-0">
        <p className="font-medium text-ink">{nome}</p>
        <p className="text-xs text-ink-muted">{l.descricao}{partes.length > 0 && ` · ${partes.join(" · ")}`}</p>
        <AvisosDaLinha l={l} />
        <p className="md:hidden text-xs text-ink-muted">{categoria} · vence {formatarData(l.vencimento)}</p>
        {l.lancada && (
          <p className="mt-1 text-xs" data-ja-lancada>
            <StatusPill tom={l.lancada.paga ? "ok" : "acento"} tamanho="sm">{l.lancada.paga ? "Gerada, com pagamento" : "Gerada"}</StatusPill>{" "}
            <Link prefetch={false} href={`/financeiro/contas-pagar/${l.lancada.id}`} className="text-primary-600 hover:underline">{l.lancada.numero}</Link> · {formatarMoeda(l.lancada.valor)}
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

export function PreviaFolha({ dados, aoFechar }: { dados: TelaDaFolha; aoFechar: () => void }) {
  const router = useRouter();
  const { pode } = usePermissoes();
  const podeCriar = pode("financeiro", "fluxoCaixa");
  const { competencia, previa } = dados;
  const rotulo = rotuloCompetencia(competencia, true);
  const categorias = useCadastro("categorias-financeiras");
  const nomeDaCategoria = (id: string | null) => (id ? categorias.itens.find((c) => c.id === id)?.nome ?? "…" : "Sem categoria");
  const [edicoes, setEdicoes] = useState<Record<string, Edicao>>({});
  const [marcadas, setMarcadas] = useState<Set<string>>(() => new Set(previa.linhas.filter(vemMarcada).map((l) => l.chave)));
  // A folha mudou com o painel aberto: a prévia é outra
  useEffect(() => { setMarcadas(new Set(previa.linhas.filter(vemMarcada).map((l) => l.chave))); setEdicoes({}); }, [previa]);
  const [editando, setEditando] = useState<string | null>(null);
  const [gerando, setGerando] = useState(false);

  const linhas = useMemo(() => previa.linhas.map((l) => ({ ...l, ...edicoes[l.chave] })), [previa, edicoes]);
  const escolhidas = linhas.filter((l) => podeLancar(l) && marcadas.has(l.chave) && l.valor > 0);
  // O salário que o vale cobriu inteiro não vira conta: só o desconto é gravado
  const soVale = previa.linhas.filter((l) => linhaDePessoa(l) && podeLancar(l) && !(l.valor > 0) && l.vale > 0).length;
  const total = soma(escolhidas.map((l) => l.valor));
  const travada = !podeCriar || dados.mesFechado;
  const semContracheque = cltSemContracheque(previa.linhas);
  const quemFalta = semContracheque.length > 3 ? plural(semContracheque.length, "colaborador", "colaboradores") : semContracheque.map((l) => l.favorecido).join(", ");
  const semCategoria = escolhidas.filter((l) => !l.categoriaId).length;

  const alternar = (chaves: string[], ligar: boolean) => setMarcadas((s) => { const n = new Set(s); for (const c of chaves) (ligar ? n.add(c) : n.delete(c)); return n; });

  async function gerar() {
    if ((!escolhidas.length && !soVale) || gerando) return;
    setGerando(true);
    try {
      const r = await fetch("/api/folha/financeiro", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ competencia, linhas: escolhidas.map(({ chave, descricao, valor, vencimento, competencia: dia, categoriaId, centroCustoId, fornecedorId, valorFolha, vale }) => ({ chave, descricao, valor, vencimento, competencia: dia, categoriaId, centroCustoId, fornecedorId, valorFolha, vale })) }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { toast(d.erro ?? "Não foi possível gerar. Tente de novo.", "erro"); if (r.status === 409) router.refresh(); return; }
      toast(d.contas.length ? `${plural(d.contas.length, "conta gerada", "contas geradas")}: ${formatarMoeda(d.total)}.` : "Adiantamento de salário descontado na folha.");
      aoFechar();
      router.refresh();
    } catch { toast("Sem conexão. Tente de novo.", "erro"); } finally { setGerando(false); }
  }

  const emEdicao = editando ? linhas.find((l) => l.chave === editando) : null;
  return (
    <Drawer aberto onFechar={aoFechar} tamanho="grande" titulo={`Gerar contas a pagar: ${rotulo}`} alteracoesNaoSalvas={Object.keys(edicoes).length > 0 && !gerando}
      rodape={
        <div className="flex w-full items-center justify-between gap-4 max-md:flex-wrap max-md:gap-y-2" data-rodape-folha>
          <Button type="button" variant="secondary" onClick={aoFechar}>Cancelar</Button>
          {/* No celular, o total ocupa a linha de cima e os dois botões ficam lado a lado */}
          <div className="flex items-center gap-6 max-md:contents">
            <div className="text-right max-md:order-first max-md:flex max-md:w-full max-md:items-baseline max-md:justify-between">
              <p className="text-xs text-ink-muted" data-contagem>{escolhidas.length ? plural(escolhidas.length, "conta marcada", "contas marcadas") : "Nada marcado"}</p>
              <p className="tabular-nums text-base font-bold text-ink" data-total="lancar">{formatarMoeda(total)}</p>
            </div>
            <Button type="button" onClick={gerar} loading={gerando} disabled={(!escolhidas.length && !soVale) || travada} data-lancar-folha>Gerar contas a pagar</Button>
          </div>
        </div>
      }>
      <div className="space-y-4" data-tela-lancar-folha>
        {dados.mesFechado && <AvisoMesFechado mes={competencia} />}
        {!podeCriar && <Aviso data-sem-permissao>{MSG_LANCAR_SEM_PERMISSAO}</Aviso>}
        {semCategoria > 0 && <Aviso data-sem-categoria>{plural(semCategoria, "conta está", "contas estão")} sem categoria.</Aviso>}
        {semContracheque.length > 0 && (
          <Aviso data-sem-inss-irrf>
            {previa.linhas.some((l) => l.contracheque)
              ? `Sem contracheque: ${quemFalta}. INSS e IRRF não entram no cálculo.`
              : "INSS e IRRF do colaborador não entram no cálculo. Confira o líquido no contracheque."}
          </Aviso>
        )}
        {!dados.configGravada && !previa.linhas.some((l) => l.lancada) && (
          <Aviso tom="neutro" data-config-padrao>
            Categorias, guias e vencimentos no padrão do Frivo. Confira com o contador antes do primeiro mês.{" "}
            <Link href={HREF_CONFIGURAR_FOLHA} className="text-primary-600 font-medium hover:underline alvo-44">Configurar</Link>
          </Aviso>
        )}
        {GRUPOS.map((g) => {
          const doGrupo = linhas.filter((l) => l.grupo === g);
          if (!doGrupo.length) return null;
          const livres = doGrupo.filter((l) => podeLancar(l) && l.valor > 0).map((l) => l.chave);
          const quantas = livres.filter((c) => marcadas.has(c)).length;
          return (
            <section key={g} className="overflow-hidden rounded-lg border border-surface-border" data-grupo-folha={g}>
              <table className="w-full text-sm">
                <thead>
                  <tr className="bg-surface-alt text-xs text-ink-muted">
                    <th className="py-3 pl-4 pr-3 w-10 text-left">
                      {livres.length > 0 && <label className={ALVO_CAIXA}><input type="checkbox" aria-label={`${TITULO[g]}: marcar tudo`} checked={quantas === livres.length} disabled={travada}
                        ref={(el) => { if (el) el.indeterminate = quantas > 0 && quantas < livres.length; }} onChange={() => alternar(livres, quantas < livres.length)}
                        className={CAIXA} /></label>}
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
          <section className="px-1" data-so-informacao>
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
      </div>
      {emEdicao && (
        <JanelaEditar key={emEdicao.chave} linha={emEdicao} onFechar={() => setEditando(null)}
          onSalvar={(e) => { setEdicoes((s) => ({ ...s, [emEdicao.chave]: e })); alternar([emEdicao.chave], true); setEditando(null); }} />
      )}
    </Drawer>
  );
}
