/** Achar uma configuração escrevendo do seu jeito (22/12): palavras soltas, sinônimos, opção de dentro; e onde cada uma vale */
import { existsSync, readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { ITENS_CONFIGURACOES } from "@/lib/navegacao/configuracoes";
import { buscarNoItem } from "@/lib/navegacao/busca-config";
import { OPCOES_CONFIG } from "@/lib/navegacao/opcoes-config";
import { ONDE_VALE } from "@/lib/navegacao/onde-vale";

const raiz = path.join(__dirname, "../..");
const buscar = (q: string) => ITENS_CONFIGURACOES.flatMap((i) => { const a = buscarNoItem(i, q); return a ? [{ id: i.id, ...a }] : []; }).sort((a, b) => a.ordem - b.ordem);
const primeiro = (q: string) => buscar(q)[0]?.id;

describe("busca de Configurações", () => {
  it.each([
    ["logotipo", "empresa"], ["cor do portal", "portal"], ["avaliação do cliente", "preferencias"], ["cliente avaliação", "preferencias"], ["multa boleto", "cobrancas"], ["juros", "cobrancas"],
    ["lembrete de cobrança", "regua-cobranca"], ["marca dagua", "app-colaborador"], ["backup", "exportar-dados"], ["mandar relatório automático", "envio-relatorio"],
    ["garantia", "orcamento"], ["validade do orçamento", "orcamento"], ["cep obrigatorio", "cadastro-clientes"], ["estoque veiculo", "materiais-campo"], ["gps", "app-colaborador"],
    ["permissões", "perfis"], ["motivo de pausa", "motivos-pausa"], ["certificado digital", "dados-fiscais"], ["e-mail transacional", "email"], ["preferências", "preferencias"],
  ])("%s → %s", (q, id) => { expect(buscar(q).map((a) => a.id)).toContain(id); });

  it("o nome da tela vem antes da opção de dentro", () => {
    expect(primeiro("portal do cliente")).toBe("portal");
    expect(primeiro("comissões")).toBe("comissoes");
    expect(primeiro("relatório")).toBe("impressao-os");
  });
  it("diz qual opção casou", () => {
    expect(buscar("avaliação").find((a) => a.id === "preferencias")?.opcao).toBe("Pedir avaliação do cliente");
    expect(buscar("cor portal").find((a) => a.id === "portal")?.opcao).toBe("Cor primária do portal");
  });
  it("sigla curta só pela palavra, e o que não existe não acha nada", () => {
    expect(buscar("iss").map((a) => a.id).sort()).toEqual(["dados-fiscais", "orcamento", "servicos"]);
    expect(buscar("xyzzy")).toEqual([]);
    expect(buscar("   ")).toEqual([]);
  });
});

/** Todo o texto das telas (componentes e as listas de rótulos em lib) */
const fontes = (() => {
  const ler = (d: string): string[] => readdirSync(path.join(raiz, d), { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? ler(`${d}/${e.name}`) : /\.tsx?$/.test(e.name) ? [readFileSync(path.join(raiz, d, e.name), "utf8")] : []);
  return [...ler("components/config"), ...ler("components/equipes"), ...ler("components/fiscal"), ...ler("lib/relatorio-os"), ...ler("lib/relatorio-envio"), readFileSync(path.join(raiz, "components/forms/configuracoes-client.tsx"), "utf8")].join("\n");
})();

describe("as opções e os lugares existem de verdade", () => {
  it("cada opção da busca é um texto da tela", () => {
    for (const [id, opcoes] of Object.entries(OPCOES_CONFIG)) {
      expect(ITENS_CONFIGURACOES.some((i) => i.id === id), id).toBe(true);
      for (const o of opcoes) expect([id, o, fontes.includes(o)]).toEqual([id, o, true]);
    }
  });
  it("cada tela diz onde vale (menos as que são um serviço, não uma regra), e cada link abre uma página", () => {
    const semLugar = ITENS_CONFIGURACOES.filter((i) => !i.pagina && !ONDE_VALE[i.id]).map((i) => i.id).sort();
    expect(semLugar).toEqual(["conferencia-mudanca", "encerrar-conta", "exportar-dados", "frivo-ia", "implantacao", "importar-dados"]);
    for (const l of Object.values(ONDE_VALE).flat()) if (l.href) expect(existsSync(path.join(raiz, "app/(dashboard)", l.href, "page.tsx")), l.href).toBe(true);
  });
  it("a lista inclui as telas que mudam de fato", () => {
    const tem = (id: string, ...rotulos: string[]) => expect(ONDE_VALE[id].map((l) => l.rotulo), id).toEqual(expect.arrayContaining(rotulos));
    tem("horario-comercial", "Agenda", "Contratos");
    tem("numeracao", "Contas a receber", "Contas a pagar", "Obras", "Compras");
    tem("marcadores", "Ordens de serviço", "Orçamentos", "Clientes");
    tem("tabelas-preco", "Contratos");
    tem("regua-cobranca", "WhatsApp ao cliente");
  });
  it("todo interruptor explica o efeito antes de ligar (na ⓘ ou na linha de baixo)", () => {
    const sem: string[] = [];
    for (const arq of ["forms/configuracoes-client", "config/qr-config-client", "config/portal-config-client", "config/ocorrencias-client", "config/orcamento-padroes-client", "config/regua-cobranca-config",
      "config/faturar-mes-config-client", "config/email-config-client", "config/whatsapp-preferencias", "config/impressao-os-client", "config/checklist-diario-config", "config/comissoes-client", "equipes/app-colaborador-client"]) {
      const src = readFileSync(path.join(raiz, "components", `${arq}.tsx`), "utf8");
      for (const t of src.split("<ToggleSwitch").slice(1)) {
        const tag = t.slice(0, t.indexOf("/>"));
        if (!/\bdica=|\bdescription=/.test(tag)) sem.push(`${arq}: ${/label=(\S.{0,50})/.exec(tag)?.[1]}`);
      }
    }
    expect(sem).toEqual([]);
  });
});
