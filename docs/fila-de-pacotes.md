# Fila de pacotes: onde parou (24/12/2026)

Cada pacote junta vários PRs revistos num ramo só, em cima do pacote anterior. AL, AM e AN já estão na master (#2234, commit `56285db56`). Na fila, nesta ordem: AO + AP + AQ, AR e AS.

## Situação

| Pacote | PRs | Ramo | Ponta | Vai para a master em |
|---|---|---|---|---|
| AL, AM e AN | 95 | `claude/pacote-fila-24-12-an` | `c2d9edb66` | #2234, já na master |
| AO | 7 | `claude/soma-ao` | `cdc190b93` | #2235 |
| AP | 21 | `claude/soma-ap` | `80da4579b` | #2235 |
| AQ | 13 | `claude/soma-aq` | `547d95605` | #2235 |
| AR | 28 | `claude/soma-ar` | a ponta do ramo | PR próprio, sobre o #2235 |
| AS | 22 | `claude/soma-as` | a ponta do ramo | sem PR ainda |

- **#2235 (AO + AP + AQ):** ramo `claude/pacote-fila-24-12-aq`, base já em `master`. Não recebe mais push: conserto novo vai para o AR.
- **AR e AS:** cada ramo já contém os anteriores.

## O que já passou e o que falta testar

### AO + AP + AQ (#2235)

- **Passou na CI, na ponta `547d95605`:** suíte inteira (8 de 8 partes), tipos e build. O robô ainda rodava.
- **AO, em outra nuvem:** suíte sem banco inteira e 9 de 12 partes com banco. As falhas já estão corrigidas na ponta.
- **AO, orçamentos:** roteiro clicado em 1440 e 390, com o mesmo total no link, no PDF, na OS, na venda, na obra e na fatura.
- **AP, em outra nuvem:** build e telas em 1440 e 390.
- **Falta:** conferir as telas do AQ em 1440 e 390 (sessão Detalhe do lançamento).

### AR

- **PRs, na ordem:** #2202, #2203, #2204, #2205, #2206, #2210, #2201, #2208, #2212, #2211, #2207, #2209, #2213, #2214, #2215, #2216, #2217, #2218, #2219, #2227, #2223, #2220, #2221, #2222, #2225, #2226, #2200 e #2228. A ponta `711193fc5` do #2022 também está nele.
- **Passou:** tipos do projeto inteiro sem erro, as travas do projeto e os testes ligados aos arquivos mudados (6.890 sem banco e 1.249 com banco).
- **Em teste:** suíte inteira, dividida em quatro partes entre quatro nuvens, e telas em 1440 e 390. As correções chegam em `claude/soma-ar-correcoes`.
- **Olhar primeiro na tela:** Mapa, Conciliação com cartão e nome de outra pessoa, ficha do contrato público, Documentos no portal da loja e a pergunta à Frivo IA no app.

### AS

- **PRs, na ordem:** #2230, #2231, #2232, #2233, #2254, #2236, #2237, #2239, #2240, #2241, #2243, #2244, #2246, #2247, #2248, #2249, #2250, #2251, #2253, #2255, #2256 e #2252.
- **Fora até novo aviso:** #2229 (sendo refeito sobre o #2189), #2238, #2242 e #2245 (em ajuste em Cadastros).
- **Passou:** os 73 arquivos de teste sem banco que os PRs mudaram, os testes de comissão com banco, as travas de linguagem e de empresa em toda consulta. Os tipos do código deram dois erros, já corrigidos; os testes com banco dos PRs e as outras travas seguem rodando.
- **Falta:** suíte inteira, build e telas.
- **Olhar primeiro:**
  - relatórios de vendas, Relação e Posição de contas: a leitura rápida do #2254 com a regra da fatura vencida sem nota;
  - comissão do técnico: regra inativada não apaga a prevista (#2246), agora com a leitura em lote do AQ;
  - documento do PMOC de um local só: o contato responsável sai uma vez (#2237);
  - listas de Configurações: Marcas, Unidades, Locais de estoque e Categorias de produto seguem o botão Ações do Conta Azul, e as demais têm Editar e Excluir na linha (#2251).

## Arquivos de SQL

Todos só criam, e todos já foram aplicados em produção pelo dono do produto. Nenhum precisa rodar de novo. O AS não tem SQL.

| Pacote | Arquivo em `prisma/sql/` |
|---|---|
| AL | `2027-07-15_atividade_formularios.sql` |
| AN | `2027-07-15_acessos_portal_eventos.sql` |
| AN | `2027-07-15_conferencia_mudanca.sql` |
| AN | `2027-07-15_orcamento_pavimento_ambiente.sql` |
| AO | `2027-07-16_orcamento_desconto_pavimento.sql` |
| AR | `2027-07-15_despesa_litros_veiculo.sql` |

## Decisões de 24/12

- **Desconto e preço por linha no orçamento (`e32301277` e `7c3632d6d`):** valem para todos os orçamentos, com uma conta só, sem coluna nova e sem SQL. Os quatro já enviados não têm desconto nem imposto, então nada muda para quem recebeu. Entram pelo AR.
- **Agendador de relatórios:** a confirmação ao salvar com e-mail de fora da empresa fica.
- **Consertos de permissão:** a varredura dos Pacotes AM a AP está em `docs/varredura/permissao-pacotes-am-ap-24-12.md`, e os consertos estão no #2235.

## Pendências pequenas

- **Tipos com a pasta `.next` compilada:** `app/(dashboard)/financeiro/fornecedores/page.tsx` acusa TS2344. Já está assim na master e não aparece sem a pasta.
- **Celular em 390, já na master:** o filtro Todas as etapas da obra passa da borda, e o aviso de vigência vencida em Contratos encosta na borda do cartão.

## Como retomar

1. **#2235:** com a CI verde, merge.
2. **AR:** com as quatro partes da suíte verdes, abrir o PR sobre o #2235, ou sobre a `master` se ele já tiver entrado.
3. **AS:** juntar em `claude/soma-as` a ponta do AR, rodar suíte, build e telas e abrir o PR.
4. **Correções de quem testa:** chegam em `claude/soma-XX-correcoes`. Ler a diferença antes de juntar. Conserto de junção entra, e regra nova espera decisão.
5. **Conflitos:** manter os dois lados. No financeiro vale o Conta Azul, e no operacional, o Field. A emissão de boleto do Inter não muda em nenhum caso.
