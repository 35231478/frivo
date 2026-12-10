# Contas a pagar e a receber: o que é comum

Decisão do Edione (09/12): o formulário da Nova despesa é o **mesmo componente** da Nova receita, com as
mesmas decisões. Este documento é o pedido à sessão de Contas a receber (`docs/contas-receber/`, PR #654):
o que cada peça comum precisa aceitar para servir aos dois lados, sem um segundo caminho.

**A regra de divisão.** A sessão de Contas a receber constrói cada peça comum, já com o tipo como parâmetro.
A sessão de Contas a pagar liga a despesa nela, no PR seguinte (`proposta.md`, seção 7). Nenhum lado copia
o componente do outro.

## O que preciso da sessão de Contas a receber

| # | Peça | Pedido | No PR do receber |
|---|---|---|---|
| 1 | **Formulário** | Um componente só (por exemplo `components/financeiro/lancamento/form-lancamento.tsx`) com `tipo: "receita" \| "despesa"`, e não um `cobranca-form` reescrito. O tipo decide: rótulo e entidade da contraparte (Cliente obrigatório × Fornecedor opcional, com os colaboradores num grupo no fim), categorias do tipo, "Conta de recebimento" × "Conta de pagamento", NSU só na receita, a rota de gravar e os textos do aviso | 1 |
| 2 | **Encaixes da despesa** | Lugares para campos que só a despesa tem, sem lógica de despesa dentro do componente: um encaixe ao lado da contraparte (Pedido de compra), um no fim de "Informações do lançamento" (Obra), um abaixo da forma de pagamento (Linha digitável do boleto) e um dentro da repetição (Valor a confirmar) | 1 |
| 3 | **Chave Repetir lançamento** | Na despesa do Conta Azul ela fica **acima** do título "Condição de pagamento" ("Repetir lançamento?"); no rascunho da receita está ao lado do título. Conferir no print da receita e usar a mesma posição nos dois, a do Conta Azul | 1 |
| 4 | **Campo de dinheiro e "N/M"** | `components/ui` (campo de dinheiro) e `rotuloNoConjunto(n, total)` aceitando `total` nulo (repetição sem fim que já existe no pagar: mostra só "5") | 1 |
| 5 | **Plano de categorias** | O PR 2 já cobre os dois tipos. Pedido: `categorias_padrao.origem` aceitar também as origens automáticas da despesa (NOTA_COMPRA, DESPESA_CAMPO, VEICULO, COMISSAO); a nota de compra continua usando primeiro o padrão aprendido do fornecedor, e a despesa de campo o mapa de Configurações | 2 |
| 6 | **Rateio** | `lib/financeiro/rateio.ts` puro e o bloco da tela sem nada de receita; as tabelas da despesa (`conta_pagar_rateios`, `conta_pagar_rateio_centros`) com o mesmo desenho | 3 |
| 7 | **Repetição** | O módulo `lib/financeiro/recorrencia.ts` sai de `conta-pagar-recorrencia.ts` sem mudar o comportamento do pagar. Atalhos e término por parâmetro; se o Edione mantiver "sem data para terminar" na despesa (pergunta 1 de `perguntas.md`), a opção fica disponível só para quem pedir. O índice novo (regra, número da ocorrência) nos dois lados | 4 |
| 8 | **Anexo** | Componente e rotas genéricos por tipo; a tabela de cada lado com o mesmo desenho (`conta_pagar_anexos`) | 5 |
| 9 | **Lista** | A célula "Resumo do lançamento" (N/M, ícone de repetição, etiquetas de categoria e centro, contraparte, origem do Frivo no fim), a faixa dos cards, a barra da seleção em cima da tabela, o filtro "Conta" e a coluna da data efetiva com a previsão ("Recebimento" × "Pagamento") como peças comuns. A barra vermelha da vencida (pergunta 3 do pagar) vale para os dois | 6 |
| 10 | **Lote** | As ações novas no `AcoesLote` comum, com as regras por tipo em `lib/financeiro/acoes-lote.ts`: definir como em aberto, alterar valor, alterar conta, alterar vencimento e/ou previsão. "Agendado" só no tipo pagar; o encaixe para ele | 7 |
| 11 | **Relação imprimível** | O PDF da relação com o tipo como parâmetro | 8 |
| 12 | **Vocabulário** | Os nomes do Conta Azul nos dois lados ao mesmo tempo, para não nascer "Definir como recebido" e "Dar como pago" na mesma semana. Lista na Parte 5 das duas propostas | todos |

## O que a sessão de Contas a pagar entrega para o comum

- **A conta de pagamento** (PR P0): a mesma conta padrão e o mesmo seletor de Contas bancárias do receber, no
  pagamento e no lote. Pode ir antes do PR 1 do receber.
- **A conta obrigatória** (pergunta 7, PR P0b): a regra pura `lib/financeiro/conta-obrigatoria.ts` (uma chave
  por lado, os rótulos e as mensagens dos dois lados) e o campo `components/financeiro/campo-conta-bancaria.tsx`.
  O pagar já liga. Para o receber: pôr `receber: true` em `CONTA_OBRIGATORIA`, usar o `CampoContaBancaria
  lado="receber"` no informar recebimento, chamar `motivoSemConta("receber", …)` na tela e na rota do
  recebimento, e no lote passar a conta escolhida ao `motivoLoteReceber`, como o `motivoLotePagar` já faz.
- **A repetição de hoje**, que vira o módulo comum: os testes do pagar (`conta-pagar-recorrencia*.test.ts`,
  `conta-pagar-recorrentes-*.test.ts`) continuam passando sem mudança quando o módulo sair do lugar.
- **Os testes dos dois tipos** no teste de DOM do formulário comum, a cada PR que ligar a despesa.

## Uma decisão para as duas sessões juntas

A pergunta 1 do pagar (repetição sem fim) mexe no módulo comum. Se o Edione mantiver o "sem data para
terminar" na despesa, o módulo carrega as duas formas e o "N/M" aceita total vazio; se não, as regras sem fim
de hoje rodam até acabar e o passo do cron sai depois. A resposta vem antes do PR 4 do receber.
