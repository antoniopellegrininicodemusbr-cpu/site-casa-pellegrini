#!/usr/bin/env python3
"""IA-grid da Casa Pellegrini (27/12/2026).

Pergunta ao Gemini, com a busca do Google ligada, os MESMOS termos do geo-grid e registra,
para cada termo: se a Casa Pellegrini foi citada, em que posicao da lista, quem mais apareceu
e quais sites o Gemini usou como fonte.

NAO e o geo-grid do mapa: aqui nao ha pontos nem distancia. E o que um assistente de IA responde.
Mede so o Gemini (nao o ChatGPT, nem o resumo de IA da busca do Google). As respostas variam de
uma rodada para outra; vale a tendencia, nao o numero isolado.

Saida: data/ia-grid-latest.json, data/ia-grid-AAAA-MM-DD.json, data/ia-grid-history.jsonl
Env: GEMINI_API_KEY (obrigatorio), IA_GRID_MODEL (opcional), IA_GRID_LIMIT (opcional, para teste).
"""
import datetime
import json
import os
import re
import sys
import time
import urllib.error
import urllib.request

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from geo_grid import DEFAULT_KEYWORDS  # mesma lista de termos do geo-grid

MODEL = os.environ.get("IA_GRID_MODEL", "gemini-3.5-flash")
URL = f"https://generativelanguage.googleapis.com/v1beta/models/{MODEL}:generateContent"
ALVO = "pellegrini"
DOMINIO = "casapellegrini.com.br"


def pergunta(kw):
    return (f"Estou em Petrópolis (RJ) e procuro: {kw}. Quais lugares você recomenda? "
            "Responda só com uma lista numerada de até 5 lugares, um por linha, no formato "
            "'N. Nome do lugar - motivo em poucas palavras'.")


def chama(texto, tentativas=4):
    corpo = json.dumps({
        "contents": [{"role": "user", "parts": [{"text": texto}]}],
        "tools": [{"google_search": {}}],
        "generationConfig": {"temperature": 0},
    }).encode()
    ultimo = ""
    for i in range(tentativas):
        req = urllib.request.Request(URL, data=corpo, method="POST", headers={
            "Content-Type": "application/json", "x-goog-api-key": os.environ["GEMINI_API_KEY"]})
        try:
            with urllib.request.urlopen(req, timeout=90) as r:
                return json.loads(r.read().decode()), ""
        except urllib.error.HTTPError as e:
            ultimo = f"HTTP {e.code}: {e.read().decode(errors='replace')[:300]}"
            if e.code not in (429, 500, 502, 503, 504):
                break
        except Exception as e:  # rede
            ultimo = f"{type(e).__name__}: {e}"[:300]
        time.sleep(15 * (i + 1))
    return None, ultimo


def analisa(d):
    cand = (d.get("candidates") or [{}])[0]
    texto = "".join(p.get("text", "") for p in (cand.get("content") or {}).get("parts", []))
    gm = cand.get("groundingMetadata") or {}
    fontes, site = [], False
    for ch in gm.get("groundingChunks") or []:
        w = ch.get("web") or {}
        t = (w.get("title") or "").strip()
        if DOMINIO in t.lower() or DOMINIO in (w.get("uri") or "").lower():
            site = True
        if t and t not in fontes:
            fontes.append(t)
    lugares = []
    for linha in texto.splitlines():
        m = re.match(r"\s*(\d+)[.)]\s*(.+)", linha)
        if not m:
            continue
        nome = re.split(r"\s+[-–—:]\s+|\s*:\s+", m.group(2).replace("*", ""), maxsplit=1)[0].strip()
        if nome:
            lugares.append(nome[:80])
    pos = next((i + 1 for i, n in enumerate(lugares) if ALVO in n.lower()), None)
    return {
        "citada": ALVO in texto.lower(),
        "posicao": pos,
        "lugares": lugares[:5],
        "site_citado": site,
        "fontes": fontes[:10],
        "buscas": (gm.get("webSearchQueries") or [])[:5],
        "com_busca": bool(gm.get("groundingChunks") or gm.get("webSearchQueries")),
        "resposta": texto.strip()[:1200],
    }


def main():
    if not os.environ.get("GEMINI_API_KEY"):
        sys.exit("Falta GEMINI_API_KEY")
    termos = DEFAULT_KEYWORDS[: int(os.environ.get("IA_GRID_LIMIT", "0") or 0) or None]
    agora = datetime.datetime.now(datetime.timezone.utc)
    kws, erros = {}, 0
    for n, kw in enumerate(termos):
        d, erro = chama(pergunta(kw))
        if d is None:
            erros += 1
            kws[kw] = {"erro": erro, "citada": False, "posicao": None, "lugares": [], "site_citado": False,
                       "fontes": [], "buscas": [], "com_busca": False, "resposta": ""}
            print(f"[{n+1}/{len(termos)}] {kw}: ERRO {erro[:120]}")
        else:
            kws[kw] = analisa(d)
            k = kws[kw]
            print(f"[{n+1}/{len(termos)}] {kw}: citada={k['citada']} pos={k['posicao']} busca={k['com_busca']} lugares={k['lugares']}")
        time.sleep(5)
    if erros == len(termos):
        sys.exit("Todas as perguntas falharam; nada gravado.")
    ok = [k for k in kws.values() if not k.get("erro")]
    rivais = {}
    for k in ok:
        for nome in k["lugares"]:
            if ALVO not in nome.lower():
                rivais[nome] = rivais.get(nome, 0) + 1
    dominios = {}
    for k in ok:
        for f in k["fontes"]:
            dominios[f] = dominios.get(f, 0) + 1
    resumo = {
        "termos": len(termos), "respondidos": len(ok), "erros": erros,
        "citada_em": sum(1 for k in ok if k["citada"]),
        "top3_em": sum(1 for k in ok if k["posicao"] and k["posicao"] <= 3),
        "site_citado_em": sum(1 for k in ok if k["site_citado"]),
        "com_busca_em": sum(1 for k in ok if k["com_busca"]),
        "mais_citados": sorted(rivais.items(), key=lambda x: -x[1])[:10],
        "fontes_mais_usadas": sorted(dominios.items(), key=lambda x: -x[1])[:10],
    }
    out = {"tipo": "ia-grid", "motor": "Gemini com busca do Google", "modelo": MODEL,
           "generated_at": agora.strftime("%Y-%m-%dT%H:%M:%SZ"), "resumo": resumo, "keywords": kws}
    os.makedirs("data", exist_ok=True)
    hoje = (agora - datetime.timedelta(hours=3)).strftime("%Y-%m-%d")
    for nome in ("data/ia-grid-latest.json", f"data/ia-grid-{hoje}.json"):
        with open(nome, "w", encoding="utf-8") as f:
            json.dump(out, f, ensure_ascii=False, indent=1)
    with open("data/ia-grid-history.jsonl", "a", encoding="utf-8") as f:
        f.write(json.dumps({"generated_at": out["generated_at"], "modelo": MODEL, **resumo}, ensure_ascii=False) + "\n")
    print("RESUMO", json.dumps(resumo, ensure_ascii=False))


if __name__ == "__main__":
    main()
