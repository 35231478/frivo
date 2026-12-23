# Módulo de Licitações: proposta (fase 1, só desenho)

Para o Edione. 08/12/2026. **Aprovada em 08/12, com três ajustes: ver "Decisões tomadas em 08/12" no fim.** Nenhum código de produto foi escrito ou alterado nesta fase. Este documento, os rascunhos de tela e os prints ficam em `docs/licitacoes/`.

**A ideia em uma frase:** um módulo que acha o edital, diz o que ele exige, mostra o que a empresa já tem e o que falta, calcula o preço a partir do custo real, controla os prazos e, quando a empresa ganha, já cria o contrato e as OS.

**Onde ganhamos dos concorrentes:** eles param na disputa. Nenhum que encontramos parte do custo real da empresa para chegar ao preço, monta os atestados a partir das obras e contratos já feitos ou transforma a licitação ganha em contrato e OS. O Frivo já tem essas três bases.

---

## A. O que já existe no Frivo e serve ao módulo

Levantamento feito no código da `master` de hoje. "Serve" quer dizer que o módulo aproveita o que existe quando a empresa usa o Frivo completo.

| Assunto | Existe? | Onde está | Como o módulo usa |
|---|---|---|---|
| Central de documentos da empresa (certidões, alvarás) | **Não** | Só documentos de colaborador (`ColaboradorDocumento`, `lib/colaborador/documentos-server.ts`) e de veículo (`VeiculoDocumento`), com vencimento. Pacote de documentos para o cliente: `DocumentacaoEnvio`, `lib/documentacao/pacote*.ts`, `app/(dashboard)/documentacao-equipe` | O cofre de documentos da empresa é **novo**. O pacote de documentos da equipe serve de molde para o "pacote do edital". |
| Certificado digital | Sim | `EmpresaFiscal.certificadoValidoAte` | Entra no cofre como mais um documento que vence. |
| ARTs e responsável técnico | Sim | `Art`, `ArtItem`, `ArtRenovacao`; `app/(dashboard)/arts`, `lib/arts/*`, cron `app/api/cron/arts`. RT é um `Tecnico` do tipo `RESPONSAVEL_TECNICO`, com CREA; `Empresa.responsavelTecnicoId` | Registro no conselho e RT da habilitação técnica. ART ligada ao contrato vira prova para atestado. |
| Contratos e vigências, reajuste, PMOC | Sim | `Contrato` (vigência, valor, reajuste, renovação), `ReajusteContrato`, `Pmoc`; `app/(dashboard)/contratos`, `app/(dashboard)/pmoc`, `lib/contratos/*` | Fonte de atestados ("manteve 162 aparelhos por 12 meses"). Destino do "Ganhou": o contrato nasce preenchido. |
| Obras e medições | Sim | `Projeto`, `ProjetoItem`, `ProjetoMedicao`, `ProjetoAditivo`, `ProjetoTermoEntrega`, `ProjetoComposicao`; `app/(dashboard)/projetos`, `lib/projetos/*` (boletim em PDF, custo real, orçado x realizado) | Fonte de atestados de obra civil, com as quantidades medidas. Composição de custo para o preço. Destino do "Ganhou" em obra. A obra já importa "a planilha do edital" do Excel. |
| Orçamentos e catálogo com custo | Sim, em parte | `Orcamento`, `Servico`, `Produto` (com margem), `TabelaPreco`; `app/(dashboard)/orcamentos`, `configuracoes/{servicos,produtos,tabelas-preco}`, `lib/precos/*` | Ponto de partida de cada item da planilha de preço. |
| Custo da mão de obra com encargos | Sim | `ModeloEncargos`, `ColaboradorFolha`, `FolhaSnapshot.custoHora`; `lib/folha/calculo.ts` | Custo-hora real na composição do preço. |
| BDI | **Não** | Não existe no sistema | Novo, dentro do módulo. |
| Impostos e regime da empresa | Em parte | `EmpresaFiscal.regimeTributario`, `Configuracao.issAliquota`. Em `lib/projetos/custo-real.ts` a linha de impostos é zero | O BDI do módulo lê o regime; as alíquotas ficam na configuração do módulo. |
| Termos de referência | Só texto padrão | `TermoReferenciaTemplate`, `configuracoes/termos` | Não é o TR do edital. Serve só para a proposta comercial. |
| Cliente órgão público | **Não** | `Cliente` não tem esfera nem empenho; `Segmento` não tem "Público" | Novo: o órgão vira cliente quando a empresa ganha. |
| Pendências e sino | Sim | `lib/alertas/{sino,pendencias}.ts`, `app/(dashboard)/pendencias`; push (`lib/push`), e-mail (`lib/email.ts`), WhatsApp (`lib/whatsapp`); crons em `vercel.json` | Prazos, documentos vencendo e editais novos entram no mesmo sino e nas mesmas Pendências. |
| Modelos de documento com assinatura | Sim, preso ao colaborador | `DocumentoModelo`, `DocumentoEmitido` (exige colaborador), `lib/documentos/*`, PDF com `pdf-lib` | Declarações do edital saem de modelo. É preciso permitir documento emitido pela empresa, sem colaborador. |
| Portal do cliente | Sim | `app/(portal)/portal/*` | Fase posterior: o órgão vê o contrato ganho como qualquer cliente. |
| Módulos por empresa e permissões | Sim | `lib/modulos/catalogo.ts`, `EmpresaModulo`, `lib/permissoes.ts`, `lib/permissoes-server.ts` | O módulo entra no catálogo e na matriz de permissões, sem migração. |
| IA | Sim, só imagem | `@anthropic-ai/sdk` em `lib/ocr-ia.ts`, `lib/ia/*`, custo registrado em `IaUso` | Ler PDF de edital é novo. O registro de custo por empresa já existe. |
| Arquivos | Sim | Vercel Blob privado, `lib/arquivos/armazenamento.ts` | Guarda edital, certidões e pacote final. |
| Cadastro da empresa | Sim | `Empresa` (CNPJ, CNAE principal, endereço), `EmpresaFiscal` | Base do perfil. Faltam porte (ME/EPP), CNAEs secundários e capital social. |

**Atenção:** já existiu um módulo "licitacoes" vazio, que foi tirado (`docs/golive-acabamentos.md`, seção e). Hoje há testes que garantem que ele não existe (`tests/unit/licitacoes-limpeza-pg.test.ts`, `tests/unit/golive-acabamentos-*.test.ts`). Quando o código começar, esses testes mudam junto. Ver decisão 2.

---

## B. Pesquisa do mundo real

Fontes consultadas em 08/12/2026. Os sites `planalto.gov.br` e `pncp.gov.br` estavam bloqueados na rede desta sessão; os pontos marcados *[confirmar]* vieram de fonte secundária e precisam ser conferidos no texto oficial antes do código.

### B1. Lei 14.133/2021: o que a empresa precisa ter

**Fases (art. 17):** preparação, edital, propostas e lances, julgamento, **habilitação**, recurso, homologação. A habilitação vem depois dos lances, salvo se o edital inverter. Só o vencedor manda tudo, mas tem que mandar rápido. Fonte: [TCE-SP, art. 17](https://www.tce.sp.gov.br/legislacao-comentada/lei-14133-1o-abril-2021/17).

**Modalidades (art. 28):** pregão, concorrência, concurso, leilão e diálogo competitivo. Para a Termofrio interessam pregão (serviço comum, como manutenção), concorrência (obra e serviço especial de engenharia) e **dispensa eletrônica** (valor baixo). [Planalto](https://www.planalto.gov.br/ccivil_03/_ato2019-2022/2021/lei/l14133.htm) *[confirmar lista]*.

**Dispensa por valor em 2026** (Decreto 12.807/2025, desde 01/01/2026): até **R$ 130.984,20** em obra e serviço de engenharia; até **R$ 65.492,11** nas demais compras e serviços. [Planalto](https://www.planalto.gov.br/ccivil_03/_ato2023-2026/2025/decreto/D12807.htm), [Effecti](https://effecti.com.br/decreto-12807-de-2025/) *[confirmar no anexo]*.

**Os quatro grupos de documentos de habilitação:**

| Grupo | O que a lei pede | Fonte |
|---|---|---|
| Jurídica (art. 66) | Contrato social e alterações (ou consolidado); autorização quando a atividade exigir | [Migalhas](https://www.migalhas.com.br/depeso/431321/habilitacao-juridica-no-processo-licitatorio-como-evitar-erros-formais) |
| Fiscal, social e trabalhista (art. 68) | CNPJ; inscrição estadual ou municipal; certidões federal, estadual e municipal; INSS e FGTS (CRF); débitos trabalhistas (CNDT); declaração sobre trabalho de menor | [TCU](https://licitacoesecontratos.tcu.gov.br/5-5-3-habilitacao-fiscal-social-e-trabalhista), [TCE-SP](https://www.tce.sp.gov.br/legislacao-comentada/lei-14133-1o-abril-2021/68) |
| Técnica (art. 67) | Registro no conselho (CREA/CFT), responsável técnico, **atestados** só das parcelas relevantes (as de valor igual ou maior que **4%** do total), e a quantidade exigida pode chegar a **50%** do que está sendo contratado | [TCU](https://licitacoesecontratos.tcu.gov.br/5-5-2-habilitacao-tecnica/), [TCE-SP](https://www.tce.sp.gov.br/legislacao-comentada/lei-14133-1o-abril-2021/67) |
| Econômico-financeira (art. 69) | Balanço dos 2 últimos exercícios, certidão de falência, índices de liquidez maiores que 1, capital ou patrimônio líquido de até **10%** do valor estimado. Não pode exigir faturamento mínimo | [TCU](https://licitacoesecontratos.tcu.gov.br/5-5-4-habilitacao-economico-financeira/), [Migalhas, Acórdão 2.724/25](https://www.migalhas.com.br/depeso/450003/qualificacao-economico-financeira-e-acordao-2-724-25--plenario-do-tcu) |
| Declarações (art. 63) | Reserva de cargos para PcD e reabilitados, entre outras: basta declaração assinada | [MMA, perguntas do Compras.gov.br](https://www.gov.br/mma/pt-br/acesso-a-informacao/licitacoes-e-contratos/licitacoes/pregao-eletronico-2/2025/pregao-eletronico-no-90004-2025/8-3-pergunta-e-resposta-compras-gov-br.pdf) |

**Prazos que o módulo precisa controlar:**
- Prazo mínimo entre edital e sessão (art. 55): 8 dias úteis para bens; **10 dias úteis** para serviço comum e obra comum de engenharia; 25 para serviço e obra especiais. [TCU](https://licitacoesecontratos.tcu.gov.br/5-2-apresentacao-de-propostas/)
- Garantia de proposta (art. 58): até 1% do valor estimado. [TCU](https://licitacoesecontratos.tcu.gov.br/5-2-1-garantia-de-proposta/)
- Garantia do contrato (arts. 96 a 98): até 5%, podendo chegar a 10%; a empresa escolhe caução, seguro-garantia, fiança ou título de capitalização. [TCU](https://licitacoesecontratos.tcu.gov.br/5-11-2-garantias-2/)
- Recurso (art. 165): avisar a intenção **na hora**, na sessão; depois, 3 dias úteis para o recurso e 3 para as contrarrazões. [LegJur](https://www.legjur.com/legislacao/art/LEI_00141332021-165)

### B2. Sistema S

SESI, SENAI, SESC e SENAC **não seguem a Lei 14.133**; cada um tem regulamento próprio:
- **SESI e SENAI:** Regulamento de Contratação e Alienação (RCA), Resoluções CN-SESI 53/2023 e CN-SENAI 14/2023. [Regulamento na FIEMG](https://compras.fiemg.com.br/upload/display/1/Anexos/FIEMG_regulamento_RCA_SENAI.pdf), [ConLicitação](https://conlicitacao.com.br/licitacao-no-sistema-s/)
- **SESC e SENAC:** regulamento de 2023, atualizado em 2024 (Resoluções Sesc 1.593/2024 e Senac 1.270/2024). [Senac MS](https://ww3.ms.senac.br/Portals/0/adam/Content/f8N4EiFYo0GL_zP-oqCsLQ/Link/RESOLUCÃO%20SENAC%201270_2024.pdf)

Cada federação publica no **seu próprio portal** (por exemplo, `compras.fiemg.com.br` e `compras.fieb.org.br`). Não achamos portal único, API nem dado aberto. *[confirmar se publicam também no PNCP]*

**Consequência para o desenho:**
- A cotação do Sistema S entra **à mão**, colando o link ou o PDF. A leitura por IA funciona igual.
- O módulo trata "regulamento" como um campo da licitação (Lei 14.133, RCA SESI/SENAI, Sesc/Senac). Esse campo muda os prazos e os nomes das etapas.

### B3. De onde dá para puxar editais automaticamente

| Fonte | Tem API ou dado aberto? | Regra | Uso no módulo |
|---|---|---|---|
| **PNCP** | Sim. API de consulta pública, sem cadastro (`pncp.gov.br/api/consulta`) | A lei obriga todo órgão a publicar ali (art. 174). Tem busca por data de publicação e "propostas em aberto", com filtro por modalidade, UF, município e CNPJ do órgão, além de lista dos arquivos do edital para baixar. A paginação real relatada é de 50 por página *[confirmar no Swagger]* | **Fonte principal.** Puxa uma vez por dia para todos os clientes e cruza com o perfil de cada empresa. [Manual da API](https://www.gov.br/pncp/pt-br/central-de-conteudo/manuais/versoes-anteriores/ManualPNCPAPIConsultasVerso1.0.pdf), [arquivos da contratação](https://pncp.gov.br/manual/pt-br/latest/contratacao/consultar_todos_documentos_de_uma_contratacao.html) |
| **Compras.gov.br dados abertos** | Sim, API livre e arquivos CSV | Traz itens e **resultados** das contratações, inclusive de antes da lei nova | Histórico de preço vencedor por órgão e por item. [Manual](https://www.gov.br/compras/pt-br/acesso-a-informacao/manuais/manual-dados-abertos/manual-api-compras.pdf) |
| BLL, Licitanet, Portal de Compras Públicas, BNC, Licitações-e | Sem API pública encontrada | Pela lei, esses portais mandam os editais ao PNCP. [PNCP, perguntas](https://www.gov.br/pncp/pt-br/pncp/perguntas-e-respostas) | Chegam **pelo PNCP**. O link do portal onde acontece a disputa fica no cartão. |
| Portais estaduais (BEC-SP, Compras MG) | Sem API vigente encontrada | SP passou a usar o Compras.gov.br; MG publica no PNCP | Pelo PNCP. |
| Municípios com até 20 mil habitantes | Podem ainda não estar no PNCP | Têm prazo até cerca de **abril de 2027** (art. 176) e enquanto isso publicam em diário oficial | Cadastro à mão e "órgãos seguidos". [Jus](https://jus.com.br/artigos/104736/municipios-ate-20-mil-habitantes-e-a-nova-lei-de-licitacoes-14-133-21) |
| Sistema S | Sem API | Portal de cada federação | Cadastro à mão (colar link ou PDF). |
| **Integra Compras (Serpro)** | API oficial nova, de 2026, com licitações, lances e chat, provavelmente paga | Feita para "substituir a dependência de robôs" | Avaliar na fase 4 para acompanhar a disputa e o chat do pregoeiro. [Serpro](https://www.serpro.gov.br/menu/noticias/noticias-2026/integra-compras/) |

**O que é permitido e o que fica fora:**
- **Entra:** só fonte com API ou dado aberto (PNCP, Compras.gov.br) e o que o usuário cola à mão.
- **Fica fora:** robô que entra em site de portal, raspagem de tela e login em nome do cliente. O Serpro já bloqueou robôs ([Serpro](https://serpro.gov.br/menu/noticias/noticias-antigas/serpro-habilita-bloqueio-de-robos-em-pregoes)), e dado público continua sujeito à LGPD ([Jus](https://jus.com.br/artigos/87950/web-sscraping-na-lei-geral-protecao-de-dados-pessoais)).
- **Lance automático fica fora do escopo**, como pedido. O próprio Compras.gov.br já tem um "robô público": o licitante informa o valor mínimo e o sistema dá os lances por ele (IN SEGES 73/2022, [TCU](https://licitacoesecontratos.tcu.gov.br/5-3-envio-de-lances/)). O módulo calcula esse valor mínimo e a empresa digita no portal.

### B4. Concorrentes

Preços tirados das páginas dos próprios serviços ou de comparativos publicados por eles (não neutros). Os sites estavam bloqueados para leitura direta nesta sessão; conferir antes de usar em material de venda.

| Serviço | O que entrega | Preço publicado |
|---|---|---|
| Alerta Licitação | Só alerta por e-mail | R$ 44,90/mês, ou R$ 369,90/ano ([site](https://alertalicitacao.com.br/!tipo/1)) |
| Licitário | Alerta, WhatsApp, documentos, IA no edital a partir do plano Essencial, preços homologados | R$ 29,90 a R$ 287,95/mês ([preços](https://licitario.com.br/precos)) |
| Licitei | Busca no PNCP e em portais, IA com teto de uso por CNPJ, robô de lances só no Premium, painel com vários CNPJs | R$ 101 (Busca), R$ 393 (Premium), R$ 1.179 (3 empresas) por mês ([comparativo](https://www.licitei.com.br/alternativa-conlicitacao)) |
| Siga Pregão | Robô de lances; IA e chat do pregoeiro só no plano mais caro | R$ 397/mês (Basic) até R$ 6.000/ano (Ultra) ([preços](https://www.sigapregao.com.br/precos/)) |
| Effecti | Mais de 1.400 portais, IA que mostra o trecho do edital, documentos, robô de lances, proposta | Sob consulta, tem versão grátis ([planos](https://effecti.com.br/planos/)) |
| ConLicitação | Mais de 6 mil fontes, documentos com atualização automática, tarefas, histórico, IA, consultoria jurídica | Sob consulta, planos de 6 a 24 meses ([planos](https://conlicitacao.com.br/planos/)) |

**Onde o Frivo ganha:**
1. **Preço a partir do custo real.** Os concorrentes mostram o preço que os outros praticaram; nenhum calcula o custo da própria empresa, com folha, encargos e deslocamento. O Frivo já tem esses dados.
2. **Atestado montado a partir do que foi feito.** Os concorrentes guardam certidões. Não vimos nenhum que some os atestados a partir dos contratos, obras, medições e ARTs.
3. **Ganhou vira contrato, PMOC, obra e OS.** Nos concorrentes, a ferramenta acaba na disputa.
4. **Triagem com motivo, e não mais um e-mail cheio de editais.** A reclamação comum é "dezenas de editais por palavra". Aqui a pergunta é se o edital cabe nos atestados e no caixa da empresa.
5. **Preço claro, sem robô de lance para vender caro.** O Frivo não entra nessa briga.

Os itens 1 a 3 são inferência nossa a partir do que as páginas mostram.

---

## C. O desenho: quatro partes que funcionam sozinhas e juntas

```
 RADAR ──Interessa──► QUADRO (cartão da licitação) ──Ganhou──► Contrato / Obra / PMOC / OS
   │                     │            │                         (só com o Frivo completo)
   │               DOCUMENTOS      PREÇO
   │               (cofre +        (custo + BDI
   │                atestados)      + lances)
   └── leitura do edital por IA alimenta o checklist, as datas e a planilha
```

Cada licitação é **um cartão**. As quatro partes são abas e listas em volta desse cartão. Uma empresa pode usar só o Radar, ou só o Quadro com editais cadastrados à mão. Nada depende do resto.

### C1. Radar de editais

- **Busca da empresa** (uma por empresa, com várias se for preciso):
  - palavras que entram e palavras que saem;
  - ramo (CNAE);
  - UF e municípios;
  - faixa de valor;
  - modalidades;
  - **órgãos seguidos**, que aparecem mesmo fora das palavras.
- **Coleta:** uma rotina diária puxa do PNCP os editais publicados e os com proposta em aberto **uma única vez para todas as empresas**, guarda numa tabela comum e cruza com a busca de cada empresa. Assim o custo não cresce com o número de clientes.
- **Aviso:** sino e Pendências, e-mail diário às 7h, e WhatsApp só para órgão seguido ou edital com valor alto. A empresa escolhe.
- **Triagem:** "Interessa" cria o cartão no Quadro; "Não interessa" pede um motivo curto (fora da região, valor, sem atestado, prazo, outro). Os motivos ajustam a busca com o tempo.
- **Leitura do edital por IA:** só roda quando alguém clica em Interessa, nunca em todos os editais. A IA lê o PDF do edital e do termo de referência e extrai:
  - objeto, lotes e itens;
  - datas (esclarecimento, visita, proposta, sessão);
  - critério de julgamento;
  - documentos de habilitação item por item;
  - atestados com a quantidade exigida;
  - garantias;
  - visita técnica;
  - índices financeiros;
  - multas e pontos de atenção.

  **Cada dado mostra o trecho e a página de onde saiu**, e tem o botão **Corrigir**. O que o usuário corrige fica marcado com nome e data, e a IA nunca sobrescreve.
- **Edital cadastrado à mão:** colar o link ou subir o PDF (Sistema S, município pequeno, convite por e-mail). Daí em diante é igual.

Telas: `rascunhos/radar.html`, `rascunhos/perfil.html`, `rascunhos/edital.html`.

### C2. Documentos e atestados (habilitação)

- **Cofre da empresa:** contrato social, certidões (federal, estadual, municipal, FGTS, trabalhista, falência), CREA, balanços, alvarás, certificado digital. Cada um tem arquivo, emissão, validade e responsável pela renovação. O sino avisa 15 dias antes (prazo configurável).
  - **Certidões manuais (decidido em 08/12):** cada tipo de certidão tem o botão **Emitir**, que abre o site oficial certo. A pessoa baixa, anexa e informa a validade; o sistema avisa antes de vencer. Os endereços da certidão estadual e da municipal são configurados por empresa, porque mudam por UF e por cidade. Sem Serpro e sem emissão automática por enquanto; o tipo de certidão já guarda a forma de emissão ("manual" hoje), para ligar uma fonte automática depois sem mudar a tela.
- **Acervo de atestados:** cada atestado guarda emissor, período, serviço, **quantidades** (aparelhos, TR, m², metros de duto), CAT/ART ligada e arquivo. Com o Frivo completo, o atestado nasce de um contrato, de uma obra (com as quantidades medidas) ou de uma ART. O sistema sugere: "Contrato Hospital Fictício terminou há 30 dias, 84 aparelhos. Pedir atestado?"
- **Checklist por edital:** gerado da leitura. Cada exigência casa com um documento do cofre ou com uma soma de atestados, e mostra uma de quatro situações:
  - **No cofre**;
  - **Vence antes da sessão**;
  - **Falta**;
  - **Pronta para assinar**, no caso das declarações.
- **Declarações:** saem de modelo da empresa (reserva de cargos, menor, proposta independente, visita) com os dados do edital preenchidos e assinatura.
- **Pacote final:** um PDF único e um zip, na **ordem do edital**, com capa e índice.

Tela: `rascunhos/habilitacao.html`.

### C3. Preço e proposta

- **Planilha por item ou lote:** a quantidade vem da leitura do edital; o custo de cada item vem do catálogo (serviço ou produto) ou de uma composição (como na obra).
- **Composição do custo:**
  - mão de obra: horas × custo-hora com encargos;
  - materiais;
  - deslocamento rateado;
  - verba para corretiva, calculada pela média dos contratos parecidos.
- **BDI** por empresa, com padrão por tipo de serviço: administração central, seguro e risco, lucro e despesas financeiras, mais os tributos do regime (Simples, presumido ou real), que a empresa confirma com o contador.
- **Comparação** com o valor estimado do edital, item por item.
- **Até onde dá para baixar:** uma tabela de lance, desconto e margem, com o **mínimo definido** pela empresa e o ponto em que o lance empata o custo. É esse mínimo que a empresa digita no robô público do portal.
- **Proposta comercial e planilha no formato do edital:** PDF com o modelo da empresa e planilha para baixar (Excel), seguindo o anexo do edital.
- **Histórico:** preços vencedores por órgão e por item (Compras.gov.br e as disputas da própria empresa), e quem ganhou.

Tela: `rascunhos/preco.html`.

### C4. Quadro e prazos

- **Etapas:**
  - abertas: Triagem, Em análise, Montando, Pronta, Disputa, Habilitação, Recurso;
  - encerradas: Ganha, Perdida, Desistida.
- **Cartão:** número, órgão, valor, a próxima data e o andamento dos documentos.
- **Datas críticas com responsável:** esclarecimento, impugnação, visita, envio da proposta, sessão, prazo de recurso e documentos vencendo antes da sessão. Tudo entra na Agenda e no sino. O prazo de recurso é calculado em dias úteis.
- **Resultado:** posição, valor vencedor, quem ganhou e **motivo** da perda (preço, documento, atestado, desistência). Daí sai um relatório simples: quanto se disputou, quanto se ganhou e por que se perdeu.
- **Ganhou, com o Frivo completo (decidido em 08/12):** ao marcar Ganha, a pessoa **escolhe o que nasce dali**:
  - contrato de manutenção, com PMOC quando couber;
  - obra, com a planilha ganha como itens;
  - serviço avulso, como orçamento aprovado e OS;
  - fornecimento;
  - nada por enquanto.

  O órgão vira cliente se ainda não for. O sistema **só preenche**; a pessoa confere e salva.
- **Ganhou, sem o Frivo:** o cartão fica como "Ganha", com o arquivo do contrato, a vigência e os prazos com aviso.

Tela: `rascunhos/quadro.html`.

---

## D. Detalhes por parte

### D1. Telas (rascunhos)

HTML estático em `docs/licitacoes/rascunhos/`, com dados fictícios e a identidade visual do Frivo (`lib/ui/tokens.ts`). Prints em 1366 e 390 em `rascunhos/prints/`.

| Tela | Arquivo | Computador | Celular |
|---|---|---|---|
| Radar | `radar.html` | ![](rascunhos/prints/radar-1366.png) | ![](rascunhos/prints/radar-390.png) |
| Licitação: o que foi lido do edital | `edital.html` | ![](rascunhos/prints/edital-1366.png) | ![](rascunhos/prints/edital-390.png) |
| Documentos do edital | `habilitacao.html` | ![](rascunhos/prints/habilitacao-1366.png) | ![](rascunhos/prints/habilitacao-390.png) |
| Preço | `preco.html` | ![](rascunhos/prints/preco-1366.png) | ![](rascunhos/prints/preco-390.png) |
| Quadro e próximas datas | `quadro.html` | ![](rascunhos/prints/quadro-1366.png) | ![](rascunhos/prints/quadro-390.png) |
| Busca da empresa | `perfil.html` | ![](rascunhos/prints/perfil-1366.png) | ![](rascunhos/prints/perfil-390.png) |

No celular o foco é **consultar e avisar**: ver as datas, triar o Radar e ver o que falta. A planilha de preço é feita no computador.

### D2. Tabelas novas previstas

Só a descrição. Nenhum SQL foi escrito ou aplicado. Todas as tabelas têm `empresaId`, menos a de editais coletados, que é comum e pública.

| Tabela | Para quê | Campos principais |
|---|---|---|
| `EditalColetado` (comum) | O que veio do PNCP, uma vez só para todos | fonte, id na fonte, órgão (CNPJ e nome), UF, município, modalidade, objeto, valor estimado, datas, links dos arquivos, coletado em |
| `LicitacaoBusca` | A busca da empresa | palavras, palavras excluídas, CNAEs, UFs e municípios, valor mínimo e máximo, modalidades, órgãos seguidos, canais de aviso |
| `LicitacaoTriagem` | Interessa ou não, por empresa | edital, decisão, motivo, quem, quando |
| `Licitacao` | **O cartão** | edital (ou cadastro à mão), regulamento (Lei 14.133, RCA SESI/SENAI, Sesc/Senac), número, órgão, objeto, etapa, responsável, valor estimado, valor da proposta, resultado, motivo, cliente e contrato ou obra criados |
| `LicitacaoLeitura` | O que a IA leu | versão, modelo usado, custo, situação |
| `LicitacaoCampo` | Cada dado lido | chave, valor, trecho, página, documento, corrigido por e em |
| `LicitacaoData` | Datas críticas | tipo, data e hora, responsável, aviso enviado |
| `LicitacaoExigencia` | Linhas do checklist | grupo (jurídica, fiscal, técnica, econômica, declaração), texto, item do edital, documento ou atestados ligados, situação |
| `DocumentoEmpresa` | Cofre | tipo, arquivo, emissão, validade, responsável pela renovação |
| `Atestado` | Acervo | emissor, período, descrição, arquivo, CAT/ART, contrato ou obra de origem |
| `AtestadoQuantidade` | O que o atestado prova | serviço, unidade, quantidade |
| `LicitacaoItem` | Planilha de preço | lote, item, unidade, quantidade, custo, BDI, preço, valor estimado, origem do custo |
| `LicitacaoComposicao` | Composição do custo do item | tipo (mão de obra, material, deslocamento, verba), quantidade, custo |
| `ModeloBdi` | BDI da empresa | nome, percentuais, regime |
| `LicitacaoLance` | Mínimo e lances da disputa | valor, margem, quem registrou |
| `PrecoReferencia` | Histórico de preços | órgão, item, valor vencedor, vencedor, fonte, data |
| `ItemCatalogoLicitacao` | Catálogo mínimo, **só quando o módulo roda sozinho** | nome, unidade, custo, tipo |

O módulo também precisa de mudanças pequenas em tabelas existentes, a decidir na hora do código:
- `DocumentoEmitido` aceitar documento sem colaborador;
- `Empresa` ganhar porte (ME/EPP) e CNAEs secundários;
- `Cliente` poder ser marcado como órgão público.

### D3. Permissões

Uma seção nova "Licitações" na matriz de `lib/permissoes.ts`:

| Ação | Dono | Gerente | Comercial | Financeiro | Técnico |
|---|---|---|---|---|---|
| Ver Radar e Quadro | sim | sim | sim | ver | não |
| Triar, criar e mover cartão | sim | sim | sim | não | não |
| Corrigir a leitura do edital | sim | sim | sim | não | não |
| Ver e editar o cofre e os atestados | sim | sim | ver | sim | não |
| Ver custo, BDI e margem | sim | sim | não* | sim | não |
| Definir o lance mínimo | sim | sim | não | não | não |
| Criar contrato e obra a partir do "Ganhou" | sim | sim | não | não | não |
| Configurar a busca e o BDI | sim | sim | não | não | não |

\* O comercial vê o preço, mas não o custo nem a margem. Esse ponto é a decisão 8.

### D4. O que é configuração por empresa

- busca (palavras, ramo, região, valor, órgãos);
- canais e horário de aviso;
- dias de antecedência para avisar vencimento;
- modelos de BDI e alíquotas do regime;
- modelos de declaração e de proposta (com logotipo e assinatura);
- ordem padrão do pacote;
- motivos de "Não interessa" e de perda;
- quem é o responsável padrão;
- teto mensal de leituras por IA.

### D5. Quando o módulo roda sozinho, sem o Frivo

**Decidido em 08/12:** não é um sistema à parte. É o **mesmo módulo**, que pode ser vendido e usado sozinho por quem não usa o Frivo, sem contratar o resto (o "plano Só Licitações"). A empresa nova se cadastra e só o módulo de Licitações fica ligado. O sistema de módulos por empresa (`EmpresaModulo`) já faz isso. O menu mostra só Licitações, Pendências e Configurações. Não é outro sistema, nem outro banco, nem outro login.

| Parte | Com o Frivo completo | Sozinho |
|---|---|---|
| Empresa | Cadastro existente | Cadastro mínimo: CNPJ, nome, endereço, CNAE, porte e regime |
| Cofre | ARTs e certificado digital entram sozinhos | Tudo cadastrado no cofre |
| Atestados | Nascem de contratos, obras e ARTs, com as quantidades | Cadastro à mão, com o arquivo e as quantidades |
| Preço | Catálogo, composições e custo-hora com encargos da folha | `ItemCatalogoLicitacao` próprio, com custo informado e custo-hora digitado |
| Ganhou | Cria cliente, contrato, PMOC, obra e OS | Cartão "Ganha", contrato em arquivo, aviso de vigência |
| Avisos | Sino, e-mail, WhatsApp | Os mesmos |
| Vocabulário de climatização | Aparece | Não aparece: nada no módulo fala de aparelho ou fluido; os exemplos vêm do ramo da empresa |

Regra de código para garantir isso: **nenhuma tela ou rotina do módulo lê tabela de outro módulo diretamente**. Ela passa por uma "ponte" (por exemplo, "buscar atestados possíveis" ou "custo do item"), que devolve vazio quando o outro módulo está desligado.

---

## E. Plano em fases

O esforço está em semanas de uma sessão de desenvolvimento, com teste e revisão. É estimativa e não prazo.

| Fase | O que entra | Resultado para a Termofrio | Esforço |
|---|---|---|---|
| **1. Quadro e prazos** | Cartão da licitação cadastrado à mão (link ou PDF), etapas, datas críticas na Agenda e no sino, resultado e motivo, **cofre de documentos com vencimento** | Para de perder prazo e certidão vencida já no primeiro mês, com ou sem edital no PNCP (inclui o Sistema S) | 2 a 3 semanas |
| **2. Leitura do edital e checklist** | Leitura por IA com trecho e correção, checklist por edital ligado ao cofre, declarações por modelo, pacote em PDF e zip | O edital de 80 páginas vira uma lista do que falta, em minutos | 2 a 3 semanas |
| **3. Radar** | Coleta diária do PNCP, busca da empresa, triagem, aviso por e-mail e WhatsApp, acervo de atestados ligado a contratos, obras e ARTs | Os editais chegam sozinhos, e o atestado já vem somado | 2 a 3 semanas |
| **4. Preço** | Planilha com composição, BDI, tabela de lances, proposta e planilha do edital, histórico do Compras.gov.br | Preço com margem conhecida e lance mínimo seguro | 3 semanas |
| **5. Ganhou vira contrato** | Criar cliente órgão, contrato, PMOC, obra e OS a partir do cartão | Zero redigitação depois de ganhar | 1 a 2 semanas |
| **6. Venda separada** | Plano "Só Licitações", cadastro mínimo, catálogo próprio, página de venda, cobrança | Produto vendável para outros ramos | 2 semanas |

A ordem prioriza o que dá resultado antes, e não a ordem das "quatro dores". Prazo e certidão são onde se perde dinheiro bobo, e funcionam até para quem não acha edital no PNCP.

### Riscos

| Risco | Tamanho | Como tratamos |
|---|---|---|
| **IA ler errado** um prazo ou uma exigência e a empresa ser inabilitada | Alto | Sempre mostrar o trecho e a página, pedir conferência antes de "Pronta", e manter as datas críticas como revisadas por pessoa. Texto na tela: "Confira com o edital"; a responsabilidade é de quem assina |
| Mudança na API do PNCP ou fora do ar | Médio | Uma ponte só para o PNCP, aviso de falha da coleta e cadastro à mão sempre disponível |
| Município pequeno e Sistema S fora do PNCP | Médio | Cadastro à mão e órgãos seguidos. A partir de 2027 os municípios entram |
| **Custo de IA por edital** | Baixo, se controlado | Preço oficial atual da IA que o Frivo já usa: Sonnet 5.5 US$ 2 por milhão de tokens de entrada e US$ 10 de saída; Opus 5.5 US$ 4 e US$ 20; Haiku 5.5 US$ 0,10 e US$ 0,50. Um edital de 100 páginas dá cerca de 200 a 300 mil tokens de entrada (*estimativa, medir com edital real*), o que custa **cerca de US$ 0,50 a 0,70 por leitura no Sonnet** ou US$ 1 a 1,50 no Opus. As perguntas seguintes sobre o mesmo edital saem cerca de 10 vezes mais baratas, porque o texto fica guardado. A triagem do Radar usa só o resumo do PNCP com o modelo mais barato, a centavos por dia. Teto mensal por empresa e custo registrado em `IaUso` |
| Lei e regulamentos mudarem (dispensa atualizada todo ano, regulamentos do Sistema S) | Médio | Valores e prazos em tabela de configuração do sistema, não fixos no código |
| LGPD (nomes e CPFs de sócios e RT em atas) | Baixo | Guardar só o que o edital publica, sem cruzar pessoas, e não mostrar CPF no histórico de concorrentes |
| Vender a outros ramos com cara de climatização | Médio | Regra das pontes e revisão de texto antes da fase 6 |

### O que fica de fora

- lance automático (robô de lances);
- entrar em portal com o login do cliente;
- raspagem de site sem API;
- emissão automática de certidão sem API oficial;
- parecer jurídico (o módulo organiza, não opina sobre recurso ou impugnação);
- licitações privadas fora do Sistema S, como edital de empresa privada (podem ser cadastradas à mão, sem busca);
- acompanhar o chat do pregoeiro, que fica para avaliar com o Integra Compras.

---

## F. Decisões que o Edione precisa tomar

1. **Ordem das fases.** Recomendo **Quadro e prazos com o cofre primeiro**, depois a leitura do edital, o Radar, o preço e o "Ganhou". *Alternativa:* começar pelo Radar, que impressiona mais na venda, mas resolve menos dor no dia a dia.
2. **Nome e endereço do módulo.** Recomendo o módulo **"Licitações"**, no endereço `/licitacoes`, ajustando os testes que hoje proíbem esse nome (eles existem porque o módulo antigo era vazio).
3. **Cofre de documentos: do módulo ou da empresa?** Recomendo **da empresa**: uma tela "Documentos da empresa" em Configurações, que o módulo usa. Serve também para quem não licita (alvará, AVCB, certificado).
4. **Fontes automáticas.** Recomendo **só PNCP e Compras.gov.br**, com Sistema S e município pequeno cadastrados à mão. Reavaliar o Integra Compras (Serpro, pago) depois da fase 4.
5. **Leitura do edital por IA: quando roda e quem paga.** Recomendo rodar **só ao clicar em Interessa**, com teto mensal por empresa (por exemplo, 30 leituras incluídas e cobrança acima disso no plano vendido).
6. **Modelo de IA da leitura.** Recomendo **Sonnet 5.5** na leitura (cerca de US$ 0,60 por edital) e o modelo mais caro só quando o usuário pedir "ler de novo com mais cuidado". Medir com 10 editais reais da Termofrio antes de fechar.
7. **"Ganhou" cria contrato e OS sozinho ou só preenche?** Recomendo **só preencher** e deixar a pessoa conferir e salvar. Contrato público tem detalhes (empenho, garantia, fiscal do contrato) que a IA não deve decidir.
8. **Quem vê custo e margem.** Recomendo dono, gerente e financeiro. O comercial vê o preço e não vê o custo nem o mínimo.
9. **Venda separada: o mesmo sistema com plano "Só Licitações" ou um produto à parte?** Recomendo **o mesmo sistema**: menos custo, o mesmo login e a empresa pode crescer para o Frivo completo depois.
10. **Preço do módulo vendido separado.** Recomendo ficar **entre o Licitei Busca e o Premium (R$ 150 a 300/mês)**, com leituras de IA incluídas e sem robô de lance. Decidir depois da fase 3, com uso real.
11. **BDI e tributos.** Recomendo modelos de BDI por empresa, com as alíquotas do regime **confirmadas pelo contador da Termofrio** antes da fase 4. O sistema não "calcula imposto"; ele usa o percentual que a empresa informa.
12. **Obras civis da construtora.** A construtora é outra empresa (outro CNPJ) no Frivo ou a mesma? Recomendo **outra empresa no Frivo**, com o módulo ligado, porque cada CNPJ tem seus atestados, certidões e balanços.
13. **Material para medir.** Peço 10 editais recentes que a Termofrio disputou (ganhos e perdidos), em PDF, para medir a leitura por IA e o custo antes de começar a fase 2. Servem só para teste e não entram em nenhum banco.

---

## Decisões tomadas em 08/12

O Edione aprovou as recomendações da seção F, com três ajustes.

| Nº | Decisão | Como ficou |
|---|---|---|
| 1 | Ordem das fases | Como recomendado: fase 1 é Quadro, prazos e Documentos da empresa |
| 2 | Nome e endereço | Como recomendado: módulo "Licitações", em `/licitacoes`; os testes que proibiam o nome são ajustados na fase 1 |
| 3 | Cofre de documentos | Como recomendado: "Documentos da empresa", da empresa e não do módulo |
| 4 | Fontes automáticas | Como recomendado: PNCP e Compras.gov.br; Sistema S e município pequeno à mão |
| 5 | Leitura por IA | Como recomendado: só ao clicar em Interessa, com teto mensal |
| 6 | Modelo de IA | Como recomendado: medir com os 10 editais reais antes de fechar |
| 7 | Ganhou | **Ajustado:** genérico. A pessoa escolhe o que nasce: contrato de manutenção (com PMOC quando couber), obra, serviço avulso (orçamento aprovado e OS), fornecimento ou nada por enquanto. O sistema só preenche; a pessoa confere e salva. No modo sozinho fica o cartão Ganha com o arquivo e os prazos |
| 8 | Custo e margem | Como recomendado: dono, gerente e financeiro |
| 9 | Venda separada | **Confirmado nas palavras dele:** não é sistema à parte; é o mesmo módulo, vendido a quem não usa o Frivo e usado sozinho. Vale a regra das pontes e nada de vocabulário de climatização dentro do módulo |
| — | Certidões | **Ajustado:** manuais por enquanto. Botão Emitir abre o site oficial (federal, FGTS e CNDT fixos; estadual e municipal configuráveis por empresa); a pessoa anexa e informa a validade; o sistema avisa antes de vencer. Sem Serpro e sem emissão automática agora, com o desenho pronto para ligar depois |
| 10 a 12 | Preço do módulo, BDI, construtora | Como recomendado; o preço é decidido depois da fase 3 e as alíquotas são confirmadas com o contador antes da fase 4 |
| 13 | Editais para medir | O Edione vai mandar os 10 editais antes da fase 2 |

**Fase 1, como vai ser feita:**
- PRs pequenos a partir da `master`.
- Módulo **desligado de fábrica**.
- SQL só aditivo, em `prisma/sql`.
- Criar, editar e excluir completos, em 1366 e 390.
- Permissões da tabela D3.
- Isolamento por empresa em toda rota.
