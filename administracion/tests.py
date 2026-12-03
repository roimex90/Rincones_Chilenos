from decimal import Decimal

from django.contrib.auth import get_user_model
from django.urls import reverse
from rest_framework.test import APITestCase

from lugares.models import LugarComida, Resena
from usuarios.models import PerfilUsuario

User = get_user_model()


class ResumenAdminTests(APITestCase):
    def test_usuario_normal_no_puede_ver_resumen(self):
        usuario = User.objects.create_user(
            username="normal",
            password="Rincon2026!Seguro",
        )
        self.client.force_authenticate(user=usuario)

        respuesta = self.client.get(reverse("admin_resumen"))

        self.assertEqual(respuesta.status_code, 403)

    def test_staff_puede_ver_resumen(self):
        staff = User.objects.create_user(
            username="admin",
            password="Rincon2026!Seguro",
            is_staff=True,
        )
        self.client.force_authenticate(user=staff)

        respuesta = self.client.get(reverse("admin_resumen"))

        self.assertEqual(respuesta.status_code, 200)
        self.assertIn("totales", respuesta.data)
        self.assertIn("usuarios_recientes", respuesta.data)


class PaginasAdminTests(APITestCase):
    def test_pagina_panel_admin(self):
        respuesta = self.client.get(reverse("pagina_admin"))

        self.assertEqual(respuesta.status_code, 200)
        self.assertContains(respuesta, 'data-page="admin-index"')
        self.assertContains(respuesta, 'id="baneoModal"')
        self.assertNotContains(respuesta, 'id="info-section"')
        self.assertNotContains(respuesta, 'id="calificacion-section"')

    def test_pagina_gestion_usuarios(self):
        respuesta = self.client.get(reverse("pagina_admin_usuarios"))

        self.assertEqual(respuesta.status_code, 200)
        self.assertContains(respuesta, 'data-page="admin-usuarios"')
        self.assertContains(respuesta, 'id="usuariosSearch"')
        self.assertContains(respuesta, 'id="usuarioModal"')


class UsuarioAdminTests(APITestCase):
    def setUp(self):
        self.staff = User.objects.create_user(
            username="admin",
            password="Rincon2026!Seguro",
            is_staff=True,
        )
        self.usuario = User.objects.create_user(
            username="juanperez",
            email="juan@gmail.com",
            first_name="Juan",
            last_name="Perez",
            password="Rincon2026!Seguro",
        )
        PerfilUsuario.objects.create(usuario=self.usuario, rut="12.345.678-9")

    def test_usuario_normal_no_puede_listar_usuarios(self):
        self.client.force_authenticate(user=self.usuario)

        respuesta = self.client.get(reverse("admin-usuarios-list"))

        self.assertEqual(respuesta.status_code, 403)

    def test_usuario_normal_no_puede_banear(self):
        self.client.force_authenticate(user=self.usuario)

        respuesta = self.client.post(
            reverse("admin-usuarios-banear", args=[self.usuario.id]),
            {"motivo": "Comentarios ofensivos", "dias": 3},
            format="json",
        )

        self.assertEqual(respuesta.status_code, 403)

    def test_staff_busca_por_rut(self):
        self.client.force_authenticate(user=self.staff)

        respuesta = self.client.get(reverse("admin-usuarios-list"), {"q": "12.345"})

        self.assertEqual(respuesta.status_code, 200)
        usernames = [item["username"] for item in respuesta.data]
        self.assertIn("juanperez", usernames)

    def test_staff_busca_por_nombre_real(self):
        self.client.force_authenticate(user=self.staff)

        respuesta = self.client.get(reverse("admin-usuarios-list"), {"q": "Juan Perez"})

        self.assertEqual(respuesta.status_code, 200)
        usernames = [item["username"] for item in respuesta.data]
        self.assertIn("juanperez", usernames)

    def test_staff_busca_por_gmail(self):
        self.client.force_authenticate(user=self.staff)

        respuesta = self.client.get(reverse("admin-usuarios-list"), {"q": "juan@gmail"})

        self.assertEqual(respuesta.status_code, 200)
        usernames = [item["username"] for item in respuesta.data]
        self.assertIn("juanperez", usernames)

    def test_staff_modifica_usuario(self):
        self.client.force_authenticate(user=self.staff)

        respuesta = self.client.patch(
            reverse("admin-usuarios-detail", args=[self.usuario.id]),
            {
                "first_name": "Juan Carlos",
                "rut": "9.876.543-2",
            },
            format="json",
        )

        self.assertEqual(respuesta.status_code, 200)
        self.usuario.refresh_from_db()
        self.assertEqual(self.usuario.first_name, "Juan Carlos")
        self.assertEqual(self.usuario.perfil.rut, "9.876.543-2")

    def test_staff_banea_y_bloquea_login(self):
        self.client.force_authenticate(user=self.staff)

        respuesta = self.client.post(
            reverse("admin-usuarios-banear", args=[self.usuario.id]),
            {"motivo": "Comentarios ofensivos", "dias": 5},
            format="json",
        )

        self.assertEqual(respuesta.status_code, 200)
        self.assertTrue(respuesta.data["esta_baneado"])

        self.client.force_authenticate(user=None)
        login = self.client.post(
            reverse("token_obtain_pair"),
            {"username": "juanperez", "password": "Rincon2026!Seguro"},
            format="json",
        )

        self.assertEqual(login.status_code, 401)

    def test_staff_banea_y_elimina_solo_la_resena_indicada(self):
        lugar = LugarComida.objects.create(
            nombre="Lugar de prueba",
            direccion="Calle 1",
            comuna="Santiago",
            region="Región Metropolitana",
            latitud=Decimal("-33.448900"),
            longitud=Decimal("-70.669300"),
            creado_por=self.usuario,
        )
        resena_maliciosa = Resena.objects.create(
            lugar=lugar,
            autor=self.usuario,
            calificacion=Decimal("1.0"),
            comentario="Comentario ofensivo",
        )
        otra_resena = Resena.objects.create(
            lugar=lugar,
            autor=self.usuario,
            calificacion=Decimal("4.0"),
            comentario="Comentario normal",
        )
        self.client.force_authenticate(user=self.staff)

        respuesta = self.client.post(
            reverse("admin-usuarios-banear", args=[self.usuario.id]),
            {
                "motivo": "Comentarios ofensivos",
                "dias": 5,
                "resena_id": resena_maliciosa.id,
            },
            format="json",
        )

        self.assertEqual(respuesta.status_code, 200)
        self.assertTrue(respuesta.data["esta_baneado"])
        self.assertFalse(Resena.objects.filter(pk=resena_maliciosa.id).exists())
        self.assertTrue(Resena.objects.filter(pk=otra_resena.id).exists())

    def test_staff_no_elimina_resena_de_otro_autor_al_banear(self):
        otro = User.objects.create_user(
            username="otro",
            password="Rincon2026!Seguro",
        )
        lugar = LugarComida.objects.create(
            nombre="Lugar de prueba",
            direccion="Calle 1",
            comuna="Santiago",
            region="Región Metropolitana",
            latitud=Decimal("-33.448900"),
            longitud=Decimal("-70.669300"),
            creado_por=otro,
        )
        resena_ajena = Resena.objects.create(
            lugar=lugar,
            autor=otro,
            calificacion=Decimal("1.0"),
            comentario="Comentario de otro autor",
        )
        self.client.force_authenticate(user=self.staff)

        respuesta = self.client.post(
            reverse("admin-usuarios-banear", args=[self.usuario.id]),
            {
                "motivo": "Comentarios ofensivos",
                "dias": 5,
                "resena_id": resena_ajena.id,
            },
            format="json",
        )

        self.assertEqual(respuesta.status_code, 200)
        self.assertTrue(Resena.objects.filter(pk=resena_ajena.id).exists())

    def test_staff_elimina_resena(self):
        lugar = LugarComida.objects.create(
            nombre="Lugar de prueba",
            direccion="Calle 1",
            comuna="Santiago",
            region="Región Metropolitana",
            latitud=Decimal("-33.448900"),
            longitud=Decimal("-70.669300"),
            creado_por=self.usuario,
        )
        resena = Resena.objects.create(
            lugar=lugar,
            autor=self.usuario,
            calificacion=Decimal("1.0"),
            comentario="Comentario fuera de lugar",
        )
        self.client.force_authenticate(user=self.staff)

        respuesta = self.client.delete(
            reverse("admin-resenas-detail", args=[resena.id])
        )

        self.assertEqual(respuesta.status_code, 204)
        self.assertFalse(Resena.objects.filter(pk=resena.id).exists())

    def test_usuario_normal_no_puede_eliminar_resena(self):
        lugar = LugarComida.objects.create(
            nombre="Lugar de prueba",
            direccion="Calle 1",
            comuna="Santiago",
            region="Región Metropolitana",
            latitud=Decimal("-33.448900"),
            longitud=Decimal("-70.669300"),
            creado_por=self.usuario,
        )
        resena = Resena.objects.create(
            lugar=lugar,
            autor=self.usuario,
            calificacion=Decimal("1.0"),
            comentario="Comentario fuera de lugar",
        )
        self.client.force_authenticate(user=self.usuario)

        respuesta = self.client.delete(
            reverse("admin-resenas-detail", args=[resena.id])
        )

        self.assertEqual(respuesta.status_code, 403)
