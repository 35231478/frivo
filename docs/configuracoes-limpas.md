# Configurações limpas

Cinco telas de Configurações redesenhadas. O padrão é "menos é mais": cada tela mostra a situação e uma ação principal, e o detalhe fica para quando você abre o item. A instrução fica na dica (ⓘ), não em parágrafo na tela.

Prints de antes e depois, em 1366 px e 390 px: `docs/prints/configuracoes-limpas/` (`antes-*` e `depois-*`, cada um em `-desktop` e `-celular`).

**SQL:** nenhum. Nenhuma tabela foi criada, alterada ou apagada.

Áreas que não foram tocadas, porque outra sessão está trabalhando nelas: orçamento, fiscal, equipes, ARTs, calendário e contagem de estoque.

---

## 1. Implantação (Empresa › Implantação)

**Como era:** um painel de etapas com muito texto. Os lotes importados (com o desfazer) ficavam numa lista separada, longe da etapa a que pertenciam.

**Como ficou:**
- Uma lista numerada de etapas. Cada linha tem a situação ("Falta: logo", "12 clientes", "Concluída") e **uma** ação principal: importar a planilha, ou abrir a seção certa de Configurações.
- O detalhe só aparece ao abrir a etapa: itens, outras planilhas, modelos, as importações daquela etapa (com o desfazer) e "Não se aplica / fazer depois".
- A próxima etapa vem aberta e com o botão em destaque. No topo há só o progresso: "X de Y etapas", a porcentagem e a próxima etapa.
- Lotes de entidades que não têm etapa visível ficam em "Outras importações", recolhido.

**Acrescentar uma etapa:** as etapas agora são uma lista declarativa em `lib/implantacao/etapas.ts` (`DEFINICOES`), e uma etapa nova é uma entrada nessa lista. A etapa "Fotos dos equipamentos" (da próxima leva) vai precisar de:
- uma entrada em `DEFINICOES`, com título, descrição, `feita`, `itens` e `importacoes`;
- a contagem dela em `Contagens`/`contarImplantacao`.

A tela não muda.

## 2. Formulários (Configurações › Formulários)

### Levantamento

Existem dois mecanismos parecidos e independentes:

| O quê | Tabelas | Onde se edita | O que o técnico responde |
|---|---|---|---|
| Checklist do tipo de equipamento | `checklist_tipo_itens`, `checklist_modelos` | Tipos de equipamento › Checklist | OK / Atenção / Não se aplica, ou medição com unidade e faixa |
| Formulário | `formulario_templates`, `formulario_campos` | Configurações › Formulários | Campos livres: texto, número, sim/não, escolha, data, foto, assinatura |
| Vínculo formulário × tipo de equipamento × tipo de OS | `form_type_mappings` | Tipos de equipamento | (define qual formulário aparece e se é obrigatório para concluir) |

O app do técnico (e a execução no escritório) mostra cada campo do formulário com `CampoFormulario` (`components/os/execucao-equipamento.tsx`). O relatório e o perfil do equipamento leem as respostas.

### Desenho (sem SQL)

O tipo do campo continua sendo o enum `TipoCampo` de sempre. O detalhe novo vai no `opcoes` (Json) do campo, que já existia:

| Tipo de pergunta | Gravado como |
|---|---|
| Sim / Não / Atenção | `SIM_NAO` + `{ "atencao": true }` (sem a chave, continua o Sim / Não de hoje) |
| Número com unidade e faixa esperada | `NUMERO` + `{ "unidade": "psi", "min": 115, "max": 140 }` |
| Escolha | `MULTIPLA_ESCOLHA` + `["A", "B"]` (o formato antigo `{ "opcoes": [...] }` continua sendo lido) |
| Texto, Texto longo, Data, Foto, Assinatura | como antes |

Regras em `lib/formularios/perguntas.ts`; modelos em `lib/formularios/modelos.ts`.

### O construtor
- Uma pergunta com **um clique**: Sim/Não/Atenção, Texto, Número, Escolha, Foto, Assinatura. A pergunta nova já recebe o foco para você escrever.
- **Arrastar** pela alça para reordenar. Pelo teclado também: espaço e as setas.
- **Duplicar** pergunta (a cópia entra logo abaixo) e **duplicar formulário**. O formulário duplicado abre como um novo, com "(cópia)" no nome, e só passa a existir depois do Salvar.
- **Prévia do celular** ao lado, no desktop; no celular, numa aba "Prévia". A prévia usa o mesmo componente do app do técnico, então o que você vê é o que ele vê.
- **Modelos prontos** ao criar: Em branco, Manutenção preventiva, Manutenção corretiva, Higienização e Instalação. O modelo só preenche a gaveta: você revisa e salva. As faixas dos modelos (tensão 198–242 V, ΔT 8–12 °C, vácuo ≤ 500 µmHg) são referências comuns, e a empresa ajusta.
- Validação: a escolha precisa de duas opções, e na faixa o mínimo não pode ser maior que o máximo.

### O que não quebra
- Abrir e salvar sem mexer manda cada campo exatamente como veio (id, tipo e `opcoes`). Nada muda e nada ganha versão nova. Há um teste que trava isso.
- No app do técnico, o Sim / Não de hoje continua com dois botões. Com Atenção, são três, e "Atenção" é gravado por extenso, como "Sim" e "Não".
- O número mostra a unidade e "Esperado: …". Fora da faixa, o app só **alerta**: não bloqueia, igual às medições do checklist.
- O relatório da OS, o relatório da atividade, o perfil do equipamento e o resumo da atividade mostram "Atenção", em vez de tratar a resposta como "Não".
- Mudar o tipo ou o texto de uma pergunta já respondida continua gerando uma versão nova no servidor. As respostas antigas ficam.

## 3. Termos de referência

**Onde é usado:** a tabela `termo_referencia_templates` só é lida pelo botão "Carregar de um template" do campo de termo de referência (`components/orcamento/proposta-campos.tsx`). Esse botão só aparece ao **editar uma Proposta de contrato que já existe**, porque o formulário de orçamento não cria mais propostas novas ("a proposta será redefinida").

**Decisão:** como algo vivo ainda depende dele (a edição de propostas antigas), o card **ficou**. Ele saiu de "Ordens de serviço", onde não fazia sentido, e foi para **Comercial**, ao lado de Orçamentos e Comissões, com a dica "Textos prontos do termo das propostas de contrato". Nenhuma tabela foi tocada. Quando a proposta for redefinida, a área de orçamento (fora desta leva) decide se o card sai.

## 4. Comissões

- As regras aparecem em **linguagem natural**: "5% sobre serviços recebidos, para o vendedor", "R$ 15,00 por equipamento atendido em serviços, para o técnico", "8% das mensalidades de contratos, nos 3 primeiros meses, para o vendedor".
- **Nova/Editar regra** abre numa gaveta com o caminho curto: Quem recebe, Sobre e Valor. A frase da regra vai se montando enquanto você preenche. "Mais opções" fica recolhido (pessoa/cargo, tipo de contrato, meses, divisão entre técnicos) e abre sozinho quando a regra já usa alguma delas.
- O **pagamento** (quando gera, vencimento, técnico, contratos, teto) virou um resumo de cinco linhas com o botão "Alterar", que abre a gaveta "Pagamento das comissões".
- A ordem de precedência e o exemplo foram para a dica (ⓘ) do título "Regras".
- **O motor não mudou**: `lib/comissoes/regras.ts` e as rotas são os mesmos, e o histórico continua gravando `descricaoDaRegra`. A frase da tela (`lib/comissoes/frase.ts`) é só texto da tela.

## 5. Perfis de acesso

- A matriz tem os **módulos nas linhas** e **Ver / Criar / Editar / Excluir** nas colunas. As ações especiais (aprovar, concluir, gerenciar…) ficam recolhidas por módulo, em "Outras".
- Dá para marcar a linha inteira ou a coluna inteira; essas caixas ficam parcialmente marcadas quando só parte está marcada.
- A **busca** não liga para acentos e abre as especiais quando o termo bate com uma delas.
- O **resumo** mostra "N permissões em M módulos" e os módulos visíveis com o perfil.
- "Só os próprios" (restritiva) continua sendo uma ação à parte. Marcar a linha inteira **não** marca a restritiva.
- **As mesmas permissões por baixo:** o que se grava é `{ ...permissoesVazias(), ...permissoes }`, como antes. O teste `tests/unit/perfis-matriz.test.ts` trava que salvar sem mexer devolve exatamente as mesmas permissões, em todos os perfis prontos, no vazio, no total e num perfil antigo com chaves desconhecidas. Também trava que um clique muda uma chave só.

---

## Decisões de produto

1. **Termos de referência ficou no menu, em Comercial.** A edição de Propostas de contrato antigas ainda usa "Carregar de um template". Pode sair quando a proposta for redefinida, o que é da área de orçamento.
2. **Formulários sem SQL.** Atenção, unidade/faixa e opções vão no `opcoes` (Json) que já existia. Não há tipo novo no enum nem migração.
3. **Checklist do tipo de equipamento e Formulários continuam separados.** O checklist por tipo (`checklist_tipo_itens`/`checklist_modelos`) segue em Tipos de equipamento. Unificar os dois é um desenho maior e mexe no app e no relatório, então fica proposto para uma leva própria.
4. **Fora da faixa só alerta** no número do formulário, igual às medições do checklist. Não bloqueia nem exige observação.
5. **Modelos prontos só preenchem a gaveta.** Nada é criado sem o Salvar, e duplicar um formulário segue a mesma regra.
6. **"Atenção" no Sim / Não é opcional por pergunta.** Os formulários de hoje continuam com Sim / Não; a pergunta nova do botão "Sim / Não / Atenção" já vem com os três.
7. **Comissões:** só a tela mudou. O motor, as rotas e o histórico continuam iguais.
8. **Perfis:** só a tela mudou. As permissões gravadas são as mesmas, e há teste que trava isso.
9. **Implantação:** etapas numa lista declarativa. "Fotos dos equipamentos" entra como uma entrada nova mais a contagem dela.

## Testes

- Novos:
  - `formularios-construtor.test.ts`: construtor, app do técnico, leitura "Atenção", modelos.
  - `perfis-matriz.test.ts`: a trava das permissões.
  - `comissoes-frase.test.ts`
- Atualizados para as telas novas: Comissões (`comissoes-ui`, `com12-ui`, `com2-ui`), Perfis (`escopo-proprios-ui`, `despoluicao-onda1`), Formulários (`padronizacao-leva3-ui`), navegação de Configurações.
