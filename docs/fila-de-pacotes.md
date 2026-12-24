# Fila de pacotes: onde parou (24/12/2026)

Cada pacote junta vários PRs revistos num ramo só, em cima do pacote anterior. De AL a AQ já está tudo na master (#2234, commit `56285db56`, e #2235, commit `cf09742a2`). Na fila, nesta ordem: AR, AS e AT.

## Situação

| Pacote | PRs | Ramo | Ponta | Vai para a master em |
|---|---|---|---|---|
| AL, AM e AN | 95 | `claude/pacote-fila-24-12-an` | `c2d9edb66` | #2234, já na master |
| AO | 7 | `claude/soma-ao` | `cdc190b93` | #2235, já na master |
| AP | 21 | `claude/soma-ap` | `80da4579b` | #2235, já na master |
| AQ | 13 | `claude/soma-aq` | `547d95605` | #2235, já na master |
| AR | 28 | `claude/pacote-fila-24-12-ar`, igual a `claude/soma-ar` | `a99e8d40f` | #2286, com a CI verde, pronto para o merge |
| AS | 22 | `claude/soma-as` | `dfcbc107c` | #2291, aberto sobre o #2286 na ponta `98b3c0e3f` |
| AT | 29 | `claude/soma-at` | a ponta do ramo | sem PR ainda |

- **AR, AS e AT:** cada ramo já contém os anteriores.
- **Base do #2291:** o ramo do #2286. A CI dele foi cancelada para dar a vez ao AR. Quando o AR entrar, a base passa para a `master` e a ponta de `claude/soma-as` vai para `claude/pacote-fila-24-12-as` num push só.
- **Suíte inteira:** só na CI do PR de cada pacote.
- **Telas dos pacotes:** o financeiro fica com a sessão Detalhe do lançamento, e o operacional, com a Tela da ordem de serviço.

## O que já passou e o que falta testar

### AR

- **PRs, na ordem:** #2202, #2203, #2204, #2205, #2206, #2210, #2201, #2208, #2212, #2211, #2207, #2209, #2213, #2214, #2215, #2216, #2217, #2218, #2219, #2227, #2223, #2220, #2221, #2222, #2225, #2226, #2200 e #2228. A ponta `711193fc5` do #2022 também está nele.
- **Passou:** tipos do projeto inteiro sem erro, as travas do projeto e os testes ligados aos arquivos mudados (6.890 sem banco e 1.249 com banco).
- **Suíte inteira:** fica por conta da CI do #2286. Fora dela, um quarto (745 arquivos, com banco) passou em outra nuvem.
- **Telas:** Mapa, viagens, hodômetro, custo da frota, contrato, fatura, conciliação, sino e Perguntar no app conferidos em 1440 e 390. Ctrl+Enter, setas da conciliação, DRE do ano e desconto do orçamento também conferidos. Rotinas só com teste automático.
- **Ctrl+Enter com um grupo do menu lateral ou uma dica aberta:** não salva nem fecha a tela cheia; o clique em Salvar funciona. O conserto entra pelo AS.
- **Também entram pelo AS:** a OS aberta pelo Mapa volta para o Mapa, a barra de baixo não cobre o sino abaixo de 1024 px e o custo por veículo segue o veículo informado na despesa.
- **Olhar primeiro na tela:** Mapa, Conciliação com cartão e nome de outra pessoa, ficha do contrato público, Documentos no portal da loja e a pergunta à Frivo IA no app.

### AS

- **PRs, na ordem:** #2230, #2231, #2232, #2233, #2254, #2236, #2237, #2239, #2240, #2241, #2243, #2244, #2246, #2247, #2248, #2249, #2250, #2251, #2253, #2255, #2256 e #2252.
- **Fora até novo aviso:** #2229 (sendo refeito sobre o #2189). O #2238, o #2242 e o #2245 entraram no AT.
- **Passou:** as travas do projeto (681 arquivos), os 73 arquivos de teste sem banco e os 51 com banco que os PRs mudaram, e os testes de comissão. Os 273 arquivos ligados aos conflitos também passaram. Tipos sem erro, conferidos no AT, que contém o AS.
- **Falta:** a suíte inteira, na CI do #2291, e as telas. As correções chegam em `claude/soma-as-correcoes`.
- **Passou em outra nuvem:** build de produção, um terço da suíte sem banco (6.815 testes) e o PDF do PMOC de um local e do plano inteiro.
- **Olhar primeiro:**
  - relatórios de vendas, Relação e Posição de contas: a leitura rápida do #2254 com a regra da fatura vencida sem nota;
  - comissão do técnico: regra inativada não apaga a prevista (#2246), agora com a leitura em lote do AQ;
  - documento do PMOC de um local só: o contato responsável sai uma vez (#2237);
  - listas de Configurações: Marcas, Unidades, Locais de estoque e Categorias de produto seguem o botão Ações do Conta Azul, e as demais têm Editar e Excluir na linha (#2251).

### AT

- **PRs, na ordem:** #2257, #2258, #2260, #2261, #2262, #2273, #2263, #2264, #2265, #2269, #2266, #2267, #2268, #2271, #2272, #2238, #2242, #2245, #2274, #2275, #2276, #2277, #2278, #2279, #2280, #2281, #2282, #2283 e #2284.
- **Fora até novo aviso:** #2259 (em correção) e #2270 (espera decisão do dono do produto).
- **Uma regra só para o nome na linha do banco (#2211, #2253 e #2279):** `nomeConfere`, em `lib/financeiro/conciliacao.ts`.
  - O nome de outro cliente ou fornecedor do cadastro tira o lançamento da sugestão.
  - O nome fora do cadastro só sugere, e uma pessoa confere.
  - O lançamento sem cliente, com um nome na linha do banco, é sugerido e não concilia sozinho.
- **E-mail Orçamento enviado (#2242 com o AS):** a opção continua fora de E-mails automáticos.
- **Envio do PMOC (#2242 com o documento por local):** o plano de um local segue os contatos daquele local, e o documento de um local só vai ao responsável por ele.
- **Boleto pago em conta já recebida (#2280):** o aviso novo convive com a confirmação de pagamento. A emissão do Inter não mudou.
- **Demais conflitos:** linhas vizinhas; os dois lados ficaram.
- **Passou:** tipos do projeto inteiro (8.238 arquivos), os testes que os PRs mudaram, os 177 arquivos ligados aos conflitos (89 sem banco e 88 com banco) e as travas de linguagem e de empresa em toda consulta. O teste do envio do PMOC por local espera os destinatários em lista (#2242).
- **Falta:** abrir o PR, a suíte inteira e o build na CI dele, e as telas.
- **Olhar primeiro:**
  - conciliação: sugestão e automática com o nome de outro cliente na linha do banco, e o débito com juros;
  - editor de orçamento: Medir ambiente e as fotos (#2272) junto do desconto por pavimento;
  - ficha da OS: o equipamento desinstalado (#2260) junto do aviso de alteração por outra pessoa;
  - app do técnico: a visita não iniciada ontem (#2258) junto dos veículos na despesa.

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
| AT | `2027-07-15_equipamento_faixa_temperatura.sql` |

## Decisões de 24/12

- **Desconto e preço por linha no orçamento (`e32301277` e `7c3632d6d`):** valem para todos os orçamentos, com uma conta só, sem coluna nova e sem SQL. Os quatro já enviados não têm desconto nem imposto, então nada muda para quem recebeu. Entram pelo AR.
- **Agendador de relatórios:** a confirmação ao salvar com e-mail de fora da empresa fica.
- **Consertos de permissão:** a varredura dos Pacotes AM a AP está em `docs/varredura/permissao-pacotes-am-ap-24-12.md`, e os consertos estão no #2235.

## Pendências pequenas

- **PIX devolvido na seleção em lote:** em Selecionar lançamentos, Encontramos, o PIX que foi devolvido ainda entra, e o Conciliar em lote daria baixa nele. O #2214 só tratou a conciliação automática. A sessão Assinatura está com o conserto.
- **Tipos com a pasta `.next` compilada:** `app/(dashboard)/financeiro/fornecedores/page.tsx` acusa TS2344. Já está assim na master e não aparece sem a pasta.
- **Celular em 390, já na master:** o filtro Todas as etapas da obra passa da borda, e o aviso de vigência vencida em Contratos encosta na borda do cartão.

## Como retomar

1. **AR:** com a CI do #2286 verde, merge.
2. **AS:** passar a base do #2291 para a `master` depois do AR, com a CI verde, merge.
3. **AT:** abrir o PR sobre o AS.
4. **Correções de quem testa:** chegam em `claude/soma-XX-correcoes`. Ler a diferença antes de juntar. Conserto de junção entra, e regra nova espera decisão.
5. **Conflitos:** manter os dois lados. No financeiro vale o Conta Azul, e no operacional, o Field. A emissão de boleto do Inter não muda em nenhum caso.
