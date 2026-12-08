#!/usr/bin/env python
import pika
import sys
import os
import time
import random
import threading
import requests
sys.path.append(os.path.abspath(os.path.join(os.path.dirname(__file__), '..')))
from shared import interesse, promocao, receive_event, gerar_chaves, publish_event

interessados = {}

def get_produtos():
    while True:
        # pegar produtos do e-commerce através do MS Principal (GraphQL)
        try:
            response = requests.post(
                        "http://localhost:8000/graphql",
                        json={"query": """
                            query{
                                produtos{
                                    nome
                                    categoria
                                }
                            }
                        """},
                        timeout=5
                    )
            
            response.raise_for_status()
            dados = response.json()
            return dados.get("data", {}).get("produtos", [])

        except (requests.RequestException, KeyError) as error:
            print(f"Não foi possível obter os produtos: {error}")
            time.sleep(30)

def publicar_promocao(conteudo):
    """
    Conexão separada para a publicar promoções
    -> evitar bloqueio de conexão por possível demora nos intervalos de geração
    """
    connection = pika.BlockingConnection(pika.ConnectionParameters(host="localhost"))
    channel = connection.channel()
    channel.exchange_declare(exchange="direct_logs", exchange_type="direct")
    publish_event(publisher="promocoes", channel=channel, event=promocao.gerada, conteudo=conteudo)
    connection.close()

def gerar_promocoes():
    produtos = get_produtos()
    while True:
        # gerar e publicar promocoes aleatórias de produtos
        produto = random.choice(produtos)
        nome = produto["nome"]
        categoria = produto["categoria"]
        desconto = random.randint(5, 50)

        # publicar no RabbitMQ os eventos de novas promoções geradas (promocao.gerada)
        conteudo = {
            "nome": nome,
            "categoria": categoria,
            "desconto": desconto,
            "interessados": interessados.get(categoria, [])
        }
        publicar_promocao(conteudo)
        
        print(f"[{categoria}] Desconto {desconto}% em {nome}")
        time.sleep(30)


def callback(ch, method, properties, body):
    valida, conteudo = receive_event(consumer="promocoes", properties=properties, conteudo=body)
    evento = method.routing_key
    
    # processar evento somente se assinatura for válida!
    if valida:
        # identifica os interesses e e-mails dos consumidores cadastrados
        categoria = conteudo['categoria']
        email = conteudo['email']
        interesse = conteudo['interesse']
        
        if interesse:
            if categoria not in interessados:
                interessados[categoria] = []
            if email not in interessados[categoria]:
                interessados[categoria].append(email)
                print(f"{email} registrado a promoções de {categoria}")
        else:
            if categoria not in interessados:
                return
            elif email in interessados[categoria]:
                interessados[categoria].remove(email)
                print(f"{email} removido de promoções de {categoria}")
    else:
        print(f"Assinatura inválida, evento {evento} descartado!")


def consume():
    # conectar
    connection = pika.BlockingConnection(pika.ConnectionParameters(host='localhost'))
    channel = connection.channel()

    # tipo Direct
    channel.exchange_declare(exchange='direct_logs', exchange_type='direct')
    result = channel.queue_declare(queue='promocoes', exclusive=True)
    queue_name = result.method.queue

    # consome o evento interesse.promocao
    channel.queue_bind(exchange='direct_logs', queue=queue_name, routing_key=interesse.promocao)
    
    channel.basic_consume(queue=queue_name, on_message_callback=callback, auto_ack=True)
    try:
        gerar_chaves("promocoes")
        print("Microsserviço de promocoes iniciado!")
        channel.start_consuming()
    except KeyboardInterrupt:
        channel.stop_consuming()

thread_rabbit = threading.Thread(target=consume, daemon=True)
thread_rabbit.start()

time.sleep(20)
gerar_promocoes()