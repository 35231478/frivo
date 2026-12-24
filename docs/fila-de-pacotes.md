# Fila de pacotes: onde parou (24/12/2026)

Cada pacote junta vários PRs revistos num ramo só, em cima do pacote anterior. A ordem é AL, AM, AN, AO, AP, AQ e AR. O AI + AJ + AK (#2173) já está na master, no commit `79cf11249`.

## Situação

| Pacote | PRs | Ramo | Ponta | Vai para a master em |
|---|---|---|---|---|
| AL | 42 | `claude/soma-al` | `d17fff2ff` | #2234 |
| AM | 31 | `claude/soma-am` | `67f770383` | #2234 |
| AN | 22 | `claude/soma-an` | `c2d9edb66` | #2234 |
| AO | 7 | `claude/soma-ao` | `94e902fca` | #2235 |
| AP | 21 | `claude/soma-ap` | `9837ea1ec` | #2235 |
| AQ | 13 | `claude/soma-aq` | `be8a6bcc4` | #2235 |
| AR | 28 | `claude/soma-ar` | a ponta do ramo | sem PR ainda |

- **#2234 (AL + AM + AN):** ramo `claude/pacote-fila-24-12-an`, base `master`.
- **#2235 (AO + AP + AQ):** ramo `claude/pacote-fila-24-12-aq`, base no ramo do #2234. Depois que o #2234 entrar, conferir se a base passou para `master` antes do merge.

## O que já passou e o que falta testar

### AL + AM + AN (#2234)

- **Passou:** partes 1 a 4 de 8 da suíte, 1.451 arquivos. Três caíram por causa do próprio teste, já corrigidos.
- **AM, em outra nuvem:** tipos do projeto inteiro, build, telas em 1440 e 390, os 1.769 arquivos sem banco e as partes 1 a 3 de 12 com banco.
- **AL, em outra nuvem:** partes 1 a 11 de 12 com banco e cerca de cinco sextos dos tipos.
- **Falta:** a CI do PR, com a suíte inteira. O AN não tem fechamento de quem testa.

### AO + AP + AQ (#2235)

- **Passou:** tipos do código na ponta `f151c1aed` e os testes ligados a cada conflito e a cada correção.
- **AO, orçamentos:** roteiro clicado em 1440 e 390, com o mesmo total no link, no PDF, na OS, na venda, na obra e na fatura. O roteiro incluía os dois commits que ficaram de fora.
- **AO, PMOC:** tipos do projeto, partes 1 a 5 de 12 com banco e 1 a 7 de 12 sem banco.
- **AP, em outra nuvem:** build, telas em 1440 e 390, 8 de 16 partes sem banco e 8 de 30 com banco.
- **Falta:** a CI do PR, com a suíte inteira. **Nenhuma tela do AQ foi conferida depois da junção, e ninguém assumiu o teste completo dele.** Olhar primeiro: teclado nas listas de escolha e nos itens do orçamento (#2191 a #2196), Contas a pagar, DRE do ano (#2198) e o registro das rotinas (#2188 e #2189).

### AR (sem PR)

- **PRs, na ordem:** #2202, #2203, #2204, #2205, #2206, #2210, #2201, #2208, #2212, #2211, #2207, #2209, #2213, #2214, #2215, #2216, #2217, #2218, #2219, #2227, #2223, #2220, #2221, #2222, #2225, #2226, #2200 e #2228.
- **Passou:** tipos do código sem erro, os 72 arquivos de teste que os PRs mudaram, as travas do projeto e os testes ligados aos arquivos em conflito.
- **Falta:** tipos dos testes, suíte inteira, build e telas. A sessão que testou o AK assumiu o teste e devolve em `claude/soma-ar-correcoes`.
- **Olhar primeiro na tela:** Mapa (pino com a ordem da rota e o atraso, grupo com a foto, botão Atualizar), Conciliação com cartão e nome de outra pessoa, ficha do contrato público, Documentos no portal da loja e a pergunta à Frivo IA no app.

## Arquivos de SQL

Todos só criam, e todos já foram aplicados em produção pelo dono do produto. Nenhum precisa rodar de novo.

| Pacote | Arquivo em `prisma/sql/` |
|---|---|
| AL | `2027-07-15_atividade_formularios.sql` |
| AN | `2027-07-15_acessos_portal_eventos.sql` |
| AN | `2027-07-15_conferencia_mudanca.sql` |
| AN | `2027-07-15_orcamento_pavimento_ambiente.sql` |
| AO | `2027-07-16_orcamento_desconto_pavimento.sql` |
| AR | `2027-07-15_despesa_litros_veiculo.sql` |

## Consertos de permissão

A varredura dos Pacotes AM a AP está em `docs/varredura/permissao-pacotes-am-ap-24-12.md`. Os consertos do AM entraram pelo AO, no #2235, para não reiniciar a CI do #2234. O custo na lista da Frivo IA e o documento do PMOC no portal já estão assim na master, então o #2235 deve entrar logo depois do #2234.

O agendador de relatórios ganhou uma confirmação ao salvar com e-mail de fora da empresa. É o único comportamento novo do lote.

## Fora dos pacotes, à espera de decisão

Dois commits de `claude/soma-ao-correcoes` mudam o que o cliente vê no link e no PDF do orçamento, também no que já foi enviado:

- **`e32301277`:** o desconto em reais aparece como foi digitado, e o imposto fica todo no preço dos itens. Hoje, R$ 1.500,00 aparece como R$ 1.503,29.
- **`7c3632d6d`:** o mesmo serviço, em várias linhas, sai com o mesmo preço em todas.

Os dois vão juntos, nesta ordem, depois do #2161. O total aprovado não muda. O link calcula de novo ao abrir, por isso o orçamento já enviado passa a mostrar os valores novos. Os outros quatro commits do mesmo lote, só de aparência, entraram no AO.

## Para o próximo pacote

- **#2253:** a conciliação sugere o débito pago com juros. Entra depois do #2211, que está no AR.

## Pendências pequenas

- **Troca de palavras:** `node scripts/linguagem/trocar.mjs --conferir` aponta 17 trocas em 13 arquivos. Nenhum teste cobra.
- **Tipos com a pasta `.next` compilada:** `app/(dashboard)/financeiro/fornecedores/page.tsx` acusa TS2344. Já está assim na master e não aparece sem a pasta.
- **Celular em 390, já na master:** o filtro Todas as etapas da obra passa da borda, e o aviso de vigência vencida em Contratos encosta na borda do cartão.

## Como retomar

1. **#2234:** com a CI verde, merge. Se cair um teste, corrigir no ramo dele e levar para `claude/pacote-fila-24-12-aq` e para `claude/soma-ar`, com merge.
2. **#2235:** depois do #2234, conferir a base e a CI, e fazer o merge.
3. **AR:** juntar a master em `claude/soma-ar`, rodar tipos e suíte, conferir as telas acima e abrir o PR com base na `master`.
4. **Correções de quem testa:** chegam em `claude/soma-XX-correcoes`. Ler a diferença antes de juntar. Conserto de junção entra, e regra nova espera decisão.
5. **Conflitos:** manter os dois lados. No financeiro vale o Conta Azul, e no operacional, o Field. A emissão de boleto do Inter não muda em nenhum caso.
