# Varredura de profissionalização: Financeiro, portais, relatórios e PDFs

Área:
- **Financeiro:** contas a receber e a pagar, fluxo de caixa, contas bancárias, fornecedores, medições, faturamento de contratos, notas fiscais, dados fiscais, despesas de campo e custo de pessoal.
- **Portal do cliente** e a página pública que o fornecedor recebe (pedido de compra).
- **Páginas públicas:** relatório, relatório da OS, relatório da atividade, aceite, orçamento, medição e QR do equipamento.
- **Documentos:** OS, relatório, orçamento, medição, recibo, PMOC (documento e relatório mensal) e relatório da atividade, na tela e em PDF.
- **Mensagens ao cliente:** e-mails (modelos de fábrica e montagem), WhatsApp e mailto.

Fora daqui: app do técnico, Operacional do escritório, Configurações e os componentes compartilhados (`components/ui`, `components/layout`, navegação, lib comum). O que pede mudança nesses lugares está na seção 6, como pedido à sessão Configurações+Velocidade.

## 0. Como foi feita

- **Base:** master `213f472`, com o #472 (foto de quem atendeu) à parte.
- **Dados:** schema local fictício com a empresa demo "Polar Climatização" (`scripts/vendas/seed-demo.ts`), mais medições, faturas, relatórios, PMOC, orçamentos e um contato do portal com todas as permissões. Nenhum dado real.
- **Prints:** 56 rotas em 1366x768 e 390x844 (iPhone 13 emulado no Chromium, porque o WebKit não baixa neste ambiente), e os PDFs gerados e passados para imagem, página a página. Pasta `docs/varredura/prints/financeiro-portais-relatorios/`:
  - `fin/`, `pub/`, `portal/`: um JPEG por rota e largura, na primeira dobra;
  - `doc/`: todas as páginas de cada documento impresso ou PDF.
- **Código:** leitura tela a tela, com cada achado conferido no arquivo e na linha citados. Achados que vinham só dos dados de teste foram descartados (por exemplo, medição com itens e valor bruto zero).
- **Classes:**
  - **CORRIGIR:** não muda o jeito de trabalhar. Entra nos PRs por grupo (seção 4).
  - **PROPOSTA:** remove, junta ou muda de lugar uma opção, muda um padrão ou o fluxo. Fica só aqui, para aprovação (seção 5).
  - **COMPARTILHADO:** a correção mexe em componente compartilhado. Vira pedido (seção 6).
- **Gravidade:**
  - **Alta:** atrapalha o uso ou a venda, ou é erro.
  - **Média:** incomoda ou faz perder tempo.
  - **Baixa:** polimento.
- **Fotos:** nenhuma correção ou proposta tira foto de relatório. As que tocam em foto mudam só o layout ou o carregamento, e todas continuam visíveis.

## 1. Resumo

Cerca de 250 achados nos três levantamentos (87 no Financeiro, 68 nos documentos e páginas públicas, 89 no portal e nas mensagens). Aqui estão reunidos em 161 itens, juntando os parecidos, e 39 propostas (a PROP-E5 entrou com o PR de e-mails).

**Os mais graves:**
1. **Dinheiro e datas errados para o cliente:**
   - O portal mostra a data da visita **um dia antes** no Início, nos Chamados e no histórico do equipamento. A Agenda mostra o dia certo e chama de "a reagendar" a visita de hoje (POR-01, POR-02).
   - Faturas do portal diz "Boleto indisponível" para a conta que tem boleto próprio (POR-03).
   - "Saldo previsto" tem dois valores no sistema: R$ 26.280,00 no painel financeiro e R$ 20.650,00 no fluxo de caixa (FIN-10).
2. **Medição enviada sem ser enviada (FIN-40):** os botões de envio passam a medição para "Aguardando aprovação" antes de conferir se o cliente tem e-mail ou WhatsApp. Sem contato, nada sai, o status já mudou e o rascunho some.
3. **"Rascunho" no documento do cliente (DOC-30, DOC-31):** o relatório nunca sai da situação Rascunho até o cliente aprovar, e o documento que ele recebe traz a etiqueta "Rascunho".
4. **Fotos que somem na impressão (DOC-03):** a impressão do relatório PMOC sai com as fotos das páginas 11 a 15 em branco, porque as imagens carregam só quando aparecem na tela. O diálogo de impressão ainda espera até 20 s.
5. **Links quebrados nas mensagens (DOC-01):** nas páginas públicas com "Enviar por E-mail" e "WhatsApp", o link vai sem o domínio por causa de um erro de hidratação. O cliente recebe um endereço que não abre.
6. **E-mails que contradizem a si mesmos (EML-01, EML-02):**
   - O rodapé de todo e-mail diz "Por favor, não responda", mas quatro modelos pedem resposta.
   - Sem "Responder para" configurado, a resposta pode cair no remetente do sistema.
   - O cliente pode receber dois e-mails do mesmo serviço concluído (PROP-E1).
7. **Marca de outra empresa para o cliente:**
   - "frivo by Termofrio" na entrada do portal e no 404 dos links públicos (POR-10, DOC-07).
   - "Documento eletrônico — Frivo" em todos os documentos.
   - E-mails e portal na cor do Frivo, não na da empresa (POR-12, POR-13).
8. **Tabelas cortadas em 1366:** em contas a receber, "Valor" aparece cortado e "Em aberto" fica fora da tela; em contas a pagar, a coluna Valor nem aparece (FIN-20, FIN-30).
9. **Datas de criação no lugar da execução (DOC-32, DOC-41):** o card "Relatório técnico" e o "Período de execução" usam a data em que a atividade foi criada. O REL-901 diz 29/10 para um serviço feito em 02/11.
10. **Linguagem:** plurais entre parênteses ("dia(s)", "Prezado(a)", "equipamento(s)"), exclamações e tom de vendedor nos e-mails ("Obrigado pela confiança!", "Aproveite as condições"). O mesmo objeto tem vários nomes: cobrança, conta a receber, título; fatura, medição, relatório de manutenção.

**O que o escopo cita e não existe no sistema:**
- **Portal do parceiro:** não existe. O mais próximo é o link público que o fornecedor recebe (`/pedido-compra/[token]`), revisado na seção 3.8.
- **Rentabilidade de contratos:** não há tela nem cálculo (busca por "rentabilidade" vazia em `app`, `components` e `lib`).
- **Conciliação bancária:** não existe. "Conciliação" no código é a conferência da nota de compra com o pedido (estoque, área do Operacional).
- **Categorias, centros de custo e comissões:** só existem em Configurações (`components/config/telas/categorias-financeiras.tsx`, `comissoes-client.tsx`). Ficam com a sessão Configurações.
- **Lançamentos:** são as próprias contas a receber e a pagar. Não há tela separada.
- `/financeiro/faturas` só redireciona para Medições.

**Termofrio no código (critério 9):** nenhum nome, CNPJ, e-mail ou regra da Termofrio nas telas e documentos da área. O que aparece é a marca do produto:
- "frivo by Termofrio": o subtítulo padrão de `components/layout/frivo-logo.tsx`, usado na entrada do portal e no 404 global. É pedido à sessão Configurações (seção 6), e a entrada do portal já pode passar `showSubtitle={false}` (POR-10).
- "Frivo" no rodapé dos documentos, no título das abas (`%s | Frivo`) e na cor dos e-mails e do portal (PROP-D1, PROP-D2).
- O nome do emissor de NFS-e ("PlugNotas") mais de 10 vezes na tela de dados fiscais (FIN-81).

**Foto de quem atendeu (anotação de 07/12):** feita no #472.
- A página e o PDF do relatório da atividade mostram a foto de perfil, o nome e a função de cada técnico presente. Equipe mostra o nome dela e as fotos dos presentes.
- **Orientação, do nosso lado da exibição:** a foto de perfil gravada com o celular deitado vinha com a orientação só no EXIF. O navegador costuma aplicá-la, o PDF não. No #472, a rota da foto e o PDF giram a imagem pelo EXIF antes de exibir, então ela sai em pé nos dois. A correção na origem (gravar a foto já em pé no upload do app) continua com a sessão App.
- As fotos do relatório (antes, depois, checklist) já passavam pela mesma rota, que aplica a orientação. Não achei foto deitada na exibição da nossa área.

## 2. Inventário: telas, documentos e tempos

**Como ler os tempos:** carga até o evento `load`, no servidor de desenvolvimento e com o banco fictício. A 1ª carga (1366) inclui compilar a rota; a 2ª (390) é a comparável. Os números são um piso: a velocidade real está nos achados de código (critério 6).

| Área | Rota | HTTP | 1ª carga (ms) | 2ª carga (ms) |
|---|---|---|---|---|
| Financeiro | `/financeiro` | 200 | 1135 | 848 |
| Financeiro | `/financeiro/contas-receber` | 200 | 1733 | 1088 |
| Financeiro | `/financeiro/contas-receber?card=VENCIDO&periodo=todos` | 200 | 1017 | 1156 |
| Financeiro | `/financeiro/contas-receber/nova` | 200 | 3275 | 873 |
| Financeiro | `/financeiro/contas-pagar` | 200 | 1070 | 1070 |
| Financeiro | `/financeiro/contas-pagar/nova` | 200 | 1022 | 977 |
| Financeiro | `/financeiro/contas-pagar/[id]` | 200 | 9785 | 926 |
| Financeiro | `/financeiro/contas-pagar/[id]` | 200 | 922 | 954 |
| Financeiro | `/financeiro/contas-pagar/[id]/editar` | 200 | 4449 | 1019 |
| Financeiro | `/financeiro/contas-bancarias` | 200 | 11646 | 1364 |
| Financeiro | `/financeiro/fluxo-caixa` | 200 | 7504 | 1116 |
| Financeiro | `/financeiro/fornecedores` | 200 | 3778 | 873 |
| Financeiro | `/financeiro/medicoes` | 200 | 4619 | 1019 |
| Financeiro | `/financeiro/medicoes/[id]` | 200 | 10316 | 1394 |
| Financeiro | `/financeiro/medicoes/[id]` | 200 | 1120 | 1000 |
| Financeiro | `/financeiro/medicoes/nova` | 200 | 4426 | 865 |
| Financeiro | `/financeiro/medicoes/[id]/editar` | 200 | 4506 | 1435 |
| Financeiro | `/financeiro/faturamento-contratos` | 200 | 5082 | 937 |
| Financeiro | `/financeiro/notas-fiscais` | 200 | 4437 | 1056 |
| Financeiro | `/financeiro/fiscal` | 200 | 6575 | 2035 |
| Financeiro | `/financeiro/despesas-campo` | 200 | 4838 | 903 |
| Financeiro | `/financeiro/custo-pessoal` | 200 | 3372 | 958 |
| Financeiro | `/financeiro/custo-pessoal/colaborador` | 200 | 4721 | 929 |
| Financeiro | `/financeiro/custo-pessoal/colaborador/[id]` | 200 | 3767 | 1291 |
| Financeiro | `/financeiro/custo-pessoal/encargos` | 200 | 7612 | 3503 |
| Financeiro | `/financeiro/custo-pessoal/importar` | 200 | 2941 | 880 |
| Impressão | `/financeiro/contas-receber/[id]/recibo` | 200 | 5226 |  |
| Impressão | `/ordens/[id]/relatorio` | 200 | 9594 |  |
| Impressão | `/orcamento/[token]/imprimir` | 200 | 3757 |  |
| Impressão | `/medicao/[token]/imprimir` | 200 | 3172 |  |
| Impressão | `/relatorio/[token]/imprimir` | 200 | 8034 |  |
| Impressão | `/relatorio/os/[token]/imprimir` | 200 | 7618 |  |
| Impressão | `/relatorio/[token PMOC]/imprimir` | 200 | 2637 |  |
| Pública | `/orcamento/[token]` | 200 | 18971 | 1090 |
| Pública | `/orcamento/[token]` | 200 | 1105 | 990 |
| Pública | `/medicao/[token]` | 200 | 19095 | 870 |
| Pública | `/relatorio/[token]` | 200 | 6882 | 2212 |
| Pública | `/relatorio/os/[token]` | 200 | 7588 | 2359 |
| Pública | `/relatorio/[token PMOC]` | 200 | 2018 | 2621 |
| Pública | `/relatorio/atividade/[id]?t=…` | 200 | 10735 | 3521 |
| Pública | `/relatorio/aceite/[token]` | 200 | 6892 | 819 |
| Pública | `/qr/[token]` | 200 | 9265 | 894 |
| Pública | `/relatorio/os/token-que-nao-existe` | 404 | 873 | 718 |
| Portal | `/portal/login` | 200 | 5556 | 711 |
| Portal | `/portal/esqueci-senha` | 200 | 2639 | 764 |
| Portal | `/portal/dashboard` | 200 | 781 | 618 |
| Portal | `/portal/chamados` | 200 | 5373 | 623 |
| Portal | `/portal/chamados/novo` | 200 | 5567 | 942 |
| Portal | `/portal/equipamentos` | 200 | 2787 | — |
| Portal | `/portal/equipamentos/[id]` | 200 | 20512 | 956 |
| Portal | `/portal/documentos` | 200 | 4225 | 581 |
| Portal | `/portal/financeiro` | 200 | 3476 | 577 |
| Portal | `/portal/agenda` | 200 | 1722 | 615 |
| Portal | `/portal/obras` | 200 | 1761 | 616 |
| Portal | `/portal/pedidos-compra` | 200 | 2940 | 596 |
| Portal | `/portal/reclamacao` | 200 | 3350 | 780 |

**Documentos (PDF ou impressão):**

| Documento | Rota ou gerador | Páginas | Estado visto |
|---|---|---|---|
| Recibo | `(impressao)/financeiro/contas-receber/[id]/recibo` | 1 | recebido por boleto |
| Relatório da OS, versão interna | `(impressao)/ordens/[id]/relatorio` | 7 | concluída, 3 equipamentos, 12 fotos |
| Orçamento | `/orcamento/[token]/imprimir` | 2 | aprovado pela equipe |
| Medição | `/medicao/[token]/imprimir` | 1 | aprovada, sem relatório |
| Relatório (layout antigo) | `/relatorio/[token]/imprimir` | 6 | enviado, sem RT |
| Relatório PMOC | `/relatorio/[token]/imprimir` (tipo PMOC) | 15 | rascunho, 8 equipamentos |
| Relatório da OS, versão do cliente | `/relatorio/os/[token]/imprimir` | 7 | concluída |
| Relatório da atividade | `lib/relatorio-atividade-pdf.ts` | 5 | sem número de relatório |
| Documento do PMOC | `lib/pmoc-documento-pdf.ts` | 6 | vigente |
| Relatório mensal do PMOC | `lib/pmoc-relatorio-mensal-pdf.ts` | 2 | nov/2026, 100% |

**E-mails e mensagens:** 31 modelos de fábrica em `lib/email-templates.ts`, com um layout único (`montarEmailHtml`), e 11 textos de WhatsApp ou mailto montados no código. Estão listados com o arquivo em 3.7.

## 3. Achados por área (com classe e gravidade)

**Formato:** **ID** · critério · gravidade · classe. Depois vêm o problema, onde está e a correção.

Os critérios são estes:
1. Opções sem uso.
2. Linguagem.
3. Caixa de texto que devia ir para o (i).
4. Poluição.
5. Texto prolixo.
6. Velocidade.
7. Ação manual que o sistema faria sozinho.
8. Ponta solta.
9. Termofrio no código.
10. Consistência visual.

### 3.1 Financeiro: o que vale para várias telas

- **FIN-01** · 2 · Média · CORRIGIR
  - **Problema:** o mesmo objeto tem 4 nomes. A tela é "Contas a receber", o botão é "Nova cobrança" e "Criar cobrança", a contagem diz "10 cobranças", o painel diz "9 contas" e a medição chama de "Registrar pagamento" um recebimento (`contas-receber-view.tsx:177,226,341`; `nova/page.tsx:20`; `medicao-acoes.tsx:228-232`).
  - **Correção:** só "conta a receber" ("Nova conta a receber", "10 contas") e "Informar recebimento" na medição.
- **FIN-02** · 2 · Média · CORRIGIR
  - **Problema:** a conta A_RECEBER aparece como "A vencer" na lista e como "Em aberto" no fluxo de caixa. Na lista semanal do fluxo, a receber diz "Em aberto" e a pagar diz "A vencer" para a mesma situação (`fluxo-caixa/page.tsx:268`).
  - **Correção:** `statusVisualReceber` também no fluxo.
- **FIN-03** · 10 · Média · CORRIGIR
  - **Problema:** "A vencer" e "Pago/Recebido" com quase o mesmo verde (`success-50` e `success-100`, `lib/financeiro-status.ts:18,21`). Na lista não se distingue o pago do aberto.
  - **Correção:** "A vencer" em tom neutro; verde só para quitada.
- **FIN-04** · 10 · Média · CORRIGIR
  - **Problema:** botão principal com cores diferentes. "Nova cobrança" é verde (`bg-success-500`); "Nova conta", "Nova Medição" e os "Criar" são do primário (`contas-receber-view.tsx:177`).
  - **Correção:** o token primário em todos.
- **FIN-05** · 10 · Média · CORRIGIR
  - **Problema:** telas irmãs do menu com 3 cabeçalhos: ícone e título (receber, pagar, painel, fluxo, custo), ícone colorido com contador (medições) e `PageHeader` com seta de voltar (contas bancárias, fornecedores, despesas, encargos, notas), embora sejam itens do menu.
  - **Correção:** um cabeçalho de lista só, sem seta e sem contador. A variante do `PageHeader` está pedida na seção 6.
- **FIN-06** · 10 · Média · CORRIGIR
  - **Problema:** 4 estilos de card de indicador: painel (branco com ícone colorido), fluxo (fundo tingido, `fluxo-caixa/page.tsx:176`), listas (`CardResumo`) e custo de pessoal (`Indicador`, `custo-pessoal/page.tsx:276-289`).
  - **Correção:** `CardResumo` em todas.
- **FIN-07** · 3 · Média · CORRIGIR
  - **Problema:** subtítulos que repetem ou explicam o título: "Onde a empresa recebe e paga", "Crie uma cobrança manual de conta a receber", "Registre uma despesa a pagar", "Crie uma medição para faturamento", "Edite os dados desta medição", "Colaboradores por planilha", "Emitente de NFS-e no PlugNotas" e outros (`description` do `PageHeader` em cada `page.tsx`; `medicao-form.tsx:206`).
  - **Correção:** tirar; a (i) do título já existe na maioria.
- **FIN-08** · 4 · Média · CORRIGIR
  - **Problema:** 5 telas ficam mais largas que o celular: Medições (441 px), medição aprovada (411), Nova medição (404), Editar medição (396) e Despesas (514). Causas: cabeçalho sem quebra de linha (`medicoes/page.tsx:78`), tabela de itens sem rolagem (`medicao-documento.tsx`) e ações do `PageHeader` que não quebram.
  - **Correção:** as duas primeiras no Financeiro; a do `PageHeader` está pedida na seção 6.
- **FIN-09** · 2 · Baixa · CORRIGIR
  - **Problema:** plural entre parênteses nas telas do Financeiro: "conta(s)" (`components/cadastros/telas/contas-bancarias.tsx:13`), "colaborador(es)" (`modelos-encargos.tsx:22`), "pago(s)/cancelado(s)" (`sincronizar-boletos.tsx:19`) e "criada(s)/ignorada(s)" (`gerar-medicoes-mes.tsx:81`).
  - **Correção:** plural calculado ("49 contas", "1 colaborador").
- **FIN-09b** · 5 · Baixa · CORRIGIR
  - **Problema:** modais de confirmação com explicação fixa: "Cada baixa pode ser estornada conta a conta, pelo histórico dela.", "Para desfazer um pagamento registrado errado...", "Nada é apagado: a conta fica no histórico..." (`acoes-lote.tsx:149,161,179,205`; `conta-pagar-acoes.tsx:151,384`; `recorrencia-da-conta.tsx:59-60,140`).
  - **Correção:** só a pergunta; o porquê vai para a (i).

### 3.2 Painel financeiro e fluxo de caixa

- **FIN-10** · 8 · Alta · CORRIGIR
  - **Problema:** "Saldo previsto" tem dois valores: R$ 26.280,00 no painel, que soma os orçamentos a faturar, e R$ 20.650,00 no fluxo de caixa, que não soma (`financeiro/page.tsx:39-41`; `fluxo-caixa/page.tsx:102,115-116`).
  - **Correção:** a mesma regra nas duas telas. Se uma incluir o a faturar, outro nome ("Saldo previsto com a faturar").
- **FIN-11** · 4 · Média · CORRIGIR
  - **Problema:** o saldo previsto aparece de novo em "Alertas do dia", com a fórmula escrita ("Receber (com a faturar) − Pagar (em aberto)", `page.tsx:101`).
  - **Correção:** tirar dos alertas.
- **FIN-12** · 8 · Média · CORRIGIR
  - **Problema:** "Vencem hoje" e "Vencidas sem notificação" mostram contagem e não levam a lugar nenhum (`page.tsx:99-100,108-119`).
  - **Correção:** link para a lista já filtrada.
- **FIN-13** · 2 · Baixa · CORRIGIR
  - **Problema:** "Vencido (a receber)" ao lado de "Contas a pagar vencidas" (`page.tsx:36,38`).
  - **Correção:** "Vencido a receber" e "Vencido a pagar".
- **FIN-14** · 6 · Baixa · CORRIGIR
  - **Problema:** a série de 6 meses do gráfico faz 6 idas ao banco em fila (`lib/financeiro-server.ts:825-831`).
  - **Correção:** `Promise.all`.
- **FIN-15** · 10 · Média · CORRIGIR
  - **Problema:** o fluxo de caixa escolhe o período com select de mês, campo de ano e botão "Ver"; as outras telas usam o navegador ‹ mês › (`fluxo-caixa/page.tsx:317-324`).
  - **Correção:** `BarraPeriodo`.
- **FIN-16** · 8 · Média · CORRIGIR
  - **Problema:** na lista por semana, as linhas a pagar abrem a conta e as a receber não abrem nada (`fluxo-caixa/page.tsx:262` e `290`).
  - **Correção:** link para a conta a receber.
- **FIN-17** · 5 · Baixa · CORRIGIR
  - **Problema:** jargão na lista "A faturar": "· sem previsão de OS: mês corrente" (`fluxo-caixa/page.tsx:217`).
  - **Correção:** omitir quando não há OS.

### 3.3 Contas a receber e a pagar

- **FIN-20** · 4 · Alta · CORRIGIR
  - **Problema:** em 1366, a tabela de contas a receber não cabe. "Valor (R$)" aparece cortado, "Em aberto (R$)" e o menu ⋮ ficam fora da tela, e descrição e categoria saem truncadas (`contas-receber-view.tsx:283-292`: Nº com 136 px, Categoria com 160).
  - **Correção:** estreitar Nº e Categoria (ou Categoria oculta por padrão) até Valor, Em aberto e ações caberem.
- **FIN-21** · 4 · Média · CORRIGIR
  - **Problema:** o total aparece 3 vezes: card "Total do período", painel "Totais do período" e rodapé "Total do filtro", todos com R$ 38.100,00 (`contas-receber-view.tsx:223-229,341-354`).
  - **Correção:** os cards, e "Total do filtro" só quando houver filtro além do período.
- **FIN-22** · 8 · Média · CORRIGIR
  - **Problema:** com o card "Vencidos" ativo e sem resultado, a lista diz "Nenhuma cobrança encontrada", o rodapé mostra "Totais do período R$ 187.308,80" e "Limpar filtros" fica desabilitado (`contas-receber-view.tsx:144-151`).
  - **Correção:** "Nenhuma conta vencida" com "Tirar filtro" e sem o painel de totais. O card contar no "Limpar filtros" depende de `components/listagem` (seção 6).
- **FIN-23** · 6 · Média · CORRIGIR
  - **Problema:** a cada abertura, as listas carregam todos os clientes ativos para o filtro e fazem um UPDATE das vencidas dentro da leitura (`contas-receber/page.tsx:26,50,139`; `contas-pagar/page.tsx:30-33`).
  - **Correção:** filtro de cliente com busca no servidor, como a Nova cobrança. Marcar as vencidas por rotina, não na leitura.
- **FIN-24** · 5 · Baixa · CORRIGIR
  - **Problema:** Nova cobrança tem subtítulo que repete o título, uma seção "COBRANÇA" que envolve o formulário inteiro e "Forma de pagamento" em select nativo ao lado de seletores do sistema (`cobranca-form.tsx:63,76-81`).
  - **Correção:** tirar subtítulo e cabeçalho de seção; o mesmo seletor.
- **FIN-30** · 4 · Alta · CORRIGIR
  - **Problema:** em 1366, a coluna "Valor (R$)" de contas a pagar nem aparece: a tabela termina em "Situação". "Centro de custo", toda em "—", ocupa 128 px (`contas-pagar-view.tsx:269-280`).
  - **Correção:** Centro de custo oculta por padrão e Nº/Doc mais estreito.
- **FIN-31** · 10 · Média · CORRIGIR
  - **Problema:** contas a pagar diverge de contas a receber: barra de filtros num card, "Limpar filtros" na segunda linha, sem coluna "Em aberto", status por select (no receber, chips) e painel de totais aberto (no receber, fechado) (`contas-pagar-view.tsx:189-224,278,329`).
  - **Correção:** alinhar as duas listas.
- **FIN-32** · 8 · Média · CORRIGIR
  - **Problema:** contas a pagar não tem "Exportar"; contas a receber tem (`/api/contas-receber/exportar`).
  - **Correção:** a exportação com o mesmo filtro da lista.
- **FIN-33** · 4 · Média · CORRIGIR
  - **Problema:** totais 3 vezes em contas a pagar, como em FIN-21 (`contas-pagar-view.tsx:225-231,329-343`).
  - **Correção:** a mesma de FIN-21.
- **FIN-34** · 10 · Média · CORRIGIR
  - **Problema:** no detalhe da conta a pagar, as 5 ações são só ícones e a principal ("pagar") não se destaca (`conta-pagar-acoes.tsx:81-94`).
  - **Correção:** botão "Registrar pagamento" com texto e o resto num ⋮.
- **FIN-35** · 3 · Baixa · CORRIGIR
  - **Problema:** o card "Boleto" ocupa meia tela para dizer "Sem boleto. Cole a linha digitável na edição da conta..." (`contas-pagar/[id]/page.tsx:171-177`).
  - **Correção:** sem boleto, sem card; "Adicionar boleto" nas ações.
- **FIN-36** · 6 · Média · CORRIGIR
  - **Problema:** "Vincular a pedido de compra" busca os últimos 200 pedidos com itens, OS, cliente e obra, sem filtrar por fornecedor nem situação, só para mostrar o número (`conta-pagar-form.tsx:83,272-277`; `api/pedidos-compra/route.ts:47-60`).
  - **Correção:** buscar pelo fornecedor e pela situação aberta, trazendo só id e número.
- **FIN-37** · 10 · Baixa · CORRIGIR
  - **Problema:** na edição, "Valor total" aparece como "2900" (input numérico); na criação, "0,00". O rótulo do boleto é menor que os outros (`conta-pagar-form.tsx:56,257`).
  - **Correção:** o campo de moeda do sistema e o mesmo tamanho de rótulo.
- **FIN-38** · 5 · Baixa · CORRIGIR
  - **Problema:** aviso longo sob o campo: "Fornecedor antigo: “…” — sem cadastro. Escolha o fornecedor para ligar esta conta." (`conta-pagar-form.tsx:224-226`).
  - **Correção:** "Sem cadastro: escolha o fornecedor", com o nome antigo como dica no campo.
- **FIN-39** · 2 · Baixa · CORRIGIR
  - **Problema:** a mesma coisa com 4 nomes: "Repetir lançamento?" (com interrogação), seção "Repetição", selo "recorrente" e "despesa recorrente" no filtro (`conta-pagar-form.tsx:292-297`; `contas-pagar-view.tsx:148,217`).
  - **Correção:** "Repetir" e "recorrente", sem interrogação.
- **FIN-39b** · 2 · Média · CORRIGIR
  - **Problema:** "Novo conta bancária" (erro de gênero) e abas "Ativos/Inativos" para contas (`lib/cadastros/registro.ts:784`, falta `feminino: true`).
  - **Correção:** `feminino: true`. Se `registro.ts` for considerado lib comum, vira pedido (seção 6).

### 3.4 Medições, faturamento de contratos e notas fiscais

- **FIN-40** · 8 · Alta · CORRIGIR
  - **Problema:** "Enviar p/ aprovação (E-mail)" e "Enviar (WhatsApp)" passam a medição para "Aguardando aprovação" antes de conferir o contato do cliente. Sem e-mail, a tela diz "Cliente sem e-mail de faturamento cadastrado.", mas o status já mudou: o rascunho some, junto com Editar e Excluir, e nada foi enviado (`api/medicoes/[id]/acao/route.ts:41-59`).
  - **Correção:** conferir o contato antes de `marcarEnviada` e devolver o erro sem mudar o status.
- **FIN-41** · 8 · Média · CORRIGIR
  - **Problema:** medição sem itens e com R$ 0,00 pode ser enviada para aprovação (`acao/route.ts:41-45`).
  - **Correção:** bloquear com "Inclua ao menos um item".
- **FIN-42** · 4 · Média · CORRIGIR
  - **Problema:** Nova e Editar medição têm "Cancelar" e "Criar/Salvar" em cima e embaixo. No celular, o par de cima estoura a largura e o título quebra em 3 linhas (`medicao-form.tsx:209-216,313-316`).
  - **Correção:** ações só embaixo, como nos outros formulários.
- **FIN-43** · 6 · Média · CORRIGIR
  - **Problema:** Nova e Editar medição carregam todos os clientes, serviços e produtos ativos (o catálogo inteiro do estoque) (`medicoes/nova/page.tsx:23-39`).
  - **Correção:** busca por digitação no servidor.
- **FIN-44** · 6 · Média · CORRIGIR
  - **Problema:** o detalhe da medição faz cerca de 8 consultas em fila depois do primeiro `Promise.all`, inclusive uma segunda leitura da mesma medição. `empresa` e `cliente` vêm com a linha inteira (`medicoes/[id]/page.tsx:43-53,58-96,175`).
  - **Correção:** paralelizar, aproveitar a primeira consulta e selecionar só os campos do documento.
- **FIN-45** · 2 · Média · CORRIGIR
  - **Problema:** no rascunho há dois "Editar" (barra de ações e linha "Líquido a receber", que edita retenções) e, lado a lado, "Excluir" e "Cancelar" (`medicao-acoes.tsx:178-187,245-262`; `medicao-retencoes.tsx:181`).
  - **Correção:** o link das retenções vira "Retenções"; no rascunho, só "Excluir".
- **FIN-46** · 4 · Média · CORRIGIR
  - **Problema:** no celular, a tabela de itens do documento da medição alarga a página e o cabeçalho espreme os dados da empresa em colunas de uma palavra (`medicao-documento.tsx:93-120`).
  - **Correção:** rolagem na tabela e cabeçalho empilhado no celular.
- **FIN-47** · 10 · Baixa · CORRIGIR
  - **Problema:** valores em fonte mono ("Valor bruto" em mono, "Valor líquido" sem), número da medição em mono e, sem logo, um quadrado "PO" com as iniciais (`medicao-documento.tsx:99-101,115,201,206`).
  - **Correção:** números tabulares na fonte normal; sem logo, só o nome (ver DOC-12).
- **FIN-48** · 8 · Baixa · CORRIGIR
  - **Problema:** erro de hidratação na medição aprovada: a URL de "Ver página do cliente" é montada com `window` no render (`medicao-acoes.tsx:65-68,239`).
  - **Correção:** a mesma de DOC-01.
- **FIN-49** · 2 · Baixa · CORRIGIR
  - **Problema:** "Nova Medição" com M maiúsculo, coluna "Status" (as outras listas usam "Situação"), "Referência" mostrando a data de criação quando não há mês e "Enviar p/ aprovação" abreviado (`medicoes/page.tsx:92,148,173`; `medicao-acoes.tsx:170`).
  - **Correção:** "Nova medição", "Situação", "—" sem mês e "Enviar para aprovação".
- **FIN-60** · 8 · Média · CORRIGIR
  - **Problema:** o vazio de Faturamento de contratos manda ligar "Faturamento automático" no contrato, sem link, com 6 contratos ativos na empresa (`faturamento-contratos-view.tsx:136-137`).
  - **Correção:** botão "Abrir contratos" e a instrução na (i).
- **FIN-61** · 4 · Baixa · CORRIGIR
  - **Problema:** 4 cards zerados acima do vazio e "Ver medições" como texto cinza solto (`faturamento-contratos-view.tsx:120,125-129`).
  - **Correção:** sem cards quando não há contrato; o link vira botão secundário.
- **FIN-70** · 8 · Média · CORRIGIR
  - **Problema:** o card "Total emitido" repete o valor de "Emitidas", mas a legenda diz "2 notas no período", contando a nota com falha (`lib/nfse/central-server.ts:79`; `notas-central.tsx:128-129`).
  - **Correção:** tirar o card ou usar a mesma base no valor e na contagem.
- **FIN-71** · 4 · Média · CORRIGIR
  - **Problema:** os cards e o painel "Totais do período" repetem as mesmas 4 contagens (`notas-central.tsx:121-129,203`).
  - **Correção:** só os cards.
- **FIN-72** · 2 · Baixa · CORRIGIR
  - **Problema:** o card "Em aberto · 0 medições" no meio de cards que contam notas (`notas-central.tsx:121`).
  - **Correção:** "Medições sem nota".

### 3.5 Dados fiscais, despesas de campo e custo de pessoal

- **FIN-80** · 3 · Média · CORRIGIR
  - **Problema:** caixas e frases explicativas no meio da tela de dados fiscais: faixa de homologação, "Disponível após salvar os dados fiscais…", duas notas sobre HTTPS e senha e o texto do ISS vazio (`dados-fiscais-client.tsx:162,265,308`; `aviso-plugnotas.tsx:61`).
  - **Correção:** para a (i) das seções.
- **FIN-81** · 2 · Média · CORRIGIR
  - **Problema:** o nome do fornecedor de integração "PlugNotas" aparece mais de 10 vezes, inclusive no botão "Salvar e cadastrar no PlugNotas" (`dados-fiscais-client.tsx:131,168,316,318`; `aviso-plugnotas.tsx:49-80`).
  - **Correção:** "emissor de NFS-e"; o botão vira "Salvar".
- **FIN-82** · 4 · Média · CORRIGIR
  - **Problema:** a situação aparece 3 vezes: pílulas, itens "Emitente / Certificado" e a lista "Pendências", que repete os campos marcados com * (`dados-fiscais-client.tsx:120-175`).
  - **Correção:** só as pílulas e os asteriscos.
- **FIN-83** · 5 · Baixa · CORRIGIR
  - **Problema:** "Produção — Não liberada neste servidor." é linguagem técnica, e "Testar conexão" fica ativo sem nada configurado (`dados-fiscais-client.tsx:228`).
  - **Correção:** "Disponível depois de validar a emissão" e o teste desabilitado, com o motivo na (i).
- **FIN-90** · 10 · Média · CORRIGIR
  - **Problema:** os filtros de Despesas de campo fogem do padrão: abas em pílula na cor de acento e 6 controles nativos soltos, entre eles duas datas sem rótulo (`despesas-campo-view.tsx:146-186`).
  - **Correção:** `BarraFiltros` com `BarraPeriodo` e as situações como cards.
- **FIN-91** · 4 · Média · CORRIGIR
  - **Problema:** no celular, "Política e reembolso" e "Categorias" no cabeçalho alargam a página para 514 px (`despesas-campo-view.tsx:133-144`).
  - **Correção:** os dois num ⋮.
- **FIN-92** · 6 · Média · CORRIGIR
  - **Problema:** a lista de despesas para em 500, sem paginação nem aviso (`lib/execucao/despesas.ts:250-256`).
  - **Correção:** paginar no servidor.
- **FIN-93** · 2 · Baixa · CORRIGIR
  - **Problema:** "Com ou sem sinal / Com sinal de atenção" e o mesmo ícone em dois botões diferentes (`despesas-campo-view.tsx:138,141,176-178`).
  - **Correção:** "Todas / Com alerta / Sem alerta" e ícones diferentes.
- **FIN-100** · 3 · Média · CORRIGIR
  - **Problema:** a faixa laranja "Ferramenta de gestão: … não envia eSocial" se repete em 3 telas de custo de pessoal, no meio do conteúdo (`custo-pessoal/page.tsx:85-88`; `folha-colaborador.tsx:136`; `encargos/page.tsx:20-26`). Na de encargos, o texto ainda quebra em pedaços, porque o parágrafo é flex (`encargos/page.tsx:22`).
  - **Correção:** para a (i) do título.
- **FIN-101** · 4 · Média · CORRIGIR
  - **Problema:** mês sem dados vira uma página de zeros: 4 indicadores em R$ 0,00, gráfico com uma barra tracejada e dois cards "Sem dados." (`custo-pessoal/page.tsx:91-143`).
  - **Correção:** um vazio só, com "Preencher salários" e "Importar planilha".
- **FIN-102** · 4 · Média · CORRIGIR
  - **Problema:** em 1366, a tabela de custo de pessoal corta "Custo-hora" e esconde "Lançamentos do mês", e tem uma coluna de numeração (1, 2, 3) (`custo-pessoal/page.tsx:208-221`).
  - **Correção:** sem numeração e colunas mais estreitas.
- **FIN-103** · 2 · Média · CORRIGIR
  - **Problema:** "Outro mês" parece trocar o mês da tela, mas abre "Fechar outro mês" (`components/folha/fechar-mes.tsx:45,69`).
  - **Correção:** "Fechar outro mês", num menu.
- **FIN-104** · 8 · Baixa · CORRIGIR
  - **Problema:** "Fechar mês" é o botão principal com 0 de 7 colaboradores com dados, e congela o mês em zero (`custo-pessoal/page.tsx:81`).
  - **Correção:** desabilitado nesse caso, com o motivo na (i).
- **FIN-105** · 8 · Média · CORRIGIR
  - **Problema:** a coluna "Em uso" dos modelos de encargos mostra "—" nos modelos padrão, que os 7 CLT usam sem vínculo explícito (`modelos-encargos.tsx:22`).
  - **Correção:** contar também quem usa o padrão do tipo.
- **FIN-106** · 4 · Baixa · CORRIGIR
  - **Problema:** "(padrão)" 3 vezes por modelo ("CLT (padrão)", estrela e "CLT · padrão") e "Padrão do tipo: CLT (padrão)" no colaborador (`lib/folha/calculo.ts:38-49`; `modelos-encargos.tsx:17-19`).
  - **Correção:** nome "CLT" e só a estrela.
- **FIN-107** · 5 · Baixa · CORRIGIR
  - **Problema:** dicas longas no formulário do colaborador ("Manual por enquanto (sem integração com ponto)", "Percentuais em Financeiro → Custo de pessoal → Encargos", "Para o custo-hora (CLT 44h/semana = 220h)") e na importação ("Nada é gravado antes da sua confirmação.") (`folha-colaborador.tsx:148,169,187`; `lancamentos-do-mes.tsx:141`; `custo-pessoal/importar`).
  - **Correção:** tirar ou levar para a (i).

### 3.6 Documentos e páginas públicas

**O que vale para vários documentos**
- **DOC-01** · 8 · Alta · CORRIGIR
  - **Problema:** erro de hidratação nas páginas públicas com botões de envio (relatório, relatório da OS, PMOC e medição). A origem é lida de `window` durante o render: no servidor fica vazia, e o React não corrige o atributo. O `href` de "Enviar por E-mail" e "WhatsApp" fica sem o domínio, e o link da mensagem não abre (`components/relatorio/relatorio-envio.tsx:17-26`; `components/medicao/medicao-envio.tsx:18-29`).
  - **Correção:** a URL pública absoluta vem do servidor como propriedade.
- **DOC-02** · 8 · Média · PROPOSTA
  - **Problema:** "Enviar por E-mail" e "WhatsApp" aparecem na página do próprio cliente e montam uma mensagem da empresa endereçada a ele mesmo.
  - **Proposta:** PROP-D3.
- **DOC-03** · 6 · Alta · CORRIGIR
  - **Problema:** fotos somem na impressão. As fotos carregam só quando aparecem na tela (`loading="lazy"`), também nas rotas `/imprimir`. No PDF do relatório PMOC, as fotos das páginas 11 a 15 saíram como caixas cinza vazias. O `AutoPrint` ainda espera a foto que nunca carrega e segura o diálogo de impressão até o teto de 20 s (`components/relatorio/fotos-relatorio.tsx:43`; `miniatura-equipamento.tsx:14`; `components/orcamento/auto-print.tsx:7-13`).
  - **Correção:** nas rotas de impressão, carregar as fotos de imediato. Todas as fotos saem no PDF.
- **DOC-04** · 4 · Média · CORRIGIR
  - **Problema:** a última folha impressa sai com um bloco cinza depois do rodapé: o CSS de impressão deixa só o `body` branco (`app/globals.css:16-17`). Aparece na OS, no relatório da OS, no PMOC e no relatório.
  - **Correção:** o que o orçamento já faz (`html, body` brancos e `print:min-h-0`) nas rotas de impressão da OS, do relatório, da medição e do recibo.
- **DOC-05** · 4 · Média · CORRIGIR
  - **Problema:** o layout das fotos gasta folhas. Cada faixa (Antes, Depois, Limpeza dos filtros, Limpeza da serpentina) ocupa uma linha própria, e com 1 foto por faixa a linha usa 1/4 da largura. Cada equipamento leva cerca de uma folha só de fotos: a OS ficou com 7 páginas e o PMOC com 15 (`fotos-relatorio.tsx:84-113`).
  - **Correção:** faixas curtas lado a lado na mesma linha de 4, com o título como legenda. Todas as fotos continuam; o número de folhas cai perto da metade.
- **DOC-06** · 4 · Baixa · CORRIGIR
  - **Problema:** a foto deitada dentro da célula em retrato 3:4 fica com faixas cinza em cima e embaixo (`fotos-relatorio.tsx:101-103`).
  - **Correção:** célula 4:3 para a foto deitada.
- **DOC-07** · 9 · Média · CORRIGIR
  - **Problema:** link inválido ou vencido cai no 404 global, com "frivo by Termofrio" e "Ir para o início", que leva ao site comercial (`app/not-found.tsx:20-24`).
  - **Correção:** páginas de link indisponível em `/relatorio`, `/orcamento` e `/medicao`, como a do QR (`qr/[token]/not-found.tsx`): "Link indisponível. Solicite um novo link à empresa.", sem marca.
- **DOC-08** · 9 · Baixa · CORRIGIR
  - **Problema:** o arquivo salvo em PDF leva o título da página com "| Frivo": "Imprimir Relatório da OS | Frivo", "Recibo | Frivo" (`app/layout.tsx:11`). O orçamento já resolve isso.
  - **Correção:** título absoluto nas rotas de impressão ("Relatório REL-901 - OS-1180 - Cliente").
- **DOC-09** · 10 · Média · CORRIGIR
  - **Problema:** os documentos não parecem da mesma família:
    - número com rótulos diferentes ("ORDEM DE SERVIÇO", nenhum, "ORÇAMENTO Nº", "CR-900" solto, a palavra "RELATÓRIO");
    - título central em caixa alta em uns, ausente em outros, "Recibo" em caixa normal;
    - "Tel:" e "Tel."; razão social só no orçamento e na OS; "CPF/CNPJ" fixo em uns e "CNPJ" na OS;
    - data como "Emitido em … às", "documento gerado em … às" e "Emissão:";
    - 5 formatos de rodapé, o recibo sem rodapé; HTML sem número de página;
    - capa dos PDFs do PMOC em faixa colorida cheia, diferente de tudo.
  - **Correção:** um cabeçalho e um rodapé únicos para os documentos: rótulo e número à direita, título central em caixa alta, "Emitido em dd/mm/aaaa às hh:mm" e rodapé "Empresa · CNPJ · Página x de y".
- **DOC-10** · 4 · Média · CORRIGIR
  - **Problema:** as páginas públicas repetem o rodapé: o do documento e, logo abaixo, o da página (`relatorio/os/[token]/page.tsx:39-42` e iguais).
  - **Correção:** tirar o rodapé da página.
- **DOC-11** · 4 · Baixa · CORRIGIR
  - **Problema:** prefixo dobrado "OS OS-1180" no rodapé da OS e no orçamento (`relatorio-os-documento.tsx:280`; `orcamento-documento.tsx:294-302`). Sala e setor iguais saem repetidos ("Área comum Área comum", "Recepção · Recepção") (`lib/equipamento-descricao.ts:59`).
  - **Correção:** não repetir o rótulo nem o setor igual ao ambiente. Se `equipamento-descricao` for lib comum, a segunda parte vira pedido.
- **DOC-12** · 4 · Baixa · PROPOSTA
  - **Problema:** sem logo cadastrado, aparece um quadrado com as iniciais ("PO"), com cara de espaço reservado.
  - **Proposta:** sem logo, só o nome (PROP-D4).
- **DOC-13** · 2 · Baixa · CORRIGIR
  - **Problema:** o botão de impressão tem 4 nomes: "Imprimir / PDF", "Baixar / Imprimir", "Baixar PDF" que abre o diálogo e "Baixar PDF" que baixa.
  - **Correção:** "Baixar PDF" só onde baixa um arquivo; nos demais, "Imprimir / PDF".
- **DOC-14** · 2 · Baixa · CORRIGIR
  - **Problema:** os componentes de aprovação do relatório e da medição divergem no texto ("Confirme a aprovação…" e "Confirme sua aprovação…", "Tente novamente" e "Tente de novo") (`aprovacao-relatorio.tsx:60,73`; `aprovacao-medicao.tsx:60,78`).
  - **Correção:** "Assine abaixo para aprovar." e o mesmo erro nos dois.

**Relatório da OS**
- **DOC-20** · 4 · Média · CORRIGIR
  - **Problema:** sem RT na OS, "Assinaturas" sai com a linha "Responsável técnico" sem nome e a do cliente em branco, e logo abaixo vem "Executado por". São dois blocos de assinatura, um vazio (`relatorio-os-documento.tsx:263-272`).
  - **Correção:** sem RT, sem a coluna do RT; com aceite registrado, sem a linha em branco do cliente.
- **DOC-21** · 4 · Baixa · CORRIGIR
  - **Problema:** "Resultado: Concluída · 3 de 3 equipamentos…" repete a "Situação: Concluída" logo acima (`relatorio-os-documento.tsx:68,79`).
  - **Correção:** sem "Concluída ·" no resultado.
- **DOC-22** · 4 · Média · CORRIGIR
  - **Problema:** na página do aceite, "Serviço confirmado" no topo e "Aceite do cliente" no documento repetem nome, data, IP, estrelas e comentário (`relatorio/aceite/[token]/page.tsx:68-86`).
  - **Correção:** no topo, só "Serviço confirmado em dd/mm".
- **DOC-23** · 6 · Média · CORRIGIR
  - **Problema:** a página do aceite embute cada foto no HTML (6,9 s no print), e a impressão interna da OS também (9,6 s) (`relatorio/aceite/[token]/page.tsx:30`; `(impressao)/ordens/[id]/relatorio/page.tsx:32`).
  - **Correção:** fotos por referência, com a rota de foto do link, como o relatório da OS.
- **DOC-24** · 2 · Média · CORRIGIR
  - **Problema:** na versão interna, "Início/Duração" mostra o agendado e a duração planejada ("13:30 · 2h"), mas a visita real foi de 13:25 a 15:50 (`lib/relatorio-os/dados.ts:505`).
  - **Correção:** chegada e saída registradas, ou rótulo "Agendado / Duração prevista".

**Relatório (layout antigo, também o do PMOC)**
- **DOC-30** · 8 · Média · PROPOSTA
  - **Problema:** o link público oferece "Aprovar relatório" com o relatório em Rascunho (`relatorio/[token]/page.tsx:28,64`). Conferido no código: nada passa o relatório para "Enviado" (só a aprovação muda a situação), então Rascunho quer dizer "aguardando o cliente". Bloquear a aprovação em Rascunho impediria qualquer aprovação.
  - **Proposta:** PROP-D10. A parte visível ao cliente (a etiqueta "Rascunho") é a DOC-31.
- **DOC-31** · 1 · Média · CORRIGIR
  - **Problema:** a etiqueta de status interno ("Rascunho", "Enviado") sai impressa no documento do cliente (`relatorio-documento.tsx:96`).
  - **Correção:** tirar; "Aprovado" já tem banner próprio.
- **DOC-32** · 2 · Alta · CORRIGIR
  - **Problema:** a data do card "Relatório técnico" é a da criação da atividade. O REL-901 mostra "29/10/2026 às 09:00" para um serviço feito em 02/11, das 13:25 às 15:50 (`relatorio-documento.tsx:154`).
  - **Correção:** a data e a hora da execução.
- **DOC-33** · 4 · Média · CORRIGIR
  - **Problema:** a equipe sai em Execução e de novo no card; a descrição da OS em Execução e como título do card; no PMOC, o card "Limpeza química" sai vazio (`relatorio-documento.tsx:130-131,141-170`).
  - **Correção:** com blocos de equipamento, só o card que tem texto, resumo ou foto, e sem a equipe.
- **DOC-34** · 4 · Média · CORRIGIR
  - **Problema:** sem RT, o fecho tem só a linha "Responsável técnico" sem nome, e o técnico que executou não aparece (`relatorio-documento.tsx:207-210`).
  - **Correção:** o bloco "Executado por", como na OS.
- **DOC-35** · 4 · Baixa · CORRIGIR
  - **Problema:** no cabeçalho do PMOC, "Resp. técnico" e o nome do plano quebram em duas linhas numa coluna estreita (`relatorio-documento.tsx:104-119`).
  - **Correção:** metade da largura para essa coluna.

**Relatório consolidado da medição**
- **DOC-40** · 4 · Alta · CORRIGIR
  - **Problema:** o "Relatório técnico completo" e o "do período" da medição não mostram os blocos de equipamento (checklist e fotos de antes e depois). As fotos dos equipamentos ficam de fora (`relatorio-geral-documento.tsx:7-12,51-64`).
  - **Correção:** os blocos de equipamento, como o relatório.
- **DOC-41** · 2 · Média · CORRIGIR
  - **Problema:** "Período de execução" e "horas de trabalho" usam as datas de criação e a duração planejada, com "→" no texto (`relatorio-geral-documento.tsx:24-28,42,46`).
  - **Correção:** datas de execução e horas registradas, com "a" no lugar da seta.
- **DOC-42** · 8 · Alta · CORRIGIR
  - **Problema:** o PDF da medição não é o que o cliente vê: a impressão não inclui o resumo mensal nem os relatórios do mês (`medicao/[token]/page.tsx:52-56,109-118` e `imprimir/page.tsx:20-41`).
  - **Correção:** as mesmas seções da tela.
- **DOC-43** · 4 · Baixa · CORRIGIR
  - **Problema:** quebra de página forçada antes de cada atividade e do fecho, e "Observações gerais —" impresso vazio (`relatorio-geral-documento.tsx:61,67-69`).
  - **Correção:** sem quebras forçadas e sem a seção vazia.
- **DOC-44** · 6 · Média · CORRIGIR
  - **Problema:** a página e a impressão da medição embutem todas as fotos no HTML e fazem cerca de 7 consultas em fila (`medicao/[token]/page.tsx:27-58`).
  - **Correção:** fotos por referência e consultas em paralelo.

**Orçamento**
- **DOC-50** · 4 · Média · CORRIGIR
  - **Problema:** o objeto da proposta sai duas vezes quando título e descrição são iguais (`orcamento-documento.tsx:314-315`).
  - **Correção:** sem a descrição igual ao nome.
- **DOC-51** · 4 · Baixa · CORRIGIR
  - **Problema:** "Total serviços / Total produtos" logo abaixo de "Subtotal serviços / Subtotal produtos"; só com serviços, o subtotal é igual ao total geral (`orcamento-documento.tsx:331-342`). "Validade da proposta" em Condições repete o "Válido até" do cabeçalho (`:219-225`).
  - **Correção:** subtotal só com desconto; sem "Total serviços/produtos"; sem a validade repetida.
- **DOC-52** · 2 · Média · CORRIGIR
  - **Problema:** "Aprovação registrada pela equipe" mostra ao cliente um detalhe interno (`orcamento-documento.tsx:508`), e o banner verde do topo repete o bloco de aprovação (`orcamento/[token]/page.tsx:95-106`).
  - **Correção:** título "Aprovação" com "Aprovado por / Data"; banner curto, sem nome e data.
- **DOC-53** · 2 · Baixa · CORRIGIR
  - **Problema:** tom informal: "se não for seguir, recuse e conte o motivo", "Conte o motivo da recusa (pode escolher um abaixo).", "Obrigado pelo retorno. Se mudar de ideia..." (`aprovacao-publica.tsx:71`; `resposta-publica.tsx:30`; `orcamento/[token]/page.tsx:117`).
  - **Correção:** "Para aprovar, assine abaixo. Para recusar, informe o motivo." e "Proposta recusada em dd/mm."

**Medição e recibo**
- **DOC-55** · 4 · Baixa · CORRIGIR
  - **Problema:** "Valor bruto" e "Valor líquido" saem mesmo sem desconto (`medicao-documento.tsx:199-212`).
  - **Correção:** sem desconto, uma linha "Total".
- **DOC-60** · 1 · Média · CORRIGIR
  - **Problema:** o recibo mostra "Conta: Conta principal", o nome interno da conta bancária (`recibo/page.tsx:81`).
  - **Correção:** tirar.
- **DOC-61** · 10 · Média · CORRIGIR
  - **Problema:** o recibo mostra "CR-900" sem rótulo, título "Recibo" em caixa normal, sem rodapé e com o nome fantasia na assinatura (`recibo/page.tsx:70,85-88`).
  - **Correção:** "RECIBO Nº CR-900" no cabeçalho único, razão social na assinatura e rodapé padrão.
- **DOC-62** · 2 · Baixa · CORRIGIR
  - **Problema:** "referente a Contrato de manutenção — Clínica Vitta (Contrato CT-38)" junta "a Contrato" e repete o pagador (`recibo/page.tsx:75`).
  - **Correção:** "referente a: {descrição}", sem o nome do pagador.

**Relatório da atividade** (revisado nos #445 e #460; a foto de quem atendeu está no #472)
- **DOC-70** · 8 · Média · CORRIGIR
  - **Problema:** sem registro de relatório, o número vira a palavra "RELATÓRIO": no canto do número, no cabeçalho corrido ("Relatório de manutenção corretiva RELATÓRIO") e no nome do arquivo ("Relatório RELATÓRIO - OS-1180.pdf") (`lib/relatorio-server.ts:265`).
  - **Correção:** sem relatório, o número da OS.
- **DOC-71** · 10 · Baixa · CORRIGIR
  - **Problema:** na tela, "Execução técnica" vem antes de "Conclusão"; no PDF, depois (`relatorio-atividade-pdf.ts:455,577`).
  - **Correção:** a mesma ordem.
- **DOC-72** · 4 · Baixa · CORRIGIR
  - **Problema:** a coluna "Encontrado e o que precisa" sai vazia em todas as linhas (`atividade-documento.tsx:145`; `relatorio-atividade-pdf.ts:415`), e "FIM 15:50" sobra sozinho numa 4ª linha da grade do PDF.
  - **Correção:** sem a coluna quando nenhuma linha tem texto; grade de 4 colunas.

**PMOC (documento e relatório mensal)**
- **DOC-80** · 3 · Média · CORRIGIR
  - **Problema:** texto explicativo no corpo do documento: "Serviços previstos, a quem se aplicam...", "Quando dois serviços coincidem...", "As datas que cairiam em sábado ou domingo...", "Cumprido = manutenções realizadas ÷ ...", "As atividades são executadas e registradas..." (`pmoc-documento-pdf.ts:111,201,258,279`; `lib/pmoc-documento.ts:395-397`).
  - **Correção:** tirar; ficam as legendas das siglas.
- **DOC-81** · 4 · Baixa · CORRIGIR
  - **Problema:** a vigência aparece 3 vezes na capa (`lib/pmoc-documento.ts:425`); a seção de laudos vazia vira uma tabela de travessões (`:310`); a lista do Piso-Teto deixa 2 itens sozinhos no topo da folha seguinte, sem título.
  - **Correção:** sem a linha "Situação"; "Nenhum laudo registrado." em uma linha; não deixar menos de 3 itens na quebra.
- **DOC-82** · 10 · Baixa · CORRIGIR
  - **Problema:** "Registro (CREA/CFT/CRT)" com valor "GO-0000123/D" e "Paula Rezende — GO-0000123/D", enquanto os outros documentos escrevem "CREA GO-0000123/D" (`lib/pmoc-documento.ts:431`).
  - **Correção:** "Registro" com "CREA GO-…".
- **DOC-83** · 6 · Baixa · CORRIGIR
  - **Problema:** o documento e o relatório mensal do PMOC são gerados de novo a cada abertura do link (`app/(publico)/relatorio/pmoc/[token]/route.ts:17`).
  - **Correção:** guardar pelo conteúdo, como o relatório da atividade.
- **DOC-84** · 2 · Baixa · CORRIGIR
  - **Problema:** no relatório mensal, a frase "Em novembro de 2026, 8 manutenções no cronograma..." repete os 4 cartões, seguida de uma frase partida; "Cada linha é um equipamento..." explica a tabela; a coluna "Atendimento e observação" repete a data (`lib/pmoc-relatorio-mensal.ts:84,122,174`; `pmoc-relatorio-mensal-pdf.ts:69`).
  - **Correção:** só "Acumulado do plano até 30/11/2026: 16 de 16 (100%)"; sem a explicação; técnico e observação, sem a data.

**QR do equipamento**
- **DOC-90** · 4 · Baixa · CORRIGIR
  - **Problema:** a próxima manutenção sai duas vezes, no cartão do PMOC e num cartão próprio (`components/public/qr-publico-client.tsx:97,102-110`).
  - **Correção:** sem o cartão separado quando a data é a mesma.
- **DOC-91** · 9 · Baixa · CORRIGIR
  - **Problema:** a etiqueta inválida mostra o logo Frivo (`qr/[token]/not-found.tsx:18`).
  - **Correção:** sem logo.

### 3.7 Portal do cliente

**Dado errado e contradições**
- **POR-01** · 8 · Alta · CORRIGIR
  - **Problema:** a data da visita aparece um dia antes no Início, nos Chamados e no histórico do equipamento. A previsão é um dia civil gravado à meia-noite UTC, e o código a lê como instante, que cai na véspera. A Agenda lê certo, então a mesma OS tem duas datas (OS-1253: 27/12 no Início, 28/12 na Agenda) (`lib/portal/inicio-server.ts:48`; `lib/portal/equipamentos-server.ts:78,232`; também `dashboard/page.tsx:94,103`).
  - **Correção:** `chaveDiaCivil` no lugar de `chaveDiaBR`.
- **POR-02** · 8 · Alta · CORRIGIR
  - **Problema:** a Agenda marca como "a reagendar" a visita que é hoje: compara o dia civil com o instante atual, o que `lib/fuso.ts` proíbe. O Início mostra a mesma OS como "Agendada" (`agenda/page.tsx:31,37`).
  - **Correção:** comparar com `hojeDiaCivil()`.
- **POR-03** · 8 · Alta · CORRIGIR
  - **Problema:** Faturas lê só o boleto da medição. A conta avulsa, que tem boleto próprio (o mesmo que o e-mail "Boleto emitido" manda), aparece como "Boleto indisponível" (`financeiro/page.tsx:37,105`; `lib/email.ts:243`).
  - **Correção:** o boleto da conta, e o da medição só quando faltar.
- **POR-04** · 8 · Média · CORRIGIR
  - **Problema:** "Boleto indisponível" fica sem caminho: não mostra PIX, contato nem previsão (`components/portal/boleto-acoes.tsx:14`).
  - **Correção:** a chave PIX da empresa ou "Fale com {empresa}" com telefone e e-mail.
- **POR-05** · 8 · Média · CORRIGIR
  - **Problema:** Pedido de compra diz "Sem permissão" para quem tem a permissão. O motivo real é que o cliente não exige pedido, e o texto manda pedir acesso ao responsável (`pedidos-compra/page.tsx:19`).
  - **Correção:** o vazio "Nenhum serviço aguardando pedido de compra".
- **POR-06** · 8 · Média · CORRIGIR
  - **Problema:** a mesma OS tem título e número diferentes conforme a tela. A Agenda usa a 1ª linha da descrição e `numero`; Início, Chamados e Equipamento usam o tipo de serviço e `chamadoNumero ?? numero`. "Próximas manutenções" da Agenda conta 4, o Início diz "Próximas visitas 1" e Chamados diz "Visitas programadas 1" (`agenda/page.tsx:53-54,68`).
  - **Correção:** montar a Agenda com a regra única (`osDoPortal`) e chamar de "Próximas visitas".
- **POR-07** · 8 · Média · CORRIGIR
  - **Problema:** o histórico do equipamento usa os rótulos internos da OS ("Em Andamento", "Aguardando Atendimento"), e o resto do portal usa os do cliente ("Em execução", "A reagendar") (`lib/portal/equipamentos-server.ts:234`).
  - **Correção:** `estadoParaOCliente` também no histórico.
- **POR-08** · 8 · Baixa · CORRIGIR
  - **Problema:**
    - no chamado confirmado, dois links "Relatório" levam a lugares diferentes (`chamados/[id]/page.tsx:155,203`);
    - os PDFs do PMOC e do relatório mensal, com erro, mostram JSON cru numa aba nova (`relatorio-mensal-contrato.tsx:20`; `pmoc-portal.tsx:57,61`);
    - os chips de situação dos equipamentos aparecem com uma situação só, e o clique não filtra (`equipamentos-portal.tsx:215`);
    - Chamados lê só as 200 OS mais recentes e o histórico só 50, sem aviso (`chamados/page.tsx:22`; `equipamentos-server.ts:193,213`).
  - **Correção:** um destino só (ou "Confirmação"); página simples de erro; chips só com 2 situações ou mais; aviso "últimos 200" ou paginação.

**Marca e multiempresa**
- **POR-10** · 9 · Alta · CORRIGIR
  - **Problema:** entrar, esqueci, criar e trocar senha mostram "frivo by Termofrio" ao cliente da empresa (`components/portal/portal-entrada.tsx:13`).
  - **Correção:** `showSubtitle={false}` já. A marca da empresa antes do login é a PROP-P1.
- **POR-11** · 9 · Média · CORRIGIR
  - **Problema:** a aba do navegador e o ícone do portal são do Frivo ("Portal — Início | Frivo"), e a página do fornecedor também (`app/layout.tsx:11`; `pedido-compra/[token]/page.tsx:9`).
  - **Correção:** no layout do portal, título "%s · {empresa}" e o ícone do logo do portal.
- **POR-12** · 9 · Média · CORRIGIR
  - **Problema:** o e-mail ao cliente sai com a cor do Frivo no cabeçalho e no botão, e não com a cor da empresa (`lib/email-templates.ts:160,173`).
  - **Correção:** a cor do portal da empresa, com a do Frivo só quando não houver.
- **POR-13** · 9 · Média · CORRIGIR
  - **Problema:** no portal, a cor da empresa vira só um filete de 3 px; item ativo, links e botões ficam na cor do Frivo (`components/portal/portal-shell.tsx:96-98,142`).
  - **Correção:** o acento do portal pela variável da cor da empresa, dentro do `PortalShell`.
- **POR-14** · 9 · Média · CORRIGIR
  - **Problema:** os textos assumem nome feminino: "pela {{empresa_nome}}", "da {{empresa_nome}}". Para "Grupo X", sai "pela Grupo X" (`lib/relatorio-envio/regras.ts:98`; `lib/email-templates.ts:81,118,122,129,144`; `lib/tecnico/relatorio-cliente.ts:12`; `equipamentos-portal.tsx:201`).
  - **Correção:** frases sem artigo antes do nome ("Relatório do serviço — {{empresa_nome}}").
- **POR-15** · 9 · Baixa · CORRIGIR
  - **Problema:** sem nome cadastrado, o portal mostra "Frivo" como nome da empresa (`lib/portal-server.ts:38`).
  - **Correção:** vazio.

**Linguagem, texto e poluição**
- **POR-20** · 2 · Média · CORRIGIR
  - **Problema:** a cobrança mensal tem 3 nomes: "Fatura" no portal, "Relatório de manutenção… para consulta e aprovação" no e-mail e "medição para avaliação" no WhatsApp e no mailto. "Fatura", "boleto" e "cobrança" também se misturam: menu "Faturas", seção "Boletos em aberto", e-mail "cobrança vence…" (`lib/email-templates.ts:44-53`; `medicao-envio.tsx:25`; `financeiro/page.tsx:15,90`; `obras/[id]/page.tsx:45`).
  - **Correção:** "fatura" para o cliente, em todos os canais.
- **POR-21** · 2 · Média · CORRIGIR
  - **Problema:** a OS é "Chamado", "Visita", "Atendimento" e "Em andamento" (para OS só agendada). Os e-mails usam `numero` e o portal usa `chamadoNumero` (CHM-…) (`dashboard/page.tsx:142`; `equipamentos/[id]/page.tsx:22`; `lib/os/aceite-server.ts:179,240`).
  - **Correção:** "Chamados em aberto" no Início e o mesmo número (`chamadoNumero ?? numero`) em todos os envios.
- **POR-22** · 2 · Baixa · CORRIGIR
  - **Problema:**
    - "Endereço / unidade", "Local", "Local / setor" e "Matriz" para a mesma coisa (`chamado-form.tsx:133`; `chamados/[id]/page.tsx:194`; `equipamentos-portal.tsx:33`);
    - "TAG" e "Etiqueta" lado a lado sem explicação;
    - textos das telas de senha que não batem entre si (`portal-definir-senha-form.tsx:26,49,66`; `portal-trocar-senha-form.tsx:32,43,67`);
    - slogan no rodapé do login (`login/page.tsx:19`);
    - "Dezembro/2026" com maiúscula nos Documentos (`documentos/page.tsx:62-63`).
  - **Correção:** "Local" em todos; "Etiqueta QR" só no detalhe; os mesmos textos nas telas de senha; sem slogan; caixa baixa.
- **POR-23** · 3 · Média · CORRIGIR
  - **Problema:** subtítulos que só descrevem a tela: "Descreva o problema. O andamento aparece em Chamados.", "Visitas previstas e realizadas.", "PMOC, relatórios, ARTs e contratos.", "Aprovação de faturas, boletos e pagamentos." e outros (`chamados/novo/page.tsx:43`; `agenda/page.tsx:60`; `documentos/page.tsx:47`; `obras/page.tsx:21`; `financeiro/page.tsx:59`; `pedidos-compra/page.tsx:26`). Frases sob títulos de seção e nos vazios (`pedido-compra-portal.tsx:113`; `obras/page.tsx:24`; `equipamentos/[id]/page.tsx:96`).
  - **Correção:** tirar; o essencial vai para a (i).
- **POR-24** · 3 · Média · CORRIGIR
  - **Problema:** as definições de urgência ficam abertas nos três cartões e, com "Motivo (opcional, ajuda a equipe a priorizar)", ocupam a dobra no celular (`lib/portal/chamado-urgencia.ts:19-23`; `chamado-form.tsx:169,176`). No bloqueio por confirmação, três frases explicativas (`chamado-form.tsx:108-112`).
  - **Correção:** rótulo no cartão e definição na (i); "Confirme os serviços acima para abrir um chamado."
- **POR-25** · 4 · Média · CORRIGIR
  - **Problema:**
    - o nome do cliente se repete no cabeçalho, no subtítulo do Início e em cada linha de Faturas ("Serviço avulso — Academia Movimento") (`dashboard/page.tsx:125`; `financeiro/page.tsx:100,123`);
    - a Agenda empilha nome e especialidades de cada técnico numa linha só (`agenda/page.tsx:54`);
    - seções vazias aparecem sempre: "Aguardando aprovação" em Faturas, "PMOC" e "ARTs" em Documentos (`financeiro/page.tsx:63`; `documentos/page.tsx:55,73`).
  - **Correção:** sem o nome repetido; só nomes na lista; seção vazia não aparece, como no Início.
- **POR-26** · 4 · Baixa · CORRIGIR
  - **Problema:**
    - a coluna "Relatório" do histórico sai toda com "—" (`equipamentos/[id]/page.tsx:20-26,107-109`);
    - "Pagamentos  últimos 20" com 4 pagamentos, e o rótulo encosta no título (`financeiro/page.tsx:117`);
    - contador de equipamentos duas vezes com filtro (`equipamentos-portal.tsx:252,256`);
    - o contrato aparece em duas seções seguidas em Documentos (`documentos/page.tsx:70-84`);
    - o motivo da recusa do pedido de compra duas vezes (`pedido-compra-portal.tsx:103-107,224`);
    - o placeholder da busca cortado no celular (`equipamentos-portal.tsx:224`).
  - **Correção:** coluna só com relatório; "últimos 20" só com 20; um contador; o mês do relatório na linha do contrato; motivo só na linha; "Pesquisar equipamento".
- **POR-27** · 5 · Média · CORRIGIR
  - **Problema:** os textos de portal desligado são longos e informais: "…fale com ela pelos canais de sempre — nada do seu histórico foi apagado." (`components/portal/portal-desligado.tsx:12,14`). "Verifique o seu e-mail" tem quatro textos que dizem o mesmo (`portal-esqueci-senha-form.tsx:37-49`).
  - **Correção:** título curto com telefone e e-mail da empresa; título e uma frase.
- **POR-28** · 5 · Baixa · CORRIGIR
  - **Problema:** o cliente pode ver erro interno ("Empresa sem usuário responsável") e a pontuação varia entre as mensagens (`app/api/portal/chamados/route.ts:31,86`; `reclamacoes/route.ts:24`; `sem-acesso.tsx:8`). A obrigatoriedade é marcada de 3 jeitos ("(opcional)" no rótulo, no placeholder e nada) (`chamado-form.tsx:133-147,200`; `reclamacao-form.tsx:56`).
  - **Correção:** "Não foi possível abrir o chamado agora. Ligue para {empresa}."; só `*` nos obrigatórios.

**Velocidade, ação manual e consistência**
- **POR-30** · 6 · Média · CORRIGIR
  - **Problema:** o detalhe do chamado carrega o conteúdo de todos os anexos da OS, inclusive as fotos internas, e só depois filtra as do cliente (`chamados/[id]/page.tsx:58,83-88`).
  - **Correção:** filtrar no banco antes de pedir o conteúdo.
- **POR-31** · 6 · Média · CORRIGIR
  - **Problema:** o Início calcula a lista inteira de equipamentos (com conformidade, fotos e ocorrências) para mostrar um resumo e até 4 itens, e lê até 500 OS abertas (`dashboard/page.tsx:58,78`).
  - **Correção:** consulta de resumo e limite menor.
- **POR-32** · 6 · Baixa · CORRIGIR
  - **Problema:** o detalhe do equipamento lê todas as ocorrências do cliente para filtrar um equipamento; a marca e os módulos do portal são lidos no layout e de novo na página (`equipamentos/[id]/page.tsx:42`; `dashboard/page.tsx:47-49`).
  - **Correção:** filtro por equipamento no banco; `cache()` na marca e nos módulos.
- **POR-33** · 7 · Média · CORRIGIR
  - **Problema:** com um local só, o cliente ainda precisa escolher "Endereço / unidade" no chamado e na reclamação (`chamado-form.tsx:34`; `reclamacao-form.tsx:18`).
  - **Correção:** vem preenchido.
- **POR-34** · 10 · Média · CORRIGIR
  - **Problema:**
    - botões montados à mão em vez de `btn-primary` ("Enviar chamado", "Ver e confirmar") e pílulas próprias no pedido de compra (`chamado-form.tsx:220`; `aceites-pendentes.tsx:25`; `boleto-acoes.tsx:19`; `pedido-compra-portal.tsx:123,215-217`);
    - situação da OS como ponto nos Chamados e como pílula no histórico (`equipamentos/[id]/page.tsx:106,121`);
    - PMOC e Pedido de compra com seção e vazio próprios, ao lado de `PortalVazio` (`pmoc-portal.tsx:17-23`; `pedido-compra-portal.tsx:110-116,202-203`).
  - **Correção:** `btn-primary`, `StatusPill`, `PontoEstado`, `PortalSecao` e `PortalVazio`.
- **POR-35** · 10 · Baixa · CORRIGIR
  - **Problema:** selects nativos ao lado de `BuscaSelect` no mesmo formulário; separador " · " no chamado e " › " na reclamação; "às" nas visitas realizadas, contra a regra da linha do tempo (`chamado-form.tsx:150`; `relatorio-mensal-contrato.tsx:26-28`; `chamados/novo/page.tsx:49`; `reclamacao/page.tsx:40`; `agenda/page.tsx:73`).
  - **Correção:** um seletor, um separador e hora sem "às".

### 3.8 E-mails, WhatsApp e mailto ao cliente

Onde cada mensagem é montada:
- **E-mails:** `lib/email-templates.ts` (31 modelos de fábrica e o layout) e `lib/email.ts` (envio).
- **WhatsApp e mailto:**
  - aceite (`lib/os/aceite.ts:211`);
  - relatório do técnico (`lib/tecnico/relatorio-cliente.ts:12`);
  - relatório configurável (`lib/relatorio-envio/regras.ts:96`);
  - orçamento (`app/api/orcamentos/[id]/enviar/route.ts:65`; `lib/orcamento-helpers.ts:151`);
  - medição (`components/medicao/medicao-envio.tsx:23`);
  - relatório (`components/relatorio/relatorio-envio.tsx:23`);
  - PMOC (`lib/pmoc-avisos.ts:89,97`);
  - cobrança (`components/financeiro/conta-receber-acoes.tsx:110`);
  - acesso ao portal (`lib/portal/senha-provisoria.ts:45`);
  - técnico a caminho (`lib/tecnico/aviso-cliente.ts:46`).

- **EML-01** · 8 · Alta · CORRIGIR
  - **Problema:** o rodapé de todo e-mail diz "Este é um e-mail automático. Por favor, não responda diretamente.", mas há modelos que pedem resposta: "Responda este e-mail com a melhor data" (`ORCAMENTO_APROVADO_SEM_OS`), "responda a este e-mail com o pedido de compra em anexo" (`PEDIDO_CLIENTE_LEMBRETE_SEM_PORTAL`), "peça um novo respondendo este e-mail" (`DOCUMENTACAO_EQUIPE`) e "informe preço…" (`PEDIDO_COMPRA`) (`lib/email-templates.ts:184`).
  - **Correção:** tirar a frase. O e-mail tem "Responder para" (EML-02).
- **EML-02** · 8 · Alta · CORRIGIR
  - **Problema:** sem "Responder para" na configuração da empresa, `enviarEmail` só usa o endereço de resposta quando quem chama o passa, e quase ninguém passa. Os lembretes de orçamento, inclusive o que pede "Responda", e o pedido ao fornecedor não passam: a resposta cai no remetente do sistema (`lib/email.ts:83,311-321,334-340`).
  - **Correção:** o e-mail da empresa como padrão; no pedido de compra, o do comprador.
- **EML-03** · 2 · Alta · CORRIGIR
  - **Problema:** plural entre parênteses e "Prezado(a)" no que o cliente recebe: "dia(s)" (`email-templates.ts:45,50,90`; `portal documentos/page.tsx:52`), "item(ns)" (`:134,138`), "colaborador(es)" (`:81`), "cadastrado(a)" e "bem-vindo(a)" (`:118,130`), "equipamento(s)" (`equipamentos-portal.tsx:206`) e "Prezado(a)" (`:134,138,141`; `senha-provisoria.ts:46`; `orcamentos/[id]/enviar/route.ts:65`; `pmoc-avisos.ts:89,97`; `conta-receber-acoes.tsx:110`).
  - **Correção:** plural calculado e "Olá, {nome}." (ou "Prezados,").
- **EML-04** · 2 · Alta · CORRIGIR
  - **Problema:** exclamação e tom de vendedor nos modelos de fábrica: "Obrigado pela confiança!", "Pagamento confirmado — Obrigado, {{cliente_nome}}!", "Orçamento aprovado! Quando podemos agendar o serviço?", "Aproveite as condições antes do vencimento.", "venceu — podemos renovar?", "A confirmação leva menos de um minuto." (`email-templates.ts:47-48,87-106`). No WhatsApp, "Olá, Fulano!" e "Olá! Segue o relatório…" (`lib/os/aceite.ts:212`; `lib/tecnico/relatorio-cliente.ts:12`). No portal, "Leva menos de um minuto: …" e "Copiado!" (`aceites-pendentes.tsx:17`; `boleto-acoes.tsx:25`).
  - **Correção:** tom de documento: frase declarativa, sem exclamação nem pergunta retórica.
- **EML-05** · 2 · Média · CORRIGIR
  - **Problema:** "Lembrete: cobrança vence em {{dias_para_vencer}} dias" sai como "vence em 0 dias" ou "em 1 dias"; o mesmo no orçamento (`email-templates.ts:44,89`; `lib/email.ts:253,317`).
  - **Correção:** o texto pronto ("hoje", "amanhã", "em 3 dias").
- **EML-06** · 2 · Média · CORRIGIR
  - **Problema:** o e-mail de nova senha do portal é o dos usuários internos: "senha de acesso ao sistema da {{empresa_nome}}" e "60 minutos", enquanto a tela diz "1 hora" (`lib/portal/recuperacao.ts:100`; `email-templates.ts:122`; `portal-esqueci-senha-form.tsx:46`).
  - **Correção:** modelo próprio "Nova senha do portal do cliente" e a mesma unidade nos dois lugares.
- **EML-07** · 2 · Média · CORRIGIR
  - **Problema:** o envio do orçamento tem um texto por canal (e-mail, mailto e WhatsApp), e a saudação varia entre os modelos: "Olá" na maioria, "Prezado(a)" nos de pedido de compra e nenhuma nos de técnico a caminho (`email-templates.ts:84,110,112,134-141`; `orcamento-helpers.ts:153`; `orcamentos/[id]/enviar/route.ts:65-67`).
  - **Correção:** uma função de texto para os três canais e uma saudação padrão.
- **EML-08** · 4 · Baixa · CORRIGIR
  - **Problema:**
    - o e-mail "Relatório de serviço" mostra o link longo no corpo e ainda o botão para o mesmo endereço (`lib/relatorio-envio/regras.ts:102,162-164`);
    - "Técnico a caminho" repete o nome da empresa, que já está no cabeçalho;
    - os assuntos misturam "—" e "·" (`email-templates.ts:102,110,112`).
  - **Correção:** link só no botão; "Nosso técnico está a caminho."; "—" em todos os assuntos.
- **EML-09** · 7 · Média · CORRIGIR
  - **Problema:** o WhatsApp de cobrança não leva o boleto, o PIX, o que está sendo cobrado nem quem manda: "Prezado(a) {cliente}, lembramos que há uma pendência financeira… Entre em contato para regularização." (`conta-receber-acoes.tsx:110`).
  - **Correção:** descrição, link do boleto ou chave PIX e o nome da empresa.
- **EML-10** · 10 · Média · CORRIGIR
  - **Problema:** o logo do e-mail vai como imagem embutida (`data:`), de até 2 MB. Gmail e Outlook bloqueiam esse tipo de imagem, o e-mail fica pesado e o logo é forçado a 40x40, o que deforma logo retangular (`email-templates.ts:163`; `app/api/empresa/logo/route.ts:21`).
  - **Correção:** logo por uma URL pública, como a do relatório, e só a altura fixa.
- **EML-11** · 10 · Baixa · CORRIGIR
  - **Problema:** cores fixas em hex nos modelos (`#64748b`, `#f8fafc`, `#94a3b8`, `#ffffff` em `email-templates.ts:36-174`; `#fff7ed`, `#f59e0b` em `lib/arts/art.ts:212,214`).
  - **Correção:** os tokens `neutro.*`, substituídos no envio.
- **EML-12** · 8 · Baixa · CORRIGIR
  - **Problema:** o botão de `ORCAMENTO_VENCIDO` diz "Falar conosco", mas abre o orçamento (`email-templates.ts:94`). As variáveis entram no HTML sem escape: um nome com `&`, `<` ou `"` quebra o e-mail (`email-templates.ts:148,163`).
  - **Correção:** "Ver orçamento"; escapar os valores que não são HTML.
- **EML-13** · 1 · Média · CORRIGIR
  - **Problema:** modelos de fábrica que nada dispara: `LEMBRETE_VENCIMENTO`, `COBRANCA_ATRASO` e `CONTRATO_ASSINATURA` aparecem no editor de modelos, mas ninguém chama o envio (`email-templates.ts:44-51,113-115`; `lib/email.ts:247`). A lista de variáveis do editor não tem as que os modelos de PMOC e de obra usam (`pmoc_nome`, `vigencia`, `obra`, `medicao`, `periodo`, `aditivo`) (`email-templates.ts:17-31`).
  - **Correção:** completar a lista de variáveis. Ligar os envios ou tirar os modelos é a PROP-E2.

### 3.9 Página pública do fornecedor (o mais próximo de um portal do parceiro)

- **FOR-01** · 8 · Média · CORRIGIR
  - **Problema:** o documento pede "Por favor, responda com o preço unitário… aos cuidados de {comprador}", mas não diz para onde responder: a página busca só o nome do comprador (`pedido-compra/[token]/page.tsx:25`; `pedido-compra-documento.tsx:114-117`).
  - **Correção:** e-mail e telefone do comprador, ou da empresa.
- **FOR-02** · 6 · Baixa · CORRIGIR
  - **Problema:** a página lê a linha inteira da empresa (logo e imagens em base64, dados bancários) para montar o timbre (`pedido-compra/[token]/page.tsx:22`).
  - **Correção:** só os campos do timbre.
- **FOR-03** · 2 · Baixa · PROPOSTA
  - **Problema:** o que vai ao fornecedor se chama "Pedido de Compra", mas é um pedido de cotação sem preço. No portal do cliente, "Pedido de compra" é o documento do cliente para a empresa.
  - **Proposta:** PROP-F1.

### 3.10 Vistos só nos prints

- **P-01** · 9 · Média · COMPARTILHADO: o rodapé "frivo by Termofrio" da barra lateral aparece em todas as telas do Financeiro (`components/layout/frivo-logo.tsx`).
- **P-02** · 2 · Baixa · COMPARTILHADO: a trilha mostra o caminho da URL ("Notas-fiscais") e, em telas fundas, só pedaços ("Fin… › Custo … › Cola… › D…"). O passo "Colaboradores" leva a uma rota que só redireciona.
- **P-03** · 4 · Baixa · COMPARTILHADO: o atalho "/" aparece no campo de busca do portal, e o botão "Colunas" aparece em tabelas de 5 colunas do portal (`components/listagem`).

## 4. PRs de correção (passo 2)

Um PR por grupo, só com itens CORRIGIR. Cada PR traz prints antes e depois, testes e a seção Multiempresa. A ordem segue a gravidade.

| Grupo | PR | Itens |
|---|---|---|
| Relatório de atendimento: foto de quem atendeu | #472 | anotação de 07/12 |
| 1. Páginas públicas e impressão | #478 | DOC-01, 03, 04, 07, 08, 10, 13, 14, 31, 91; FIN-48; FOR-01, 02 |
| 2. Portal do cliente | #479 | POR-01 a 08, 10, 11, 13, 15, 20 a 28, 30 a 35 |
| 3. E-mails e mensagens ao cliente | #482 | EML-01 a 12, a lista de variáveis de EML-13; POR-12, 14 |
| 4. Medições, faturamento e notas | #485 (e #486, agrupa adicionais) | FIN-40 a 49, 60, 61, 70 a 72 |
| 5. Contas a receber e a pagar | #502 (erros e velocidade), #504 (texto) | FIN-01 a 09b, 20 a 24, 30 a 39b |
| 6. Painel financeiro, fluxo, fiscal, despesas e custo de pessoal | #530 (painel e fluxo), #541 (fiscal, despesas, pessoal) | FIN-10 a 17, 80 a 83, 90 a 93, 100 a 107 |
| 7. Documentos: conteúdo e família visual | #547 (texto e repetição), #552 (fotos, medição completa, PMOC guardado), #553 (cabeçalho e rodapé únicos, DOC-09) | DOC-05, 06, 22, 23, 90, 09, 11, 20, 21, 24, 32 a 35, 40 a 44, 50 a 55, 60 a 62, 70 a 72, 80 a 84 |
| Vocabulário único | #490 | Local, Obra, Agenda, Painel, Fluido refrigerante, Excluir/Inativar/Remover/Cancelar |

Os grupos grandes viraram dois ou três PRs: um de erros e velocidade, outro de texto e consistência.

## 5. Propostas para aprovar (passo 3, sem código)

Cada proposta diz o que muda para quem usa. Nenhuma tem código; esperam a decisão.

### 5.0 Lista curta: o que espera o Edione

Tudo o que dava para corrigir sem decisão já está nos PRs da seção 4. O que sobrou muda um jeito de trabalhar, um padrão de fábrica ou uma tela de outra sessão, por isso espera um sim ou não. Cada linha abaixo é uma pergunta; o detalhe está nas seções 5.1 a 5.5 e, para os itens de outra sessão, na seção 6.

**Financeiro**
1. Conta a receber e conta a pagar com as mesmas opções (parcelar, repetir, conta bancária)? (PROP-FN1)
2. Banco do fornecedor lido do cadastro dele, sem o campo solto na conta a pagar? (PROP-FN2)
3. Na lista de contas bancárias, trocar "49 contas" pelo saldo, ou tirar a coluna? (PROP-FN3)
4. O fluxo de caixa usa o mesmo gráfico do painel, com as saídas? (PROP-FN4)
5. Um botão que cadastra os fornecedores a partir dos nomes já digitados nas contas antigas? (PROP-FN5)
6. A medição vai ao cliente pelo e-mail do sistema, em vez de abrir o programa de e-mail? (PROP-FN6)
7. Desconto num campo só, em R$ ou %? Hoje preencher os dois dá desconto em dobro. (PROP-FN7)
8. Receber só pela conta a receber, e a medição só mostra a situação? (PROP-FN8)
9. Um caminho só para faturar contrato, com o automático como padrão? Hoje são quatro. (PROP-FN9)
10. Escolher o contrato na nova medição já traz os itens e o valor? (PROP-FN10)
11. Esconder a coluna "Ambiente" das notas em produção, com selo só em homologação? (PROP-FN11)
12. Dados fiscais preenchidos pelo endereço da empresa, e o aviso do emissor ligado sozinho? (PROP-FN12)
13. A aba "Excluídas pelo colaborador" das despesas vira um filtro? (PROP-FN13)
14. Hora extra só nos lançamentos do mês, sem a estimativa no cadastro do colaborador? (PROP-FN14)
15. Modelo de importação só em .xlsx, sem o CSV? (PROP-FN15)
16. Custo de pessoal com navegador de meses, para ver meses passados? (PROP-FN16)
17. Tirar a coluna de numeração (1, 2, 3) da tabela de custo de pessoal? A numeração vem da listagem comum, que é de outra sessão. (FIN-102)

**Documentos e páginas do cliente**
18. Rodapé dos documentos só "Documento eletrônico", sem "Frivo", e o logo da empresa no topo das páginas do cliente? (PROP-D1)
19. Filete e número dos documentos na cor da empresa, em vez do petróleo do Frivo? (PROP-D2)
20. Na página do cliente, só "Baixar PDF" ou "Imprimir", sem "Enviar por e-mail" e "WhatsApp"? (PROP-D3)
21. Sem logo cadastrado, só o nome da empresa, sem o quadrado com as iniciais? A medição já é assim. (PROP-D4)
22. A versão do cliente da OS mostra só os nomes da equipe, sem veículo e especialidade? (PROP-D5)
23. O IP do aceite só na versão interna? (PROP-D6)
24. O link antigo de relatório abre o layout novo, para o mesmo relatório não ter duas aparências? (PROP-D7)
25. A medição mostra "Referência: mês/ano" em vez de "Tipo: Mensal fixo"? (PROP-D8)
26. Tirar do cronograma do PMOC as colunas internas "Dia" e "Fim de semana"? (PROP-D9)
27. O relatório passa a "Enviado" quando o link vai ao cliente, e só então aceita aprovação? (PROP-D10)
28. Não repetir o setor quando é igual ao ambiente ("Consultórios Consultórios")? A função é comum, de outra sessão. (DOC-11)

**Portal do cliente**
29. A entrada do portal mostra o logo e o nome da empresa que convidou? (PROP-P1)
30. Agenda sai do menu (ou vira aba de Chamados), e Faturas entra no lugar no celular? (PROP-P2)
31. Reclamação enviada mostra o protocolo, e o cliente vê as reclamações dele? (PROP-P3)
32. Com muitos equipamentos, paginar ou buscar no servidor? (PROP-P4)
33. Tirar o botão "Colunas" do portal? (PROP-P5)

**E-mails e mensagens**
34. Um e-mail só na conclusão da OS, em vez de dois? (PROP-E1)
35. Ligar os lembretes de vencimento, cobrança e assinatura que hoje ninguém envia, ou tirar os modelos e as opções? (PROP-E2)
36. Acesso ao portal por e-mail automático, com link para criar a senha, sem senha escrita na mensagem? (PROP-E3)
37. E-mail "Chamado recebido" quando o cliente abre um chamado? (PROP-E4)
38. Uma saudação só ("Olá, Nome.") ou manter a formal nos documentos comerciais? (PROP-E5)

**Página do fornecedor**
39. Chamar de "Solicitação de cotação" o que vai ao fornecedor sem preço? (PROP-F1)
40. Esconder do fornecedor a origem interna ("OS 1234, orçamento X")? (PROP-F2)
41. Campos de preço e prazo no link do fornecedor (fase 2)? (PROP-F3)

### 5.1 Financeiro
- **PROP-FN1, formulários irmãos iguais:** conta a receber e conta a pagar com o mesmo conjunto: parcelar, repetir e conta bancária. Hoje receber tem parcelado e conta bancária, pagar tem repetição.
- **PROP-FN2, banco do fornecedor:** tirar o campo de texto livre "Banco do fornecedor" da conta a pagar e ler do cadastro do fornecedor.
- **PROP-FN3, contas bancárias:** a coluna "Contas a receber: 49 contas" vira saldo ou último movimento, ou sai.
- **PROP-FN4, gráfico do fluxo de caixa:** usar o gráfico Entradas x Saídas do painel, com eixo e saídas. Hoje o do fluxo não mostra saídas nem valores.
- **PROP-FN5, fornecedores das contas antigas:** "Cadastrar fornecedores das contas antigas" num clique, a partir dos nomes já digitados nas contas a pagar.
- **PROP-FN6, envio da medição:** "Enviar p/ aprovação (E-mail)" envia pelo e-mail do sistema. Hoje abre o programa de e-mail do usuário. Enquanto não for aprovada, o botão passa a se chamar "Abrir e-mail".
- **PROP-FN7, desconto:** um campo só, com R$ ou %. Hoje são dois, e preencher os dois dá desconto em dobro.
- **PROP-FN8, recebimento da medição:** o recebimento fica só na conta a receber, e a medição só mostra a situação. Hoje a medição tem "Registrar pagamento", sem valor nem parcial, além do recebimento da conta.
- **PROP-FN9, faturar contrato:** um caminho só, com o automático como padrão. Hoje são quatro: contas previstas do contrato, "Gerar medições do mês", "Faturamento automático" e "Nova medição" com contrato vinculado.
- **PROP-FN10, medição a partir do contrato:** escolher o contrato na Nova medição traz os itens e o valor dele.
- **PROP-FN11, ambiente da nota:** sem coluna e filtro "Ambiente" em produção; um selo só quando for homologação.
- **PROP-FN12, dados fiscais:** código IBGE, município e UF preenchidos a partir do endereço da empresa, e o aviso automático do emissor ligado sozinho quando o cadastro der certo.
- **PROP-FN13, despesas excluídas:** a aba "Excluídas pelo colaborador" vira um filtro.
- **PROP-FN14, hora extra:** só nos lançamentos do mês; sai o campo "Horas extras (estimativa mensal)" do colaborador.
- **PROP-FN15, modelo de importação:** só o .xlsx; sai o "Modelo CSV".
- **PROP-FN16, meses passados no custo de pessoal:** navegador de período, como nas outras telas. Hoje a tela não mostra mês anterior.

### 5.2 Documentos e páginas públicas
- **PROP-D1, marca do produto nos documentos do cliente:** rodapé só "Documento eletrônico", sem "Frivo", e o logo ou nome da empresa no topo das páginas públicas, no lugar do logo Frivo. Hoje "Frivo" aparece em todo documento e PDF.
- **PROP-D2, cor da empresa nos documentos:** o filete do cabeçalho e o número na cor da empresa, como o QR já faz. Hoje todos os documentos saem no petróleo do Frivo.
- **PROP-D3, botões de envio na página do cliente:** a página pública fica só com "Baixar PDF" ou "Imprimir". "Enviar por E-mail" e "WhatsApp" montam uma mensagem da empresa para o próprio cliente.
- **PROP-D4, sem logo:** sem logo cadastrado, só o nome da empresa. Sai o quadrado com as iniciais.
- **PROP-D5, versão do cliente da OS:** por padrão, só os nomes da equipe. Veículo (placa e modelo) e especialidade do técnico ficam na versão interna. Muda um padrão de fábrica; quem quiser liga de novo em Impressão da OS.
- **PROP-D6, IP do aceite:** só na versão interna. Hoje o cliente vê "pelo link de confirmação · IP 203.0.113.24".
- **PROP-D7, um layout de relatório:** o link antigo `/relatorio/<token>` de relatório geral abre o layout novo (`/relatorio/os/<token>`), que é o que o escritório e o portal enviam. Hoje o mesmo relatório tem duas aparências.
- **PROP-D8, medição para o cliente:** "Referência: mês/ano" e a descrição, no lugar de "Tipo: Mensal fixo".
- **PROP-D9, cronograma do PMOC:** sem as colunas internas "Dia" e "Fim de semana: Postergar para segunda-feira". As datas já trazem o ajuste.
- **PROP-D10, situação do relatório:** o relatório passa para "Enviado" quando o link vai ao cliente (pelo envio do escritório ou do app), e só então aceita a aprovação. Hoje fica em "Rascunho" até ser aprovado.

### 5.3 Portal do cliente
- **PROP-P1, marca da empresa antes do login:** o link do convite e dos e-mails leva a empresa (`/portal/login?e=<empresa>`), e a entrada mostra o logo e o nome dela. Sem empresa no link, uma tela neutra "Portal do cliente", sem logo.
- **PROP-P2, menu:** a Agenda sai do menu ou vira aba de Chamados, porque repete as mesmas OS. No celular, Faturas entra na barra no lugar dela. Hoje Faturas fica escondida em "Mais".
- **PROP-P3, reclamação registrada:** a tela final mostra o protocolo e o link para Chamados, e o cliente vê as reclamações dele. Hoje a reclamação some depois de enviada.
- **PROP-P4, muitos equipamentos:** paginar ou buscar no servidor acima de um número de equipamentos. Hoje carrega tudo e filtra no navegador.
- **PROP-P5, seletor de colunas:** sem o botão "Colunas" no portal, que é opção de escritório.

### 5.4 E-mails e mensagens
- **PROP-E1, um e-mail na conclusão:** uma opção só, "Relatório ao cliente na conclusão". Hoje o cliente pode receber dois e-mails do mesmo serviço: "OS concluída" (Configurações › E-mail) e "Relatório de serviço" (envio automático do relatório), com números diferentes. Até a decisão, a correção mínima seria não mandar o "OS concluída" quando o envio do relatório for automático, o que também muda o comportamento e por isso fica aqui.
- **PROP-E2, modelos e opções sem efeito:** os modelos de lembrete de vencimento, cobrança em atraso e assinatura de contrato aparecem no editor e nada os envia. As opções `notifLembreteVencimento`, `notifCobrancaVencida`, `notifOsAberta`, `notifContratoAssinatura`, `notifMedicaoGerada` e `diasLembreteVencimento` aparecem em Configurações › E-mail e nada as lê. Decidir entre ligar os envios ou tirar modelos e opções. As opções da tela ficam com a sessão Configurações.
- **PROP-E3, acesso ao portal por e-mail:** e-mail automático "Acesso ao portal do cliente" com o link para criar a senha, em modelo editável. Hoje o acesso vai à mão, por mailto ou WhatsApp, com a senha provisória escrita na mensagem.
- **PROP-E4, confirmação do chamado:** e-mail "Chamado recebido" com o número quando o cliente abre um chamado pelo portal, pela opção "OS aberta" que já existe.
- **PROP-E5, uma saudação só:** hoje convivem duas. "Olá, {nome}." nos modelos de e-mail e no aceite; "Prezado(a) {nome}," / "Prezados," no orçamento, no PMOC, no acesso ao portal, no pedido ao fornecedor e nos avisos de pedido de compra. A segunda é uma decisão anterior (despoluição, lote B, e leva I.2: "mensagens ao cliente/fornecedor começam formais"), por isso o PR de e-mails não mexeu nela. Decidir entre manter as duas (formal para documento comercial, "Olá" para aviso) ou uma só; com uma só, o "(a)" sai de todas.

### 5.5 Página do fornecedor
- **PROP-F1, nome do documento:** "Solicitação de cotação" para o que vai ao fornecedor sem preço. "Pedido de compra" fica só com o documento do cliente no portal.
- **PROP-F2, origem:** esconder "Origem: OS 1234 (orçamento X)" no documento do fornecedor, que mostra referências internas.
- **PROP-F3, preço pelo link:** campos de preço e prazo no link do fornecedor, para o comprador não digitar a cotação recebida por e-mail (fase 2).

## 6. Pedidos à sessão Configurações+Velocidade (COMPARTILHADO)

| Pedido | Onde | Origem |
|---|---|---|
| Subtítulo "by Termofrio" desligado por padrão no logo do produto | `components/layout/frivo-logo.tsx:17-38` | POR-10, DOC-07, P-01 |
| Título `%s \| Frivo` e ícone Frivo fora das rotas do cliente e do fornecedor | `app/layout.tsx:11` | POR-11, DOC-08 |
| Variante do `PageHeader` sem "voltar", e ações que quebram linha no celular | `components/ui/page-header.tsx` | FIN-05, FIN-08, FIN-91 |
| Trilha com nomes, sem o caminho da URL e sem cortar quando há espaço | `components/layout/header.tsx` | P-02 |
| Card de filtro contando no "Limpar filtros" | `components/listagem/barra-filtros.tsx:100` | FIN-22 |
| Opção para esconder o atalho "/" da busca e o botão "Colunas" | `components/listagem/listagem-ui.tsx`, `tabela-pro.tsx` | P-03, PROP-P5 |
| Rótulos da OS sem maiúsculas no meio ("Em andamento") e "Aprovar faturas" na permissão do portal | `lib/utils.ts:91-100,124` | POR-07, POR-20 |
| `feminino: true` em "conta bancária", se `registro.ts` for lib comum | `lib/cadastros/registro.ts:784` | FIN-39b |
| Setor igual ao ambiente não repetido, se `equipamento-descricao` for lib comum | `lib/equipamento-descricao.ts:59` | DOC-11 |
| Opção para a tabela da listagem sair sem a coluna de numeração (1, 2, 3); o custo de pessoal usaria (as larguras já foram corrigidas no #541) | `components/listagem` | FIN-102 |
| Avatar compartilhado: a foto de perfil já em pé no upload (com a sessão App) | `components/ui/avatar-tecnico.tsx`, upload do app | anotação de 07/12 |
| Opções de e-mail que nada lê, conforme a decisão PROP-E2 | `components/config/email-config-client.tsx:19-21` | PROP-E2 |
| Categorias, centros de custo e comissões ficam em Configurações; nada a mudar desta área | `components/config/telas/categorias-financeiras.tsx`, `comissoes-client.tsx` | inventário |

## 7. Multiempresa

Este documento não muda código. Para os PRs da seção 4:
1. **Vale para todas as empresas?** Sim. As correções são de texto, layout, velocidade e regra; nenhuma depende de uma empresa.
2. **Depende de algo cadastrado por empresa?** Algumas usam dados que cada empresa já tem: cor do portal, logo, chave PIX, e-mail de resposta. Sem o dado, cai num padrão neutro, nunca na marca do produto.
3. **Tem algo da Termofrio fixo no código?** Não nesta área. A marca do produto ("frivo by Termofrio", "| Frivo") está listada nos achados e nos pedidos.
4. **Isolamento:** as rotas novas ou alteradas continuam filtrando por `empresaId` e pelo token do link.
5. **A empresa pode desligar?** O que é configuração continua configurável. O que muda padrão ou opção está na seção 5, para decidir antes.
