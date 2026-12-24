/**
 * Caçada, 39ª volta: a tela fica velha. O Next guarda a página visitada, e o Voltar do navegador mostra a guardada. Quem grava
 * precisa pedir `router.refresh()`, que joga fora o que está guardado. Sem isso:
 *  - faturar o orçamento e voltar mostrava "A faturar", com o botão ativo;
 *  - salvar uma configuração, sair e voltar mostrava o valor antigo, e o Salvar desfazia a mudança.
 * Este teste lê o código e trava os dois formatos.
 */
import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";

const RAIZ = process.cwd();
const arquivos = ["components", "app"].flatMap((r) => (readdirSync(path.join(RAIZ, r), { recursive: true }) as string[]).filter((f) => f.endsWith(".tsx")).map((f) => `${r}/${f.replaceAll("\\", "/")}`))
  // O app do técnico tem outro caminho (funciona sem internet), e o admin é do dono do Frivo
  .filter((f) => !/tecnico|\/admin\//.test(f));
const ler = (f: string) => readFileSync(path.join(RAIZ, f), "utf8");
const GRAVA = /method:\s*(?:\w[^,}]*\?\s*)?["'](?:POST|PUT|PATCH|DELETE)["']/;

describe("quem grava e vai para outra tela pede a releitura", () => {
  // Só consultam por POST, ou quem relê é a função chamada antes
  const DISPENSA: Record<string, string> = {
    "components/relatorios/novo-personalizado.tsx": "a sugestão não grava nada",
    "components/portal/portal-definir-senha-form.tsx": "vai para o login",
    "components/equipamentos/conferir-cadastro-client.tsx": "a navegação é só o filtro",
    "components/fiscal/cancelar-nfse.tsx": "mudou() já relê",
    "components/financeiro/conciliacao/janelas.tsx": "releu ao importar; aqui só abre as pendentes",
  };
  it("router.push depois de gravar vem com router.refresh", () => {
    const faltam: string[] = [];
    for (const f of arquivos) {
      if (DISPENSA[f]) continue;
      const linhas = ler(f).split("\n");
      linhas.forEach((l, i) => {
        if (!/router\.push\(/.test(l) || /onClick=|onChange=/.test(l)) return;
        const antes = linhas.slice(Math.max(0, i - 22), i + 1).join("\n");
        const perto = linhas.slice(Math.max(0, i - 8), i + 5).join("\n");
        if (GRAVA.test(antes) && !/router\.refresh\(\)/.test(perto)) faltam.push(`${f}:${i + 1}`);
      });
    }
    expect(faltam).toEqual([]);
  });
});

describe("tela que recebe o dado do servidor e grava pede a releitura", () => {
  // O dado inicial não vem guardado na página: a tela busca ao abrir, ou quem a abriu é que relê
  const TELAS = [
    ...["numeracao-client", "comissoes-client", "retornos-config-client", "impressao-os-client", "fila-agenda-client", "horario-comercial-client", "despesas-reembolso-client",
      "qr-config-client", "ocorrencias-client", "orcamento-padroes-client", "preco-custo-config", "envio-relatorio-client", "tela-inicial-client", "responsaveis-tecnicos",
      "faturar-mes-config-client"].map((f) => `components/config/${f}.tsx`),
    "components/contador/acessos-contador.tsx", "components/contador/pacote-contador.tsx", "components/contador/fechamento-mes.tsx",
    "components/ia/niveis-autonomia.tsx", "components/financeiro/agendador-relatorios.tsx", "components/compras/pedido-painel.tsx",
    "components/estoque/separacao-os.tsx", "components/equipamentos/manuais-client.tsx",
  ];
  it.each(TELAS)("%s", (f) => { expect(ler(f)).toContain("router.refresh()"); });

  it("tela de Configurações que nasce com o dado do servidor e grava não fica sem a releitura", () => {
    const faltam = arquivos.filter((f) => f.startsWith("components/config/")).filter((f) => {
      const s = ler(f);
      return GRAVA.test(s) && /useState(?:<[^>]*>)?\(\s*(?:\(\)\s*=>\s*)?inicial\b/.test(s) && !/router\.refresh\(\)|location\.reload\(\)/.test(s);
    });
    expect(faltam).toEqual([]);
  });
});
