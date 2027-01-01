/**
 * Caça no escritório, 22/12 (docs/varredura/caca-fluxos-escritorio.md):
 *  - VO-40: o editor da visita manda só o que mudou (salvar a observação não desfaz a troca de equipe de outra pessoa);
 *  - VO-41: o Salvar do equipamento leva a versão que abriu; o servidor recusa (409) se outra pessoa salvou no meio;
 *  - VO-42: a próxima revisão do veículo vem da manutenção mais recente; excluir a manutenção tira a revisão dela.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { MSG_EQUIPAMENTO_ALTERADO, versaoDe, versaoVencida } from "@/lib/equipamento/versao";
import { manutencaoQueDefine, revisaoDepoisDeExcluir } from "@/lib/veiculos/proxima-revisao";

const ler = (p: string) => readFileSync(p, "utf8");

describe("VO-40 — editar a visita manda só o que mudou", () => {
  it("o Editar atividade da ficha compara com o que abriu e não manda a equipe sem mudança", () => {
    const src = ler("components/os/ficha/editar-atividade.tsx");
    // inicialF é o que veio gravado; a data sugerida no Agendar visita fica fora dele, e por isso vai no Salvar
    expect(src).toMatch(/const \[inicialF\] = useState\(\(\) => \(\{/);
    expect(src).toMatch(/const mudou = \(k: keyof typeof f\) => f\[k\] !== inicialF\[k\]/);
    expect(src).toMatch(/JSON\.stringify\(exec\) !== inicialExecucao/);
    expect(src).toMatch(/if \(!Object\.keys\(corpo\)\.length\) \{ onSalvo\(\); return; \}/);
    expect(src).not.toMatch(/\.\.\.corpoExecucao\(execucao\),\s*dataAgendada: f\.dataAgendada/);
  });
  it("o modal da aba Atividades usa o mesmo corpo só com o que mudou", () => {
    const src = ler("components/os/os-atividades.tsx");
    expect(src).toMatch(/inicialEdicao\.current = \{ form, execucao: JSON\.stringify\(corpoExecucao\(valorExecucaoDaAtividade\(a\)\)\) \}/);
    expect(src).toMatch(/body: JSON\.stringify\(corpoDaEdicao\(\)\)/);
  });
});

describe("VO-41 — o equipamento não volta ao que estava quando outra pessoa salvou no meio", () => {
  const salvo = new Date("2026-12-22T17:00:00.123Z");
  it("versão igual passa; diferente é recusada; sem versão (integração, app antigo) passa", () => {
    expect(versaoVencida(salvo.toISOString(), salvo)).toBe(false);
    expect(versaoVencida("2026-12-22T16:59:00.000Z", salvo)).toBe(true);
    expect(versaoVencida(undefined, salvo)).toBe(false);
    expect(versaoVencida("", salvo)).toBe(false);
    expect(versaoVencida("lixo", salvo)).toBe(false);
  });
  it("a versão sai do atualizadoEm que a tela recebeu (Date ou texto)", () => {
    expect(versaoDe(salvo)).toBe("2026-12-22T17:00:00.123Z");
    expect(versaoDe("2026-12-22T17:00:00.123Z")).toBe("2026-12-22T17:00:00.123Z");
    expect(versaoDe(null)).toBeUndefined();
  });
  it("o PUT confere a versão antes de gravar e o formulário a manda só na edição", () => {
    const rota = ler("app/api/equipamentos/[id]/route.ts");
    expect(rota).toMatch(/versaoVencida\(body\?\.versao, existente\.atualizadoEm\)/);
    expect(rota).toMatch(/status: 409/);
    const form = ler("components/forms/equipamento-form.tsx");
    expect(form).toMatch(/isEditing && \{ versao: versaoDe\(initialData\?\.atualizadoEm\) \}/);
    // o aviso aparece também na edição, rolando até ele (quem salva do fim da aba via a tela sem resposta)
    expect(form).toMatch(/erros\.erroDaApi\(/);
    expect(form.match(/<ResumoDeErros/g)?.length).toBe(2);
    expect(MSG_EQUIPAMENTO_ALTERADO).not.toMatch(/você|!/i);
  });
});

describe("VO-42 — próxima revisão do veículo", () => {
  const d = (s: string) => new Date(`${s}T12:00:00Z`);
  const m = (id: string, real: string, prox: string | null, km: number | null, criado = real) =>
    ({ id, dataRealizacao: d(real), criadoEm: d(criado), proximaData: prox ? d(prox) : null, proximaKm: km });

  it("manda a manutenção de realização mais recente, mesmo lançada antes de uma antiga", () => {
    const nova = m("nova", "2026-12-20", "2027-06-20", 55000, "2026-12-20");
    const antiga = m("antiga", "2026-03-10", "2026-09-10", 40000, "2026-12-21");
    expect(manutencaoQueDefine([nova, antiga])?.id).toBe("nova");
  });
  it("manutenção sem próxima data nem km não manda", () => {
    expect(manutencaoQueDefine([m("a", "2026-12-20", null, null)])).toBeNull();
    expect(manutencaoQueDefine([m("a", "2026-12-20", null, null), m("b", "2026-01-01", "2026-07-01", null)])?.id).toBe("b");
  });
  it("excluir a que definiu volta para a anterior; sem anterior, fica vazio", () => {
    const veiculo = { proximaRevisaoData: d("2027-06-20"), proximaRevisaoKm: 55000 };
    const removida = { proximaData: d("2027-06-20"), proximaKm: 55000 };
    expect(revisaoDepoisDeExcluir(veiculo, removida, [])).toEqual({ proximaRevisaoData: null, proximaRevisaoKm: null });
    const anterior = m("ant", "2026-06-01", "2026-12-01", 45000);
    expect(revisaoDepoisDeExcluir(veiculo, removida, [anterior])).toEqual({ proximaRevisaoData: d("2026-12-01"), proximaRevisaoKm: 45000 });
  });
  it("revisão digitada no cadastro (diferente da manutenção) não muda", () => {
    const veiculo = { proximaRevisaoData: d("2027-01-15"), proximaRevisaoKm: 60000 };
    expect(revisaoDepoisDeExcluir(veiculo, { proximaData: d("2027-06-20"), proximaKm: 55000 }, [])).toEqual({});
  });
  it("a rota só grava a revisão da manutenção mais recente e devolve a revisão que ficou", () => {
    const rota = ler("app/api/veiculos/[id]/manutencoes/route.ts");
    expect(rota).toMatch(/manutencaoQueDefine\(todas\)\?\.id === manutencao\.id/);
    expect(rota).toMatch(/revisaoDepoisDeExcluir\(veiculo, removida, restantes\)/);
    expect(rota.match(/revisaoDoVeiculo: await revisaoDoVeiculo\(id\)/g)?.length).toBe(2);
    expect(ler("components/forms/veiculo-form.tsx")).toMatch(/onRevisao=\{\(r\) => setForm\(\(f\) => \(\{ \.\.\.f, \.\.\.r \}\)\)\}/);
  });
});
