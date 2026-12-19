# Ostrian Enterprise — Segmento Atacado e Varejo

**Data:** 18/12/2026 · substitui, para este segmento, o antigo "PLANO_UNYX_ENTERPRISE.md" (nome antigo do produto).

**Regra do trabalho:** nada do zero. O segmento `retail_store` (Atacado/Varejo) hoje só vê a base comum
(Início, filiais, colaboradores, usuários, configurações, plano, perfil). Quase tudo o que o plano antigo pede
já existe para o supermercado. O caminho é o mesmo do restaurante: **adaptar a tela → liberar em
`src/lib/segmentFeatures.ts` → completar o que falta para atacado/varejo**.

---

## 1. O que já temos e vamos reaproveitar

| Plano antigo | Já existe no Ostrian | Falta para atacado/varejo |
|---|---|---|
| Produtos, embalagens, código de barras | Cadastro em PDV › Produtos; `product_packagings` (nome, unidades, código de barras, preço) no painel de extras | O PDV não vende pela embalagem (bipar a caixa = 12 un). Faltam grade (tamanho/cor) e múltiplo de venda |
| Tabelas de preço e preço por quantidade | Comercial › Tabelas de preço (`price_tables` varejo/atacado/especial, `product_prices` com faixa `min_quantity`); `customers.price_table_id` | **O PDV ignora as tabelas.** Hoje só os orçamentos usam `priceFor()`. O canal "Atacado" do PDV só marca a venda |
| Orçamentos | Comercial › Orçamentos (`quotes`, validade, status) | Virar pedido de venda com separação e faturamento |
| Crédito / venda a prazo | `customers.credit_limit`, checagem `creditProblem()` no PDV, parcelas e contas a receber | Bloqueio por inadimplência e aprovação acima do limite |
| Descontos com autorização | `cashier_discounts` (desconto do caixa) | Preço abaixo da tabela pedindo autorização do gerente |
| Devoluções e trocas | Comercial › Devoluções (`sale_returns`) | — |
| Metas e comissões | Comercial › Metas e comissões (`seller_goals`, `commission_rules`) | Representante com carteira de clientes; comissão por produto/categoria |
| Estoque | Saldos, movimentações, lotes e validade, inventário, depósitos e transferência entre depósitos | Transferência entre filiais com etapas (solicitada → enviada → recebida → divergente) |
| Compras e fornecedores | Pedido de compra, cotação, recebimento com embalagem, XML, ficha completa do fornecedor | Sugestão de reposição virando pedido de compra |
| Financeiro | Contas a pagar/receber, extrato, contas bancárias | — |
| Entregas | Controle de Entregas | Romaneio de carga (vários pedidos por rota/veículo) |
| Relatórios | Vendas com curva ABC e margem, estoque com giro, caixa, clientes, fiscal | Ruptura e excesso; vendas por vendedor/canal/tabela |
| Fiscal | Base de NFC-e por filial (`fiscal_emission_setup.sql`) | NF-e de atacado (fica para depois) |
| IMO | Motor pronto; matrizes de supermercado e restaurante | Matriz `retail_store` v1 |
| Portal B2B | Cardápio público com cadastro confirmado por e-mail, carrinho, pedido de casa, Pix e WhatsApp (restaurante) | Catálogo do cliente empresa com o preço da tabela dele, repetir pedido e acompanhar |

---

## 2. Fases (na ordem)

### Fase 1: liberar a base para Atacado/Varejo (feita, df3bb9c)
- Revisar cada tela hoje em `FOOD` (Dashboard, Operação, PDV, Caixa, Estoque, Compras, Fornecedores,
  Comercial, Financeiro, Clientes, Entregas, Relatórios, Alertas, Auditoria) e tirar texto e atalho de
  supermercado ou restaurante. Depois, liberar `retail_store` em `segmentFeatures.ts`.
- Continuam fora do varejo: Fichas técnicas, Mesas, Cozinha e Troca de moedas. Os Cartazes de preço servem
  para o varejo e serão liberados.
- Modelos de checklist e formulário para loja: abertura, fechamento, recebimento de mercadoria e vitrine.
- Início e Dashboard com os números de loja: vendas, ticket médio, a receber, ruptura e orçamentos abertos.

### Fase 2: PDV de atacado de verdade (feita, 04f453b e 2edcad8)
- O preço sai da tabela do cliente, ou da tabela do canal Atacado, com a faixa por quantidade aplicada
  sozinha; o cupom mostra "preço de atacado".
- Venda por embalagem: bipar o código da caixa lança N unidades e baixa o estoque na unidade-base.
- Múltiplo de venda e quantidade mínima por produto.
- Preço abaixo da tabela, desconto acima de 10% e venda de mercadoria reservada pedem a senha do gerente:
  o colaborador marcado em Colaboradores ("Autoriza preço e desconto no PDV") digita a senha do PDV dele e o
  banco dá uma liberação de uso único (10 min, só para aquele caixa). Feito em supabase/retail_security_fixes.sql.
- O preço é conferido também no banco (pos_complete_sale): menor preço válido entre cadastro/combinação, tabela
  do cliente ou de atacado pela quantidade, embalagem com preço e o preço do pedido que está sendo faturado.

### Fase 3: pedido de venda (B2B interno) (feita, 63e47b5)
- Orçamento aprovado vira pedido, com reserva de estoque.
- Etapas do pedido: em aberto → crédito aprovado → em separação → conferido → faturado (vira venda) →
  entregue.
- Pedido mínimo (Configurações › Como a loja vende), checagem de limite de crédito e bloqueio por título vencido.
- Reserva conferida no banco: o pedido só nasce com estoque livre; a venda avulsa que usa o reservado pede o gerente.
- O faturamento acontece dentro da venda no PDV (mesma transação). Orçamentos e pedidos respeitam a filial.
- Lista de separação impressa e romaneio de carga que alimenta o Controle de Entregas.

### Fase 4: gestão do segmento (feita)
- Matriz IMO `retail_core` v1 com 72 requisitos (supabase/imo_matrix_retail_v1.sql); Maturidade liberada.
- Ruptura, excesso e giro já existiam em Relatórios › Estoque. Em Relatórios › Vendas entraram vendas por
  canal e por tabela de preço, com clientes, ticket e margem. O vendedor é o operador do PDV até a Fase 6.
- Compras › Reposição: sugestão pelo mínimo/máximo, venda recente e já pedido, arredondada à embalagem,
  que gera um pedido de compra em rascunho para cada fornecedor.

### Fase 5: portal B2B
- Reaproveitar o cardápio público e o cadastro por e-mail. O cliente empresa entra, vê só o preço da
  tabela dele e o estoque disponível, repete pedidos anteriores e acompanha a separação e a entrega.
- O pedido chega como pedido de venda da Fase 3, com as mesmas regras de preço, estoque e crédito.

### Fase 6: rede e equipe comercial
- Transferência entre filiais com etapas e divergência.
- Representantes com carteira de clientes, comissão por regra e metas por loja.
- Grade de produto (tamanho/cor) para loja de roupas e calçados: **feita antes do resto da fase**
  (supabase/retail_grid.sql). Cada combinação é uma variante com estoque próprio e o produto mostra a soma.
  - Ela entra em quatro lugares: cadastro (montar a grade e lançar entrada, saída e contagem), PDV (tabela
    tamanho × cor), recebimento de compra (distribuição pela grade) e devolução (volta para a combinação).
  - Na venda de atacado, faixa, mínimo e múltiplo contam a soma da grade.

**Fora por enquanto:** NF-e de atacado, venda offline, WMS avançado, roteirização própria e e-commerce
completo.

---

## 3. Decisões em aberto
1. Existe um cliente real de atacado/varejo esperando? Se existir, o tipo de loja dele define a ordem das
   Fases 2 e 6 (atacado de embalagem ou loja com grade).
2. O segmento continua um só ("Atacado/Varejo") ou será dividido em dois?
3. A org interna (supermercado) continua vendo tudo para testes, como hoje.
