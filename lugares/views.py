import hashlib
import requests
from django.conf import settings
from django.core.cache import cache
from django.shortcuts import render
from rest_framework import status
from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from .geo import (
    SANTIAGO_CENTRO,
    distancia_m,
    distancia_para_orden,
    limites_desde_query,
    rect_desde_limites,
)

CHILE_BOUNDS = "rect:-75.7,-56.0,-66.4,-17.5"
CHILE_CENTRO = {"latitud": -35.5, "longitud": -71.5}
SANTIAGO_RADIO_M = 10000
CATEGORIAS_PERMITIDAS = {
    "todos": "catering.restaurant,catering.cafe,catering.fast_food",
    "catering.restaurant": "catering.restaurant,catering.fast_food",
    "catering.cafe": "catering.cafe",
}
PAGE_SIZE = 80
MAX_RESULTADOS = 80


def pagina_principal(request):
    return render(request, "lugares/index.html")


def tipo_desde_categorias(categorias):
    for categoria in categorias or []:
        valor = str(categoria)
        if valor.startswith("catering.cafe"):
            return "cafeteria"
    return "restaurante"


def es_resultado_chileno(item):
    return (item.get("country_code") or "").lower() == "cl"


def consultar_autocomplete_zonas(texto, tipo, api_key):
    tipos = [tipo] if tipo in ("state", "city") else []
    tipos.append(None)
    for tipo_actual in tipos:
        params = {
            "text": texto,
            "format": "json",
            "filter": "countrycode:cl",
            "lang": "es",
            "limit": 8,
            "apiKey": api_key,
        }
        if tipo_actual:
            params["type"] = tipo_actual
        resp = requests.get(
            "https://api.geoapify.com/v1/geocode/autocomplete",
            params=params,
            timeout=5,
        )
        resp.raise_for_status()
        data = resp.json()
        if data.get("error"):
            raise ValueError(data["error"])
        resultados = [
            item for item in (data.get("results") or [])
            if item.get("place_id") and es_resultado_chileno(item)
        ]
        if resultados:
            return resultados
    return []


def geocodificar_zona(texto, tipo, api_key):
    tipos = [tipo] if tipo in ("state", "city") else []
    tipos.append(None)
    for tipo_actual in tipos:
        params = {
            "text": texto,
            "format": "json",
            "filter": "countrycode:cl",
            "limit": 5,
            "lang": "es",
            "apiKey": api_key,
        }
        if tipo_actual:
            params["type"] = tipo_actual
        resp = requests.get(
            "https://api.geoapify.com/v1/geocode/search",
            params=params,
            timeout=5,
        )
        resp.raise_for_status()
        data = resp.json()
        if data.get("error"):
            raise ValueError(data["error"])
        for item in data.get("results") or []:
            if es_resultado_chileno(item):
                return item
    return None


@api_view(["GET"])
@permission_classes([AllowAny])
def autocomplete_zonas(request):
    texto = request.query_params.get("text", "").strip()
    tipo = request.query_params.get("tipo", "").strip()
    api_key = settings.GEOAPIFY_API_KEY

    if not api_key:
        return Response(
            {"error": "Configura GEOAPIFY_API_KEY en tu archivo .env o variables de entorno."},
            status=status.HTTP_503_SERVICE_UNAVAILABLE,
        )

    if len(texto) < 2:
        return Response({"sugerencias": []})

    texto_clave = hashlib.sha1(texto.lower().encode("utf-8")).hexdigest()
    cache_key = f"autocomplete:{tipo}:{texto_clave}"
    sugerencias = cache.get(cache_key)
    if sugerencias is None:
        try:
            resultados = consultar_autocomplete_zonas(texto, tipo, api_key)
        except (requests.RequestException, ValueError):
            return Response(
                {"error": "No se pudo consultar el autocomplete de Geoapify."},
                status=status.HTTP_502_BAD_GATEWAY,
            )

        preferidos = []
        if tipo == "state":
            preferidos = ["state"]
        elif tipo == "city":
            preferidos = ["city", "town", "village", "suburb", "county", "locality"]
        resultados.sort(
            key=lambda item: 0 if item.get("result_type") in preferidos else 1
        )

        sugerencias = []
        for item in resultados[:8]:
            sugerencias.append({
                "place_id": item["place_id"],
                "nombre": item.get("name") or item.get("city") or item.get("state") or item.get("formatted") or texto,
                "formatted": item.get("formatted") or "",
                "comuna": item.get("city") or "",
                "region": item.get("state") or "",
                "latitud": item.get("lat"),
                "longitud": item.get("lon"),
                "tipo": item.get("result_type") or tipo,
            })
        cache.set(cache_key, sugerencias, 300)

    return Response({"sugerencias": sugerencias})


@api_view(["GET"])
@permission_classes([AllowAny])
def buscar_lugares_geoapify(request):
    texto = request.query_params.get("q", "").strip()
    comuna = request.query_params.get("comuna", "").strip()
    region = request.query_params.get("region", "").strip()
    comuna_place_id = request.query_params.get("comuna_place_id", "").strip()
    region_place_id = request.query_params.get("region_place_id", "").strip()
    centro_lat = request.query_params.get("centro_lat")
    centro_lon = request.query_params.get("centro_lon")
    categoria = request.query_params.get("categoria", "todos").strip()
    if categoria not in CATEGORIAS_PERMITIDAS:
        categoria = "todos"
    categorias = CATEGORIAS_PERMITIDAS[categoria]
    api_key = settings.GEOAPIFY_API_KEY

    if not api_key:
        return Response(
            {"error": "Configura GEOAPIFY_API_KEY en tu archivo .env o variables de entorno."},
            status=status.HTTP_503_SERVICE_UNAVAILABLE,
        )

    centro_recibido = None
    try:
        if centro_lat not in (None, "") and centro_lon not in (None, ""):
            centro_recibido = {
                "latitud": float(centro_lat),
                "longitud": float(centro_lon),
            }
    except (TypeError, ValueError):
        centro_recibido = None

    limites = limites_desde_query(request.query_params)
    zona_texto = ", ".join(p for p in [comuna, region] if p) or (
        "área visible" if limites else "Santiago centro"
    )
    place_id = comuna_place_id or region_place_id
    filtro = rect_desde_limites(limites) if limites else (
        f"place:{place_id}" if place_id else
        f"circle:{SANTIAGO_CENTRO['longitud']},{SANTIAGO_CENTRO['latitud']},{SANTIAGO_RADIO_M}"
    )
    centro = centro_recibido or dict(SANTIAGO_CENTRO)

    if not place_id and not limites and (comuna or region):
        tipo_zona = None
        if comuna and not region:
            tipo_zona = "city"
        elif region and not comuna:
            tipo_zona = "state"
        try:
            zona = geocodificar_zona(zona_texto, tipo_zona, api_key)
        except (requests.RequestException, ValueError):
            return Response(
                {"error": "No se pudo geocodificar la zona con Geoapify."},
                status=status.HTTP_502_BAD_GATEWAY,
            )

        if zona:
            if zona.get("place_id"):
                filtro = f"place:{zona['place_id']}"
            if zona.get("lat") and zona.get("lon"):
                centro = {"latitud": zona["lat"], "longitud": zona["lon"]}

    texto_clave = hashlib.sha1(texto.lower().encode("utf-8")).hexdigest()
    zona_clave = hashlib.sha1(
        f"{zona_texto}:{centro['latitud']}:{centro['longitud']}".encode("utf-8")
    ).hexdigest()
    cache_key = f"buscar_v3:{filtro}:{categorias}:{texto_clave}:{zona_clave}"
    data_response = cache.get(cache_key)
    if data_response is not None:
        return Response(data_response)

    resultados = []
    vistos = set()
    pagina_completa = False

    for offset in range(0, MAX_RESULTADOS, PAGE_SIZE):
        params = {
            "categories": categorias,
            "filter": filtro,
            "limit": PAGE_SIZE,
            "offset": offset,
            "lang": "es",
            "apiKey": api_key,
        }
        params["bias"] = f"proximity:{centro['longitud']},{centro['latitud']}"
        if texto:
            params["name"] = texto

        try:
            places_resp = requests.get(
                "https://api.geoapify.com/v2/places",
                params=params,
                timeout=5,
            )
            places_resp.raise_for_status()
            places_data = places_resp.json()
        except (requests.RequestException, ValueError):
            return Response(
                {"error": "No se pudo consultar los lugares en Geoapify."},
                status=status.HTTP_502_BAD_GATEWAY,
            )

        if places_data.get("error"):
            return Response(
                {"error": f"Geoapify rechazó la búsqueda: {places_data['error']}"},
                status=status.HTTP_502_BAD_GATEWAY,
            )

        features = places_data.get("features") or []
        for feat in features:
            props = feat.get("properties") or {}
            clave = props.get("place_id") or f"{props.get('lat')},{props.get('lon')}"
            if clave in vistos:
                continue
            vistos.add(clave)

            categorias_feat = props.get("categories") or []
            categoria_real = next(
                (str(item) for item in categorias_feat if str(item).startswith("catering.")),
                categorias.split(",")[0],
            )
            resultados.append({
                "place_id": props.get("place_id"),
                "nombre": props.get("name") or props.get("address_line1") or texto or "Lugar sin nombre",
                "direccion": props.get("formatted") or props.get("street") or "Dirección no disponible",
                "comuna": props.get("city") or props.get("suburb") or comuna,
                "region": props.get("state") or region,
                "categoria": categoria_real,
                "tipo": tipo_desde_categorias(categorias_feat),
                "latitud": props.get("lat"),
                "longitud": props.get("lon"),
                "distancia_m": distancia_m(
                    centro["latitud"], centro["longitud"], props.get("lat"), props.get("lon")
                ),
            })

        pagina_completa = len(features) >= PAGE_SIZE
        if not pagina_completa:
            break

    if limites:
        sur, norte, oeste, este = limites
        resultados = [
            item for item in resultados
            if item["latitud"] is not None
            and item["longitud"] is not None
            and sur <= float(item["latitud"]) <= norte
            and oeste <= float(item["longitud"]) <= este
        ]

    resultados.sort(
        key=lambda item: distancia_para_orden(
            centro["latitud"], centro["longitud"], item["latitud"], item["longitud"]
        )
    )

    data_response = {
        "centro": centro,
        "zona": zona_texto,
        "resultados": resultados,
        "truncado": pagina_completa,
        "total_mostrados": len(resultados),
    }
    cache.set(cache_key, data_response, 900)
    return Response(data_response)
