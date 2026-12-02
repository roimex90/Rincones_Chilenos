from decimal import Decimal
from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.core.cache import cache
from django.test import override_settings
from django.urls import reverse
from rest_framework.test import APITestCase

from .models import LugarComida, Resena

User = get_user_model()


class PaginaPrincipalTests(APITestCase):
    def test_renderiza_templates_y_estaticos_por_app(self):
        respuesta = self.client.get("/")

        self.assertEqual(respuesta.status_code, 200)
        self.assertNotContains(respuesta, 'id="authModal"')
        self.assertNotContains(respuesta, 'id="adminModal"')
        self.assertContains(respuesta, 'id="adminPanelLink"')
        self.assertContains(respuesta, 'id="calificacion-section"')
        self.assertContains(respuesta, 'id="resenaCalificacion"')
        self.assertContains(respuesta, 'class="estrellas-input"')
        self.assertNotContains(respuesta, '<select id="resenaCalificacion"')
        self.assertEqual(respuesta.content.decode().count('class="estrella-mitad"'), 10)
        self.assertContains(respuesta, 'href="/ingresar/"')
        self.assertContains(respuesta, 'href="/registrarse/"')
        self.assertContains(respuesta, "lugares/js/lugares.js")
        self.assertContains(respuesta, "usuarios/js/usuarios.js")


class LugaresBoundsTests(APITestCase):
    def setUp(self):
        self.usuario = User.objects.create_user(
            username="creador",
            password="Rincon2026!Seguro",
        )
        LugarComida.objects.create(
            nombre="Santiago Centro",
            direccion="Plaza de Armas",
            comuna="Santiago",
            region="Región Metropolitana",
            latitud=Decimal("-33.448900"),
            longitud=Decimal("-70.669300"),
            creado_por=self.usuario,
        )
        LugarComida.objects.create(
            nombre="Cerrillos",
            direccion="Avenida Principal",
            comuna="Cerrillos",
            region="Región Metropolitana",
            latitud=Decimal("-33.513000"),
            longitud=Decimal("-70.757000"),
            creado_por=self.usuario,
        )
        LugarComida.objects.create(
            nombre="Valparaíso",
            direccion="Paseo Yugoslavo",
            comuna="Valparaíso",
            region="Valparaíso",
            latitud=Decimal("-33.047200"),
            longitud=Decimal("-71.612700"),
            creado_por=self.usuario,
        )

    def test_filtra_lugares_dentro_del_area_visible(self):
        respuesta = self.client.get(reverse("lugares-list"), {
            "north": "-33.4",
            "south": "-33.6",
            "east": "-70.6",
            "west": "-70.8",
        })

        self.assertEqual(respuesta.status_code, 200)
        nombres = [lugar["nombre"] for lugar in respuesta.data]
        self.assertIn("Santiago Centro", nombres)
        self.assertIn("Cerrillos", nombres)
        self.assertNotIn("Valparaíso", nombres)

    def test_bounds_invalidos_no_filtran(self):
        respuesta = self.client.get(reverse("lugares-list"), {
            "north": "10",
            "south": "-10",
            "east": "1",
            "west": "2",
        })

        self.assertEqual(respuesta.status_code, 200)
        self.assertEqual(len(respuesta.data), 3)


class RespuestaGeoapifyFalsa:
    def __init__(self, features):
        self.features = features

    def raise_for_status(self):
        return None

    def json(self):
        return {"features": self.features}


def feature(place_id, nombre, lat, lon):
    return {
        "properties": {
            "place_id": place_id,
            "name": nombre,
            "formatted": "Dirección de prueba",
            "city": "Santiago",
            "state": "Región Metropolitana",
            "categories": ["catering.restaurant"],
            "lat": lat,
            "lon": lon,
        }
    }


@override_settings(GEOAPIFY_API_KEY="clave-prueba")
class GeoapifyBoundsTests(APITestCase):
    def setUp(self):
        cache.clear()

    @patch("lugares.views.requests.get")
    def test_buscar_usa_rect_y_filtra_fuera_del_area(self, get_falso):
        get_falso.return_value = RespuestaGeoapifyFalsa([
            feature("1", "Dentro", -33.45, -70.67),
            feature("2", "Fuera", -33.7, -70.75),
        ])

        respuesta = self.client.get(reverse("api_maps_buscar"), {
            "north": "-33.4",
            "south": "-33.6",
            "east": "-70.6",
            "west": "-70.8",
        })

        self.assertEqual(respuesta.status_code, 200)
        self.assertEqual(get_falso.call_args.kwargs["params"]["filter"], "rect:-70.8,-33.6,-70.6,-33.4")
        self.assertEqual(get_falso.call_args.kwargs["params"]["limit"], 80)
        self.assertEqual([item["nombre"] for item in respuesta.data["resultados"]], ["Dentro"])

    @patch("lugares.views.requests.get")
    def test_cache_separa_por_area_visible(self, get_falso):
        get_falso.side_effect = [
            RespuestaGeoapifyFalsa([feature("1", "Zona A", -33.45, -70.67)]),
            RespuestaGeoapifyFalsa([feature("2", "Zona B", -33.52, -70.74)]),
        ]

        primera = self.client.get(reverse("api_maps_buscar"), {
            "north": "-33.4", "south": "-33.5", "east": "-70.6", "west": "-70.7",
        })
        segunda = self.client.get(reverse("api_maps_buscar"), {
            "north": "-33.5", "south": "-33.6", "east": "-70.7", "west": "-70.8",
        })

        self.assertEqual(primera.status_code, 200)
        self.assertEqual(segunda.status_code, 200)
        self.assertEqual(get_falso.call_count, 2)
        filtros = [llamada.kwargs["params"]["filter"] for llamada in get_falso.call_args_list]
        self.assertEqual(filtros, [
            "rect:-70.7,-33.5,-70.6,-33.4",
            "rect:-70.8,-33.6,-70.7,-33.5",
        ])


class ResenaCalificacionTests(APITestCase):
    def setUp(self):
        self.usuario = User.objects.create_user(
            username="resenador",
            password="Rincon2026!Seguro",
        )
        self.lugar = LugarComida.objects.create(
            nombre="Lugar de prueba",
            direccion="Calle 1",
            comuna="Santiago",
            region="Región Metropolitana",
            latitud=Decimal("-33.448900"),
            longitud=Decimal("-70.669300"),
            creado_por=self.usuario,
        )
        self.client.force_authenticate(user=self.usuario)

    def test_acepta_media_estrella(self):
        respuesta = self.client.post(
            reverse("lugares-resenas", args=[self.lugar.id]),
            {"calificacion": "2.5", "comentario": "Muy bueno"},
            format="json",
        )

        self.assertEqual(respuesta.status_code, 201)
        resena = Resena.objects.get(lugar=self.lugar, autor=self.usuario)
        self.assertEqual(resena.calificacion, Decimal("2.5"))

    def test_rechaza_calificacion_invalida(self):
        respuesta = self.client.post(
            reverse("lugares-resenas", args=[self.lugar.id]),
            {"calificacion": "0", "comentario": "No válido"},
            format="json",
        )

        self.assertEqual(respuesta.status_code, 400)
        self.assertIn("calificacion", respuesta.data)
