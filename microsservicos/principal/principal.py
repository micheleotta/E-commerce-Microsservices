#!/usr/bin/env python
import pika
import sys
import os
import re
import threading
import requests
sys.path.append(os.path.abspath(os.path.join(os.path.dirname(__file__), '..')))
from shared import pagamento, pedido, estoque, interesse, promocao, receive_event, publish_event, gerar_chaves
from shared_schema import Produto, Categoria

import uvicorn
import asyncio
import json
from fastapi import FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse

import typing
import strawberry
from strawberry.asgi import GraphQL
from strawberry.subscriptions import GRAPHQL_SSE_PROTOCOL

app = FastAPI(title="API REST Tradicional (Sem HATEOAS)")

# Habilita CORS para testes no Postman e Frontend
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

conexoes_sse = {}
loop = None
conexoes_promocoes = {}

pedidos = {}
pedidos_lock = threading.Lock()
prox_id = 1

gerar_chaves("principal")

# funções auxiliares
def publicar_evento(event, conteudo):
    """
    Conexão separada para a interação
    -> evitar bloqueio de conexão por demora na interação
    """
    connection = pika.BlockingConnection(pika.ConnectionParameters(host="localhost"))
    channel = connection.channel()
    channel.exchange_declare(exchange="direct_logs", exchange_type="direct")
    publish_event(publisher="principal", channel=channel, event=event, conteudo=conteudo)
    connection.close()

def gerenciar_interesse(categoria, email, interessado):
    """
    Função para registrar e cancelar interesse de email em categoria
    """
    conteudo = {
        "categoria": categoria,
        "email": email,
        "interesse": interessado
    }
    
    # validar email
    padrao = r"^[\w\.-]+@[\w\.-]+\.\w+$"
    if not re.match(padrao, email):
        raise HTTPException(status_code=422, detail="Email inválido")
    
    # publicar interesse.promocao -> MS promocoes
    try:
        publicar_evento(event=interesse.promocao, conteudo=conteudo)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Erro inesperado {e}")
    
    status = "registrado" if interessado else "cancelado"
    return {"mensagem": f"Interesse {status} na categoria {categoria}!"}


def listar_produtos(campos: list[str]) -> typing.List[Produto]:
    """
    Retorna a lista de produtos disponíveis em estoque diretamente do MS Estoque (via GraphQL)
    """
    try:
        response = requests.post(
            "http://localhost:8001/graphql",
            json={"query": f"""
                query ListarProdutos {{
                    produtos {{
                        {' '.join(campos)}
                    }}
                }}
            """},
            timeout=5
        )
        response.raise_for_status()
        return response.json().get("data", {}).get("produtos", [])
    
    except requests.RequestException:
        raise HTTPException(status_code=503, detail="Serviço de estoque indisponível")

def listar_categorias():
    """
    Retorna a lista de categorias diretamente do MS Estoque (via GraphQL)
    """
    try:
        response = requests.post(
            "http://localhost:8001/graphql",
            json={"query": """
                query ListarCategorias {
                    categorias {
                        nome
                    }
                }
            """},
            timeout=5
        )
        response.raise_for_status()
        print(response.json())
        return response.json().get("data", {}).get("categorias", [])
    
    except requests.RequestException:
        raise HTTPException(status_code=503, detail="Serviço de estoque indisponível")

def criar_pedido(body: dict):
    global prox_id
    
    produtos = body["produtos"]
    
    pedido_id = prox_id
    prox_id += 1
    
    novo_pedido = {
        "pedido_id": pedido_id,
        "produtos": [
            {
                "id_produto": produto["idProduto"],
                "nome": produto["nome"],
                "quantidade": produto["quantidade"],
                "preco": produto["preco"]
            } for produto in produtos
        ],
        "status": "pedido criado"
    }
    
    with pedidos_lock:
        pedidos[pedido_id] = novo_pedido
    
    publicar_evento(event=pedido.criado, conteudo=novo_pedido)
    print(f"\nPedido {pedido_id} criado!")
    return novo_pedido

async def notificar_cliente(pedido_id, mensagem):
    """
    Enviar atualizações do pedido para o cliente
    """
    pedido_id = str(pedido_id)
    if pedido_id in conexoes_sse:
        await conexoes_sse[pedido_id].put(mensagem)

async def notificar_promocao(email, mensagem):
    """
    Enviar promoções a todos interessados
    """
    filas = conexoes_promocoes.get(email, [])
    for fila in filas:
        await fila.put(mensagem)


def callback(ch, method, properties, body):
    valida, conteudo = receive_event(consumer="principal", properties=properties, conteudo=body)
    evento = method.routing_key
    
    # processar evento somente se assinatura for válida!
    if valida:
        if evento == promocao.gerada:
            # TODO: implementar subscription de promocoes
            nome = conteudo["nome"]
            categoria = conteudo["categoria"]
            desconto = conteudo["desconto"]
            interessados = conteudo.get("interessados", [])
            
            nova_promocao = Promocao(
                nome=nome,
                categoria=categoria,
                desconto=desconto
            )
            
            for email in interessados:
                asyncio.run_coroutine_threadsafe(
                    notificar_promocao(email, nova_promocao),
                    loop
                )
            
            print(f"\nPromoção gerada -> {nome} ({categoria}) {desconto}%")
        
        else:
            with pedidos_lock:
                # atualizar o status dos respectivos pedidos
                pedido_id = conteudo['pedido_id']
                if evento == pagamento.aprovado:
                    status = "pagamento aprovado"
                elif evento == pagamento.iniciado:
                    status = "pagamento iniciado"
                elif evento == pedido.enviado:
                    status = "pedido enviado"
                elif evento == pedido.estoque_ok:
                    status = "estoque confirmado"
                # produto não disponível em estoque ou pagamento recusado -> pedido.excluido
                elif evento == estoque.indisponivel or evento == pagamento.recusado:
                    motivos = {
                        estoque.indisponivel: "estoque indisponível",
                        pagamento.recusado: "pagamento recusado"
                    }
                    status = f"excluído - {motivos[evento]}"
                    pedidos[pedido_id]["status"] = status
                    publish_event(publisher='principal', channel=ch, event=pedido.excluido, conteudo=pedidos[pedido_id])
                
                pedidos[pedido_id]["status"] = status
                
                # notificar o cliente sobre a atualização do status do pedido via SSE
                asyncio.run_coroutine_threadsafe(
                    notificar_cliente(pedido_id, PedidoStatus(
                        status=status,
                        message=f"Atualização do pedido {pedido_id}: {status}",
                        link=conteudo.get("pagamento_url")
                    )),
                    loop
                )
            
            print(f"\nPedido {pedido_id} atualizado -> Status: {status}")
    else:
        print(f"\nAssinatura inválida, evento {evento} descartado!")


def consume():
    # conexão dedicada para consumir eventos
    connection = pika.BlockingConnection(pika.ConnectionParameters(host='localhost'))
    channel = connection.channel()

    # tipo Direct
    channel.exchange_declare(exchange='direct_logs', exchange_type='direct')
    result = channel.queue_declare(queue='principal', exclusive=True)
    queue_name = result.method.queue

    # eventos que consome
    eventos = [pagamento.iniciado, pagamento.aprovado, pagamento.recusado, pedido.enviado, pedido.estoque_ok, estoque.indisponivel, promocao.gerada]
    for evento in eventos:
        # subscribing, novo binding para cada evento de interesse
        channel.queue_bind(exchange='direct_logs', queue=queue_name, routing_key=evento)
    
    channel.basic_consume(queue=queue_name, on_message_callback=callback, auto_ack=True)
    channel.start_consuming()

@app.on_event("startup")
async def startup():
    global loop
    loop = asyncio.get_event_loop()

    thread_rabbit = threading.Thread(target=consume, daemon=True)
    thread_rabbit.start()


# Queries para listar os produtos e categorias disponíveis em estoque
@strawberry.type
class Query:
    @strawberry.field
    async def produtos(self, info: strawberry.Info) -> typing.List[Produto]:
        print(info.selected_fields[0].selections)
        # Passa apenas os campos solicitados para otimizar a consulta ao MS Estoque
        produtos = await asyncio.to_thread(listar_produtos, campos=
            [campo.name for campo in info.selected_fields[0].selections]
        )
        return [
            Produto(
                id_produto=produto.get("idProduto"),
                nome=produto.get("nome"),
                categoria=produto.get("categoria"),
                preco=produto.get("preco"),
                estoque=produto.get("estoque")
            )
            for produto in produtos
        ]
    @strawberry.field
    async def categorias(self, info: strawberry.Info) -> typing.List[Categoria]:
        categorias = await asyncio.to_thread(listar_categorias)
        return [
            Categoria(nome=categoria.get("nome"))
            for categoria in categorias
        ]

@strawberry.input
class PedidoInput:
    id_produto: int
    nome: str
    quantidade: int
    preco: float

@strawberry.type
class PedidoCriado:
    pedido_id: int
    status: str
    message: str

@strawberry.type
class PedidoStatus:
    status: str
    message: str
    link: str | None

@strawberry.type
class ResultadoInteresse:
    mensagem: str

# Mutations para criar pedidos, registrar interesse em promoções por categoria e cancelar interesse em promoções
@strawberry.type
class Mutation:
    @strawberry.mutation
    async def criar_pedido(self, produtos: typing.List[PedidoInput]) -> PedidoCriado:
        """ Mutation para criar um pedido """
        if not produtos:
            raise HTTPException(status_code=422, detail="O pedido deve possuir ao menos um produto!")
        
        body = {
            "produtos": [
                {
                    "idProduto": produto.id_produto,
                    "nome": produto.nome,
                    "quantidade": produto.quantidade,
                    "preco": produto.preco
                } for produto in produtos
            ]
        }
        novo_pedido = await asyncio.to_thread(criar_pedido, body)
        # revisar, não sei se precisa vvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvv
        return PedidoCriado(
            pedido_id=novo_pedido["pedido_id"],
            status=novo_pedido["status"],
            message=f"Pedido {novo_pedido['pedido_id']} criado com sucesso!"
        )
    
    @strawberry.mutation
    async def registrar_interesse(self, categoria: str, email: str) -> ResultadoInteresse:
        """ Mutation para registrar interesse em promoções por categoria """
        # registrar interesse, informando o e-mail, em receber notificação sobre promoções de categorias
        resultado = await asyncio.to_thread(gerenciar_interesse, categoria, email, True)
        return ResultadoInteresse(mensagem=resultado["mensagem"])
    
    @strawberry.mutation
    async def cancelar_interesse(self, categoria: str, email: str) -> ResultadoInteresse:
        """ Mutation para cancelar interesse em promoções por categoria """
        # cancelar interesse em receber e-mail sobre.
        resultado = await asyncio.to_thread(gerenciar_interesse, categoria, email, False)
        return ResultadoInteresse(mensagem=resultado["mensagem"])

@strawberry.type
class Promocao:
    nome: str
    categoria: str
    desconto: int

@strawberry.type
class Subscription:
    @strawberry.subscription
    # manter conexões SSE com o frontend para envio de notificações aos clientes sobre o status do(s) seu(s) pedido(s)
    async def pedido_status(self, pedido_id: int) -> typing.AsyncGenerator[PedidoStatus, None]:
        """
        Subscription de Pedidos: notificar o Frontend em tempo real sobre cada mudança
        de estado do pedido (Estoque Confirmado, Pagamento Aprovado/Recusado, Pedido Enviado).
        """
        fila_atualizacoes = asyncio.Queue()
        conexoes_sse[str(pedido_id)] = fila_atualizacoes

        try:
            while True:
                # Espera por novas atualizações do pedido
                mensagem = await fila_atualizacoes.get()

                # O formato padrão do SSE exige o prefixo "data: " e terminar com "\n\n"
                # - O GraphQL Subscription já retorna no formato
                yield mensagem
        except asyncio.CancelledError:
            print(f"\nErro no SSE do pedido {pedido_id}")
            pass
        finally:
            print(f"\nSSE finalizado para o pedido {pedido_id}")
            conexoes_sse.pop(str(pedido_id))
    
    @strawberry.subscription
    async def promocoes(self, email: str) -> typing.AsyncGenerator[Promocao, None]:
        """
        Subscription de Promoções: notificar o Frontend em tempo real quando novas promoções
        forem geradas, filtrando a entrega conforme as categorias de interesse inscritas pelo consumidor.
        """
        fila_atualizacoes = asyncio.Queue()
        conexoes_promocoes.setdefault(email, set()).add(fila_atualizacoes)

        try:
            while True:
                # Espera por uma nova promoção
                promocao = await fila_atualizacoes.get()
                
                # O formato padrão do SSE exige o prefixo "data: " e terminar com "\n\n"
                # - O GraphQL Subscription já retorna no formato
                yield promocao
        except asyncio.CancelledError:
            print(f"\nErro no SSE da promoção para o email {email}")
            pass
        finally:
            print(f"\nSSE finalizado para o email {email}")
            conexoes_promocoes[email].remove(fila_atualizacoes)


# Define o schema GraphQL
schema = strawberry.Schema(query=Query, mutation=Mutation, subscription=Subscription)

# Adiciona único endpoint GraphQL ao FastAPI
app.add_route("/graphql", GraphQL(schema, subscription_protocols=[GRAPHQL_SSE_PROTOCOL]))

if __name__ == "__main__":
    uvicorn.run(app, host="0.0.0.0", port=8000, timeout_graceful_shutdown=1)
