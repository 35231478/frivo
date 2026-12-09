# Nova conta a receber: diagnóstico

Fase 1, só documento. A tela de hoje (`/financeiro/contas-receber/nova`) comparada, campo por campo, com o
"Nova receita" do Conta Azul, que o Edione usa hoje e quer igual. Escopo: a receita avulsa, que não nasce de
OS, orçamento, medição nem contrato, e sem nota fiscal.

Prints com a empresa de demonstração (dados fictícios, `scripts/vendas/seed-demo.ts`), banco local, master
`ef8d0d60`. A conta "Conta principal" foi marcada como padrão para mostrar o comportamento do #636.

## 1. A tela de hoje

| 1366 | 390 |
|---|---|
| ![Vazia](prints/antes-vazia-1366.png) | <img width="260" src="prints/antes-vazia-390.png"> |
| ![À vista](prints/antes-a-vista-1366.png) | <img width="260" src="prints/antes-a-vista-390.png"> |
| ![Parcelado](prints/antes-parcelado-1366.png) | <img width="260" src="prints/antes-parcelado-390.png"> |

A entrada é o botão "Nova conta" da lista (`prints/antes-lista-1366.png`).

Peças envolvidas:

| Peça | Arquivo |
|---|---|
| Página | `app/(dashboard)/financeiro/contas-receber/nova/page.tsx` |
| Formulário | `components/financeiro/cobranca-form.tsx` |
| Parcelas | `components/financeiro/editor-parcelas.tsx`, `lib/financeiro/parcelas.ts`, `lib/financeiro/parcelas-server.ts` |
| Gravação | `app/api/contas-receber/route.ts` (POST) |
| Editar a conta | `components/financeiro/conta-receber-acoes.tsx` (modal Editar) |
| Repetição (só em contas a pagar) | `components/financeiro/campos-recorrencia.tsx`, `lib/financeiro/conta-pagar-recorrencia*.ts` |
| Conta padrão (#636) | `lib/financeiro/contas-bancarias-server.ts` (`contaPadraoDaEmpresa`) |

## 2. Campo por campo

Legenda da última coluna: **Banco** = precisa de coluna ou tabela nova; **Tela** = só tela; **Fora** = não
entra (motivo ao lado).

### Informações do lançamento (Conta Azul, imagem 01)

| Conta Azul | Frivo hoje | O que falta | |
|---|---|---|---|
| Título "Nova receita", tela cheia com X | "Nova conta a receber", coluna estreita (`max-w-3xl`), sem seções | Duas seções ("Informações do lançamento", "Condição de pagamento") e a largura da página. O título fica "Nova conta a receber": o #504 unificou o nome ("Nova conta" na lista, "conta a receber" no resto) | Tela |
| Cliente | Cliente (obrigatório), com busca | Nada. Fica na mesma posição | Tela |
| Consultar cliente no Serasa | Não existe | | Fora: integração paga, fora do pedido |
| Data de competência * (padrão: hoje) | Não existe. A conta só tem vencimento e recebimento. `ref_ano`/`ref_mes` existem, mas só para a previsão de contrato | Campo obrigatório, padrão hoje | Banco |
| Descrição * | "Descrição / referência" * | Rótulo "Descrição" (o "referência" passa a ter campo próprio) | Tela |
| Valor * com "R$" e máscara | Campo numérico cru: mostra "1850", com as setinhas do navegador | Campo de dinheiro com R$ e vírgula. Não há um componente da casa para isso; nasce um só, reusável | Tela |
| Habilitar rateio | Não existe | Ver pergunta 4 | Banco, se entrar |
| Categoria * | Categoria, opcional. A lista mistura receita e despesa: na demonstração aparecem "Combustível" e "Aluguel" numa receita | Obrigatória nesta tela. Separar receita de despesa (pergunta 5) | Tela (+ Banco, pergunta 5) |
| Centro de custo | Centro de custo, opcional | Só a posição (sobe para junto da categoria) | Tela |
| Código de referência (ⓘ) | Não existe | Campo opcional, curto (pedido do cliente, nº do contrato dele) | Banco |

### Condição de pagamento (imagens 02 a 04)

| Conta Azul | Frivo hoje | O que falta | |
|---|---|---|---|
| Parcelamento *: À vista, 1x, 2x, 3x… | "Condição": botões À vista / Parcelado; depois um seletor "3× de R$ 616,66" (2 a 24; o servidor aceita até 48) | Um seletor só: À vista, 2x … 48x. O "1x" do Conta Azul é igual ao À vista com outro vencimento; não entra (um jeito só) | Tela |
| Vencimento * (padrão: a competência) | Vencimento, opcional (a conta pode nascer sem) | Obrigatório, com o padrão igual à data de competência | Tela |
| 1º vencimento (parcelado, padrão +30 dias) | Existe dentro do editor de parcelas (padrão: hoje + 30) | Sobe para a linha da condição, no lugar do Vencimento | Tela |
| Intervalo entre parcelas (dias) *, padrão 30 | Não existe: as parcelas vencem sempre no mesmo dia dos meses seguintes | Ver pergunta 3 | Tela |
| (tabela das parcelas não aparece no Conta Azul) | Tabela Nº / Vencimento / Valor, editável, com a soma | Fica, recolhível, com "1 de 3" no lugar de "1/3" | Tela |
| Forma de pagamento | Forma de pagamento (Boleto, Pix, Transferência, Dinheiro, Cartão, Cheque) | Nada | Tela |
| Conta de recebimento, já com a padrão | "Conta bancária", já com a padrão (#636), no fim do formulário | Sobe para a linha da condição. O rótulo continua "Conta bancária": é o nome do Editar e do Informar recebimento | Tela |
| Informar NSU? | Não existe | | Fora: só serve para conciliar a maquininha de cartão, que o Frivo não concilia |
| Observações / Anexo (abas) | "Observação" (texto). Sem anexo na conta a receber (só cliente, contrato, OS e orçamento têm) | Abas Observações e Anexo | Banco (anexo) |

### Repetir lançamento (imagens 05 a 07)

| Conta Azul | Frivo hoje | O que falta | |
|---|---|---|---|
| "Repetir lançamento?" | Não existe em contas a receber. Existe em contas a pagar ("Repetir esta conta"), com a regra, a geração com trava, o horizonte de 12 meses no cron e a prévia | A mesma peça (`CamposRecorrencia`) na conta a receber, com o motor espelhado para o cliente | Banco |
| Configurações de repetição: Mensal 100x, 12x, 17x, Personalizar… | Contas a pagar: Mensal sem fim, 12x, 24x, Trimestral sem fim, Anual sem fim, Personalizar… | Os mesmos atalhos do contas a pagar (pergunta 1 sobre o "sem fim") | Tela |
| Personalizar: repetir a cada N (meses), término após N ocorrências | Contas a pagar: a cada 1 a 60 meses; término por ocorrências, por mês/ano ou sem data | Igual ao contas a pagar | Tela |
| Cobrar sempre no (dia do mês) + 1º vencimento | Contas a pagar: os dois, andando juntos | Igual | Tela |
| Valor (o mesmo campo) | Contas a pagar troca o rótulo para "Valor de cada ocorrência" | Igual | Tela |

### Número da parcela e venda recorrente (a pendência do Edione)

Não achei a pendência escrita no repositório, nos PRs nem nas issues. Este documento a trata como o pedido
descreve: **cada conta gerada mostra o número dela no conjunto ("1 de 12")**, tanto na parcela quanto na
repetição.

| Onde | Hoje | Falta |
|---|---|---|
| Parcela (banco) | `parcela_numero` e `parcela_total` já existem; o número da conta é "CR-950/2" | Nada no banco |
| Parcela (texto) | Descrição gravada "… — parcela 2/3"; rótulo "Parcela 2/3"; editor "2/3" | Um formato só: "2 de 3", numa função só (hoje são três: `rotuloParcela`, `descricaoParcela` e o editor) |
| Repetição | Não existe na receita. Na despesa, a ocorrência leva a competência no nome ("Aluguel — jan/2027"), sem número | O número da ocorrência na conta ("3 de 12"), além da competência |

### Salvar (imagem 08)

| Conta Azul | Frivo hoje | O que falta | |
|---|---|---|---|
| Rodapé fixo: Voltar à esquerda, Salvar à direita com ▾ | "Cancelar" e "Criar conta a receber" no fim da página; no celular, só depois de rolar tudo | Rodapé fixo, Voltar e Salvar | Tela |
| Salvar e clonar | Não existe | Salva e abre a mesma tela com tudo preenchido, menos o anexo | Tela |
| Salvar e nova em branco | Não existe | Salva e abre a tela vazia | Tela |

## 3. O que mais a comparação mostrou

1. **Ordem dos campos.** Hoje a condição (à vista ou parcelado) aparece entre o valor e a conta bancária, e
   a conta bancária e o centro de custo ficam no fim. No Conta Azul, primeiro tudo o que descreve o
   lançamento, depois tudo o que diz quando e onde o dinheiro entra.
2. **O seletor de parcelas erra o centavo.** "3× de R$ 616,66" é o valor da última parcela; a primeira é
   R$ 616,68 (os centavos que sobram vão nela). O texto deveria dizer o valor da parcela que mais aparece ou
   só "3x".
3. **Dois formulários irmãos diferentes.** Receber tem parcelar e conta bancária; pagar tem repetir. Já
   estava na varredura (PROP-FN1, `docs/varredura/financeiro-portais-relatorios.md`). Esta tela resolve o
   lado do receber.
4. **Editar não acompanha.** O modal Editar da conta a receber tem os campos de hoje. Competência, código de
   referência e anexo precisam entrar nele também, senão a conta nasce com dados que ninguém corrige.
5. **Celular.** O formulário já empilha bem, mas os botões ficam no fim da página, longe do polegar.
