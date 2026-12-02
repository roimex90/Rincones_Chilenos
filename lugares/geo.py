import math

RADIO_TIERRA_M = 6371000
SANTIAGO_CENTRO = {"latitud": -33.4489, "longitud": -70.6693}


def distancia_m(latitud1, longitud1, latitud2, longitud2):
    try:
        lat1 = math.radians(float(latitud1))
        lon1 = math.radians(float(longitud1))
        lat2 = math.radians(float(latitud2))
        lon2 = math.radians(float(longitud2))
    except (TypeError, ValueError):
        return None

    delta_lat = lat2 - lat1
    delta_lon = lon2 - lon1
    a = (
        math.sin(delta_lat / 2) ** 2
        + math.cos(lat1) * math.cos(lat2) * math.sin(delta_lon / 2) ** 2
    )
    return 2 * RADIO_TIERRA_M * math.asin(math.sqrt(a))


def distancia_para_orden(latitud1, longitud1, latitud2, longitud2):
    valor = distancia_m(latitud1, longitud1, latitud2, longitud2)
    return valor if valor is not None else float("inf")


def coord_valida(valor):
    if valor in (None, ""):
        return None
    try:
        return float(valor)
    except (TypeError, ValueError):
        return None


def limites_desde_query(params):
    norte = coord_valida(params.get("north"))
    sur = coord_valida(params.get("south"))
    este = coord_valida(params.get("east"))
    oeste = coord_valida(params.get("west"))
    if None in (norte, sur, este, oeste):
        return None
    if not (-90 <= sur <= norte <= 90 and -180 <= oeste <= este <= 180):
        return None
    return sur, norte, oeste, este


def rect_desde_limites(limites):
    sur, norte, oeste, este = limites
    return f"rect:{oeste},{sur},{este},{norte}"
